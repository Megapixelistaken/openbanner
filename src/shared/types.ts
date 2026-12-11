/**
 * The OpenBanner design document. Banners and OBS overlays share this model:
 * the only differences are the canvas size and whether the background is transparent.
 */

export const FONTS = [
  { family: 'Inter', slug: 'inter', weights: [400, 700] },
  { family: 'Space Grotesk', slug: 'space-grotesk', weights: [400, 700] },
  { family: 'Montserrat', slug: 'montserrat', weights: [400, 700, 800] },
  { family: 'Poppins', slug: 'poppins', weights: [400, 700] },
  { family: 'Oswald', slug: 'oswald', weights: [400, 700] },
  { family: 'Bebas Neue', slug: 'bebas-neue', weights: [400] },
  { family: 'Playfair Display', slug: 'playfair-display', weights: [400, 700] },
  { family: 'Press Start 2P', slug: 'press-start-2p', weights: [400] },
  { family: 'JetBrains Mono', slug: 'jetbrains-mono', weights: [400, 700] },
] as const;

export type FontFamily = (typeof FONTS)[number]['family'];

export type Fill =
  | { type: 'solid'; color: string }
  | { type: 'linear'; from: string; to: string; angle: number };

export type NumberFormat = 'full' | 'compact' | 'plain';
export type Animation = 'none' | 'fade' | 'rise' | 'pulse';

export interface Shadow {
  color: string;
  blur: number;
  x: number;
  y: number;
}

interface BaseElement {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  opacity: number;
  locked: boolean;
  hidden: boolean;
  shadow?: Shadow;
  animation?: Animation;
}

export interface TextElement extends BaseElement {
  type: 'text';
  /** May contain {current}, {goal}, {percent}, {remaining} and {title} tokens. */
  text: string;
  font: FontFamily;
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  lineHeight: number;
  uppercase: boolean;
  fill: Fill;
  stroke?: { color: string; width: number };
  numberFormat: NumberFormat;
}

export interface ShapeElement extends BaseElement {
  type: 'rect' | 'ellipse' | 'line';
  fill: Fill;
  radius: number;
  stroke?: { color: string; width: number };
}

export interface ImageElement extends BaseElement {
  type: 'image';
  /** data:image/... URL, or /api/assets/<id> once stored on the server. */
  src: string;
  radius: number;
  fit: 'cover' | 'contain';
}

export interface ProgressElement extends BaseElement {
  type: 'progress';
  track: Fill;
  fill: Fill;
  radius: number;
  label: 'none' | 'percent' | 'count';
  labelPosition: 'inside' | 'above' | 'below';
  labelColor: string;
  font: FontFamily;
  fontSize: number;
  numberFormat: NumberFormat;
}

export type DesignElement = TextElement | ShapeElement | ImageElement | ProgressElement;
export type ElementType = DesignElement['type'];

export interface Goal {
  title: string;
  current: number;
  target: number;
}

export interface Design {
  version: 1;
  kind: 'banner' | 'overlay';
  width: number;
  height: number;
  background: {
    fill: Fill;
    /** 0 makes the canvas fully transparent (OBS overlays). */
    opacity: number;
    image?: string;
    radius: number;
  };
  goal: Goal;
  elements: DesignElement[];
}

export const BANNER = { width: 2560, height: 1440 } as const;
export const MAX_BANNER_BYTES = 6 * 1024 * 1024;

/** YouTube crops one 16:9 upload differently per device; all rects are centred. */
export const SAFE_AREAS = [
  { id: 'safe', label: 'All devices', width: 1546, height: 423 },
  { id: 'tablet', label: 'Tablet', width: 1855, height: 423 },
  { id: 'desktop', label: 'Desktop max', width: 2560, height: 423 },
] as const;
