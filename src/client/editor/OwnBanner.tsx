/** Start from a banner you already have: a picture from this computer, or the one on your channel. */
import { BASE } from '../lib/base';
import { Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { ownBanner } from '../../shared/factory';
import type { Design } from '../../shared/types';
import { ConnectChannel, type Keys } from '../components/ConnectChannel';
import { Modal } from '../components/ui';
import { errorMessage } from '../lib/api';
import { prepareImage } from '../lib/export';
import type { Connection } from '../lib/google-connect';

/** The API gives the banner's address; its size is chosen with a suffix. */
async function channelBanner(url: string): Promise<File> {
  const res = await fetch(`${url.replace(/=[^/=]*$/, '')}=w2560`).catch(() => null);
  if (!res?.ok) throw new Error('Your banner could not be downloaded. Save it to your computer and upload it here instead.');
  const blob = await res.blob();
  return new File([blob], 'channel-banner', { type: blob.type });
}

export function OwnBannerDialog({ design, onApply, onClose }: { design: Design; onApply: (next: Design) => void; onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [keys, setKeys] = useState<Keys>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function use(file: () => Promise<File>, subscribers?: number | null) {
    setError('');
    setBusy(true);
    try {
      const { src } = await prepareImage(await file());
      onApply(ownBanner(design, src, subscribers ?? undefined));
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  const connected = (connection: Connection) =>
    use(async () => {
      if (!connection.bannerUrl) throw new Error('Your channel has no banner yet. Upload a picture instead.');
      return channelBanner(connection.bannerUrl);
    }, connection.subscribers);

  return (
    <Modal title="Add a counter to your banner" onClose={onClose}>
      <p>Your picture becomes the background and a subscriber counter is added on top. Drag the counter wherever you like. This replaces what is on the canvas; Undo brings it back.</p>
      <h3>Upload an image</h3>
      <p className="hint">A 2560×1440 picture fits exactly. Other shapes are cropped to fill.</p>
      <button className="btn primary" disabled={busy} onClick={() => input.current?.click()}><Upload size={16} /> Choose image</button>
      <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void use(async () => file); }} />
      <h3>Or use your channel’s current banner</h3>
      <p className="hint">Needs a Google key file of your own, the same one the auto updater uses (<a href={`${BASE}/setup`} target="_blank">step 3 of the guide</a> makes it). It stays in your browser.</p>
      <ConnectChannel keys={keys} next="" onChange={(next) => { setKeys(next); if (next.connection) void connected(next.connection); }} />
      {busy && <p className="hint" role="status">Preparing your banner…</p>}
      {error && <p className="error-text" role="alert">{error}</p>}
    </Modal>
  );
}
