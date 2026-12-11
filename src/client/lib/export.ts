/** Browser-side rasterising. An SVG used as an image cannot fetch anything, so fonts and images are inlined. */
import { BASE } from './base';
import { fontsUsed, imagesUsed, renderSvg } from '../../shared/render';
import { FONTS, MAX_BANNER_BYTES, type Design } from '../../shared/types';

const cache = new Map<string, Promise<string>>();

function dataUrl(url: string): Promise<string> {
  if (url.startsWith('data:')) return Promise.resolve(url);
  let hit = cache.get(url);
  if (!hit) {
    hit = fetch(url).then(async (res) => {
      if (!res.ok) throw new Error('A font or image used by this design could not be loaded.');
      return blobToDataUrl(await res.blob());
    });
    cache.set(url, hit);
    hit.catch(() => cache.delete(url));
  }
  return hit;
}

export const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Could not read the file.'));
    reader.readAsDataURL(blob);
  });

async function exportSvg(design: Design): Promise<string> {
  let css = '';
  for (const family of fontsUsed(design)) {
    const font = FONTS.find((f) => f.family === family);
    for (const weight of font?.weights ?? []) {
      const src = await dataUrl(`${BASE}/fonts/${font!.slug}-${weight}.woff2`);
      css += `@font-face{font-family:'${family}';font-weight:${weight};src:url(${src}) format('woff2')}`;
    }
  }
  const images = new Map<string, string>();
  for (const src of imagesUsed(design)) images.set(src, await dataUrl(src));
  return renderSvg(design, { css, resolveImage: (src) => images.get(src) ?? src });
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('The design could not be rendered.'));
    img.src = url;
  });
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The browser could not encode the image.'))), type, quality),
  );

export async function renderCanvas(design: Design): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([await exportSvg(design)], { type: 'image/svg+xml' }));
  try {
    const img = await loadImage(url);
    await img.decode().catch(() => {});
    const canvas = document.createElement('canvas');
    canvas.width = design.width;
    canvas.height = design.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    ctx.drawImage(img, 0, 0, design.width, design.height);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export interface Rendered {
  png: Blob;
  /** A smaller JPEG, only when the PNG is over YouTube's limit. */
  jpeg?: Blob;
}

export async function renderBanner(design: Design): Promise<Rendered> {
  const canvas = await renderCanvas(design);
  const png = await toBlob(canvas, 'image/png');
  if (png.size <= MAX_BANNER_BYTES) return { png };
  for (const quality of [0.95, 0.88, 0.78, 0.65]) {
    const jpeg = await toBlob(canvas, 'image/jpeg', quality);
    if (jpeg.size <= MAX_BANNER_BYTES) return { png, jpeg };
  }
  return { png };
}

export function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const MAX_STORED_BYTES = 1_000_000;

/** Validates an upload and re-encodes it as WebP, which also strips metadata. */
export async function prepareImage(file: File): Promise<{ src: string; width: number; height: number }> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error('Use a PNG, JPEG or WebP image.');
  if (file.size > 15 * 1024 * 1024) throw new Error('That image is over 15 MB.');
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error('That file is not a readable image.');
  });
  let scale = Math.min(1, 2560 / Math.max(bitmap.width, bitmap.height));
  for (let attempt = 0; attempt < 8; attempt++) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await toBlob(canvas, 'image/webp', 0.9 - attempt * 0.05);
    if (blob.size <= MAX_STORED_BYTES) return { src: await blobToDataUrl(blob), width: canvas.width, height: canvas.height };
    scale *= 0.8;
  }
  throw new Error('That image could not be compressed enough. Try a smaller one.');
}
