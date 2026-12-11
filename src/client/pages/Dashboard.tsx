import { Download } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { formatNumber, percentOf } from '../../shared/progress';
import { OverlayLink } from '../components/OverlayLink';
import { Plates } from '../components/Plates';
import { Empty, Modal, NumberField, Skeletons, useToast } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import type { Channel, GoalRecord, OverlayRecord, UpdateEntry } from '../lib/models';
import { useSession } from '../lib/session';
import { DesignCards, listAllDesigns } from './Designs';
import { useLoad, when } from './data';

export function Dashboard() {
  const { user, signedIn, config, loading } = useSession();
  const designs = useLoad(() => listAllDesigns(signedIn), [signedIn]);
  const cloud = useLoad(
    async () => {
      const [overlays, goals] = await Promise.all([
        api<{ overlays: OverlayRecord[] }>('/api/overlays'),
        api<{ goals: GoalRecord[] }>('/api/goals'),
      ]);
      const [channels, updates] = signedIn
        ? await Promise.all([api<{ channels: Channel[] }>('/api/channels'), api<{ updates: UpdateEntry[] }>('/api/updates')])
        : [{ channels: [] }, { updates: [] }];
      return { ...overlays, ...goals, ...channels, ...updates };
    },
    [signedIn, user?.id],
  );
  const [managing, setManaging] = useState<OverlayRecord | null>(null);

  const channel = cloud.data?.channels[0];
  const lastSuccess = cloud.data?.updates.find((u) => u.status === 'success');
  const banner = designs.data?.find((d) => d.design.kind === 'banner');
  // Without any design of your own, show clearly labelled sample numbers.
  const goal = banner?.design.goal;
  const shown = goal ?? { title: 'Road to 1,000 subscribers', current: 750, target: 1000 };

  return (
    <>
      <div className="page-head">
        <h1>{signedIn ? `Welcome back, ${user!.name.split(' ')[0]}` : 'Welcome to OpenBanner'}</h1>
        <Plates value={shown.current} className="dash-count" />
      </div>

      {/* One next step: a banner comes before automating it. */}
      {!designs.loading && (
        <section className="panel setup-callout">
          <div>
            <h2>{banner ? 'Auto updater' : 'Start with your banner'}</h2>
            <p>{banner ? 'Keep your banner’s subscriber count current, from your own GitHub or Cloudflare account.' : 'Design it first. Then the auto updater can keep its subscriber count current.'}</p>
          </div>
          <Link to={banner ? '/setup' : '/editor/banner'} className="btn primary lg">{banner ? 'Set it up step by step' : 'Make a banner'}</Link>
        </section>
      )}

      <div className="dash-grid">
      <div className="stats">
        <section className="panel">
          <h2>Channel</h2>
          {channel ? (
            <>
              <strong>{channel.title}</strong>
              <p>{channel.subscriberCount === null ? 'Subscriber count unavailable' : `${formatNumber(channel.subscriberCount, 'full')} subscribers (rounded by YouTube)`}</p>
            </>
          ) : (
            <>
              <strong>Not connected</strong>
              <p>{config.youtube ? <Link to="/settings/integrations">Connect your channel</Link> : 'Manual mode: type your numbers in the editor.'}</p>
            </>
          )}
        </section>
        <section className="panel">
          <h2>Active goal {!goal && <span className="badge">Demo data</span>}</h2>
          <strong>{formatNumber(shown.current, 'full')} / {formatNumber(shown.target, 'full')}</strong>
          <div className="meter"><div style={{ width: `${percentOf(shown.current, shown.target)}%` }} /></div>
          <p>{goal ? `${percentOf(shown.current, shown.target)}% · from “${banner!.name}”` : 'Sample numbers until you save a banner.'}</p>
        </section>
        <section className="panel">
          <h2>Last banner update</h2>
          <strong>{lastSuccess ? when(lastSuccess.createdAt) : 'None yet'}</strong>
          <p>{lastSuccess ? (lastSuccess.source === 'auto' ? 'Automatic' : 'Published from the editor') : <><Download size={13} /> Downloads aren’t tracked.</>}</p>
        </section>
      </div>

      <div className="dash-main">
      <h2>Live overlays</h2>
      {cloud.error && <p className="banner-note error">{cloud.error}</p>}
      {cloud.loading || loading ? (
        <Skeletons count={2} />
      ) : cloud.data?.overlays.length ? (
        <div className="list">
          {cloud.data.overlays.map((o) => (
            <OverlayRow key={o.id} overlay={o} goal={cloud.data!.goals.find((g) => g.id === o.goalId)} channel={channel} onManage={() => setManaging(o)} onChange={cloud.reload} />
          ))}
        </div>
      ) : (
        <Empty title="No overlays yet" action={<Link className="btn" to="/editor/overlay">Create an overlay</Link>}>
          Publish one to get a browser-source address for OBS.
        </Empty>
      )}

      <h2>Saved banners and overlays</h2>
      {designs.loading ? (
        <Skeletons />
      ) : designs.data?.length ? (
        <DesignCards designs={designs.data.slice(0, 6)} onChange={designs.reload} />
      ) : (
        <Empty title="No designs yet" action={<Link className="btn" to="/editor/banner">Make a banner</Link>}>
          Create your first banner to get started.
        </Empty>
      )}

      </div>
      </div>

      {managing && (
        <Modal title={managing.name} onClose={() => { setManaging(null); void cloud.reload(); }}>
          <OverlayLink overlay={managing} onChange={(next) => { setManaging(next); void cloud.reload(); }} />
        </Modal>
      )}
    </>
  );
}

/** Update a live overlay's numbers without opening the editor. */
function OverlayRow({ overlay, goal, channel, onManage, onChange }: { overlay: OverlayRecord; goal?: GoalRecord; channel?: Channel; onManage: () => void; onChange: () => void }) {
  const [current, setCurrent] = useState(goal?.current ?? 0);
  const [target, setTarget] = useState(goal?.target ?? 1000);
  const toast = useToast();
  const save = (body: Partial<GoalRecord>) =>
    api(`/api/goals/${overlay.goalId}`, { method: 'PUT', body }).then(() => { toast('Overlay updated.'); onChange(); }, (e) => toast(errorMessage(e), 'error'));
  const auto = goal?.mode === 'youtube';

  return (
    <form className="list-row" onSubmit={(e) => { e.preventDefault(); void save({ current, target }); }}>
      <div>
        <strong>{overlay.name}</strong>
        <p>{overlay.enabled ? 'Live' : 'Disabled'} · {overlay.width}×{overlay.height}</p>
      </div>
      {auto ? <p>Count follows your channel</p> : <NumberField label="Current" value={current} min={0} max={1e10} onChange={(v) => setCurrent(Math.floor(v))} />}
      <NumberField label="Goal" value={target} min={1} max={1e10} onChange={(v) => setTarget(Math.floor(v))} />
      {channel && (
        <label className="check">
          <input type="checkbox" checked={auto} onChange={(e) => void save({ mode: e.target.checked ? 'youtube' : 'manual', channelId: e.target.checked ? channel.id : null })} />
          Use channel count
        </label>
      )}
      <button className="btn" type="submit">Update</button>
      <button className="btn" type="button" onClick={onManage}>Link</button>
      <Link className="btn" to={overlay.sourceId ? `/editor/overlay?id=${overlay.sourceId}` : '/editor/overlay'}>Design</Link>
    </form>
  );
}
