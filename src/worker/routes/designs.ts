import { Hono } from 'hono';
import { z } from 'zod';
import { inspectImage } from '../../shared/image';
import { designSchema } from '../../shared/schema';
import { OVERLAY_PRESETS, TEMPLATES } from '../../shared/templates';
import type { Design } from '../../shared/types';
import type { AppEnv, Env } from '../env';
import { readAsset } from '../lib/assets';
import { randomToken, safeEqual, sha256, sign } from '../lib/crypto';
import { fail, readBytes, readJson, requireIdentity, requireUser } from '../lib/http';

export const designs = new Hono<AppEnv>();
export const LIMITS = { designs: 100, assets: 60, assetBytes: 1_000_000 };

const body = z.object({ name: z.string().trim().min(1).max(80), design: designSchema });

interface DesignRow {
  id: string;
  name: string;
  design_json: string;
  updated_at: number;
}
const present = (row: DesignRow) => ({ id: row.id, name: row.name, design: JSON.parse(row.design_json) as Design, updatedAt: row.updated_at });

/** A design may only reference images its owner uploaded. */
async function checkAssets(env: Env, userId: string, design: Design) {
  const ids = new Set<string>();
  for (const src of [design.background.image, ...design.elements.map((el) => (el.type === 'image' ? el.src : undefined))]) {
    if (src?.startsWith('/api/assets/')) ids.add(src.slice('/api/assets/'.length));
    else if (src) fail(400, 'Upload images before saving.');
  }
  if (!ids.size) return;
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM assets WHERE user_id = ? AND id IN (SELECT value FROM json_each(?))`)
    .bind(userId, JSON.stringify([...ids]))
    .first<{ n: number }>();
  if (row?.n !== ids.size) fail(403, 'This design references an image you do not own.');
}

designs.get('/templates', (c) => {
  c.header('Cache-Control', 'public, max-age=3600');
  return c.json({ templates: TEMPLATES, overlayPresets: OVERLAY_PRESETS });
});

designs.get('/designs', async (c) => {
  const user = requireIdentity(c);
  const { results } = await c.env.DB.prepare('SELECT id, name, design_json, updated_at FROM designs WHERE user_id = ? ORDER BY updated_at DESC')
    .bind(user.id)
    .all<DesignRow>();
  return c.json({ designs: results.map(present) });
});

designs.post('/designs', async (c) => {
  const user = requireIdentity(c);
  const input = await readJson(c, body);
  const design = input.design as Design;
  await checkAssets(c.env, user.id, design);
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM designs WHERE user_id = ?').bind(user.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= LIMITS.designs) fail(409, `You can keep up to ${LIMITS.designs} designs. Delete one first.`);
  const row: DesignRow = { id: crypto.randomUUID(), name: input.name, design_json: JSON.stringify(design), updated_at: Date.now() };
  await c.env.DB.prepare('INSERT INTO designs (id, user_id, name, type, design_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(row.id, user.id, row.name, design.kind, row.design_json, row.updated_at, row.updated_at)
    .run();
  return c.json(present(row), 201);
});

designs.get('/designs/:id', async (c) => {
  const user = requireIdentity(c);
  const row = await c.env.DB.prepare('SELECT id, name, design_json, updated_at FROM designs WHERE id = ? AND user_id = ?')
    .bind(c.req.param('id'), user.id)
    .first<DesignRow>();
  return c.json(present(row ?? fail(404, 'Design not found.')));
});

designs.put('/designs/:id', async (c) => {
  const user = requireIdentity(c);
  const input = await readJson(c, body);
  const design = input.design as Design;
  await checkAssets(c.env, user.id, design);
  const row = await c.env.DB.prepare(
    `UPDATE designs SET name = ?, type = ?, design_json = ?, updated_at = ? WHERE id = ? AND user_id = ? RETURNING id, name, design_json, updated_at`,
  )
    .bind(input.name, design.kind, JSON.stringify(design), Date.now(), c.req.param('id'), user.id)
    .first<DesignRow>();
  return c.json(present(row ?? fail(404, 'Design not found.')));
});

designs.delete('/designs/:id', async (c) => {
  const user = requireIdentity(c);
  const { meta } = await c.env.DB.prepare('DELETE FROM designs WHERE id = ? AND user_id = ?').bind(c.req.param('id'), user.id).run();
  if (!meta.changes) fail(404, 'Design not found.');
  return c.json({ ok: true });
});

designs.post('/assets', async (c) => {
  const user = requireIdentity(c);
  const bytes = await readBytes(c, LIMITS.assetBytes);
  const info = inspectImage(bytes) ?? fail(415, 'Only PNG, JPEG and WebP images are accepted.');
  const hash = await sha256(bytes);
  const existing = await c.env.DB.prepare('SELECT id FROM assets WHERE user_id = ? AND sha256 = ?').bind(user.id, hash).first<{ id: string }>();
  if (existing) return c.json({ url: `/api/assets/${existing.id}` });
  const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM assets WHERE user_id = ?').bind(user.id).first<{ n: number }>();
  if ((count?.n ?? 0) >= LIMITS.assets) fail(409, `You can store up to ${LIMITS.assets} images.`);
  const id = randomToken();
  if (c.env.UPLOADS) await c.env.UPLOADS.put(id, bytes, { httpMetadata: { contentType: info.type } });
  await c.env.DB.prepare('INSERT INTO assets (id, user_id, content_type, size, sha256, data, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, user.id, info.type, bytes.length, hash, c.env.UPLOADS ? null : bytes, Date.now())
    .run();
  return c.json({ url: `/api/assets/${id}` }, 201);
});

designs.get('/assets/:id', async (c) => {
  const id = c.req.param('id');
  const { exp, sig } = c.req.query();
  const signed = !!(exp && sig && c.env.TOKEN_ENCRYPTION_KEY) && Number(exp) > Date.now() && safeEqual(sig!, await sign(c.env.TOKEN_ENCRYPTION_KEY!, `${id}.${exp}`));
  if (!signed) {
    const user = requireUser(c);
    const own = await c.env.DB.prepare('SELECT 1 FROM assets WHERE id = ? AND user_id = ?').bind(id, user.id).first();
    if (!own) fail(404, 'Image not found.');
  }
  const asset = (await readAsset(c.env, id)) ?? fail(404, 'Image not found.');
  return new Response(asset.body, { headers: { 'Content-Type': asset.type, 'Cache-Control': 'private, max-age=86400' } });
});
