/** Server-side validation for design documents. Everything here reaches an SVG, so be strict. */
import { z } from 'zod';
import { FONTS, type Design } from './types';

const color = z.string().regex(/^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]{1,40}\)|transparent)$/, 'invalid color');
const coord = z.number().min(-20000).max(20000);
const size = z.number().min(1).max(20000);
const fill = z.discriminatedUnion('type', [
  z.object({ type: z.literal('solid'), color }),
  z.object({ type: z.literal('linear'), from: color, to: color, angle: z.number().min(-360).max(360) }),
]);
export const imageSrc = z
  .string()
  .max(2_800_000)
  .regex(/^(data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+|\/api\/assets\/[A-Za-z0-9_-]{16,64})$/, 'invalid image source');
const stroke = z.object({ color, width: z.number().min(0).max(100) }).optional();
const font = z.enum(FONTS.map((f) => f.family) as [string, ...string[]]);
const numberFormat = z.enum(['full', 'compact', 'plain']);
const count = z.number().int().min(0).max(10_000_000_000);

const base = {
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/),
  name: z.string().max(60),
  x: coord,
  y: coord,
  width: size,
  height: size,
  rotation: z.number().min(-360).max(360),
  opacity: z.number().min(0).max(1),
  locked: z.boolean(),
  hidden: z.boolean(),
  shadow: z.object({ color, blur: z.number().min(0).max(200), x: coord, y: coord }).optional(),
  animation: z.enum(['none', 'fade', 'rise', 'pulse']).optional(),
};

const shape = (type: 'rect' | 'ellipse' | 'line') =>
  z.object({ ...base, type: z.literal(type), fill, radius: z.number().min(0).max(10000), stroke });

const element = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('text'),
    text: z.string().max(500),
    font,
    fontSize: z.number().min(4).max(1000),
    fontWeight: z.number().int().min(100).max(900),
    italic: z.boolean(),
    align: z.enum(['left', 'center', 'right']),
    letterSpacing: z.number().min(-50).max(200),
    lineHeight: z.number().min(0.5).max(4),
    uppercase: z.boolean(),
    fill,
    stroke,
    numberFormat,
  }),
  shape('rect'),
  shape('ellipse'),
  shape('line'),
  z.object({ ...base, type: z.literal('image'), src: imageSrc, radius: z.number().min(0).max(10000), fit: z.enum(['cover', 'contain']) }),
  z.object({
    ...base,
    type: z.literal('progress'),
    track: fill,
    fill,
    radius: z.number().min(0).max(10000),
    label: z.enum(['none', 'percent', 'count']),
    labelPosition: z.enum(['inside', 'above', 'below']),
    labelColor: color,
    font,
    fontSize: z.number().min(4).max(500),
    numberFormat,
  }),
]);

export const goalSchema = z.object({ title: z.string().max(120), current: count, target: count.min(1) });

export const designSchema = z
  .object({
    version: z.literal(1),
    kind: z.enum(['banner', 'overlay']),
    width: z.number().int().min(100).max(2560),
    height: z.number().int().min(50).max(1440),
    background: z.object({ fill, opacity: z.number().min(0).max(1), image: imageSrc.optional(), radius: z.number().min(0).max(1000) }),
    goal: goalSchema,
    elements: z.array(element).max(150),
  })
  .refine((d) => d.kind !== 'banner' || (d.width === 2560 && d.height === 1440), 'banners must be 2560x1440');

export const parseDesign = (value: unknown): Design => designSchema.parse(value) as Design;
