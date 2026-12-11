import { afterEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain script run by the workflow
import { firstCheck } from '../updater/deploy.mjs';

const answer = (status: object) => vi.stubGlobal('fetch', async () => Response.json(status));
afterEach(() => vi.unstubAllGlobals());

describe('deploy check', () => {
  const options = { tries: 3, wait: 0 };
  it('passes once the Worker reports a fresh upload', async () => {
    answer({ lastCheck: new Date().toISOString(), result: 'published', failures: 0 });
    await expect(firstCheck('https://x', 0, options)).resolves.toBe('published');
  });
  it('reports the Worker’s own error', async () => {
    answer({ lastCheck: new Date().toISOString(), result: 'failed', error: 'Google access was revoked.', failures: 3 });
    await expect(firstCheck('https://x', 0, options)).rejects.toThrow('Google access was revoked.');
  });
  it('ignores a status left over from before the deployment', async () => {
    answer({ lastCheck: '2000-01-01T00:00:00Z', result: 'published', failures: 0 });
    await expect(firstCheck('https://x', Date.now(), options)).rejects.toThrow('in time');
  });
});
