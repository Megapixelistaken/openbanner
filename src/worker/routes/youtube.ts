/** Channels, banner rendering and publishing, and automatic updates. */
import { Hono } from 'hono';
import { z } from 'zod';
import { bannerProblem } from '../../shared/image';
import { usesDerivedMetrics } from '../../shared/progress';
import { designSchema } from '../../shared/schema';
import type { Design } from '../../shared/types';
import type { AppEnv, Env, UserRow } from '../env';
import { flags } from '../env';
import { renderOnServer } from '../lib/assets';
import { NEEDS_APPROVAL, runJob, type JobRow } from '../lib/automation';
import { appUrl, fail, readBytes, readJson, requireIdentity } from '../lib/http';
import { canPublish, publishBanner, recordUpdate, refreshStats, revoke, YouTubeError, type ChannelRow } from '../lib/youtube';

export const youtube = new Hono<AppEnv>();

const ownChannel = async (env: Env, user: UserRow, id: string) =>
  (await env.DB.prepare('SELECT * FROM channels WHERE id = ? AND user_id = ?').bind(id, user.id).first<ChannelRow>()) ?? fail(404, 'Channel not found.');

const present = (row: ChannelRow) => ({
  id: row.id,
  youtubeChannelId: row.youtube_channel_id,
  title: row.channel_title,
  thumbnail: row.thumbnail_url,
  subscriberCount: row.subscriber_count,
  statsFetchedAt: row.stats_fetched_at,
  canPublish: canPublish(row),
});

youtube.get('/channels', async (c) => {
  const user = requireIdentity(c);
  const { results } = await c.env.DB.prepare('SELECT * FROM channels WHERE user_id = ? ORDER BY created_at').bind(user.id).all<ChannelRow>();
  const out = [];
  for (const row of results) {
    // Refresh at most daily on page views; automatic updates refresh on their own schedule.
    if (flags(c.env).youtube && row.encrypted_refresh_token && Date.now() - (row.stats_fetched_at ?? 0) > 86_400_000) {
      await refreshStats(c.env, row).then(
        (info) => Object.assign(row, { channel_title: info.title, thumbnail_url: info.thumbnail, subscriber_count: info.subscriberCount, stats_fetched_at: Date.now() }),
        () => {},
      );
    }
    out.push(present(row));
  }
  return c.json({ channels: out });
});

youtube.post('/channels/:id/refresh', async (c) => {
  const row = await ownChannel(c.env, requireIdentity(c), c.req.param('id'));
  try {
    const info = await refreshStats(c.env, row);
    return c.json(present({ ...row, channel_title: info.title, thumbnail_url: info.thumbnail, subscriber_count: info.subscriberCount, stats_fetched_at: Date.now() }));
  } catch (e) {
    return fail(502, e instanceof YouTubeError ? e.message : 'Could not reach YouTube.');
  }
});

youtube.delete('/channels/:id', async (c) => {
  const row = await ownChannel(c.env, requireIdentity(c), c.req.param('id'));
  const revoked = await revoke(c.env, row);
  await c.env.DB.prepare('DELETE FROM channels WHERE id = ?').bind(row.id).run();
  return c.json({ ok: true, revoked });
});

const renderBody = z.object({ design: designSchema });

async function render(env: Env, design: Design, origin: string) {
  if (!flags(env).serverRender) fail(501, 'Server rendering is not configured. The editor’s Download button renders in your browser.');
  try {
    return await renderOnServer(env, design, origin);
  } catch (e) {
    console.error('render failed', e instanceof Error ? e.message : 'unknown');
    return fail(503, 'Server rendering is unavailable right now. Use the editor’s Download button.');
  }
}

for (const action of ['render', 'download'] as const) {
  youtube.post(`/banners/${action}`, async (c) => {
    requireIdentity(c);
    const { design } = await readJson(c, renderBody);
    const { bytes, type } = await render(c.env, design as Design, appUrl(c));
    return new Response(bytes, {
      headers: {
        'Content-Type': type,
        ...(action === 'download' ? { 'Content-Disposition': `attachment; filename="openbanner.${type.split('/')[1]}"` } : {}),
      },
    });
  });
}

/** Publishes an image the browser rendered. Success is reported only after YouTube confirms it. */
youtube.post('/banners/publish', async (c) => {
  if (!flags(c.env).youtube) fail(501, 'YouTube is not configured on this server.');
  const user = requireIdentity(c);
  const row = await ownChannel(c.env, user, c.req.query('channel') ?? '');
  const bytes = await readBytes(c, 6 * 1024 * 1024);
  const problem = bannerProblem(bytes);
  if (problem) fail(400, problem);
  try {
    await publishBanner(c.env, row, bytes, bytes[0] === 0x89 ? 'image/png' : 'image/jpeg');
  } catch (e) {
    const message = e instanceof YouTubeError ? e.message : 'Publishing failed.';
    await recordUpdate(c.env, row, 'manual', 'failed', message);
    return fail(502, message);
  }
  await recordUpdate(c.env, row, 'manual', 'success', null);
  // The next automatic run must not assume its last upload is still live.
  await c.env.DB.prepare('UPDATE update_jobs SET last_hash = NULL WHERE channel_id = ?').bind(row.id).run();
  return c.json({ ok: true });
});

/* ---------- Automatic updates ---------- */

interface FullJob extends JobRow {
  enabled: number;
  status: string;
  last_attempt: number | null;
  last_success: number | null;
  next_run_at: number | null;
  error_message: string | null;
}
const jobOut = (j: FullJob) => ({
  id: j.id,
  channelId: j.channel_id,
  designId: j.design_id,
  intervalMinutes: j.interval_minutes,
  enabled: !!j.enabled,
  status: j.status,
  lastAttempt: j.last_attempt,
  lastSuccess: j.last_success,
  nextRun: j.next_run_at,
  error: j.error_message,
});

youtube.get('/automations', async (c) => {
  const user = requireIdentity(c);
  const { results } = await c.env.DB.prepare('SELECT * FROM update_jobs WHERE user_id = ?').bind(user.id).all<FullJob>();
  return c.json({ automations: results.map(jobOut), available: flags(c.env).youtube && flags(c.env).serverRender && !!c.env.APP_URL });
});

youtube.put('/automations', async (c) => {
  const user = requireIdentity(c);
  const input = await readJson(
    c,
    z.object({
      channelId: z.string().max(64),
      designId: z.string().max(64),
      intervalMinutes: z.union([z.literal(60), z.literal(360), z.literal(720), z.literal(1440)]),
      enabled: z.boolean(),
    }),
  );
  const channel = await ownChannel(c.env, user, input.channelId);
  const design =
    (await c.env.DB.prepare(`SELECT design_json FROM designs WHERE id = ? AND user_id = ? AND type = 'banner'`).bind(input.designId, user.id).first<{ design_json: string }>()) ??
    fail(404, 'Banner design not found.');
  if (input.enabled) {
    const ready = flags(c.env);
    if (!ready.youtube || !ready.serverRender || !c.env.APP_URL) fail(501, 'Automatic updates are not configured on this server.');
    if (!canPublish(channel)) fail(403, 'Allow publishing for this channel first.');
    if (!ready.derivedMetricsApproved && usesDerivedMetrics((JSON.parse(design.design_json) as Design).elements)) fail(403, NEEDS_APPROVAL);
  }
  const row = await c.env.DB.prepare(
    `INSERT INTO update_jobs (id, user_id, channel_id, design_id, interval_minutes, enabled, next_run_at, created_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
     ON CONFLICT(channel_id) DO UPDATE SET design_id = ?4, interval_minutes = ?5, enabled = ?6, next_run_at = ?7,
       failures = 0, error_message = NULL, status = 'idle', last_hash = NULL
     RETURNING *`,
  )
    .bind(crypto.randomUUID(), user.id, channel.id, input.designId, input.intervalMinutes, Number(input.enabled), Date.now())
    .first<FullJob>();
  return c.json(jobOut(row!));
});

youtube.post('/automations/:id/run', async (c) => {
  const user = requireIdentity(c);
  const job = await c.env.DB.prepare('SELECT * FROM update_jobs WHERE id = ? AND user_id = ? AND enabled = 1').bind(c.req.param('id'), user.id).first<JobRow & { last_attempt: number | null }>();
  if (!job) return fail(404, 'Enable automatic updates first.');
  if (Date.now() - (job.last_attempt ?? 0) < 5 * 60_000) fail(429, 'Wait five minutes between runs.');
  const result = await runJob(c.env, job, appUrl(c));
  const after = await c.env.DB.prepare('SELECT * FROM update_jobs WHERE id = ?').bind(job.id).first<FullJob>();
  return c.json({ result, automation: jobOut(after!) });
});

youtube.delete('/automations/:id', async (c) => {
  const user = requireIdentity(c);
  await c.env.DB.prepare('DELETE FROM update_jobs WHERE id = ? AND user_id = ?').bind(c.req.param('id'), user.id).run();
  return c.json({ ok: true });
});

youtube.get('/updates', async (c) => {
  const user = requireIdentity(c);
  const { results } = await c.env.DB.prepare('SELECT * FROM update_history WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .bind(user.id)
    .all<{ id: number; channel_id: string; status: string; source: string; message: string | null; created_at: number }>();
  return c.json({ updates: results.map((u) => ({ id: u.id, channelId: u.channel_id, status: u.status, source: u.source, message: u.message, createdAt: u.created_at })) });
});
