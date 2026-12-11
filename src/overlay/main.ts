/** The OBS browser source. Kept tiny: no framework, just the shared renderer. */
import { fontsUsed, renderSvg } from '../shared/render';
import type { Design } from '../shared/types';

const root = document.getElementById('overlay')!;
const token = location.pathname.split('/').filter(Boolean).pop() ?? '';
let signature = '';
let animated = false;

async function refresh() {
  try {
    const res = await fetch(`/api/public/overlays/${encodeURIComponent(token)}`, { cache: 'no-cache' });
    if (res.status === 404) {
      // Revoked or disabled: go blank so nothing stale stays on stream.
      root.textContent = '';
      signature = '';
      return;
    }
    if (!res.ok) return;
    const body = await res.text();
    if (body === signature) return;
    const { design } = JSON.parse(body) as { design: Design };
    await Promise.all(fontsUsed(design).map((f) => document.fonts.load(`16px "${f}"`).catch(() => [])));
    // Entry animations play once; later data changes swap in without replaying them.
    root.innerHTML = renderSvg(design, { animate: !animated });
    animated = true;
    signature = body;
  } catch {
    // Offline: keep showing the last good frame.
  }
}

void refresh();
setInterval(refresh, 60_000);
