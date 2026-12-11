/** Step-by-step setup for the self-hosted auto updater. Keys stay in the browser: they are never sent to this server or saved. */
import { ArrowLeft, ArrowRight, Check, Cloud, Copy, Download, GitFork } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { usesDerivedMetrics } from '../../shared/progress';
import { withoutDerived } from '../../shared/strip';
import { TEMPLATES } from '../../shared/templates';
import type { Design } from '../../shared/types';
import { AutoSetup } from '../components/AutoSetup';
import { useCelebrate } from '../components/Celebrate';
import { ConnectChannel, type Keys } from '../components/ConnectChannel';
import { DesignPreview, Field, NumberField, useToast } from '../components/ui';
import { errorMessage } from '../lib/api';
import { blobToDataUrl, download } from '../lib/export';
import { redirectUri } from '../lib/google-connect';
import { REPO_URL } from '../lib/links';
import { useSession } from '../lib/session';
import { listAllDesigns, type Listed } from './Designs';

type Mode = 'github' | 'cloudflare';
type System = 'windows' | 'linux';
interface Progress {
  mode?: Mode;
  os: System;
  step: number;
  banner: string;
  keepProgress: boolean;
  target?: number;
  title?: string;
  user: string;
}
const KEY = 'openbanner-setup';
const START: Progress = { os: /Windows/.test(navigator.userAgent) ? 'windows' : 'linux', step: 0, banner: 'template:purple-gradient', keepProgress: true, user: '' };

function load(): Progress {
  try {
    return { ...START, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return START;
  }
}

function Value({ children }: { children: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-value">
      <pre>{children}</pre>
      <button
        className="btn"
        aria-label={`Copy ${children}`}
        onClick={() =>
          navigator.clipboard.writeText(children).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            },
            () => toast('Copying is blocked. Select the text instead.', 'error'),
          )
        }
      >
        {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  );
}

/** A key the creator pastes elsewhere. It is copied without ever being shown. */
function Secret({ name, value }: { name: string; value: string }) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-value">
      <pre>••••••••••••</pre>
      <button
        className="btn"
        onClick={() =>
          navigator.clipboard.writeText(value).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            },
            () => toast('Copying is blocked by your browser.', 'error'),
          )
        }
      >
        {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? 'Copied' : `Copy ${name}`}
      </button>
    </div>
  );
}

function SystemChoice({ value, onChange }: { value: System; onChange: (os: System) => void }) {
  return (
    <fieldset className="choice">
      <legend>Which computer are you using?</legend>
      {(['windows', 'linux'] as const).map((os) => (
        <label className="check" key={os}>
          <input type="radio" name="system" checked={value === os} onChange={() => onChange(os)} />
          {os === 'windows' ? 'Windows' : 'Linux (or Mac)'}
        </label>
      ))}
    </fieldset>
  );
}

const A = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noreferrer">
    {children}
  </a>
);

/** Images saved to an account are links; the updater needs the bytes inside the file. */
async function embedImages(design: Design): Promise<Design> {
  const embed = async (src: string) => {
    if (src.startsWith('data:')) return src;
    const res = await fetch(src);
    if (!res.ok) throw new Error('An image in this banner could not be loaded.');
    return blobToDataUrl(await res.blob());
  };
  const elements = [];
  for (const el of design.elements) elements.push(el.type === 'image' ? { ...el, src: await embed(el.src) } : el);
  const image = design.background.image ? await embed(design.background.image) : undefined;
  return { ...design, elements, background: { ...design.background, image } };
}

export function Setup() {
  const [p, setP] = useState(load);
  const set = (change: Partial<Progress>) => setP((old) => ({ ...old, ...change }));
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(p));
    } catch {
      // Private browsing: progress just is not remembered.
    }
  }, [p]);

  // Held in memory only: never saved, never sent to this site.
  const [keys, setKeys] = useState<Keys>({});
  const { signedIn } = useSession();
  const celebrate = useCelebrate();
  const toast = useToast();
  const [mine, setMine] = useState<Listed[]>([]);
  useEffect(() => {
    listAllDesigns(signedIn).then(
      (all) => setMine(all.filter((d) => d.design.kind === 'banner')),
      () => {},
    );
  }, [signedIn]);

  const source = useMemo(() => {
    const [kind, id] = p.banner.split(/:(.*)/s);
    const found = kind === 'mine' ? mine.find((d) => d.id === id)?.design : TEMPLATES.find((t) => t.id === id)?.design;
    return found ?? TEMPLATES[1]!.design;
  }, [p.banner, mine]);
  const goal = { ...source.goal, target: p.target ?? source.goal.target, title: p.title ?? source.goal.title };
  const derived = usesDerivedMetrics(source.elements);
  const design: Design = { ...(derived && !p.keepProgress ? withoutDerived(source) : source), goal };
  const github = p.mode === 'github';
  const windows = p.os === 'windows';
  const folder = `${REPO_URL.split('/').pop()}-main`;
  const user = p.user.trim().replace(/[^A-Za-z0-9-]/g, '') || 'YOUR-USERNAME';
  const fork = `https://github.com/${user}/${REPO_URL.split('/').pop()}`;

  async function file() {
    return JSON.stringify(await embedImages(design));
  }
  const save = () => file().then((json) => download(new Blob([json], { type: 'application/json' }), 'banner.json'), (e) => toast(errorMessage(e), 'error'));
  const copy = () =>
    file()
      .then((json) => navigator.clipboard.writeText(json))
      .then(() => toast('banner.json copied.'), (e) => toast(errorMessage(e), 'error'));

  const secrets = keys.client && keys.connection
    ? [
        ['GOOGLE_CLIENT_ID', 'Client ID', keys.client.clientId],
        ['GOOGLE_CLIENT_SECRET', 'Client secret', keys.client.clientSecret],
        ['GOOGLE_REFRESH_TOKEN', 'channel key', keys.connection.refreshToken],
      ]
    : null;
  const reconnect = (
    <p className="banner-note">
      Your keys aren’t here. They are forgotten when the page reloads, so <button className="link" onClick={() => set({ step: 3 })}>connect your channel again</button>.
    </p>
  );

  const steps: Array<{ title: string; body: ReactNode }> = [
    {
      title: 'Choose a mode',
      body: (
        <>
          <p>Both are free and run on your own accounts, with your own YouTube quota. You can switch later.</p>
          <div className="modes">
            <button className={github ? 'mode active' : 'mode'} aria-pressed={github} onClick={() => set({ mode: 'github', step: 1 })}>
              <GitFork size={22} />
              <strong>GitHub</strong>
              <span className="badge">Easier</span>
              <span>Checks every 15 minutes. Link your GitHub account and press one button. Nothing to install.</span>
            </button>
            <button className={p.mode === 'cloudflare' ? 'mode active' : 'mode'} aria-pressed={p.mode === 'cloudflare'} onClick={() => set({ mode: 'cloudflare', step: 1 })}>
              <Cloud size={22} />
              <strong>Cloudflare Workers</strong>
              <span className="badge">More steps</span>
              <span>Checks every 15 seconds. Link your GitHub and Cloudflare accounts and press one button.</span>
            </button>
          </div>
          <p className="hint">
            A check only uploads when the banner would look different. YouTube rounds subscriber counts to three significant figures, so 12,345 stays “12,300” until it reaches 12,400.
          </p>
        </>
      ),
    },
    {
      title: 'Pick your banner',
      body: (
        <>
          <Field label="Banner">
            {(id) => (
              <select id={id} value={p.banner} onChange={(e) => set({ banner: e.target.value, target: undefined, title: undefined })}>
                {mine.length > 0 && (
                  <optgroup label="Your saved banners">
                    {mine.map((d) => <option key={d.id} value={`mine:${d.id}`}>{d.name}</option>)}
                  </optgroup>
                )}
                <optgroup label="Templates">
                  {TEMPLATES.map((t) => <option key={t.id} value={`template:${t.id}`}>{t.name}</option>)}
                </optgroup>
              </select>
            )}
          </Field>
          <p className="hint">To change the look, <Link to="/editor/banner">design it in the banner studio</Link> or <Link to="/editor/banner?own">add a counter to your own banner</Link>, press Save, and come back. This page remembers where you were.</p>
          <div className="row">
            <Field label="Goal title">{(id) => <input id={id} maxLength={120} value={goal.title} onChange={(e) => set({ title: e.target.value })} />}</Field>
            <NumberField label="Subscriber goal" value={goal.target} min={1} max={1e10} onChange={(v) => set({ target: Math.floor(v) })} />
          </div>
          {derived && (
            <fieldset className="choice">
              <legend>This banner has a progress bar or percentage</legend>
              <label className="check">
                <input type="radio" checked={p.keepProgress} onChange={() => set({ keepProgress: true })} />
                Keep them
              </label>
              <label className="check">
                <input type="radio" checked={!p.keepProgress} onChange={() => set({ keepProgress: false })} />
                Leave them out and show only the count and goal
              </label>
              <p className="banner-note">
                YouTube’s <A href="https://developers.google.com/youtube/terms/derived-metrics-policy">derived metrics policy</A> requires its approval to show a progress bar or percentage worked out from its numbers. Without that approval, keeping them is against the policy and YouTube can restrict your project’s access.
              </p>
            </fieldset>
          )}
          <DesignPreview design={design} label="How your banner will look" />
          <p className="hint">The count shown is an example. The updater fills in your real one.</p>
        </>
      ),
    },
    {
      title: 'Create a Google project',
      body: (
        <ol>
          <li>Open <A href="https://console.cloud.google.com/projectcreate">New project</A>, name it anything and press Create. Make sure it is selected at the top of the page.</li>
          <li>Open <A href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">YouTube Data API v3</A> and press <strong>Enable</strong>.</li>
          <li>Open <A href="https://console.cloud.google.com/auth/overview">Google Auth Platform</A> and press <strong>Get started</strong>. Give an app name and your email, and choose <strong>External</strong> as the audience.</li>
          <li>
            Open <A href="https://console.cloud.google.com/auth/audience">Audience</A> and press <strong>Publish app</strong>.
            <p className="banner-note">Don’t skip this. While the app is in “Testing”, Google expires your connection after 7 days and the updater stops.</p>
          </li>
        </ol>
      ),
    },
    {
      title: 'Connect your channel',
      body: (
        <>
          <ol>
            <li>Open <A href="https://console.cloud.google.com/auth/clients">Clients</A> → <strong>Create client</strong> → type <strong>Web application</strong>.</li>
            <li>Under <strong>Authorized redirect URIs</strong>, add exactly:<Value>{redirectUri()}</Value></li>
            <li>Press <strong>Create</strong>, then <strong>Download JSON</strong> in the box that appears.</li>
            <li>
              Upload that file here and sign in. Choose the account that owns your channel. On “Google hasn’t verified this app”, press <strong>Advanced</strong>, then continue: it is your own app.
              <ConnectChannel keys={keys} onChange={setKeys} />
            </li>
          </ol>
          <p className="hint">Your key file is read by this page in your browser and talks only to Google. It is never uploaded to OpenBanner or saved.</p>
        </>
      ),
    },
    {
      title: github ? 'Set it up on GitHub' : 'Set up your Worker',
      body: (
        <>
          {keys.client && keys.connection ? (
            <AutoSetup mode={github ? 'github' : 'cloudflare'} google={{ ...keys.client, refreshToken: keys.connection.refreshToken }} banner={file} />
          ) : (
            reconnect
          )}
          <details className="by-hand">
            <summary>Do it by hand instead</summary>
            {github ? (
            <ol>
              <li>
                Sign in to GitHub and <A href={`${REPO_URL}/fork`}>fork OpenBanner</A>. Then type your username so the links below go to your copy:
                <Field label="GitHub username">{(id) => <input id={id} value={p.user} autoComplete="off" onChange={(e) => set({ user: e.target.value })} />}</Field>
              </li>
              <li>
                Copy your banner, open <A href={`${fork}/edit/main/updater/banner.json`}>updater/banner.json</A>, replace everything in it, and press <strong>Commit changes</strong>.
                <div className="button-row">
                  <button className="btn" onClick={() => void copy()}><Copy size={15} /> Copy banner.json</button>
                  <button className="btn" onClick={() => void save()}><Download size={15} /> Download instead</button>
                </div>
              </li>
              <li>
                Open <A href={`${fork}/settings/secrets/actions/new`}>New repository secret</A> and add these three, one at a time. Copy the name, then its value.
                {secrets
                  ? secrets.map(([name, label, value]) => (
                      <Fragment key={name}>
                        <Value>{name!}</Value>
                        <Secret name={label!} value={value!} />
                      </Fragment>
                    ))
                  : reconnect}
              </li>
            </ol>
            ) : (
              <>
              <SystemChoice value={p.os} onChange={(os) => set({ os })} />
              {windows ? (
                <ol>
                  <li>Create a free <A href="https://dash.cloudflare.com/sign-up">Cloudflare account</A>.</li>
                  <li>Open <A href="https://nodejs.org/en/download">the Node.js download page</A>, get the <strong>Windows Installer (.msi)</strong> for the LTS version, open it and press Next until it finishes.</li>
                  <li>
                    <a href={`${REPO_URL}/archive/refs/heads/main.zip`}>Download the source code (ZIP)</a>. In your Downloads folder, right-click it, choose <strong>Extract All…</strong> and press <strong>Extract</strong>.
                  </li>
                  <li>
                    Download your banner, then drag it into the <code>updater</code> folder inside <code>{folder}</code> and choose <strong>Replace the file</strong>. It must be named exactly <code>banner.json</code>.
                    <div className="button-row"><button className="btn primary" onClick={() => void save()}><Download size={15} /> Download banner.json</button></div>
                  </li>
                  <li>
                    Open the <code>{folder}</code> folder and double-click <code>deploy-windows</code>. If Windows asks whether to run it, choose <strong>Run</strong> (or <strong>More info</strong> → <strong>Run anyway</strong>).
                    A black window installs everything and opens your browser: press <strong>Allow</strong> there. Wait for <strong>Done</strong>, and keep the address ending in workers.dev.
                  </li>
                  <li>
                    Open <A href="https://dash.cloudflare.com/?to=/:account/workers-and-pages">Workers &amp; Pages</A> → <strong>openbanner-updater</strong> → <strong>Settings</strong> → <strong>Variables and Secrets</strong> → <strong>Add</strong>.
                    Choose type <strong>Secret</strong>, copy each name and value below into it, then press <strong>Deploy</strong>.
                    {secrets
                      ? secrets.map(([name, label, value]) => (
                          <Fragment key={name}>
                            <Value>{name!}</Value>
                            <Secret name={label!} value={value!} />
                          </Fragment>
                        ))
                      : reconnect}
                  </li>
                </ol>
              ) : (
                <ol>
                  <li>Create a free <A href="https://dash.cloudflare.com/sign-up">Cloudflare account</A>.</li>
                  <li>
                    Open a terminal and install Git and Node.js with the line for your distribution.
                    <span className="hint">Arch, Omarchy, Manjaro</span>
                    <Value>sudo pacman -S --needed git nodejs npm</Value>
                    <span className="hint">Fedora</span>
                    <Value>sudo dnf install git nodejs npm</Value>
                    <span className="hint">Ubuntu, Debian, Mint and others: their own Node.js is often too old. Install Git as below, then Node.js using the commands on <A href="https://nodejs.org/en/download">nodejs.org</A>.</span>
                    <Value>sudo apt install git</Value>
                    Check the version. It needs to be 22.19 or newer:
                    <Value>node -v</Value>
                  </li>
                  <li>
                    Download the code:
                    <Value>{`git clone ${REPO_URL}.git`}</Value>
                    <Value>{`cd ${REPO_URL.split('/').pop()}`}</Value>
                    <Value>npm ci</Value>
                  </li>
                  <li>
                    Download your banner, then copy it over the one in the code. Change the first path if your downloads go elsewhere.
                    <div className="button-row"><button className="btn primary" onClick={() => void save()}><Download size={15} /> Download banner.json</button></div>
                    <Value>cp ~/Downloads/banner.json updater/banner.json</Value>
                  </li>
                  <li>
                    Sign in to Cloudflare and deploy:
                    <Value>npx wrangler login</Value>
                    <Value>npm run updater:deploy</Value>
                    <span className="hint">The last lines show your Worker’s address, ending in workers.dev. Keep it.</span>
                  </li>
                  <li>
                    Add your three keys. Run each command, then copy its value and paste it at the prompt.
                {secrets
                  ? secrets.map(([name, label, value]) => (
                      <Fragment key={name}>
                        <Value>{`npx wrangler secret put ${name} -c updater/wrangler.jsonc`}</Value>
                        <Secret name={label!} value={value!} />
                      </Fragment>
                    ))
                  : reconnect}
                  </li>
                </ol>
              )}
              </>
            )}
          </details>
        </>
      ),
    },
    github
      ? {
          title: 'Turn it on',
          body: (
            <>
              <ol>
                <li>Open your <A href={`${fork}/actions`}>Actions tab</A> and press the button to enable workflows.</li>
                <li>Open <A href={`${fork}/actions/workflows/auto-banner.yml`}>Auto banner</A>. If it says the workflow is disabled, enable it.</li>
                <li>Press <strong>Run workflow</strong> with <strong>Only render a preview</strong> ticked. When it finishes, download <code>banner-preview</code> and look at it.</li>
                <li>Press <strong>Run workflow</strong> again with the box unticked. The log should say <em>YouTube confirmed the new banner</em>.</li>
              </ol>
              <p>That’s it. It now runs about every 15 minutes. If the button on the step before did the setup, there is nothing to do here.</p>
              <ul className="hint">
                <li>GitHub often starts scheduled runs late, sometimes by many minutes.</li>
                <li>GitHub switches schedules off after 60 days without activity in your copy. Press “Enable” on the Actions tab to resume.</li>
                <li>To stop, disable the Auto banner workflow on the Actions tab.</li>
              </ul>
            </>
          ),
        }
      : {
          title: 'Check it’s running',
          body: (
            <>
              <ol>
                <li>Wait a minute or two (a new schedule can take up to 15 minutes to start), then open your Worker’s address in the browser.</li>
                <li>You should see <code>"result": "published"</code> or <code>"unchanged"</code>, and a <code>lastCheck</code> time that moves every 15 seconds.</li>
                <li>
                  If it shows <code>"failed"</code>, the <code>error</code> line says what to fix.
                  {windows ? (
                    <> For live logs, open <strong>openbanner-updater</strong> in the Cloudflare dashboard and choose <strong>Logs</strong>.</>
                  ) : (
                    <> For live logs:<Value>npx wrangler tail openbanner-updater</Value></>
                  )}
                </li>
              </ol>
              <ul className="hint">
                <li>YouTube’s free quota allows about 40 uploads a day at this speed; close to the limit it slows to once a minute.</li>
                <li>Cloudflare’s free plan includes 10 browser-minutes a day for rendering.</li>
                <li>To stop, delete the Worker in the Cloudflare dashboard.</li>
              </ul>
            </>
          ),
        },
  ];

  const step = p.mode ? Math.min(Math.max(p.step, 0), steps.length - 1) : 0;
  const goTo = (n: number) => {
    set({ step: n });
    window.scrollTo(0, 0);
  };

  return (
    <section className="content wizard">
      <h1>Set up your auto-updating banner</h1>
      <ol className="progress" aria-label="Setup steps">
        {steps.map((s, i) => (
          <li key={s.title}>
            <button aria-label={`Step ${i + 1}: ${s.title}`} className={i === step ? 'active' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined} disabled={!p.mode && i > 0} onClick={() => goTo(i)}>
              <b>{i + 1}</b>
              <span>{s.title}</span>
            </button>
          </li>
        ))}
      </ol>
      <div className="step">
        <h2>{steps[step]!.title}</h2>
        {steps[step]!.body}
        <div className="step-nav">
          {step > 0 && <button className="btn" onClick={() => goTo(step - 1)}><ArrowLeft size={16} /> Back</button>}
          {p.mode && step < steps.length - 1 && <button className="btn primary" onClick={() => goTo(step + 1)}>Next <ArrowRight size={16} /></button>}
          {step === steps.length - 1 && <Link className="btn primary" to="/dashboard" onClick={() => celebrate('Your auto updater is set up!')}>Finish</Link>}
        </div>
      </div>
    </section>
  );
}
