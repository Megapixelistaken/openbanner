/**
 * Does the whole updater setup in the creator's GitHub account, from their browser:
 * copy the code, add the banner and keys, test, switch on. The token is only ever sent
 * to api.github.com and is not stored.
 */
import { seal } from './sealed-box';

export interface SetupInput {
  token: string;
  mode: 'github' | 'cloudflare';
  /** banner.json, with its images embedded. */
  banner: string;
  google: { clientId: string; clientSecret: string; refreshToken: string };
  cloudflare?: { token: string; accountId: string };
  /** "owner/name" of the code to copy. */
  source: string;
}

export interface SetupResult {
  /** "owner/name" the updater now runs from. */
  repo: string;
  /** What the last run reported, such as the Worker's address. */
  note?: string;
}

export const STEPS = {
  github: ['Link your GitHub account', 'Make your copy of OpenBanner', 'Add your banner', 'Add your keys', 'Test: render your banner', 'Publish to YouTube and switch on'],
  cloudflare: ['Link your GitHub account', 'Make your copy of OpenBanner', 'Add your banner', 'Add your keys', 'Test, deploy your Worker and check it'],
} as const;

class GitHubError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function client(token: string) {
  return async function api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const res = await fetch(`https://api.github.com${path}`, {
      method,
      cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (res.ok) return (res.status === 204 ? undefined : await res.json().catch(() => undefined)) as T;
    if (res.status === 401) throw new GitHubError('GitHub did not accept that token. Make a new one and paste all of it.', 401);
    const message = ((await res.json().catch(() => null)) as any)?.message;
    if (res.status === 403) throw new GitHubError(`GitHub refused: ${message ?? 'forbidden'}. The token needs the “repo” and “workflow” boxes ticked.`, 403);
    throw new GitHubError(`GitHub answered ${res.status}${message ? `: ${message}` : ''}.`, res.status);
  };
}

type Api = ReturnType<typeof client>;

const base64 = (bytes: Uint8Array) => {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(text);
};

/** Starts a workflow and waits for that run to finish. Returns its notice, or throws its error. */
async function run(api: Api, repo: string, file: string, pause: number, inputs?: Record<string, string>) {
  const runs = () => api<{ workflow_runs: any[] }>(`/repos/${repo}/actions/workflows/${file}/runs?event=workflow_dispatch&per_page=1`);
  const before = (await runs()).workflow_runs[0]?.id;
  await api(`/repos/${repo}/actions/workflows/${file}/dispatches`, 'POST', { ref: 'main', inputs });
  for (let i = 0; i < 180; i++) {
    await sleep(pause);
    const latest = (await runs()).workflow_runs[0];
    if (!latest || latest.id === before || latest.status !== 'completed') continue;
    const { jobs } = await api<{ jobs: any[] }>(`/repos/${repo}/actions/runs/${latest.id}/jobs`);
    const notes = jobs[0] ? await api<any[]>(`/repos/${repo}/check-runs/${jobs[0].id}/annotations`).catch(() => []) : [];
    if (latest.conclusion === 'success') return notes.find((n) => n.annotation_level === 'notice')?.message as string | undefined;
    const why = notes.find((n) => n.annotation_level === 'failure' && !n.message.startsWith('Process completed'))?.message;
    throw new Error(`${why ?? 'The run failed.'} Details: ${latest.html_url}`);
  }
  throw new Error(`GitHub has not finished yet. Check https://github.com/${repo}/actions`);
}

export async function setUp(input: SetupInput, report: (step: number) => void, pause = 5000): Promise<SetupResult> {
  const api = client(input.token);
  const github = input.mode === 'github';
  const workflow = github ? 'auto-banner.yml' : 'deploy-updater.yml';

  report(0);
  const { login } = await api<{ login: string }>('/user');

  report(1);
  let repo = input.source;
  // GitHub cannot fork your own repository; the owner uses it directly.
  if (login.toLowerCase() !== input.source.split('/')[0]!.toLowerCase()) {
    try {
      repo = (await api<{ full_name: string }>(`/repos/${input.source}/forks`, 'POST', { default_branch_only: true })).full_name;
    } catch (e) {
      if ((e as GitHubError).status === 404) throw new Error('GitHub cannot see the OpenBanner code to copy it. Its repository has to be public.');
      throw e;
    }
  }
  for (let i = 0; ; i++) {
    const ready = await api(`/repos/${repo}/git/ref/heads/main`).then(() => true, (e) => (i < 30 && (e.status === 404 || e.status === 409) ? false : Promise.reject(e)));
    if (ready) break;
    await sleep(pause);
  }
  // An older copy gets the latest code; a conflict or an own repository is left as it is.
  if (repo !== input.source) await api(`/repos/${repo}/merge-upstream`, 'POST', { branch: 'main' }).catch(() => {});
  await api(`/repos/${repo}/actions/permissions`, 'PUT', { enabled: true, allowed_actions: 'all' }).catch(() => {});
  for (let i = 0; ; i++) {
    const { workflows } = await api<{ workflows: { path: string }[] }>(`/repos/${repo}/actions/workflows`);
    if (workflows.some((w) => w.path.endsWith(`/${workflow}`))) break;
    if (i >= 12) throw new Error(`Open https://github.com/${repo}/actions, press “I understand my workflows, go ahead and enable them”, then try again.`);
    await sleep(pause);
  }

  report(2);
  const path = `/repos/${repo}/contents/updater/banner.json`;
  const { sha } = await api<{ sha: string }>(path);
  await api(path, 'PUT', { message: 'Add my banner', content: base64(new TextEncoder().encode(input.banner)), sha });

  report(3);
  const key = await api<{ key: string; key_id: string }>(`/repos/${repo}/actions/secrets/public-key`);
  const recipient = Uint8Array.from(atob(key.key), (c) => c.charCodeAt(0));
  const secrets: [string, string | undefined][] = [
    ['GOOGLE_CLIENT_ID', input.google.clientId],
    ['GOOGLE_CLIENT_SECRET', input.google.clientSecret],
    ['GOOGLE_REFRESH_TOKEN', input.google.refreshToken],
    ['UPDATER_CLOUDFLARE_API_TOKEN', github ? undefined : input.cloudflare?.token],
    ['UPDATER_CLOUDFLARE_ACCOUNT_ID', github ? undefined : input.cloudflare?.accountId],
  ];
  for (const [name, value] of secrets) {
    if (!value) continue;
    const encrypted_value = base64(seal(new TextEncoder().encode(value), recipient));
    await api(`/repos/${repo}/actions/secrets/${name}`, 'PUT', { encrypted_value, key_id: key.key_id });
  }
  // In Cloudflare mode GitHub's own schedule must stay off, or both would upload.
  const variable = { name: 'OPENBANNER_AUTO', value: String(github) };
  await api(`/repos/${repo}/actions/variables`, 'POST', variable).catch((e) =>
    e.status === 409 ? api(`/repos/${repo}/actions/variables/${variable.name}`, 'PATCH', variable) : Promise.reject(e),
  );
  await api(`/repos/${repo}/actions/workflows/${workflow}/enable`, 'PUT');

  report(4);
  if (!github) return { repo, note: await run(api, repo, workflow, pause) };
  await run(api, repo, workflow, pause, { dry_run: 'true' });
  report(5);
  await run(api, repo, workflow, pause, { dry_run: 'false' });
  return { repo };
}
