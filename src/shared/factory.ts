import type { Design, Fill, ImageElement, ProgressElement, ShapeElement, TextElement } from './types';

// Not security-sensitive. Math.random, because templates are built at module load, where Workers forbid crypto.
export const uid = () => Math.random().toString(36).slice(2, 12).padEnd(10, '0');
export const solid = (color: string): Fill => ({ type: 'solid', color });
export const gradient = (from: string, to: string, angle = 90): Fill => ({ type: 'linear', from, to, angle });

const base = () => ({ id: uid(), rotation: 0, opacity: 1, locked: false, hidden: false });

export function textElement(props: Partial<TextElement> = {}): TextElement {
  return {
    ...base(),
    type: 'text',
    name: 'Text',
    x: 0,
    y: 0,
    width: 800,
    height: 120,
    text: 'Your text',
    font: 'Inter',
    fontSize: 80,
    fontWeight: 700,
    italic: false,
    align: 'center',
    letterSpacing: 0,
    lineHeight: 1.2,
    uppercase: false,
    fill: solid('#ffffff'),
    numberFormat: 'full',
    ...props,
  };
}

export function shapeElement(type: ShapeElement['type'], props: Partial<ShapeElement> = {}): ShapeElement {
  const names = { rect: 'Rectangle', ellipse: 'Circle', line: 'Line' };
  return {
    ...base(),
    type,
    name: names[type],
    x: 0,
    y: 0,
    width: type === 'line' ? 600 : 300,
    height: type === 'line' ? 10 : 300,
    fill: solid('#8b5cf6'),
    radius: type === 'line' ? 5 : 0,
    ...props,
  };
}

export function imageElement(src: string, props: Partial<ImageElement> = {}): ImageElement {
  return { ...base(), type: 'image', name: 'Image', x: 0, y: 0, width: 400, height: 400, src, radius: 0, fit: 'cover', ...props };
}

export function progressElement(props: Partial<ProgressElement> = {}): ProgressElement {
  return {
    ...base(),
    type: 'progress',
    name: 'Progress bar',
    x: 0,
    y: 0,
    width: 1000,
    height: 48,
    track: solid('#2a2a36'),
    fill: gradient('#8b5cf6', '#3b82f6'),
    radius: 24,
    label: 'none',
    labelPosition: 'inside',
    labelColor: '#ffffff',
    font: 'Inter',
    fontSize: 30,
    numberFormat: 'full',
    ...props,
  };
}

/** Centre an element on the canvas, optionally offset vertically. */
export function centred<T extends { x: number; y: number; width: number; height: number }>(
  el: T,
  design: { width: number; height: number },
  dy = 0,
): T {
  return { ...el, x: Math.round((design.width - el.width) / 2), y: Math.round((design.height - el.height) / 2 + dy) };
}

export function blankDesign(kind: Design['kind'], width = 2560, height = 1440): Design {
  return {
    version: 1,
    kind,
    width,
    height,
    background: { fill: solid(kind === 'banner' ? '#111116' : '#18181f'), opacity: kind === 'banner' ? 1 : 0, radius: 0 },
    goal: { title: 'Road to 1,000 subscribers', current: 750, target: 1000 },
    elements: [],
  };
}

/**
 * The creator's own picture with one subscriber counter on it, placed in the part of the
 * banner every device shows. A raw count, so it needs no derived metrics approval.
 */
export function ownBanner(base: Design, image: string, current = base.goal.current): Design {
  const plate = { x: 1333, y: 781, width: 700, height: 130 };
  return {
    ...base,
    goal: { ...base.goal, current },
    background: { ...base.background, image, opacity: 1 },
    elements: [
      shapeElement('rect', { ...plate, name: 'Counter background', fill: solid('#0b0b10'), opacity: 0.72, radius: 28 }),
      textElement({ ...plate, y: plate.y + 27, height: 76, name: 'Subscriber counter', text: '{current} subscribers', fontSize: 56 }),
    ],
  };
}
