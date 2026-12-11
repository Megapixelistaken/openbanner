import { afterEach, describe, expect, it, vi } from 'vitest';
import nacl from 'tweetnacl';
import { setUp, type SetupInput } from '../src/client/lib/github-setup';

/** A stand-in for api.github.com that records what it was asked to do. */
function fakeGitHub(login: string, conclusion = 'success') {
  const calls: string[] = [];
  const bodies: Record<string, any> = {};
  let runs = 0;
  vi.stubGlobal('fetch', async (url: string, init: { method: string; body?: string; headers: Record<string, string> }) => {
    const path = new URL(url).pathname;
    const call = `${init.method} ${path}`;
    calls.push(call);
    if (init.body) bodies[call] = JSON.parse(init.body);
    expect(new URL(url).host).toBe('api.github.com');
    if (call === 'GET /user') return Response.json({ login });
    if (call.endsWith('/forks')) return Response.json({ full_name: `${login}/openbanner` });
    if (path.endsWith('/actions/workflows')) return Response.json({ workflows: [{ path: '.github/workflows/auto-banner.yml' }, { path: '.github/workflows/deploy-updater.yml' }] });
    if (path.endsWith('/contents/updater/banner.json') && init.method === 'GET') return Response.json({ sha: 'abc' });
    if (path.endsWith('/public-key')) return Response.json({ key_id: 'k', key: Buffer.from(nacl.box.keyPair().publicKey).toString('base64') });
    if (path.endsWith('/dispatches')) return (runs++, new Response(null, { status: 204 }));
    if (path.endsWith('/runs')) return Response.json({ workflow_runs: runs ? [{ id: runs, status: 'completed', conclusion, html_url: 'https://github.com/run' }] : [] });
    if (path.endsWith('/jobs')) return Response.json({ jobs: [{ id: 1 }] });
    if (path.endsWith('/annotations')) {
      return Response.json(conclusion === 'success' ? [{ annotation_level: 'notice', message: 'Running at https://u.example.workers.dev' }] : [{ annotation_level: 'failure', message: 'Google access was revoked.' }]);
    }
    return Response.json({});
  });
  return { calls, bodies };
}

const input = (mode: SetupInput['mode']): SetupInput => ({
  mode,
  token: 't',
  banner: '{"name":"café"}',
  google: { clientId: 'id', clientSecret: 'very-secret', refreshToken: 'refresh' },
  cloudflare: { token: 'cf-token', accountId: '' },
  source: 'Owner/openbanner',
});

afterEach(() => vi.unstubAllGlobals());

describe('automatic setup', () => {
  it('forks, adds the banner and encrypted keys, tests, then publishes', async () => {
    const { calls, bodies } = fakeGitHub('creator');
    const steps: number[] = [];
    expect(await setUp(input('github'), (s) => steps.push(s), 0)).toEqual({ repo: 'creator/openbanner' });
    expect(steps).toEqual([0, 1, 2, 3, 4, 5]);
    expect(calls).toContain('POST /repos/Owner/openbanner/forks');
    expect(Buffer.from(bodies['PUT /repos/creator/openbanner/contents/updater/banner.json'].content, 'base64').toString()).toBe('{"name":"café"}');
    expect(JSON.stringify(bodies)).not.toContain('very-secret');
    expect(calls.some((c) => c.includes('CLOUDFLARE'))).toBe(false);
    expect(bodies['POST /repos/creator/openbanner/actions/variables']).toEqual({ name: 'OPENBANNER_AUTO', value: 'true' });
    expect(calls.filter((c) => c.endsWith('/dispatches'))).toHaveLength(2);
    expect(bodies['POST /repos/creator/openbanner/actions/workflows/auto-banner.yml/dispatches'].inputs).toEqual({ dry_run: 'false' });
  });

  it('deploys a Worker with the owner’s own repository and keeps GitHub’s schedule off', async () => {
    const { calls, bodies } = fakeGitHub('owner');
    const result = await setUp(input('cloudflare'), () => {}, 0);
    expect(result).toEqual({ repo: 'Owner/openbanner', note: 'Running at https://u.example.workers.dev' });
    expect(calls.some((c) => c.endsWith('/forks'))).toBe(false);
    expect(calls).toContain('PUT /repos/Owner/openbanner/actions/secrets/UPDATER_CLOUDFLARE_API_TOKEN');
    expect(bodies['POST /repos/Owner/openbanner/actions/variables'].value).toBe('false');
  });

  it('does not publish when the test fails, and says why', async () => {
    const { calls } = fakeGitHub('creator', 'failure');
    await expect(setUp(input('github'), () => {}, 0)).rejects.toThrow('Google access was revoked. Details: https://github.com/run');
    expect(calls.filter((c) => c.endsWith('/dispatches'))).toHaveLength(1);
  });
});
