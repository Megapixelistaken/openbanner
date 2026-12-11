import { RotateCcw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { renderSvg } from '../../shared/render';
import type { Design } from '../../shared/types';
import { useCelebrate } from '../components/Celebrate';
import { OverlayLink } from '../components/OverlayLink';
import { DesignPreview, Modal, useToast } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { renderBanner } from '../lib/export';
import { useSession } from '../lib/session';
import type { Channel, OverlayRecord } from '../lib/models';

/** What each device shows of the one uploaded image. */
const CROPS = [
  ['TV', 2560, 1440],
  ['Desktop', 2560, 423],
  ['Tablet', 1855, 423],
  ['Phone', 1546, 423],
] as const;

export function PreviewDialog({ design, onClose }: { design: Design; onClose: () => void }) {
  const [run, setRun] = useState(0);
  return (
    <Modal title="Preview" onClose={onClose} wide>
      <button className="btn" onClick={() => setRun(run + 1)}>
        <RotateCcw size={16} /> Replay animation
      </button>
      {design.kind === 'overlay' ? (
        <div style={{ maxWidth: design.width }}>
          <DesignPreview key={run} design={design} animate />
        </div>
      ) : (
        CROPS.map(([label, width, height], i) => (
          <figure key={label} className="crop">
            <figcaption>
              {label} · {width}×{height}
            </figcaption>
            <div
              style={{ aspectRatio: `${width} / ${height}`, maxWidth: `${(width / 2560) * 100}%` }}
              dangerouslySetInnerHTML={{
                __html: renderSvg(design, { idPrefix: `crop${i}`, animate: true }).replace(
                  /viewBox="[^"]*" width="\d+" height="\d+"/,
                  `viewBox="${(design.width - width) / 2} ${(design.height - height) / 2} ${width} ${height}"`,
                ),
              }}
              key={run}
            />
          </figure>
        ))
      )}
    </Modal>
  );
}

export function PublishDialog({ design, onClose, onDownload }: { design: Design; onClose: () => void; onDownload: () => void }) {
  const { config, signedIn } = useSession();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [channelId, setChannelId] = useState('');
  const [state, setState] = useState<'idle' | 'busy' | 'done'>('idle');
  const toast = useToast();
  const celebrate = useCelebrate();

  useEffect(() => {
    if (!config.youtube || !signedIn) return;
    api<{ channels: Channel[] }>('/api/channels')
      .then(({ channels }) => {
        setChannels(channels);
        setChannelId(channels.find((c) => c.canPublish)?.id ?? '');
      })
      .catch((e) => toast(errorMessage(e), 'error'));
  }, [config.youtube, signedIn]);

  const publishable = channels?.filter((c) => c.canPublish) ?? [];

  async function publish() {
    setState('busy');
    try {
      const { png, jpeg } = await renderBanner(design);
      await api(`/api/banners/publish?channel=${encodeURIComponent(channelId)}`, { method: 'POST', raw: jpeg ?? png });
      setState('done');
      celebrate('Banner published!');
    } catch (e) {
      toast(errorMessage(e), 'error');
      setState('idle');
    }
  }

  return (
    <Modal title="Publish to YouTube" onClose={onClose}>
      {state === 'done' ? (
        <p>YouTube confirmed the new banner. It can take a few minutes to appear on your channel.</p>
      ) : !config.youtube ? (
        <p>YouTube publishing is not configured on this server. Download the PNG and upload it in YouTube Studio under Customization → Profile → Banner image.</p>
      ) : !signedIn ? (
        <p>Sign in and connect your channel to publish directly. You can always download the PNG and upload it yourself.</p>
      ) : channels === null ? (
        <p>Checking your channels…</p>
      ) : publishable.length === 0 ? (
        <p>
          No channel has publishing permission yet. <Link to="/settings/integrations">Connect YouTube</Link> and allow publishing.
        </p>
      ) : (
        <>
          <p>This replaces your channel’s current banner with this design, using the numbers shown on the canvas.</p>
          <label className="field">
            Channel
            <select value={channelId} onChange={(e) => setChannelId(e.target.value)}>
              {publishable.map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </label>
          <button className="btn primary" disabled={state === 'busy'} onClick={() => void publish()}>
            {state === 'busy' ? 'Publishing…' : 'Replace my banner'}
          </button>
        </>
      )}
      {state !== 'done' && (
        <button className="btn" onClick={() => { onDownload(); onClose(); }}>Download PNG instead</button>
      )}
    </Modal>
  );
}

async function findOverlay(sourceId: string) {
  const { overlays } = await api<{ overlays: OverlayRecord[] }>('/api/overlays');
  return overlays.find((o) => o.sourceId === sourceId);
}

/** Pushes a saved design to its live overlay, if it has one. */
export async function syncOverlay(sourceId: string, name: string, design: Design): Promise<boolean> {
  try {
    const overlay = await findOverlay(sourceId);
    if (!overlay) return false;
    await api(`/api/overlays/${overlay.id}`, { method: 'PUT', body: { name, design } });
    return true;
  } catch (e) {
    if ((e as { status?: number }).status === 401) return false;
    throw new Error(`Saved, but the live overlay was not updated: ${errorMessage(e)}`);
  }
}

export function OverlayDialog({ sourceId, name, design, onClose }: { sourceId: string; name: string; design: Design; onClose: () => void }) {
  const { signedIn, refresh } = useSession();
  const [overlay, setOverlay] = useState<OverlayRecord | null | undefined>(undefined);
  const [error, setError] = useState('');
  const celebrate = useCelebrate();

  useEffect(() => {
    findOverlay(sourceId)
      .then((o) => setOverlay(o ?? null))
      .catch((e) => {
        if (e.status === 401) setOverlay(null);
        else setError(errorMessage(e));
      });
  }, [sourceId]);

  async function create() {
    setError('');
    try {
      const created = await api<OverlayRecord>('/api/overlays', { method: 'POST', body: { name, sourceId, design } });
      setOverlay(created);
      celebrate('Your overlay link is ready!');
      await refresh();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  return (
    <Modal title="OBS Browser Source" onClose={onClose}>
      {error && <p className="error-text">{error}</p>}
      {overlay === undefined && !error && <p>Loading…</p>}
      {overlay === null && (
        <>
          <p>This creates a private, hard-to-guess web address that shows only your overlay. Anyone who has the address can view it.</p>
          {!signedIn && (
            <p className="hint">You are not signed in, so the link is tied to this browser through a cookie. Clearing cookies means you can no longer edit it.</p>
          )}
          <button className="btn primary" onClick={() => void create()}>Create overlay link</button>
        </>
      )}
      {overlay && <OverlayLink overlay={overlay} onChange={setOverlay} />}
    </Modal>
  );
}
