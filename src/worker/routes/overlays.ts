import { Hono } from 'hono';
import { z } from 'zod';
import { usesDerivedMetrics } from '../../shared/progress';
import { designSchema, goalSchema } from '../../shared/schema';
import type { Design } from '../../shared/types';
import type { AppEnv, Env, UserRow } from '../env';
import { flags } from '../env';
import { randomToken, sha256 } from '../lib/crypto';
import { appUrl, fail, readJson, requireUser } from '../lib/http';
import { createUser, startSession } from '../lib/session';
import { refreshStats, type ChannelRow } from '../lib/youtube';

export const overlays = new Hono<AppEnv>();
const MAX_OVERLAYS = 20;

const overlayDesign = designSchema.refine(
  (d) => d.kind === 'overlay' && !d.background.image && d.elements.every((el) => el.type !== 'image'),
  'Overlays are built from text, shapes and goal elements.',
);

interface OverlayRow {
  id: string;
  user_id: string;
  goal_id: string;
  source_design_id: string | null;
  name: string;
  design_json: string;
  public_token: string;
  enabled: number;
}

const present = (row: OverlayRow, origin: string) => {
  const design = JSON.parse(row.design_json) as Design;
  return {
    id: row.id,
    name: row.name,
    sourceId: row.source_design_id,
    token: row.public_token,
    url: `${origin}/overlay/${row.public_token}`,
    enabled: !!row.enabled,
    goalId: row.goal_id,
    width: design.width,
    height: design.height,
  };
};

const own = async (env: Env, user: UserRow, id: string) =>
  (await env.DB.prepare('SELECT * FROM overlays WHERE id = ? AND user_id = ?').bind(id, user.id).first<OverlayRow>()) ?? fail(404, 'Overlay not found.');

overlays.get('/overlays', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ overlays: [] });
  const { results } = await c.env.DB.prepare('SELECT * FROM overlays WHERE user_id = ? ORDER BY created_at DESC').bind(user.id).all<OverlayRow>();
  return c.json({ overlays: results.map((row) => present(row, appUrl(c))) });
});

overlays.post('/overlays', async (c) => {
  const input = await readJson(
    c,
    z.object({ name: z.string().trim().min(1).max(80), sourceId: z.string().max(80).optional(), design: overlayDesign }),
  );
  // Publishing an overlay works without Google: the browser gets an anonymous account.
  let userId = c.get('user')?.id;
  if (!userId) {
    userId = await createUser(c.env, { name: 'Guest' });
    await startSession(c, userId, 365);
  }
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM overlays WHERE user_id = ?').bind(userId).first<{ n: number }>();
  if ((count?.n ?? 0) >= MAX_OVERLAYS) fail(409, `You can publish up to ${MAX_OVERLAYS} overlays. Delete one first.`);
  const design = input.design as Design;
  const goalId = crypto.randomUUID();
  const row: OverlayRow = {
    id: crypto.randomUUID(),
    user_id: userId,
    goal_id: goalId,
    source_design_id: input.sourceId ?? null,
    name: input.name,
    design_json: JSON.stringify(design),
    public_token: randomToken(),
    enabled: 1,
  };
  await c.env.DB.batch([
    c.env.DB.prepare('INSERT INTO goals (id, user_id, name, current_value, target_value, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(goalId, userId, input.name, design.goal.current, design.goal.target, Date.now()),
    c.env.DB.prepare(
      'INSERT INTO overlays (id, user_id, goal_id, source_design_id, name, design_json, public_token, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    ).bind(row.id, userId, goalId, row.source_design_id, row.name, row.design_json, row.public_token, Date.now()),
  ]);
  return c.json(present(row, appUrl(c)), 201);
});

overlays.get('/overlays/:id', async (c) => {
  const row = await own(c.env, requireUser(c), c.req.param('id'));
  return c.json({ ...present(row, appUrl(c)), design: JSON.parse(row.design_json) });
});

overlays.put('/overlays/:id', async (c) => {
  const user = requireUser(c);
  const row = await own(c.env, user, c.req.param('id'));
  const input = await readJson(
    c,
    z.object({ name: z.string().trim().min(1).max(80).optional(), enabled: z.boolean().optional(), design: overlayDesign.optional() }),
  );
  const statements: D1PreparedStatement[] = [];
  if (input.design) {
    // Only counts changed in the editor override ones updated from the dashboard.
    const before = (JSON.parse(row.design_json) as Design).goal;
    const after = (input.design as Design).goal;
    if (before.current !== after.current || before.target !== after.target) {
      statements.push(
        c.env.DB.prepare('UPDATE goals SET current_value = ?, target_value = ?, updated_at = ? WHERE id = ?').bind(after.current, after.target, Date.now(), row.goal_id),
      );
    }
    row.design_json = JSON.stringify(input.design);
  }
  row.name = input.name ?? row.name;
  row.enabled = input.enabled === undefined ? row.enabled : Number(input.enabled);
  statements.push(c.env.DB.prepare('UPDATE overlays SET name = ?, enabled = ?, design_json = ? WHERE id = ?').bind(row.name, row.enabled, row.design_json, row.id));
  await c.env.DB.batch(statements);
  return c.json(present(row, appUrl(c)));
});

overlays.post('/overlays/:id/regenerate', async (c) => {
  const row = await own(c.env, requireUser(c), c.req.param('id'));
  row.public_token = randomToken();
  await c.env.DB.prepare('UPDATE overlays SET public_token = ? WHERE id = ?').bind(row.public_token, row.id).run();
  return c.json(present(row, appUrl(c)));
});

overlays.delete('/overlays/:id', async (c) => {
  const row = await own(c.env, requireUser(c), c.req.param('id'));
  // Deleting the goal cascades to the overlay.
  await c.env.DB.prepare('DELETE FROM goals WHERE id = ?').bind(row.goal_id).run();
  return c.json({ ok: true });
});

/** The only unauthenticated read of user content: knowledge of the token is the permission. */
overlays.get('/public/overlays/:token', async (c) => {
  const row = await c.env.DB.prepare(
    `SELECT o.design_json, g.current_value, g.target_value, g.update_mode, g.channel_id
     FROM overlays o JOIN goals g ON g.id = o.goal_id WHERE o.public_token = ? AND o.enabled = 1`,
  )
    .bind(c.req.param('token'))
    .first<{ design_json: string; current_value: number; target_value: number; update_mode: string; channel_id: string | null }>();
  if (!row) fail(404, 'This overlay link is not active.');
  const design = JSON.parse(row!.design_json) as Design;
  design.goal = { ...design.goal, current: row!.current_value, target: row!.target_value };

  if (row!.update_mode === 'youtube' && row!.channel_id) {
    const channel = await c.env.DB.prepare('SELECT * FROM channels WHERE id = ?').bind(row!.channel_id).first<ChannelRow>();
    let count = channel?.subscriber_count ?? null;
    if (channel && Date.now() - (channel.stats_fetched_at ?? 0) > 30 * 60_000) {
      count = await refreshStats(c.env, channel).then((i) => i.subscriberCount, () => count);
    }
    if (count !== null) design.goal.current = count;
    // Without approval, API numbers are shown as-is: no percentages or bars derived from them.
    if (!flags(c.env).derivedMetricsApproved) {
      design.elements = design.elements.filter((el) => !usesDerivedMetrics([el]));
    }
  }

  const json = JSON.stringify({ design });
  const etag = `"${await sha256(json)}"`;
  const headers = { ETag: etag, 'Cache-Control': 'no-cache', 'Content-Type': 'application/json' };
  if (c.req.header('if-none-match') === etag) return new Response(null, { status: 304, headers });
  return new Response(json, { headers });
});

/* ---------- Goals ---------- */

interface GoalRow {
  id: string;
  name: string;
  current_value: number;
  target_value: number;
  update_mode: 'manual' | 'youtube';
  channel_id: string | null;
  updated_at: number;
}
const goalOut = (g: GoalRow) => ({
  id: g.id,
  name: g.name,
  current: g.current_value,
  target: g.target_value,
  mode: g.update_mode,
  channelId: g.channel_id,
  updatedAt: g.updated_at,
});
const goalBody = z.object({
  name: z.string().trim().min(1).max(80),
  current: goalSchema.shape.current,
  target: goalSchema.shape.target,
  mode: z.enum(['manual', 'youtube']),
  channelId: z.string().max(64).nullable(),
});

async function checkChannel(env: Env, userId: string, channelId: string | null | undefined) {
  if (!channelId) return;
  if (!(await env.DB.prepare('SELECT 1 FROM channels WHERE id = ? AND user_id = ?').bind(channelId, userId).first())) fail(404, 'Channel not found.');
}

overlays.get('/goals', async (c) => {
  const user = c.get('user');
  if (!user) return c.json({ goals: [] });
  const { results } = await c.env.DB.prepare('SELECT * FROM goals WHERE user_id = ? ORDER BY updated_at DESC').bind(user.id).all<GoalRow>();
  return c.json({ goals: results.map(goalOut) });
});

overlays.post('/goals', async (c) => {
  const user = requireUser(c);
  const input = await readJson(c, goalBody);
  await checkChannel(c.env, user.id, input.channelId);
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM goals WHERE user_id = ?').bind(user.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= 40) fail(409, 'Goal limit reached.');
  const row: GoalRow = {
    id: crypto.randomUUID(), name: input.name, current_value: input.current, target_value: input.target,
    update_mode: input.mode, channel_id: input.channelId, updated_at: Date.now(),
  };
  await c.env.DB.prepare('INSERT INTO goals (id, user_id, name, current_value, target_value, update_mode, channel_id, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, user.id, row.name, row.current_value, row.target_value, row.update_mode, row.channel_id, row.updated_at)
    .run();
  return c.json(goalOut(row), 201);
});

overlays.put('/goals/:id', async (c) => {
  const user = requireUser(c);
  const input = await readJson(c, goalBody.partial());
  await checkChannel(c.env, user.id, input.channelId);
  const row = await c.env.DB.prepare(
    `UPDATE goals SET name = COALESCE(?, name), current_value = COALESCE(?, current_value), target_value = COALESCE(?, target_value),
       update_mode = COALESCE(?, update_mode), channel_id = CASE WHEN ? THEN ? ELSE channel_id END, updated_at = ?
     WHERE id = ? AND user_id = ? RETURNING *`,
  )
    .bind(input.name ?? null, input.current ?? null, input.target ?? null, input.mode ?? null,
      input.channelId !== undefined ? 1 : 0, input.channelId ?? null, Date.now(), c.req.param('id'), user.id)
    .first<GoalRow>();
  return c.json(goalOut(row ?? fail(404, 'Goal not found.')));
});
