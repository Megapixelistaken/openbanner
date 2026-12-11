import { afterEach, describe, expect, it, vi } from 'vitest';
import { TEMPLATES } from '../src/shared/templates';
import { checkAndPublish, DAILY_BUDGET, loadDesign, pacificDay, type UpdaterState } from '../src/shared/updater';

const settings = { clientId: 'id', clientSecret: 'secret', refreshToken: 'refresh', allowProgress: false };
const countOnly = () => {
  const design = structuredClone(TEMPLATES[0]!.design);
  design.elements = design.elements.filter((el) => el.type === 'text' && !el.text.includes('{percent}'));
  return design;
};
const png = () => {
  const bytes = new Uint8Array(64);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(16, 2560);
  view.setUint32(20, 1440);
  return bytes;
};
const render = async () => ({ bytes: png(), type: 'image/png' as const });

function fakeGoogle(opts: { count: number; uploadStatus?: number; tokenError?: boolean }) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string) => {
    const url = String(input);
    calls.push(url);
    if (url.includes('oauth2')) {
      return opts.tokenError ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : Response.json({ access_token: 'a', expires_in: 3600 });
    }
    if (url.includes('channelBanners')) return opts.uploadStatus ? new Response('', { status: opts.uploadStatus }) : Response.json({ url: 'https://x.test/b' });
    if (url.includes('part=brandingSettings')) return Response.json({ id: 'UC1' });
    return Response.json({ items: [{ id: 'UC1', statistics: { subscriberCount: String(opts.count) } }] });
  });
  return calls;
}
const uploads = (calls: string[]) => calls.filter((url) => url.includes('channelBanners')).length;
const T = Date.parse('2026-12-11T12:00:00Z');

afterEach(() => vi.unstubAllGlobals());

describe('auto updater', () => {
  it('publishes on change, skips otherwise, and reuses the access token', async () => {
    const state: UpdaterState = {};
    const opts = { count: 100 };
    const calls = fakeGoogle(opts);
    const run = (at: number) => checkAndPublish(countOnly(), settings, state, render, at);

    expect((await run(T)).outcome).toBe('published');
    expect((await run(T + 15_000)).outcome).toBe('unchanged');
    opts.count = 101;
    expect((await run(T + 30_000)).outcome).toBe('waiting');
    expect((await run(T + 75_000)).outcome).toBe('published');
    expect(uploads(calls)).toBe(2);
    expect(calls.filter((url) => url.includes('oauth2'))).toHaveLength(1);
    expect(state.units).toBe(4 + 2 * 100);
  });

  it('does not hammer a failing upload, and still counts the quota spent', async () => {
    const state: UpdaterState = {};
    const calls = fakeGoogle({ count: 5, uploadStatus: 500 });
    await expect(checkAndPublish(countOnly(), settings, state, render, T)).rejects.toThrow(/Uploading/);
    expect(state.units).toBe(101);
    expect(state.hash).toBeUndefined();
    expect((await checkAndPublish(countOnly(), settings, state, render, T + 15_000)).outcome).toBe('waiting');
    expect(uploads(calls)).toBe(1);
  });

  it('stops at the daily budget and starts again the next Pacific day', async () => {
    const state: UpdaterState = { day: pacificDay(T), units: DAILY_BUDGET };
    const calls = fakeGoogle({ count: 5 });
    expect((await checkAndPublish(countOnly(), settings, state, render, T)).outcome).toBe('quota');
    expect(calls).toHaveLength(0);
    expect((await checkAndPublish(countOnly(), settings, state, render, T + 86_400_000)).outcome).toBe('published');
  });

  it('reports revoked access', async () => {
    fakeGoogle({ count: 5, tokenError: true });
    await expect(checkAndPublish(countOnly(), settings, {}, render, T)).rejects.toThrow(/revoked or expired/);
  });

  it('refuses derived figures without approval and explains a missing banner', () => {
    expect(() => loadDesign(null, false)).toThrow(/banner\.json/);
    expect(() => loadDesign(TEMPLATES[0]!.design, false)).toThrow(/APPROVED/);
    expect(loadDesign(TEMPLATES[0]!.design, true).kind).toBe('banner');
    expect(() => loadDesign({ ...countOnly(), background: { ...countOnly().background, image: '/api/assets/abcdefghijklmnop' } }, false)).toThrow(/embeds/);
  });
});

describe('Google errors', () => {
  it('says how to fix an API that is not enabled', async () => {
    vi.stubGlobal('fetch', async (input: string) =>
      String(input).includes('oauth2')
        ? Response.json({ access_token: 'a', expires_in: 3600 })
        : Response.json({ error: { errors: [{ reason: 'accessNotConfigured' }] } }, { status: 403 }),
    );
    await expect(checkAndPublish(countOnly(), settings, {}, render, T)).rejects.toThrow(/not turned on/);
  });
});
