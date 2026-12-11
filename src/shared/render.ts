/**
 * Single source of truth for how a design looks. The editor canvas, PNG export,
 * template thumbnails, OBS overlay and scheduled server renders all call this.
 */
import { formatNumber, percentOf, resolveText } from './progress';
import { FONTS, type Design, type DesignElement, type Fill, type ProgressElement, type TextElement } from './types';

const XML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeXml = (s: string) => s.replace(/[&<>"']/g, (c) => XML[c]!);

const num = (n: number) => (Number.isFinite(n) ? Math.round(n * 100) / 100 : 0);

export interface RenderOptions {
  /** Prefix for gradient/clip ids, so several SVGs can share one document. */
  idPrefix?: string;
  /** CSS placed inside the SVG, used to embed fonts for export. */
  css?: string;
  /** Maps an image source to something the target can load (e.g. a data URL). */
  resolveImage?: (src: string) => string;
  /** Adds CSS animation hooks (preview and overlays only, never export). */
  animate?: boolean;
}

interface Ctx {
  defs: string[];
  prefix: string;
  next: number;
  opts: RenderOptions;
}

const newId = (ctx: Ctx) => `${ctx.prefix}${ctx.next++}`;

function paint(fill: Fill, ctx: Ctx, box: { x: number; y: number; width: number; height: number }): string {
  if (fill.type === 'solid') return escapeXml(fill.color);
  const id = newId(ctx);
  const rad = ((fill.angle - 90) * Math.PI) / 180;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  // Same geometry as CSS linear-gradient(angle, ...).
  const half = (Math.abs(box.width * Math.cos(rad)) + Math.abs(box.height * Math.sin(rad))) / 2;
  const dx = Math.cos(rad) * half;
  const dy = Math.sin(rad) * half;
  ctx.defs.push(
    `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(cx - dx)}" y1="${num(cy - dy)}" x2="${num(cx + dx)}" y2="${num(cy + dy)}">` +
      `<stop offset="0" stop-color="${escapeXml(fill.from)}"/><stop offset="1" stop-color="${escapeXml(fill.to)}"/></linearGradient>`,
  );
  return `url(#${id})`;
}

const strokeAttr = (stroke?: { color: string; width: number }) =>
  stroke && stroke.width > 0
    ? ` stroke="${escapeXml(stroke.color)}" stroke-width="${num(stroke.width)}" paint-order="stroke" stroke-linejoin="round"`
    : '';

const fontAttr = (family: string) => `font-family="'${escapeXml(family)}', sans-serif"`;

function text(el: TextElement, design: Design, ctx: Ctx): string {
  let content = resolveText(el.text, design.goal, el.numberFormat);
  if (el.uppercase) content = content.toUpperCase();
  const lines = content.split('\n');
  const lineHeight = el.fontSize * el.lineHeight;
  const anchor = el.align === 'left' ? 'start' : el.align === 'center' ? 'middle' : 'end';
  const x = el.align === 'left' ? el.x : el.align === 'center' ? el.x + el.width / 2 : el.x + el.width;
  // Vertically centre the block; 0.35em approximates the cap-height midpoint.
  const first = el.y + el.height / 2 - ((lines.length - 1) * lineHeight) / 2 + el.fontSize * 0.35;
  const spans = lines
    .map((line, i) => `<tspan x="${num(x)}" y="${num(first + i * lineHeight)}">${escapeXml(line) || ' '}</tspan>`)
    .join('');
  return (
    `<text ${fontAttr(el.font)} font-size="${num(el.fontSize)}" font-weight="${el.fontWeight}"` +
    `${el.italic ? ' font-style="italic"' : ''} letter-spacing="${num(el.letterSpacing)}" text-anchor="${anchor}"` +
    ` fill="${paint(el.fill, ctx, el)}"${strokeAttr(el.stroke)} xml:space="preserve">${spans}</text>`
  );
}

function progress(el: ProgressElement, design: Design, ctx: Ctx): string {
  const percent = percentOf(design.goal.current, design.goal.target);
  const r = num(Math.min(el.radius, el.height / 2, el.width / 2));
  const width = (el.width * percent) / 100;
  const clip = newId(ctx);
  ctx.defs.push(
    `<clipPath id="${clip}"><rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${r}"/></clipPath>`,
  );
  let out =
    `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${r}" fill="${paint(el.track, ctx, el)}"/>` +
    `<g clip-path="url(#${clip})">` +
    `<rect${ctx.opts.animate ? ' class="ob-fill"' : ''} x="${num(el.x)}" y="${num(el.y)}" width="${num(width)}" height="${num(el.height)}" rx="${r}" fill="${paint(el.fill, ctx, el)}"/></g>`;
  if (el.label !== 'none') {
    const label =
      el.label === 'percent'
        ? `${percent}%`
        : `${formatNumber(design.goal.current, el.numberFormat)} / ${formatNumber(design.goal.target, el.numberFormat)}`;
    const y =
      el.labelPosition === 'inside'
        ? el.y + el.height / 2 + el.fontSize * 0.35
        : el.labelPosition === 'above'
          ? el.y - el.fontSize * 0.45
          : el.y + el.height + el.fontSize * 1.1;
    out +=
      `<text x="${num(el.x + el.width / 2)}" y="${num(y)}" text-anchor="middle" ${fontAttr(el.font)}` +
      ` font-size="${num(el.fontSize)}" font-weight="700" fill="${escapeXml(el.labelColor)}">${escapeXml(label)}</text>`;
  }
  return out;
}

function body(el: DesignElement, design: Design, ctx: Ctx): string {
  switch (el.type) {
    case 'text':
      return text(el, design, ctx);
    case 'progress':
      return progress(el, design, ctx);
    case 'rect':
      return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${num(Math.min(el.radius, el.width / 2, el.height / 2))}" fill="${paint(el.fill, ctx, el)}"${strokeAttr(el.stroke)}/>`;
    case 'ellipse':
      return `<ellipse cx="${num(el.x + el.width / 2)}" cy="${num(el.y + el.height / 2)}" rx="${num(el.width / 2)}" ry="${num(el.height / 2)}" fill="${paint(el.fill, ctx, el)}"${strokeAttr(el.stroke)}/>`;
    case 'line':
      // A rounded bar: its box height is the line thickness.
      return `<rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${num(Math.min(el.radius, el.height / 2))}" fill="${paint(el.fill, ctx, el)}"/>`;
    case 'image': {
      const href = ctx.opts.resolveImage?.(el.src) ?? el.src;
      const clip = newId(ctx);
      ctx.defs.push(
        `<clipPath id="${clip}"><rect x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" rx="${num(Math.min(el.radius, el.width / 2, el.height / 2))}"/></clipPath>`,
      );
      return `<image href="${escapeXml(href)}" x="${num(el.x)}" y="${num(el.y)}" width="${num(el.width)}" height="${num(el.height)}" preserveAspectRatio="xMidYMid ${el.fit === 'cover' ? 'slice' : 'meet'}" clip-path="url(#${clip})"/>`;
    }
  }
}

function element(el: DesignElement, design: Design, ctx: Ctx): string {
  if (el.hidden) return '';
  let inner = body(el, design, ctx);
  if (el.shadow) {
    const id = newId(ctx);
    const s = el.shadow;
    ctx.defs.push(
      `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${num(s.x)}" dy="${num(s.y)}" stdDeviation="${num(s.blur / 2)}" flood-color="${escapeXml(s.color)}"/></filter>`,
    );
    inner = `<g filter="url(#${id})">${inner}</g>`;
  }
  const anim = ctx.opts.animate && el.animation && el.animation !== 'none' ? ` class="ob-${el.animation}"` : '';
  const rotate = el.rotation
    ? ` transform="rotate(${num(el.rotation)} ${num(el.x + el.width / 2)} ${num(el.y + el.height / 2)})"`
    : '';
  // Animation lives on an inner group so its CSS transform cannot override the rotation.
  return `<g${rotate} opacity="${num(el.opacity)}"><g${anim}>${inner}</g></g>`;
}

export const ANIMATION_CSS = `
.ob-fade{animation:ob-fade .9s ease both}
.ob-rise{animation:ob-rise .9s cubic-bezier(.2,.8,.2,1) both}
.ob-pulse{animation:ob-pulse 2.4s ease-in-out infinite;transform-box:fill-box;transform-origin:center}
.ob-fill{animation:ob-fill 1.4s cubic-bezier(.2,.8,.2,1) both;transform-box:fill-box;transform-origin:left;transition:width .8s ease}
@keyframes ob-fade{from{opacity:0}}
@keyframes ob-rise{from{opacity:0;transform:translateY(24px)}}
@keyframes ob-pulse{50%{transform:scale(1.04)}}
@keyframes ob-fill{from{transform:scaleX(0)}}
@media (prefers-reduced-motion:reduce){.ob-fade,.ob-rise,.ob-pulse,.ob-fill{animation:none}}
`;

export function renderSvg(design: Design, opts: RenderOptions = {}): string {
  const ctx: Ctx = { defs: [], prefix: opts.idPrefix ?? 'ob', next: 0, opts };
  const { width, height, background: bg } = design;
  let content = '';
  if (bg.opacity > 0) {
    const r = num(bg.radius);
    const box = { x: 0, y: 0, width, height };
    content += `<rect width="${width}" height="${height}" rx="${r}" fill="${paint(bg.fill, ctx, box)}" opacity="${num(bg.opacity)}"/>`;
    if (bg.image) {
      const clip = newId(ctx);
      ctx.defs.push(`<clipPath id="${clip}"><rect width="${width}" height="${height}" rx="${r}"/></clipPath>`);
      const href = opts.resolveImage?.(bg.image) ?? bg.image;
      content += `<image href="${escapeXml(href)}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice" opacity="${num(bg.opacity)}" clip-path="url(#${clip})"/>`;
    }
  }
  content += design.elements.map((el) => element(el, design, ctx)).join('');
  const css = (opts.css ?? '') + (opts.animate ? ANIMATION_CSS : '');
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">` +
    (css ? `<style>${css}</style>` : '') +
    `<defs>${ctx.defs.join('')}</defs>${content}</svg>`
  );
}

/** Every font family a design draws with. */
export function fontsUsed(design: Design): string[] {
  return [...new Set(design.elements.flatMap((el) => ('font' in el && !el.hidden ? [el.font] : [])))];
}

export function imagesUsed(design: Design): string[] {
  const srcs = design.elements.flatMap((el) => (el.type === 'image' && !el.hidden ? [el.src] : []));
  if (design.background.image && design.background.opacity > 0) srcs.push(design.background.image);
  return [...new Set(srcs)];
}

/** @font-face rules for just the families a design uses. */
export function fontCss(design: Design, url: (slug: string, weight: number) => string): string {
  const used = fontsUsed(design);
  return FONTS.filter((f) => used.includes(f.family))
    .flatMap((f) => f.weights.map((w) => `@font-face{font-family:'${f.family}';font-weight:${w};src:url(${url(f.slug, w)}) format('woff2')}`))
    .join('');
}

/** A standalone page showing only the banner, for headless-browser screenshots. */
export function bannerHtml(design: Design, css: string, opts: { base?: string; resolveImage?: (src: string) => string } = {}): string {
  const base = opts.base ? `<base href="${escapeXml(opts.base)}/">` : '';
  return `<!doctype html><meta charset="utf-8">${base}<style>${css}html,body{margin:0}svg{display:block}</style>${renderSvg(design, { resolveImage: opts.resolveImage })}`;
}
