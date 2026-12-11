import { BASE } from '../lib/base';
import { LogIn, RefreshCw } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { formatNumber, usesDerivedMetrics } from '../../shared/progress';
import { Empty, Field, Skeletons, useToast } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import type { Automation, Channel, UpdateEntry } from '../lib/models';
import { useSession } from '../lib/session';
import { cloudStore, localStore } from '../lib/storage';
import { useLoad, when } from './data';

/** Pages that act on private server data need Google sign-in. */
function NeedsAccount({ title, children }: { title: string; children: ReactNode }) {
  const { loading, config, signedIn } = useSession();
  return (
    <>
      <div className="page-head"><h1>{title}</h1></div>
      {loading ? (
        <Skeletons count={2} />
      ) : signedIn ? (
        children
      ) : config.auth ? (
        <Empty title="Sign in to continue" action={<a className="btn primary" href={`${BASE}/api/auth/google`}><LogIn size={16} /> Sign in with Google</a>}>
          Channels and automatic updates belong to your account.
        </Empty>
      ) : (
        <Empty title="Not configured on this server" action={<Link className="btn" to="/docs#youtube">Setup instructions</Link>}>
          This copy of OpenBanner runs in guest mode, without Google credentials. Designing, downloading and overlays all work.
        </Empty>
      )}
    </>
  );
}

const connect = (publish: boolean) =>
  api<{ url: string }>('/api/channels/connect', { method: 'POST', body: { publish } }).then(({ url }) => location.assign(url));

function ChannelList() {
  const { data, error, loading, reload } = useLoad(() => api<{ channels: Channel[] }>('/api/channels'), []);
  const toast = useToast();
  const { config } = useSession();
  const run = (task: Promise<unknown>) => task.then(reload, (e) => toast(errorMessage(e), 'error'));

  if (loading) return <Skeletons count={1} />;
  return (
    <>
      {error && <p className="banner-note error">{error}</p>}
      <div className="list">
        {data?.channels.map((c) => (
          <div key={c.id} className="list-row">
            {c.thumbnail && <img className="avatar" src={c.thumbnail} alt="" referrerPolicy="no-referrer" />}
            <div>
              <strong>{c.title}</strong>
              <p>
                {c.subscriberCount === null ? 'Subscriber count unavailable' : `${formatNumber(c.subscriberCount, 'full')} subscribers (rounded by YouTube)`}
                {' · '}checked {when(c.statsFetchedAt)}
              </p>
              <p>{c.canPublish ? 'Publishing allowed' : 'Read only'}</p>
            </div>
            <button className="btn" onClick={() => void run(api(`/api/channels/${c.id}/refresh`, { method: 'POST' }))}><RefreshCw size={15} /> Refresh</button>
            {!c.canPublish && <button className="btn" onClick={() => void run(connect(true))}>Allow publishing</button>}
            <button className="btn danger" onClick={() => confirm(`Disconnect ${c.title}? Stored tokens, counts and update history for it are deleted.`) && void run(api(`/api/channels/${c.id}`, { method: 'DELETE' }))}>
              Disconnect
            </button>
          </div>
        ))}
      </div>
      {data?.channels.length === 0 && <Empty title="No channel connected">Connect a channel to see its count and publish banners.</Empty>}
      {config.youtube ? (
        <div className="button-row">
          <button className="btn primary" onClick={() => void run(connect(false))}>Connect (read only)</button>
          <button className="btn" onClick={() => void run(connect(true))}>Connect with publishing</button>
        </div>
      ) : (
        <p className="banner-note">YouTube is not configured on this server yet. <Link to="/docs#youtube">See setup</Link>.</p>
      )}
      <p className="hint">
        OpenBanner uses YouTube API Services. By connecting you agree to the <a href="https://www.youtube.com/t/terms">YouTube Terms of Service</a> and{' '}
        <a href="https://policies.google.com/privacy">Google Privacy Policy</a>. You can also remove access in your{' '}
        <a href="https://myaccount.google.com/permissions">Google account permissions</a>.
      </p>
    </>
  );
}

export const Channels = () => <NeedsAccount title="YouTube channels"><ChannelList /></NeedsAccount>;
export const Integrations = () => <NeedsAccount title="Integrations"><ChannelList /></NeedsAccount>;

function AutoUpdates() {
  const { config } = useSession();
  const toast = useToast();
  const { data, error, loading, reload } = useLoad(async () => {
    const [channels, automations, updates, designs] = await Promise.all([
      api<{ channels: Channel[] }>('/api/channels'),
      api<{ automations: Automation[]; available: boolean }>('/api/automations'),
      api<{ updates: UpdateEntry[] }>('/api/updates'),
      cloudStore.list(),
    ]);
    return { ...channels, ...automations, ...updates, designs: designs.filter((d) => d.design.kind === 'banner') };
  }, []);

  if (loading) return <Skeletons count={2} />;
  if (!data) return <p className="banner-note error">{error}</p>;
  return (
    <>
      {!data.available && <p className="banner-note">Automatic updates need Google credentials, server rendering and APP_URL on this server. <Link to="/docs#automation">See setup</Link>.</p>}
      {!config.derivedMetricsApproved && (
        <p className="banner-note">
          Automatic updates can show your subscriber count and goal, but not a progress bar or percentage: YouTube requires approval for figures calculated from its data.
        </p>
      )}
      {data.channels.length === 0 && <Empty title="Connect a channel first" action={<Link className="btn primary" to="/settings/integrations">Connect YouTube</Link>}>Updates are set per channel.</Empty>}
      {data.channels.map((channel) => (
        <AutomationForm
          key={channel.id}
          channel={channel}
          job={data.automations.find((a) => a.channelId === channel.id)}
          designs={data.designs}
          available={data.available}
          reload={reload}
          toast={toast}
        />
      ))}
      <h2>History (last 30 days)</h2>
      {data.updates.length === 0 ? (
        <p className="hint">No updates yet.</p>
      ) : (
        <table>
          <thead><tr><th>When</th><th>Channel</th><th>Type</th><th>Result</th></tr></thead>
          <tbody>
            {data.updates.map((u) => (
              <tr key={u.id}>
                <td>{when(u.createdAt)}</td>
                <td>{data.channels.find((c) => c.id === u.channelId)?.title}</td>
                <td>{u.source === 'auto' ? 'Automatic' : 'Manual'}</td>
                <td className={u.status === 'success' ? 'ok-text' : 'error-text'}>{u.status === 'success' ? 'Published' : u.message}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}

function AutomationForm({ channel, job, designs, available, reload, toast }: {
  channel: Channel;
  job?: Automation;
  designs: Array<{ id: string; name: string; design: { elements: Array<{ type: string }> } }>;
  available: boolean;
  reload: () => void;
  toast: ReturnType<typeof useToast>;
}) {
  const { config } = useSession();
  const [designId, setDesignId] = useState(job?.designId ?? '');
  const [interval, setIntervalMinutes] = useState(job?.intervalMinutes ?? 360);
  const [enabled, setEnabled] = useState(job?.enabled ?? false);
  const [busy, setBusy] = useState(false);
  useEffect(() => setEnabled(job?.enabled ?? false), [job?.enabled]);
  const design = designs.find((d) => d.id === designId);
  const blocked = !!design && !config.derivedMetricsApproved && usesDerivedMetrics(design.design.elements);

  const act = async (task: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await task();
      toast(done);
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
    setBusy(false);
    reload();
  };

  return (
    <form
      className="panel automation"
      onSubmit={(e) => {
        e.preventDefault();
        void act(() => api('/api/automations', { method: 'PUT', body: { channelId: channel.id, designId, intervalMinutes: interval, enabled } }), 'Saved.');
      }}
    >
      <h2>{channel.title}</h2>
      <div className="row">
        <Field label="Banner design">
          {(id) => (
            <select id={id} required value={designId} onChange={(e) => setDesignId(e.target.value)}>
              <option value="">Choose a saved banner</option>
              {designs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          )}
        </Field>
        <Field label="Check every">
          {(id) => (
            <select id={id} value={interval} onChange={(e) => setIntervalMinutes(Number(e.target.value))}>
              <option value={60}>Hour</option>
              <option value={360}>6 hours</option>
              <option value={720}>12 hours</option>
              <option value={1440}>Day</option>
            </select>
          )}
        </Field>
      </div>
      {blocked && <p className="error-text">This design has a progress bar or percentage, which can’t be updated automatically without YouTube approval.</p>}
      <label className="check">
        <input type="checkbox" checked={enabled} disabled={!available || !channel.canPublish || blocked} onChange={(e) => setEnabled(e.target.checked)} />
        I authorise OpenBanner to replace this channel’s banner automatically when the number changes
      </label>
      {!channel.canPublish && <p className="hint">Allow publishing under <Link to="/settings/integrations">Integrations</Link> first.</p>}
      {job && (
        <p className="hint">
          Status: {job.status} · last checked {when(job.lastAttempt)} · last published {when(job.lastSuccess)}
          {job.enabled && ` · next ${when(job.nextRun)}`}
        </p>
      )}
      {job?.error && <p className="error-text">{job.error}</p>}
      <div className="button-row">
        <button className="btn primary" disabled={busy || !designId}>Save</button>
        {job?.enabled && <button type="button" className="btn" disabled={busy} onClick={() => void act(() => api(`/api/automations/${job.id}/run`, { method: 'POST' }), 'Check finished. See the status.')}>Run now</button>}
      </div>
    </form>
  );
}

export const Updates = () => (
  <>
    <p className="banner-note">
      Most people want the <Link to="/setup">auto updater setup guide</Link>, which runs on your own account. This page controls updates run by this server.
    </p>
    <NeedsAccount title="Hosted automatic updates"><AutoUpdates /></NeedsAccount>
  </>
);

export function Account() {
  const { user, signedIn, config, refresh } = useSession();
  const toast = useToast();
  const navigate = useNavigate();
  const usage = useLoad(() => api<{ usage: null | { designs: number; overlays: number; images: number; limits: Record<string, number> } }>('/api/usage'), [user?.id]);

  async function deleteAccount() {
    if (!confirm('Permanently delete your account, designs, overlays, images and channel connections?')) return;
    try {
      await api('/api/account', { method: 'DELETE' });
      await refresh();
      toast('Your account and its data were deleted.');
      navigate('/');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  async function clearLocal() {
    if (!confirm('Delete every design stored in this browser?')) return;
    try {
      for (const d of await localStore.list()) await localStore.remove(d.id);
      toast('Browser designs deleted.');
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  const u = usage.data?.usage;
  return (
    <>
      <div className="page-head"><h1>Settings</h1></div>
      <div className="settings-grid">
        <section className="panel">
          <h2>Account</h2>
          {signedIn ? (
            <p>{user!.name} · {user!.email}</p>
          ) : user ? (
            <p>Anonymous account for your overlays, tied to this browser by a cookie.{config.auth && ' Sign in with Google to keep them.'}</p>
          ) : (
            <p>Guest mode. Designs are stored only in this browser.</p>
          )}
          {config.auth && !signedIn && <a className="btn" href={`${BASE}/api/auth/google`}>Sign in with Google</a>}
        </section>
        {u && (
          <section className="panel">
            <h2>Usage</h2>
            <p>{u.designs} of {u.limits.designs} designs · {u.overlays} of {u.limits.overlays} overlays · {u.images} of {u.limits.images} images</p>
            <p className="hint">Limits only exist to stop abuse of shared free infrastructure.</p>
          </section>
        )}
        <section className="panel">
          <h2>Your data</h2>
          <div className="button-row">
            <button className="btn" onClick={() => void clearLocal()}>Delete browser designs</button>
            {user && <button className="btn danger" onClick={() => void deleteAccount()}>Delete account</button>}
          </div>
        </section>
      </div>
    </>
  );
}
