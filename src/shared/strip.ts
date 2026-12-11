/** A version of a banner with no figures calculated from the count, for unapproved API projects. */
import { textElement } from './factory';
import type { Design, DesignElement } from './types';

export function withoutDerived(design: Design): Design {
  let gap: DesignElement | undefined;
  const elements = design.elements.flatMap((el): DesignElement[] => {
    if (el.type === 'progress') {
      gap ??= el;
      return [];
    }
    if (el.type !== 'text') return [el];
    const text = el.text.replace(/\s*[·|]?\s*\{percent\}%?/g, '').trim();
    return !text || text.includes('{remaining}') ? [] : [{ ...el, text }];
  });
  // Some layouts only showed the count on the bar itself; keep it visible.
  if (gap?.type === 'progress' && !elements.some((el) => el.type === 'text' && el.text.includes('{current}'))) {
    const size = 56;
    elements.push(
      textElement({
        name: 'Count',
        text: '{current} / {goal}',
        font: gap.font,
        fontSize: size,
        fill: gap.fill,
        x: gap.x,
        y: Math.round(gap.y + gap.height / 2 - size),
        width: gap.width,
        height: size * 2,
      }),
    );
  }
  return { ...design, elements };
}
