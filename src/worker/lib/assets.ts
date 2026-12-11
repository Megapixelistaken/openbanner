/** Uploaded images: R2 when bound, otherwise D1 (no card needed on the free plan). */
import { bannerHtml, fontCss, imagesUsed } from '../../shared/render';
import type { Design } from '../../shared/types';
import type { Env } from '../env';
import { sign } from './crypto';

export async function readAsset(env: Env, id: string): Promise<{ type: string; body: ReadableStream | Uint8Array<ArrayBuffer> } | null> {
  const row = await env.DB.prepare('SELECT content_type, data FROM assets WHERE id = ?').bind(id).first<{ content_type: string; data: number[] | ArrayBuffer | null }>();
  if (!row) return null;
  if (row.data) return { type: row.content_type, body: new Uint8Array(row.data) };
  const object = await env.UPLOADS?.get(id);
  return object ? { type: row.content_type, body: object.body } : null;
}

/** A short-lived link so the render browser can load a private image without a cookie. */
export async function signedAssetUrl(env: Env, origin: string, src: string) {
  const id = src.split('/').pop()!;
  const expires = Date.now() + 5 * 60_000;
  return `${origin}${src}?exp=${expires}&sig=${await sign(env.TOKEN_ENCRYPTION_KEY!, `${id}.${expires}`)}`;
}

/** Renders a banner with Cloudflare Browser Run, using the same SVG as the editor. */
export async function renderOnServer(env: Env, design: Design, origin: string): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string }> {
  if (!env.BROWSER) throw new Error('Server rendering is not configured.');
  const images = new Map<string, string>();
  for (const src of imagesUsed(design)) {
    if (src.startsWith('/api/assets/') && env.TOKEN_ENCRYPTION_KEY) images.set(src, await signedAssetUrl(env, origin, src));
  }
  const css = fontCss(design, (slug, weight) => `${origin}/fonts/${slug}-${weight}.woff2`);
  const html = bannerHtml(design, css, { base: origin, resolveImage: (src) => images.get(src) ?? src });
  // Photographs compress far better as JPEG and PNG would often exceed 6 MB.
  const jpeg = imagesUsed(design).length > 0;
  const res = await env.BROWSER.quickAction('screenshot', {
    html,
    viewport: { width: design.width, height: design.height },
    gotoOptions: { waitUntil: 'networkidle0' },
    screenshotOptions: jpeg ? { type: 'jpeg', quality: 92 } : { type: 'png' },
  });
  if (!res.ok) throw new Error(res.status === 429 ? 'The render service is busy or out of free minutes today.' : 'The render service failed.');
  return { bytes: new Uint8Array(await res.arrayBuffer()), type: jpeg ? 'image/jpeg' : 'image/png' };
}
