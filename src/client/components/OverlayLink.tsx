import { Check, Copy, RefreshCw, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { api, errorMessage } from '../lib/api';
import type { OverlayRecord } from '../lib/models';
import { useToast } from './ui';

export function OverlayLink({ overlay, onChange }: { overlay: OverlayRecord; onChange: (next: OverlayRecord | null) => void }) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  const run = async (task: () => Promise<void>) => {
    try {
      await task();
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  };
  const copy = () =>
    run(async () => {
      await navigator.clipboard.writeText(overlay.url).catch(() => {
        throw new Error('Copying is blocked. Select the address and copy it by hand.');
      });
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });

  return (
    <div className="overlay-link">
      <div className="url-row">
        <input readOnly aria-label="OBS browser source URL" value={overlay.url} onFocus={(e) => e.target.select()} />
        <button className="btn primary" onClick={() => void copy()}>
          {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy OBS URL'}
        </button>
      </div>
      <ol>
        <li>In OBS, press + under Sources and choose <strong>Browser</strong>.</li>
        <li>Paste the address into <strong>URL</strong>.</li>
        <li>Set width to <strong>{overlay.width}</strong> and height to <strong>{overlay.height}</strong>.</li>
        <li>Keep the default custom CSS. The background is already transparent.</li>
      </ol>
      <p className="hint">Changes you save appear within a minute. Anyone with the address can view the overlay.</p>
      <div className="button-row">
        <label className="check">
          <input
            type="checkbox"
            checked={overlay.enabled}
            onChange={(e) => void run(async () => onChange(await api<OverlayRecord>(`/api/overlays/${overlay.id}`, { method: 'PUT', body: { enabled: e.target.checked } })))}
          />
          Link enabled
        </label>
        <button
          className="btn"
          onClick={() => {
            if (!confirm('Make a new address? The old one stops working immediately and OBS must be updated.')) return;
            void run(async () => onChange(await api<OverlayRecord>(`/api/overlays/${overlay.id}/regenerate`, { method: 'POST' })));
          }}
        >
          <RefreshCw size={16} /> New address
        </button>
        <button
          className="btn danger"
          onClick={() => {
            if (!confirm('Delete this overlay link? The saved design is kept.')) return;
            void run(async () => {
              await api(`/api/overlays/${overlay.id}`, { method: 'DELETE' });
              onChange(null);
            });
          }}
        >
          <Trash2 size={16} /> Delete link
        </button>
      </div>
    </div>
  );
}
