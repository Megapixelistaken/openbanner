/**
 * Deploys the Cloudflare updater with its keys, then waits for its first successful check.
 * Run by .github/workflows/deploy-updater.yml.
 */
import { spawnSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Logs of a public repository are public, and GitHub masks the secrets in them. */
const fail = (message) => {
  console.log(`::error::${message}`);
  process.exit(1);
};

const NO_SUBDOMAIN =
  'Your Cloudflare account has no workers.dev address yet. Open https://dash.cloudflare.com/?to=/:account/workers/onboarding , pick a name, then press the setup button again.';

export async function firstCheck(url, since, { tries = 60, wait = 5000 } = {}) {
  let last;
  for (let i = 0; i < tries; i++) {
    const status = await fetch(url, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null), () => null);
    if (status?.lastCheck && Date.parse(status.lastCheck) >= since) {
      if (status.result === 'published' || status.result === 'unchanged') return status.result;
      last = status;
      if (status.failures >= 2) break;
    }
    await new Promise((resolve) => setTimeout(resolve, wait));
  }
  throw new Error(last?.error ?? (last ? `The first check ended with "${last.result}".` : 'The Worker did not report a check in time.'));
}

async function main() {
  const names = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REFRESH_TOKEN'];
  for (const name of ['CLOUDFLARE_API_TOKEN', ...names]) if (!process.env[name]) fail(`The secret ${name} is not set.`);
  if (!process.env.CLOUDFLARE_ACCOUNT_ID) delete process.env.CLOUDFLARE_ACCOUNT_ID;

  const secrets = join(tmpdir(), 'openbanner-secrets.json');
  writeFileSync(secrets, JSON.stringify(Object.fromEntries(names.map((n) => [n, process.env[n]]))), { mode: 0o600 });
  const since = Date.now();
  const deploy = spawnSync(
    'npx',
    ['wrangler', 'deploy', '-c', 'updater/wrangler.jsonc', '--secrets-file', secrets, '--var', `YOUTUBE_DERIVED_METRICS_APPROVED:${process.env.YOUTUBE_DERIVED_METRICS_APPROVED ?? 'true'}`],
    { encoding: 'utf8' },
  );
  rmSync(secrets, { force: true });
  const output = `${deploy.stdout ?? ''}${deploy.stderr ?? ''}`;
  console.log(output);
  if (deploy.status !== 0) {
    if (output.includes('register a workers.dev subdomain')) fail(NO_SUBDOMAIN);
    const why = output.split('\n').find((line) => line.includes('ERROR'))?.replace(/\u001b\[[0-9;]*m/g, '').trim();
    fail(`Cloudflare did not accept the deployment. ${why ?? 'Check the API token.'}`);
  }
  const url = /https:\/\/[a-z0-9.-]+\.workers\.dev/.exec(output)?.[0];
  if (!url) fail(NO_SUBDOMAIN);

  const result = await firstCheck(url, since).catch((error) => fail(`Deployed to ${url}, but it is not working yet. ${error.message}`));
  console.log(`::notice::Running at ${url} (first check: ${result})`);
}

if (process.argv[1]?.endsWith('deploy.mjs')) await main();
