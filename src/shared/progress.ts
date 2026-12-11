import type { Goal, NumberFormat } from './types';

/** Whole percent, rounded down so 99.9% never reads as "goal reached". Capped at 100. */
export function percentOf(current: number, target: number): number {
  if (!Number.isFinite(current) || !Number.isFinite(target) || target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.floor((current * 100) / target)));
}

export function formatNumber(value: number, format: NumberFormat): string {
  const n = Math.max(0, Math.floor(Number.isFinite(value) ? value : 0));
  if (format === 'plain') return String(n);
  if (format === 'compact') {
    // Truncate rather than round: 999,999 must not become "1M".
    const unit = n >= 1e9 ? [1e9, 'B'] : n >= 1e6 ? [1e6, 'M'] : n >= 1e3 ? [1e3, 'K'] : null;
    if (!unit) return String(n);
    const scaled = Math.floor((n / (unit[0] as number)) * 10) / 10;
    return `${scaled}${unit[1]}`;
  }
  return n.toLocaleString('en-US');
}

export function resolveText(text: string, goal: Goal, format: NumberFormat): string {
  const values: Record<string, string> = {
    current: formatNumber(goal.current, format),
    goal: formatNumber(goal.target, format),
    percent: String(percentOf(goal.current, goal.target)),
    remaining: formatNumber(goal.target - goal.current, format),
    title: goal.title,
  };
  return text.replace(/\{(current|goal|percent|remaining|title)\}/g, (_, key: string) => values[key] ?? '');
}

/** Tokens and elements that compare a count against the goal, i.e. derived values. */
export function usesDerivedMetrics(elements: ReadonlyArray<{ type: string; text?: string; hidden?: boolean }>): boolean {
  return elements.some(
    (el) => !el.hidden && (el.type === 'progress' || /\{(percent|remaining)\}/.test(el.text ?? '')),
  );
}
