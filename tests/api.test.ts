/** Drives the real Worker against a local D1 database. Only Google and the render browser are faked. */
import { readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getPlatformProxy, type PlatformProxy } from 'wrangler';
import { TEMPLATES } from '../src/shared/templates';
import type { Env } from '../src/worker/env';
import worker from '../src/worker/index';
import { purgeExpired, runScheduled } from '../src/worker/lib/automation';
import { decrypt, encrypt, sha256 } from '../src/worker/lib/crypto';
import { SCOPE_PUBLISH, tokenContext } from '../src/worker/lib/youtube';

const ORIGIN = 'http://openbanner.test';
const KEY = btoa('0123456789abcdef0123456789abcdef');
let proxy: PlatformProxy;
let env: Env;

beforeAll(async () => {
  proxy = await getPlatformProxy({ configPath: 'tests/wrangler.test.jsonc', persist: false });
  const DB = (proxy.env as { DB: D1Database }).DB;
  const sql = readFileSync('migrations/0001_init.sql', 'utf8').replace(/--.*$/gm, '');
  for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await DB.prepare(statement).run();
  env = { DB, ASSETS: undefined as never, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', TOKEN_ENCRYPTION_KEY: KEY, APP_URL: ORIGIN };
});
afterAll(() => proxy.dispose());
afterEach(() => vi.unstubAllGlobals());

async function call(path: string, opts: { method?: string; cookie?: string; body?: unknown; raw?: Uint8Array<ArrayBuffer>; headers?: Record<string, string>; env?: Env } = {}) {
  const method = opts.method ?? 'GET';
  const headers: Record<string, string> = { ...(method === 'GET' ? {} : { Origin: ORIGIN, 'X-OpenBanner': '1' }), ...opts.headers };
  if (opts.cookie) headers.Cookie = opts.cookie;
  const body = opts.raw ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body));
  const res = await worker.fetch(new Request(`${ORIGIN}${path}`, { method, headers, body }), opts.env ?? env, {} as ExecutionContext);
  const type = res.headers.get('content-type') ?? '';
  return { status: res.status, headers: res.headers, data: type.includes('json') && res.status !== 304 ? await res.json<any>() : null };
}

async function signedIn(name: string) {
  const id = crypto.randomUUID();
  const token = `token-${id}`;
  await env.DB.prepare('INSERT INTO users (id, google_sub, email, display_name, created_at) VALUES (?, ?, ?, ?, 0)').bind(id, `sub-${id}`, `${name}@example.test`, name).run();
  await env.DB.prepare('INSERT INTO sessions (id_hash, user_id, expires_at) VALUES (?, ?, ?)').bind(await sha256(token), id, Date.now() + 60_000).run();
  return { id, cookie: `ob_session=${token}` };
}

const banner = () => structuredClone(TEMPLATES[0]!.design);
const countOnly = () => ({ ...banner(), elements: banner().elements.filter((el) => el.type === 'text' && !el.text.includes('{percent}')) });
const overlayDesign = () => ({ ...banner(), kind: 'overlay' as const, width: 800, height: 200 });
const png = () => {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(16, 2560);
  view.setUint32(20, 1440);
  return bytes;
};

async function connectedChannel(userId: string) {
  const id = crypto.randomUUID();
  const youtubeId = `UC${id.slice(0, 8)}`;
  const context = tokenContext({ user_id: userId, youtube_channel_id: youtubeId });
  await env.DB.prepare(
    `INSERT INTO channels (id, user_id, youtube_channel_id, channel_title, encrypted_access_token, encrypted_refresh_token, token_expiry, scopes, created_at)
     VALUES (?, ?, ?, 'Test channel', ?, ?, ?, ?, 0)`,
  )
    .bind(id, userId, youtubeId, await encrypt(KEY, 'access', context), await encrypt(KEY, 'refresh', context), Date.now() + 3_600_000, SCOPE_PUBLISH)
    .run();
  return { id, youtubeId };
}

/** Fake YouTube. Records every request so the test can check what was actually sent. */
function fakeYouTube(youtubeId: string, opts: { uploadStatus?: number; subscribers?: number } = {}) {
  const calls: Array<{ url: string; method: string; body: unknown }> = [];
  vi.stubGlobal('fetch', async (input: string, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, method: init.method ?? 'GET', body: init.body });
    if (url.includes('/channelBanners/insert')) {
      return opts.uploadStatus
        ? Response.json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, { status: opts.uploadStatus })
        : Response.json({ url: 'https://yt.example/banner' });
    }
    if (url.includes('/channels?part=brandingSettings')) return Response.json({ id: youtubeId });
    if (url.includes('/channels?part=')) {
      return Response.json({
        items: [{ id: youtubeId, snippet: { title: 'Test channel' }, statistics: { subscriberCount: String(opts.subscribers ?? 1230) }, brandingSettings: { channel: { description: 'keep me' } } }],
      });
    }
    throw new Error(`unexpected request ${url}`);
  });
  return calls;
}

describe('access control', () => {
  it('requires sign-in for private routes', async () => {
    for (const path of ['/api/designs', '/api/channels', '/api/automations', '/api/updates']) {
      expect((await call(path)).status, path).toBe(401);
    }
  });

  it('refuses cross-site writes', async () => {
    const user = await signedIn('csrf');
    const body = { name: 'x', design: banner() };
    expect((await call('/api/designs', { method: 'POST', cookie: user.cookie, body, headers: { Origin: 'https://evil.example' } })).status).toBe(403);
    expect((await call('/api/designs', { method: 'POST', cookie: user.cookie, body, headers: { 'X-OpenBanner': '' } })).status).toBe(403);
  });

  it('isolates designs between users', async () => {
    const [alice, bob] = [await signedIn('alice'), await signedIn('bob')];
    const created = await call('/api/designs', { method: 'POST', cookie: alice.cookie, body: { name: 'Mine', design: banner() } });
    expect(created.status).toBe(201);
    const id = created.data.id;
    expect((await call(`/api/designs/${id}`, { cookie: alice.cookie })).data.design).toEqual(banner());
    expect((await call(`/api/designs/${id}`, { cookie: bob.cookie })).status).toBe(404);
    expect((await call(`/api/designs/${id}`, { method: 'PUT', cookie: bob.cookie, body: { name: 'theirs', design: banner() } })).status).toBe(404);
    expect((await call(`/api/designs/${id}`, { method: 'DELETE', cookie: bob.cookie })).status).toBe(404);
    expect((await call('/api/designs', { cookie: bob.cookie })).data.designs).toEqual([]);
    expect((await call(`/api/designs/${id}`, { method: 'DELETE', cookie: alice.cookie })).status).toBe(200);
  });

  it('validates designs and uploads', async () => {
    const user = await signedIn('validate');
    const post = (design: unknown) => call('/api/designs', { method: 'POST', cookie: user.cookie, body: { name: 'x', design } });
    expect((await post({ ...banner(), width: 100 })).status).toBe(400);
    expect((await post({ ...banner(), background: { ...banner().background, image: '/api/assets/someoneElsesAssetId' } })).status).toBe(403);
    expect((await call('/api/assets', { method: 'POST', cookie: user.cookie, raw: new TextEncoder().encode('<svg onload=alert(1)>') })).status).toBe(415);
    expect((await call('/api/assets', { method: 'POST', cookie: user.cookie, raw: new Uint8Array(1_100_000) })).status).toBe(413);
  });

  it('serves an uploaded image to its owner only', async () => {
    const [owner, other] = [await signedIn('owner'), await signedIn('other')];
    const { data } = await call('/api/assets', { method: 'POST', cookie: owner.cookie, raw: png() });
    const get = (cookie?: string) => worker.fetch(new Request(`${ORIGIN}${data.url}`, { headers: cookie ? { Cookie: cookie } : {} }), env, {} as ExecutionContext);
    expect((await get(owner.cookie)).status).toBe(200);
    expect((await get(other.cookie)).status).toBe(404);
    expect((await get()).status).toBe(401);
    expect((await call(`${data.url}?exp=${Date.now() + 1000}&sig=forged`)).status).toBe(401);
  });
});

describe('overlays', () => {
  it('works for guests, updates, and can be revoked', async () => {
    const created = await worker.fetch(
      new Request(`${ORIGIN}/api/overlays`, { method: 'POST', headers: { Origin: ORIGIN, 'X-OpenBanner': '1' }, body: JSON.stringify({ name: 'Goal', design: overlayDesign() }) }),
      env,
      {} as ExecutionContext,
    );
    expect(created.status).toBe(201);
    const cookie = created.headers.get('set-cookie')!.split(';')[0]!;
    expect(created.headers.get('set-cookie')).toContain('HttpOnly');
    const overlay = await created.json<any>();
    expect(overlay.token.length).toBeGreaterThanOrEqual(32);

    const first = await call(`/api/public/overlays/${overlay.token}`);
    expect(first.data.design.goal.current).toBe(750);
    expect((await call(`/api/public/overlays/${overlay.token}`, { headers: { 'If-None-Match': first.headers.get('etag')! } })).status).toBe(304);

    expect((await call(`/api/goals/${overlay.goalId}`, { method: 'PUT', cookie, body: { current: 900 } })).status).toBe(200);
    expect((await call(`/api/public/overlays/${overlay.token}`)).data.design.goal.current).toBe(900);

    // Saving a style change must not undo the newer count.
    await call(`/api/overlays/${overlay.id}`, { method: 'PUT', cookie, body: { design: overlayDesign() } });
    expect((await call(`/api/public/overlays/${overlay.token}`)).data.design.goal.current).toBe(900);

    const stranger = await signedIn('stranger');
    expect((await call(`/api/overlays/${overlay.id}`, { cookie: stranger.cookie })).status).toBe(404);
    expect((await call(`/api/goals/${overlay.goalId}`, { method: 'PUT', cookie: stranger.cookie, body: { current: 1 } })).status).toBe(404);

    const renewed = await call(`/api/overlays/${overlay.id}/regenerate`, { method: 'POST', cookie });
    expect(renewed.data.token).not.toBe(overlay.token);
    expect((await call(`/api/public/overlays/${overlay.token}`)).status).toBe(404);
    await call(`/api/overlays/${overlay.id}`, { method: 'PUT', cookie, body: { enabled: false } });
    expect((await call(`/api/public/overlays/${renewed.data.token}`)).status).toBe(404);
  });
});

describe('publishing', () => {
  it('uploads, keeps existing branding, and records success', async () => {
    const user = await signedIn('publisher');
    const channel = await connectedChannel(user.id);
    const calls = fakeYouTube(channel.youtubeId);
    const res = await call(`/api/banners/publish?channel=${channel.id}`, { method: 'POST', cookie: user.cookie, raw: png() });
    expect(res.status).toBe(200);
    const update = calls.find((c) => c.method === 'PUT')!;
    expect(JSON.parse(String(update.body)).brandingSettings).toEqual({ channel: { description: 'keep me' }, image: { bannerExternalUrl: 'https://yt.example/banner' } });
    expect((await call('/api/updates', { cookie: user.cookie })).data.updates[0].status).toBe('success');
  });

  it('reports a failed upload and never claims success', async () => {
    const user = await signedIn('unlucky');
    const channel = await connectedChannel(user.id);
    const calls = fakeYouTube(channel.youtubeId, { uploadStatus: 403 });
    const res = await call(`/api/banners/publish?channel=${channel.id}`, { method: 'POST', cookie: user.cookie, raw: png() });
    expect(res.status).toBe(502);
    expect(res.data.error).toMatch(/quota/i);
    expect(calls.some((c) => c.method === 'PUT')).toBe(false);
    expect((await call('/api/updates', { cookie: user.cookie })).data.updates[0].status).toBe('failed');
  });

  it("will not publish to another user's channel", async () => {
    const [mine, theirs] = [await signedIn('a1'), await signedIn('a2')];
    const channel = await connectedChannel(theirs.id);
    expect((await call(`/api/banners/publish?channel=${channel.id}`, { method: 'POST', cookie: mine.cookie, raw: png() })).status).toBe(404);
  });

  it('never returns tokens to the browser', async () => {
    const user = await signedIn('tokens');
    const channel = await connectedChannel(user.id);
    fakeYouTube(channel.youtubeId);
    const res = await call('/api/channels', { cookie: user.cookie });
    expect(JSON.stringify(res.data)).not.toMatch(/token|v1\./i);
  });
});

describe('automatic updates', () => {
  const browser = () => ({ quickAction: vi.fn(async () => new Response(png())) }) as unknown as BrowserRun;

  async function setUp(design: ReturnType<typeof banner>, automationEnv: Env) {
    const user = await signedIn('auto');
    const channel = await connectedChannel(user.id);
    const saved = await call('/api/designs', { method: 'POST', cookie: user.cookie, body: { name: 'b', design } });
    const put = await call('/api/automations', { method: 'PUT', cookie: user.cookie, env: automationEnv, body: { channelId: channel.id, designId: saved.data.id, intervalMinutes: 60, enabled: true } });
    return { user, channel, put };
  }
  const makeDue = () => env.DB.prepare('UPDATE update_jobs SET next_run_at = 0').run();

  it('refuses percentages from API data until approved', async () => {
    const { put } = await setUp(banner(), { ...env, BROWSER: browser() });
    expect(put.status).toBe(403);
    expect(put.data.error).toMatch(/derived metric/);
  });

  it('publishes once and then skips unchanged banners', async () => {
    await env.DB.prepare('DELETE FROM update_jobs').run();
    const render = browser();
    const automationEnv = { ...env, BROWSER: render };
    const { user, channel, put } = await setUp(countOnly(), automationEnv);
    expect(put.status).toBe(200);
    const calls = fakeYouTube(channel.youtubeId);

    await runScheduled(automationEnv);
    expect(calls.filter((c) => c.url.includes('channelBanners'))).toHaveLength(1);
    await makeDue();
    await runScheduled(automationEnv);
    expect(calls.filter((c) => c.url.includes('channelBanners'))).toHaveLength(1);
    expect(render.quickAction).toHaveBeenCalledTimes(1);
    expect((await call('/api/automations', { cookie: user.cookie, env: automationEnv })).data.automations[0].status).toBe('unchanged');
  });

  it('backs off after a failure and gives up after five', async () => {
    await env.DB.prepare('DELETE FROM update_jobs').run();
    const automationEnv = { ...env, BROWSER: browser() };
    const { channel } = await setUp(countOnly(), automationEnv);
    fakeYouTube(channel.youtubeId, { uploadStatus: 500 });
    for (let i = 0; i < 5; i++) {
      await makeDue();
      await runScheduled(automationEnv);
    }
    const job = await env.DB.prepare('SELECT enabled, failures, next_run_at FROM update_jobs').first<any>();
    expect(job).toMatchObject({ enabled: 0, failures: 5 });
    expect(job.next_run_at).toBeGreaterThan(Date.now());
  });
});

describe('retention and deletion', () => {
  it('purges stale YouTube data', async () => {
    const user = await signedIn('stale');
    const channel = await connectedChannel(user.id);
    await env.DB.prepare('UPDATE channels SET subscriber_count = 5, stats_fetched_at = 0 WHERE id = ?').bind(channel.id).run();
    await purgeExpired(env);
    expect(await env.DB.prepare('SELECT subscriber_count FROM channels WHERE id = ?').bind(channel.id).first('subscriber_count')).toBeNull();
  });

  it('deletes an account and everything linked to it', async () => {
    const user = await signedIn('leaver');
    await connectedChannel(user.id);
    await call('/api/designs', { method: 'POST', cookie: user.cookie, body: { name: 'b', design: banner() } });
    vi.stubGlobal('fetch', async () => new Response());
    expect((await call('/api/account', { method: 'DELETE', cookie: user.cookie })).status).toBe(200);
    for (const table of ['designs', 'channels', 'sessions']) {
      expect(await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = ?`).bind(user.id).first('n'), table).toBe(0);
    }
  });

  it('binds token ciphertext to its owner', async () => {
    const sealed = await encrypt(KEY, 'secret', 'user-a:UC1');
    expect(await decrypt(KEY, sealed, 'user-a:UC1')).toBe('secret');
    await expect(decrypt(KEY, sealed, 'user-b:UC1')).rejects.toThrow();
  });
});

describe('without Google configured', () => {
  it('reports guest mode and gates the integration', async () => {
    const bare = { DB: env.DB } as Env;
    expect((await call('/api/config', { env: bare })).data).toEqual({ auth: false, youtube: false, derivedMetricsApproved: false, serverRender: false });
    expect((await call('/api/auth/google', { env: bare })).status).toBe(501);
    const templates = await call('/api/templates', { env: bare });
    expect(templates.data.templates.length).toBeGreaterThanOrEqual(8);
    expect(templates.headers.get('cache-control')).toContain('max-age');
  });
});
