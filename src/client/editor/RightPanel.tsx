import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical, Copy, Lock, LockOpen, Trash2 } from 'lucide-react';
import type { RefObject } from 'react';
import { FONTS, SAFE_AREAS, type Design, type DesignElement, type FontFamily } from '../../shared/types';
import { Field, NumberField } from '../components/ui';
import { ColorField, FillField, GoalFields, NUMBER_FORMATS, Select, Slider } from './controls';

interface Props {
  design: Design;
  element: DesignElement | undefined;
  update: (next: Design, key?: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  textRef: RefObject<HTMLTextAreaElement | null>;
}

const FONT_OPTIONS = FONTS.map((f) => [f.family, f.family] as const);

export function RightPanel({ design, element: el, update, onDuplicate, onDelete, textRef }: Props) {
  if (!el) {
    return (
      <aside className="right">
        <h3>{design.kind === 'banner' ? 'Banner' : 'Overlay'}</h3>
        {design.kind === 'banner' ? (
          <p className="hint">2560 × 1440 px. Keep text inside the “All devices” guide so phones don’t crop it.</p>
        ) : (
          <div className="row">
            <NumberField label="Width" value={design.width} min={100} max={2560} onChange={(width) => update({ ...design, width: Math.round(width) }, 'canvas-w')} />
            <NumberField label="Height" value={design.height} min={50} max={1440} onChange={(height) => update({ ...design, height: Math.round(height) }, 'canvas-h')} />
          </div>
        )}
        <h4>Goal</h4>
        <GoalFields goal={design.goal} onChange={(goal) => update({ ...design, goal }, 'goal')} />
        <p className="hint">Select an element on the canvas to edit it.</p>
      </aside>
    );
  }

  // One undo step per property while it is being dragged or typed.
  const set = (change: Record<string, unknown>) =>
    update(
      { ...design, elements: design.elements.map((item) => (item.id === el.id ? ({ ...item, ...change } as DesignElement) : item)) },
      `${el.id}:${Object.keys(change).join()}`,
    );

  const safe = design.kind === 'banner' ? SAFE_AREAS[0] : design;
  const left = (design.width - safe.width) / 2;
  const top = (design.height - safe.height) / 2;
  const align = [
    ['Align left', AlignStartVertical, { x: left }],
    ['Center horizontally', AlignCenterVertical, { x: (design.width - el.width) / 2 }],
    ['Align right', AlignEndVertical, { x: left + safe.width - el.width }],
    ['Align top', AlignStartHorizontal, { y: top }],
    ['Center vertically', AlignCenterHorizontal, { y: (design.height - el.height) / 2 }],
    ['Align bottom', AlignEndHorizontal, { y: top + safe.height - el.height }],
  ] as const;

  return (
    <aside className="right">
      <div className="panel-head">
        <h3>{el.name}</h3>
        <button className="icon-btn" aria-label="Duplicate" title="Duplicate (Ctrl+D)" onClick={onDuplicate}><Copy size={16} /></button>
        <button className="icon-btn" aria-label={el.locked ? 'Unlock' : 'Lock'} title={el.locked ? 'Unlock' : 'Lock'} onClick={() => set({ locked: !el.locked })}>
          {el.locked ? <Lock size={16} /> : <LockOpen size={16} />}
        </button>
        <button className="icon-btn danger" aria-label="Delete" title="Delete" disabled={el.locked} onClick={onDelete}><Trash2 size={16} /></button>
      </div>

      <fieldset disabled={el.locked}>
        {el.type === 'text' && (
          <section>
            <Field label="Text">
              {(id) => <textarea ref={textRef} id={id} rows={3} maxLength={500} value={el.text} onChange={(e) => set({ text: e.target.value })} />}
            </Field>
            <Select label="Font" value={el.font} options={FONT_OPTIONS} onChange={(font: FontFamily) => set({ font })} />
            <div className="row">
              <NumberField label="Size" value={el.fontSize} min={4} max={1000} onChange={(fontSize) => set({ fontSize })} />
              <Select label="Weight" value={String(el.fontWeight)} options={(FONTS.find((f) => f.family === el.font)?.weights ?? [400]).map((w) => [String(w), w === 400 ? 'Regular' : w === 700 ? 'Bold' : 'Extra bold'] as const)} onChange={(w) => set({ fontWeight: Number(w) })} />
            </div>
            <Select label="Text alignment" value={el.align} options={[['left', 'Left'], ['center', 'Center'], ['right', 'Right']]} onChange={(a) => set({ align: a })} />
            <label className="check"><input type="checkbox" checked={el.italic} onChange={(e) => set({ italic: e.target.checked })} /> Italic</label>
            <label className="check"><input type="checkbox" checked={el.uppercase} onChange={(e) => set({ uppercase: e.target.checked })} /> Uppercase</label>
            <Slider label="Letter spacing" value={el.letterSpacing} min={-10} max={60} onChange={(letterSpacing) => set({ letterSpacing })} />
            <Slider label="Line height" value={el.lineHeight} min={0.8} max={2.5} step={0.05} onChange={(lineHeight) => set({ lineHeight })} />
            <Select label="Number format" value={el.numberFormat} options={NUMBER_FORMATS} onChange={(numberFormat) => set({ numberFormat })} />
            <FillField label="Text" value={el.fill} onChange={(fill) => set({ fill })} />
          </section>
        )}

        {el.type === 'progress' && (
          <section>
            <FillField label="Bar fill" value={el.fill} onChange={(fill) => set({ fill })} />
            <FillField label="Bar background" value={el.track} onChange={(track) => set({ track })} />
            <Slider label="Corner radius" value={el.radius} min={0} max={Math.ceil(el.height / 2)} onChange={(radius) => set({ radius })} />
            <Select label="Label" value={el.label} options={[['none', 'None'], ['percent', 'Percentage'], ['count', 'Count / goal']]} onChange={(label) => set({ label })} />
            {el.label !== 'none' && (
              <>
                <Select label="Label position" value={el.labelPosition} options={[['inside', 'Inside'], ['above', 'Above'], ['below', 'Below']]} onChange={(labelPosition) => set({ labelPosition })} />
                <Select label="Font" value={el.font} options={FONT_OPTIONS} onChange={(font: FontFamily) => set({ font })} />
                <NumberField label="Font size" value={el.fontSize} min={4} max={500} onChange={(fontSize) => set({ fontSize })} />
                <ColorField label="Label color" value={el.labelColor} onChange={(labelColor) => set({ labelColor })} />
                <Select label="Number format" value={el.numberFormat} options={NUMBER_FORMATS} onChange={(numberFormat) => set({ numberFormat })} />
              </>
            )}
          </section>
        )}

        {(el.type === 'rect' || el.type === 'ellipse' || el.type === 'line') && (
          <section>
            <FillField label="Shape" value={el.fill} onChange={(fill) => set({ fill })} />
            {el.type !== 'ellipse' && <Slider label="Corner radius" value={el.radius} min={0} max={Math.ceil(Math.min(el.width, el.height) / 2)} onChange={(radius) => set({ radius })} />}
            {el.type !== 'line' && (
              <>
                <Slider label="Border width" value={el.stroke?.width ?? 0} min={0} max={40} onChange={(width) => set({ stroke: width ? { color: el.stroke?.color ?? '#ffffff', width } : undefined })} />
                {el.stroke && <ColorField label="Border color" value={el.stroke.color} onChange={(color) => set({ stroke: { ...el.stroke!, color } })} />}
              </>
            )}
          </section>
        )}

        {el.type === 'image' && (
          <section>
            <Select label="Fit" value={el.fit} options={[['cover', 'Fill box (crop)'], ['contain', 'Fit inside']]} onChange={(fit) => set({ fit })} />
            <Slider label="Corner radius" value={el.radius} min={0} max={Math.ceil(Math.min(el.width, el.height) / 2)} onChange={(radius) => set({ radius })} />
          </section>
        )}

        <section>
          <h4>Position and size</h4>
          <div className="row">
            <NumberField label="X" value={el.x} onChange={(x) => set({ x })} />
            <NumberField label="Y" value={el.y} onChange={(y) => set({ y })} />
          </div>
          <div className="row">
            <NumberField label="W" value={el.width} min={1} onChange={(width) => set({ width })} />
            <NumberField label="H" value={el.height} min={1} onChange={(height) => set({ height })} />
          </div>
          <div className="align-row">
            {align.map(([label, Icon, change]) => (
              <button key={label} className="icon-btn" aria-label={label} title={label} onClick={() => set(Object.fromEntries(Object.entries(change).map(([k, v]) => [k, Math.round(v)])))}>
                <Icon size={16} />
              </button>
            ))}
          </div>
          <Slider label="Rotation" value={el.rotation} min={-180} max={180} onChange={(rotation) => set({ rotation })} />
          <Slider label="Opacity" value={el.opacity} min={0} max={1} step={0.01} onChange={(opacity) => set({ opacity })} />
        </section>

        <section>
          <h4>Effects</h4>
          <label className="check">
            <input type="checkbox" checked={!!el.shadow} onChange={(e) => set({ shadow: e.target.checked ? { color: '#000000', blur: 20, x: 0, y: 6 } : undefined })} />
            Shadow / glow
          </label>
          {el.shadow && (
            <>
              <ColorField label="Shadow color" value={el.shadow.color} onChange={(color) => set({ shadow: { ...el.shadow!, color } })} />
              <Slider label="Blur" value={el.shadow.blur} min={0} max={100} onChange={(blur) => set({ shadow: { ...el.shadow!, blur } })} />
              <Slider label="Offset X" value={el.shadow.x} min={-40} max={40} onChange={(x) => set({ shadow: { ...el.shadow!, x } })} />
              <Slider label="Offset Y" value={el.shadow.y} min={-40} max={40} onChange={(y) => set({ shadow: { ...el.shadow!, y } })} />
            </>
          )}
          <Select
            label={design.kind === 'banner' ? 'Preview animation (not in PNG)' : 'Animation'}
            value={el.animation ?? 'none'}
            options={[['none', 'None'], ['fade', 'Fade in'], ['rise', 'Rise in'], ['pulse', 'Pulse']]}
            onChange={(animation) => set({ animation })}
          />
        </section>
      </fieldset>
    </aside>
  );
}
