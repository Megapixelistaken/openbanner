/**
 * Built-in templates are code: versioned with the app, cacheable, and free of
 * database reads. Everything important sits inside the 1546×423 safe area
 * (x 507–2053, y 508–932).
 */
import { gradient, progressElement as bar, shapeElement as shape, solid, textElement as text } from './factory';
import type { Design, DesignElement, Fill } from './types';

export interface Template {
  id: string;
  name: string;
  description: string;
  category: 'Minimal' | 'Gradient' | 'Gaming' | 'Retro' | 'Creator';
  design: Design;
}

const banner = (fill: Fill, elements: DesignElement[], title = 'Road to 1,000 subscribers'): Design => ({
  version: 1,
  kind: 'banner',
  width: 2560,
  height: 1440,
  background: { fill, opacity: 1, radius: 0 },
  goal: { title, current: 750, target: 1000 },
  elements,
});

const glow = (color: string, blur = 40) => ({ color, blur, x: 0, y: 0 });

export const TEMPLATES: Template[] = [
  {
    id: 'minimal-dark',
    name: 'Minimal Dark',
    description: 'Quiet typography and a slim violet bar.',
    category: 'Minimal',
    design: banner(solid('#111116'), [
      text({ name: 'Channel name', text: 'Your Channel', x: 580, y: 540, width: 1400, height: 130, fontSize: 112, fill: solid('#f5f5f7') }),
      text({ name: 'Goal title', text: '{title}', x: 580, y: 690, width: 1400, height: 60, fontSize: 38, fontWeight: 400, fill: solid('#a1a1aa') }),
      bar({ x: 780, y: 780, width: 1000, height: 16, radius: 8, track: solid('#2a2a34'), fill: solid('#8b5cf6') }),
      text({ name: 'Count', text: '{current} / {goal}', x: 780, y: 820, width: 500, height: 60, fontSize: 34, align: 'left', fill: solid('#f5f5f7') }),
      text({ name: 'Percentage', text: '{percent}%', x: 1280, y: 820, width: 500, height: 60, fontSize: 34, align: 'right', fill: solid('#8b5cf6') }),
    ]),
  },
  {
    id: 'purple-gradient',
    name: 'Purple Gradient',
    description: 'Soft violet-to-indigo wash with a bright pill bar.',
    category: 'Gradient',
    design: banner(gradient('#2e1065', '#5b21b6', 120), [
      shape('ellipse', { x: -260, y: -420, width: 1100, height: 1100, fill: solid('#7c3aed'), opacity: 0.28 }),
      shape('ellipse', { x: 1900, y: 800, width: 900, height: 900, fill: solid('#4338ca'), opacity: 0.45 }),
      text({ name: 'Channel name', text: 'Your Channel', x: 580, y: 530, width: 1400, height: 150, font: 'Poppins', fontSize: 120 }),
      text({ name: 'Goal title', text: '{title}', x: 580, y: 690, width: 1400, height: 60, font: 'Poppins', fontSize: 40, fontWeight: 400, fill: solid('#ddd6fe') }),
      bar({ x: 680, y: 780, width: 1200, height: 70, radius: 35, track: solid('rgba(255,255,255,0.16)'), fill: gradient('#f0abfc', '#ffffff'), label: 'count', labelColor: '#2e1065', font: 'Poppins', fontSize: 32 }),
      text({ name: 'Remaining', text: 'Only {remaining} to go', x: 680, y: 865, width: 1200, height: 55, font: 'Poppins', fontSize: 30, fontWeight: 400, fill: solid('#c4b5fd') }),
    ]),
  },
  {
    id: 'blue-neon',
    name: 'Blue Neon',
    description: 'Glowing cyan type on deep navy.',
    category: 'Gradient',
    design: banner(gradient('#020617', '#0b1b3a', 180), [
      shape('line', { x: 507, y: 515, width: 1546, height: 6, fill: solid('#22d3ee'), shadow: glow('#22d3ee') }),
      shape('line', { x: 507, y: 920, width: 1546, height: 6, fill: solid('#3b82f6'), shadow: glow('#3b82f6') }),
      text({ name: 'Channel name', text: 'YOUR CHANNEL', x: 580, y: 560, width: 1400, height: 140, font: 'Space Grotesk', fontSize: 118, letterSpacing: 8, fill: solid('#e0f2fe'), shadow: glow('#0ea5e9', 50) }),
      bar({ x: 780, y: 740, width: 1000, height: 40, radius: 8, track: solid('#10233f'), fill: gradient('#22d3ee', '#3b82f6'), shadow: glow('#0ea5e9', 30) }),
      text({ name: 'Count', text: '{current} / {goal} subscribers · {percent}%', x: 580, y: 810, width: 1400, height: 70, font: 'Space Grotesk', fontSize: 42, fontWeight: 400, fill: solid('#7dd3fc') }),
    ]),
  },
  {
    id: 'gaming',
    name: 'Gaming',
    description: 'Hard angles, condensed type, a chunky XP bar.',
    category: 'Gaming',
    design: banner(gradient('#0f0f12', '#1f1015', 100), [
      shape('rect', { x: -200, y: -100, width: 600, height: 1700, rotation: 18, fill: gradient('#ef4444', '#b91c1c', 180), opacity: 0.9 }),
      shape('rect', { x: 2200, y: -100, width: 600, height: 1700, rotation: 18, fill: gradient('#f97316', '#ea580c', 180), opacity: 0.9 }),
      text({ name: 'Channel name', text: 'PLAYER ONE', x: 580, y: 515, width: 1400, height: 220, font: 'Bebas Neue', fontSize: 230, fontWeight: 400, letterSpacing: 6, italic: true }),
      bar({ x: 680, y: 760, width: 1200, height: 74, radius: 4, track: solid('#26262e'), fill: gradient('#ef4444', '#f97316'), label: 'percent', font: 'Oswald', fontSize: 42 }),
      text({ name: 'Count', text: 'LEVEL UP AT {goal} SUBS  ·  {current} SO FAR', x: 580, y: 855, width: 1400, height: 60, font: 'Oswald', fontSize: 40, fontWeight: 400, letterSpacing: 4, fill: solid('#fca5a5') }),
    ]),
  },
  {
    id: 'clean-white',
    name: 'Clean White',
    description: 'Bright, editorial and calm.',
    category: 'Minimal',
    design: banner(solid('#fafaf9'), [
      shape('rect', { x: 560, y: 560, width: 18, height: 320, radius: 9, fill: solid('#111116') }),
      text({ name: 'Channel name', text: 'Your Channel', x: 630, y: 550, width: 1400, height: 140, font: 'Playfair Display', fontSize: 122, align: 'left', fill: solid('#18181b') }),
      text({ name: 'Goal title', text: '{title}', x: 636, y: 700, width: 1200, height: 60, fontSize: 38, fontWeight: 400, align: 'left', fill: solid('#57534e') }),
      bar({ x: 636, y: 790, width: 1100, height: 22, radius: 11, track: solid('#e7e5e4'), fill: solid('#111116') }),
      text({ name: 'Count', text: '{current} of {goal}', x: 636, y: 830, width: 700, height: 55, fontSize: 32, fontWeight: 400, align: 'left', fill: solid('#57534e') }),
      text({ name: 'Percentage', text: '{percent}%', x: 1780, y: 760, width: 260, height: 85, font: 'Playfair Display', fontSize: 70, align: 'left', fill: solid('#18181b') }),
    ]),
  },
  {
    id: 'modern-creator',
    name: 'Modern Creator',
    description: 'Split layout with a stat card.',
    category: 'Creator',
    design: banner(solid('#18181f'), [
      shape('ellipse', { x: 1500, y: -500, width: 1500, height: 1500, fill: gradient('#8b5cf6', '#3b82f6', 135), opacity: 0.22 }),
      text({ name: 'Channel name', text: 'Hey, I make\nthings.', x: 560, y: 540, width: 850, height: 270, font: 'Montserrat', fontSize: 104, fontWeight: 800, align: 'left', lineHeight: 1.15 }),
      text({ name: 'Schedule', text: 'New videos every Friday', x: 565, y: 830, width: 850, height: 60, font: 'Montserrat', fontSize: 36, fontWeight: 400, align: 'left', fill: solid('#a1a1aa') }),
      shape('rect', { x: 1460, y: 545, width: 560, height: 350, radius: 36, fill: solid('#20202a'), stroke: { color: '#30303a', width: 4 } }),
      text({ name: 'Count', text: '{current}', x: 1510, y: 585, width: 460, height: 120, font: 'Montserrat', fontSize: 108, fontWeight: 800, align: 'left' }),
      text({ name: 'Goal count', text: 'of {goal} subscribers', x: 1515, y: 715, width: 460, height: 50, font: 'Montserrat', fontSize: 30, fontWeight: 400, align: 'left', fill: solid('#a1a1aa') }),
      bar({ x: 1515, y: 800, width: 450, height: 28, radius: 14, track: solid('#30303a') }),
    ]),
  },
  {
    id: 'retro',
    name: 'Retro',
    description: '8-bit type with a sunset stripe.',
    category: 'Retro',
    design: banner(gradient('#1e1147', '#4a1d52', 180), [
      shape('rect', { x: 0, y: 990, width: 2560, height: 70, fill: solid('#f59e0b') }),
      shape('rect', { x: 0, y: 1090, width: 2560, height: 50, fill: solid('#f97316') }),
      shape('rect', { x: 0, y: 1170, width: 2560, height: 34, fill: solid('#ec4899') }),
      shape('ellipse', { x: 1080, y: 80, width: 400, height: 400, fill: gradient('#fde047', '#f43f5e', 180) }),
      text({ name: 'Channel name', text: 'YOUR CHANNEL', x: 507, y: 540, width: 1546, height: 130, font: 'Press Start 2P', fontSize: 92, fontWeight: 400, fill: solid('#fef3c7'), shadow: { color: '#ec4899', blur: 0, x: 10, y: 10 } }),
      bar({ x: 680, y: 730, width: 1200, height: 60, radius: 0, track: solid('#12082e'), fill: gradient('#f59e0b', '#ec4899') }),
      text({ name: 'Count', text: '{current}/{goal} SUBS  {percent}%', x: 507, y: 830, width: 1546, height: 60, font: 'Press Start 2P', fontSize: 34, fontWeight: 400, fill: solid('#fbcfe8') }),
    ]),
  },
  {
    id: 'minimal-progress',
    name: 'Minimal Progress',
    description: 'The goal is the design.',
    category: 'Minimal',
    design: banner(solid('#0a0a0b'), [
      text({ name: 'Percentage', text: '{percent}%', x: 580, y: 515, width: 1400, height: 220, font: 'JetBrains Mono', fontSize: 200 }),
      bar({ x: 507, y: 770, width: 1546, height: 34, radius: 17, track: solid('#1f1f23'), fill: solid('#22c55e') }),
      text({ name: 'Goal title', text: '{title}', x: 507, y: 835, width: 1000, height: 60, font: 'JetBrains Mono', fontSize: 34, fontWeight: 400, align: 'left', fill: solid('#a1a1aa') }),
      text({ name: 'Count', text: '{current}/{goal}', x: 1553, y: 835, width: 500, height: 60, font: 'JetBrains Mono', fontSize: 34, align: 'right' }),
    ]),
  },
];

/* ---------- OBS overlay presets ---------- */

const overlay = (width: number, height: number, background: Partial<Design['background']>, elements: DesignElement[]): Design => ({
  version: 1,
  kind: 'overlay',
  width,
  height,
  background: { fill: solid('#18181f'), opacity: 0, radius: 0, ...background },
  goal: { title: 'Subscriber goal', current: 750, target: 1000 },
  elements,
});

export const OVERLAY_PRESETS: Template[] = [
  {
    id: 'goal-bar',
    name: 'Goal bar',
    description: 'Title, bar and count on a soft panel.',
    category: 'Minimal',
    design: overlay(800, 200, { opacity: 0.88, radius: 24 }, [
      text({ name: 'Goal title', text: '{title}', x: 36, y: 24, width: 540, height: 48, fontSize: 32, align: 'left' }),
      text({ name: 'Percentage', text: '{percent}%', x: 560, y: 24, width: 204, height: 48, fontSize: 32, align: 'right', fill: solid('#a78bfa') }),
      bar({ x: 36, y: 92, width: 728, height: 36, radius: 18, track: solid('#30303a'), animation: 'fade' }),
      text({ name: 'Count', text: '{current} / {goal}', x: 36, y: 140, width: 728, height: 40, fontSize: 24, fontWeight: 400, fill: solid('#a1a1aa') }),
    ]),
  },
  {
    id: 'compact-card',
    name: 'Compact card',
    description: 'Big number for a screen corner.',
    category: 'Creator',
    design: overlay(420, 220, { opacity: 0.92, radius: 28 }, [
      text({ name: 'Count', text: '{current}', x: 20, y: 24, width: 380, height: 88, font: 'Montserrat', fontSize: 76, fontWeight: 800, animation: 'rise' }),
      text({ name: 'Goal count', text: 'of {goal} subscribers', x: 20, y: 114, width: 380, height: 34, font: 'Montserrat', fontSize: 22, fontWeight: 400, fill: solid('#a1a1aa') }),
      bar({ x: 40, y: 168, width: 340, height: 18, radius: 9, track: solid('#30303a') }),
    ]),
  },
  {
    id: 'minimal-line',
    name: 'Minimal line',
    description: 'No panel, just a labelled bar.',
    category: 'Minimal',
    design: overlay(900, 100, {}, [
      bar({ x: 10, y: 26, width: 880, height: 48, radius: 24, track: solid('rgba(17,17,22,0.8)'), label: 'count', fontSize: 28 }),
    ]),
  },
];
