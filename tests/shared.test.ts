import { describe, expect, it } from 'vitest';
import { blankDesign, ownBanner, textElement } from '../src/shared/factory';
import { resizeBox } from '../src/shared/geometry';
import { historyReducer, initHistory } from '../src/shared/history';
import { bannerProblem, inspectImage } from '../src/shared/image';
import { formatNumber, percentOf, resolveText, usesDerivedMetrics } from '../src/shared/progress';
import { renderSvg } from '../src/shared/render';
import { designSchema } from '../src/shared/schema';
import { OVERLAY_PRESETS, TEMPLATES } from '../src/shared/templates';
import { SAFE_AREAS } from '../src/shared/types';

describe('progress', () => {
  it('rounds down and clamps', () => {
    expect(percentOf(750, 1000)).toBe(75);
    expect(percentOf(999, 1000)).toBe(99);
    expect(percentOf(1500, 1000)).toBe(100);
    expect(percentOf(5, 0)).toBe(0);
    expect(percentOf(-5, 10)).toBe(0);
  });
  it('formats without ever rounding a count up', () => {
    expect(formatNumber(1000, 'full')).toBe('1,000');
    expect(formatNumber(999_999, 'compact')).toBe('999.9K');
    expect(formatNumber(1_000_000, 'compact')).toBe('1M');
    expect(formatNumber(12_345, 'plain')).toBe('12345');
  });
  it('resolves tokens and never shows a negative remainder', () => {
    const goal = { title: 'Go', current: 1200, target: 1000 };
    expect(resolveText('{title}: {current}/{goal} {percent}% {remaining} {nope}', goal, 'full')).toBe('Go: 1,200/1,000 100% 0 {nope}');
  });
  it('detects derived metrics, ignoring hidden elements', () => {
    expect(usesDerivedMetrics([{ type: 'text', text: '{current} / {goal}' }])).toBe(false);
    expect(usesDerivedMetrics([{ type: 'text', text: '{percent}%' }])).toBe(true);
    expect(usesDerivedMetrics([{ type: 'progress' }])).toBe(true);
    expect(usesDerivedMetrics([{ type: 'progress', hidden: true }])).toBe(false);
  });
});

describe('templates', () => {
  it('ships at least eight, all valid', () => {
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(8);
    for (const t of [...TEMPLATES, ...OVERLAY_PRESETS]) expect(designSchema.safeParse(t.design).success, t.id).toBe(true);
  });
  it('keeps text and progress bars inside the safe area', () => {
    const safe = SAFE_AREAS[0];
    for (const t of TEMPLATES) {
      for (const el of t.design.elements) {
        if (el.type !== 'text' && el.type !== 'progress') continue;
        const where = `${t.id} / ${el.name}`;
        expect(el.x, where).toBeGreaterThanOrEqual((2560 - safe.width) / 2);
        expect(el.x + el.width, where).toBeLessThanOrEqual((2560 + safe.width) / 2);
        expect(el.y, where).toBeGreaterThanOrEqual((1440 - safe.height) / 2);
        expect(el.y + el.height, where).toBeLessThanOrEqual((1440 + safe.height) / 2);
      }
    }
  });
});

describe('renderer and schema', () => {
  const design = structuredClone(TEMPLATES[0]!.design);

  it('draws the bar at the goal percentage', () => {
    expect(renderSvg(design)).toContain('width="750"');
    expect(renderSvg({ ...design, goal: { ...design.goal, current: 250 } })).toContain('width="250"');
  });
  it('escapes user text and attributes', () => {
    const hostile = { ...design, elements: [textElement({ text: '</text><script>alert(1)</script>"&' })] };
    const svg = renderSvg(hostile);
    expect(svg).not.toContain('<script>');
    expect(svg).toContain('&lt;script&gt;');
  });
  it('omits hidden elements', () => {
    expect(renderSvg({ ...design, elements: [textElement({ text: 'secret', hidden: true })] })).not.toContain('secret');
  });
  it('rejects markup in colours, remote images and wrong banner sizes', () => {
    const bad = (change: object) => designSchema.safeParse({ ...design, ...change }).success;
    expect(bad({ background: { ...design.background, fill: { type: 'solid', color: 'red"/><script>' } } })).toBe(false);
    expect(bad({ background: { ...design.background, image: 'https://evil.example/x.png' } })).toBe(false);
    expect(bad({ background: { ...design.background, image: 'data:image/svg+xml;base64,PHN2Zz4=' } })).toBe(false);
    expect(bad({ width: 1920 })).toBe(false);
  });
});

describe('editor maths and history', () => {
  const box = { x: 100, y: 100, width: 200, height: 100, rotation: 0 };

  it('resizes from a corner with the opposite corner fixed', () => {
    expect(resizeBox(box, [1, 1], { x: 400, y: 300 }, false)).toMatchObject({ x: 100, y: 100, width: 300, height: 200 });
    expect(resizeBox(box, [-1, -1], { x: 50, y: 50 }, false)).toMatchObject({ x: 50, y: 50, width: 250, height: 150 });
    expect(resizeBox(box, [1, 1], { x: 500, y: 200 }, true)).toMatchObject({ width: 400, height: 200 });
    expect(resizeBox(box, [1, 0], { x: -999, y: 0 }, false).width).toBe(8);
  });
  it('keeps the anchor in place when rotated', () => {
    const rotated = { ...box, rotation: 90 };
    // Centre (200,150): the left edge midpoint sits at (200,50) and must not move.
    const out = resizeBox(rotated, [1, 0], { x: 200, y: 350 }, false);
    expect(out.width).toBe(300);
    expect(out.y + out.height / 2 - out.width / 2).toBe(50);
  });
  it('undoes, redoes, coalesces rapid edits and treats a drag as one step', () => {
    let h = initHistory(0);
    h = historyReducer(h, { type: 'set', value: 1, key: 'k', now: 0 });
    h = historyReducer(h, { type: 'set', value: 2, key: 'k', now: 100 });
    expect(h.past).toEqual([0]);
    h = historyReducer(h, { type: 'preview', value: 3 });
    h = historyReducer(h, { type: 'preview', value: 4 });
    h = historyReducer(h, { type: 'commit', before: 2 });
    expect(h.past).toEqual([0, 2]);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present).toBe(2);
    h = historyReducer(h, { type: 'redo' });
    expect(h.present).toBe(4);
  });
});

describe('image validation', () => {
  const png = (w: number, h: number, size = 64) => {
    const bytes = new Uint8Array(size);
    const view = new DataView(bytes.buffer);
    view.setUint32(0, 0x89504e47);
    view.setUint32(4, 0x0d0a1a0a);
    view.setUint32(16, w);
    view.setUint32(20, h);
    return bytes;
  };
  it('enforces YouTube banner rules', () => {
    expect(bannerProblem(png(2560, 1440))).toBeNull();
    expect(bannerProblem(png(1920, 1080))).toMatch(/2048/);
    expect(bannerProblem(png(2560, 1600))).toMatch(/16:9/);
    expect(bannerProblem(png(2560, 1440, 6 * 1024 * 1024 + 1))).toMatch(/6 MB/);
    expect(bannerProblem(new TextEncoder().encode('<svg/>'))).toMatch(/PNG or JPEG/);
    expect(inspectImage(png(10, 20))).toEqual({ type: 'image/png', width: 10, height: 20 });
  });
});

describe('own banner', () => {
  it('puts a raw counter on the creator’s picture', () => {
    const design = ownBanner(blankDesign('banner'), 'data:image/png;base64,AAAA', 1230);
    expect(() => designSchema.parse(design)).not.toThrow();
    expect(usesDerivedMetrics(design.elements)).toBe(false);
    expect(design.background.image).toBe('data:image/png;base64,AAAA');
    expect(design.goal.current).toBe(1230);
  });
});
