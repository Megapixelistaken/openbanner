/** One button instead of the manual steps: link GitHub (and Cloudflare), and it is set up. */
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { errorMessage } from '../lib/api';
import { setUp, STEPS, type SetupInput, type SetupResult } from '../lib/github-setup';
import { REPO_URL } from '../lib/links';
import { useCelebrate } from './Celebrate';

const TOKEN_PAGE = 'https://github.com/settings/tokens/new?scopes=repo,workflow&description=OpenBanner%20setup';

const A = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

export function AutoSetup({ mode, google, banner }: { mode: SetupInput['mode']; google: SetupInput['google']; banner: () => Promise<string> }) {
  const [token, setToken] = useState('');
  const [cloudflare, setCloudflare] = useState({ token: '', accountId: '' });
  const [step, setStep] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<SetupResult | null>(null);
  const celebrate = useCelebrate();
  const ready = token.trim() && (mode === 'github' || cloudflare.token.trim());

  async function start() {
    setBusy(true);
    setError('');
    setDone(null);
    setStep(0);
    try {
      const result = await setUp(
        {
          mode,
          token: token.trim(),
          banner: await banner(),
          google,
          cloudflare: { token: cloudflare.token.trim(), accountId: cloudflare.accountId.trim() },
          source: new URL(REPO_URL).pathname.slice(1),
        },
        setStep,
      );
      setDone(result);
      setToken('');
      setCloudflare({ token: '', accountId: '' });
      celebrate('Your auto updater is running!');
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }

  return (
    <div className="auto-setup">
      <ol>
        <li>
          Link GitHub: <A href={TOKEN_PAGE}>open this ready-filled token page</A>, press <strong>Generate token</strong> at the bottom, copy it and paste it here. No account yet? <A href="https://github.com/signup">Create one</A>.
          <label className="field">
            GitHub token
            <input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} />
          </label>
        </li>
        {mode === 'cloudflare' && (
          <li>
            Link Cloudflare: <A href="https://dash.cloudflare.com/profile/api-tokens">open API Tokens</A>, press <strong>Create Token</strong>, pick the <strong>Edit Cloudflare Workers</strong> template, choose your account, create it and paste it here.
            No account yet? <A href="https://dash.cloudflare.com/sign-up">Create one</A>, then open <A href="https://dash.cloudflare.com/?to=/:account/workers-and-pages">Workers &amp; Pages</A> once.
            <label className="field">
              Cloudflare API token
              <input type="password" autoComplete="off" value={cloudflare.token} onChange={(e) => setCloudflare({ ...cloudflare, token: e.target.value })} />
            </label>
            <label className="field">
              Account ID (only if you have more than one Cloudflare account)
              <input autoComplete="off" value={cloudflare.accountId} onChange={(e) => setCloudflare({ ...cloudflare, accountId: e.target.value })} />
            </label>
          </li>
        )}
      </ol>
      <p className="hint">
        Both keys go straight from your browser to GitHub, which stores them encrypted in your copy. OpenBanner’s server never sees them. You can delete the GitHub token afterwards.
      </p>
      <button className="btn primary lg" disabled={!ready || busy} onClick={() => void start()}>
        {busy ? 'Setting up…' : 'Set it up and publish my banner'}
      </button>
      <p className="hint">This replaces your channel’s current banner once the test passes. It takes a few minutes; keep this tab open.</p>
      {step >= 0 && (
        <ul className="progress-list" role="status">
          {STEPS[mode].map((label, i) => {
            const state = done || i < step ? 'done' : i === step ? (error ? 'failed' : 'now') : 'later';
            return (
              <li key={label} className={state}>
                {state === 'done' ? <Check size={16} /> : state === 'failed' ? <X size={16} /> : <span className="dot" />}
                {label}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p className="error-text" role="alert">{error}</p>}
      {done && (
        <p className="ok-text">
          It’s running from <A href={`https://github.com/${done.repo}/actions`}>{done.repo}</A>. {done.note} You can stop reading here.
        </p>
      )}
    </div>
  );
}
