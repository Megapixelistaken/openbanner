import type { Fill, Goal } from '../../shared/types';
import { percentOf } from '../../shared/progress';
import { Field, NumberField } from '../components/ui';

const SWATCHES = ['#ffffff', '#f5f5f7', '#a1a1aa', '#111116', '#8b5cf6', '#3b82f6', '#22d3ee', '#22c55e', '#f59e0b', '#ef4444', '#ec4899'];

/** `<input type=color>` only accepts #rrggbb; templates may use rgba. */
function toHex(color: string): string {
  if (/^#[0-9a-f]{6}/i.test(color)) return color.slice(0, 7);
  if (/^#[0-9a-f]{3}$/i.test(color)) return `#${[...color.slice(1)].map((c) => c + c).join('')}`;
  const rgb = color.match(/\d+/g);
  return rgb ? `#${rgb.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : '#000000';
}

export function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <div className="color">
          <input id={id} type="color" value={toHex(value)} onChange={(e) => onChange(e.target.value)} />
          <div className="swatches">
            {SWATCHES.map((c) => (
              <button key={c} style={{ background: c }} aria-label={`${label} ${c}`} onClick={() => onChange(c)} />
            ))}
          </div>
        </div>
      )}
    </Field>
  );
}

export function FillField({ label, value, onChange }: { label: string; value: Fill; onChange: (v: Fill) => void }) {
  return (
    <div className="fill-field">
      <Field label={`${label} style`}>
        {(id) => (
          <select
            id={id}
            value={value.type}
            onChange={(e) =>
              onChange(
                e.target.value === 'solid'
                  ? { type: 'solid', color: value.type === 'linear' ? value.from : value.color }
                  : { type: 'linear', from: value.type === 'solid' ? value.color : value.from, to: '#3b82f6', angle: 90 },
              )
            }
          >
            <option value="solid">Solid color</option>
            <option value="linear">Gradient</option>
          </select>
        )}
      </Field>
      {value.type === 'solid' ? (
        <ColorField label={`${label} color`} value={value.color} onChange={(color) => onChange({ type: 'solid', color })} />
      ) : (
        <>
          <ColorField label={`${label} from`} value={value.from} onChange={(from) => onChange({ ...value, from })} />
          <ColorField label={`${label} to`} value={value.to} onChange={(to) => onChange({ ...value, to })} />
          <Slider label="Gradient angle" value={value.angle} min={0} max={360} onChange={(angle) => onChange({ ...value, angle })} />
        </>
      )}
    </div>
  );
}

export function Slider({ label, value, onChange, min, max, step = 1 }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number }) {
  return (
    <Field label={`${label}: ${Math.round(value * 100) / 100}`}>
      {(id) => <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />}
    </Field>
  );
}

export function Select<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onChange: (v: T) => void }) {
  return (
    <Field label={label}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)}>
          {options.map(([v, text]) => (
            <option key={v} value={v}>
              {text}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

export const NUMBER_FORMATS = [
  ['full', '1,000'],
  ['compact', '1K'],
  ['plain', '1000'],
] as const;

export function GoalFields({ goal, onChange }: { goal: Goal; onChange: (goal: Goal) => void }) {
  return (
    <div className="goal-fields">
      <Field label="Goal title">{(id) => <input id={id} value={goal.title} maxLength={120} onChange={(e) => onChange({ ...goal, title: e.target.value })} />}</Field>
      <div className="row">
        <NumberField label="Current subscribers" value={goal.current} min={0} max={1e10} onChange={(v) => onChange({ ...goal, current: Math.floor(v) })} />
        <NumberField label="Goal" value={goal.target} min={1} max={1e10} onChange={(v) => onChange({ ...goal, target: Math.floor(v) })} />
      </div>
      <div className="meter" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentOf(goal.current, goal.target)}>
        <div style={{ width: `${percentOf(goal.current, goal.target)}%` }} />
      </div>
      <p className="hint">{percentOf(goal.current, goal.target)}% of your goal. Values you type here stay in your design.</p>
    </div>
  );
}
