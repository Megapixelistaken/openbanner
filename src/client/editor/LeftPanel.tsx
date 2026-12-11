import { Circle, Eye, EyeOff, Goal, Image, Layers, LayoutTemplate, Lock, LockOpen, Minus, PaintBucket, Shapes, Square, Trash2, Type, ChevronUp, ChevronDown, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { centred, gradient, imageElement, progressElement, shapeElement, solid, textElement } from '../../shared/factory';
import { OVERLAY_PRESETS, TEMPLATES, type Template } from '../../shared/templates';
import type { Design, DesignElement, Fill } from '../../shared/types';
import { DesignPreview, useToast } from '../components/ui';
import { errorMessage } from '../lib/api';
import { prepareImage } from '../lib/export';
import { ColorField, FillField, GoalFields, Slider } from './controls';

const TABS = [
  ['templates', 'Templates', LayoutTemplate],
  ['text', 'Text', Type],
  ['images', 'Images', Image],
  ['shapes', 'Shapes', Shapes],
  ['goal', 'Subscribers', Goal],
  ['background', 'Background', PaintBucket],
  ['layers', 'Layers', Layers],
] as const;
type Tab = (typeof TABS)[number][0];

const BACKGROUNDS: Fill[] = [
  solid('#111116'),
  solid('#fafaf9'),
  gradient('#2e1065', '#5b21b6', 120),
  gradient('#020617', '#0b1b3a', 180),
  gradient('#0f172a', '#334155', 135),
  gradient('#4c0519', '#9f1239', 120),
  gradient('#052e16', '#166534', 135),
  gradient('#7c2d12', '#f59e0b', 45),
];

interface Props {
  design: Design;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  update: (next: Design, key?: string) => void;
  add: (el: DesignElement) => void;
  onTemplate: (template: Template) => void;
  onOwnBanner: () => void;
}

export function LeftPanel({ design, selectedId, onSelect, update, add, onTemplate, onOwnBanner }: Props) {
  const banner = design.kind === 'banner';
  const [tab, setTab] = useState<Tab | null>(() => (window.innerWidth > 900 ? 'templates' : null));
  const toast = useToast();
  const imageInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);

  const scale = banner ? 1 : 0.4;
  const place = (el: DesignElement, dy = 0) => add(centred(el, design, dy));
  const text = (content: string, size: number, extra: Parameters<typeof textElement>[0] = {}) =>
    place(
      textElement({
        text: content,
        fontSize: Math.round(size * scale),
        width: Math.round(Math.min(design.width * 0.9, 1100 * scale)),
        height: Math.round(size * scale * 1.5),
        ...extra,
      }),
    );
  const bar = () =>
    place(progressElement({ width: Math.round(1000 * scale), height: Math.round(48 * scale), radius: Math.round(24 * scale), fontSize: Math.round(30 * scale) }));

  async function upload(file: File | undefined, asBackground: boolean) {
    if (!file) return;
    try {
      const img = await prepareImage(file);
      if (asBackground) {
        update({ ...design, background: { ...design.background, image: img.src, opacity: 1 } });
      } else {
        const fit = Math.min(1, 800 / img.width, 420 / img.height);
        place(imageElement(img.src, { width: Math.round(img.width * fit), height: Math.round(img.height * fit), name: file.name.slice(0, 60) }));
      }
    } catch (e) {
      toast(errorMessage(e), 'error');
    }
  }

  function reorder(id: string, toIndex: number) {
    const elements = [...design.elements];
    const from = elements.findIndex((el) => el.id === id);
    if (from < 0 || toIndex < 0 || toIndex >= elements.length || from === toIndex) return;
    elements.splice(toIndex, 0, ...elements.splice(from, 1));
    update({ ...design, elements });
  }

  const patch = (id: string, change: Partial<DesignElement>) =>
    update({ ...design, elements: design.elements.map((el) => (el.id === id ? ({ ...el, ...change } as DesignElement) : el)) });

  return (
    <aside className="left">
      <nav className="tabs" aria-label="Editor tools">
        {TABS.filter(([id]) => banner || id !== 'images').map(([id, label, Icon]) => (
          <button key={id} className={tab === id ? 'active' : ''} aria-pressed={tab === id} onClick={() => setTab(tab === id && window.innerWidth <= 900 ? null : id)}>
            <Icon size={18} />
            <span>{id === 'templates' && !banner ? 'Presets' : label}</span>
          </button>
        ))}
      </nav>

      {tab && (
        <div className="drawer">
          {tab === 'templates' && (
            <>
              <h3>{banner ? 'Templates' : 'Overlay presets'}</h3>
              {banner && <button className="btn primary" onClick={onOwnBanner}><Upload size={16} /> Use my own banner</button>}
              <p className="hint">Applying one replaces the canvas. Undo brings it back.</p>
              {(banner ? TEMPLATES : OVERLAY_PRESETS).map((t) => (
                <button key={t.id} className="thumb" onClick={() => onTemplate(t)}>
                  <DesignPreview design={t.design} label={t.name} />
                  <span>{t.name}</span>
                </button>
              ))}
            </>
          )}

          {tab === 'text' && (
            <>
              <h3>Add text</h3>
              <button className="btn" onClick={() => text('Heading', 130)}>Heading</button>
              <button className="btn" onClick={() => text('Subheading', 64, { fontWeight: 400 })}>Subheading</button>
              <button className="btn" onClick={() => text('Body text', 38, { fontWeight: 400 })}>Body text</button>
              <p className="hint">Double-click text on the canvas to edit its words.</p>
            </>
          )}

          {tab === 'images' && (
            <>
              <h3>Images</h3>
              <button className="btn primary" onClick={() => imageInput.current?.click()}>
                <Upload size={16} /> Upload image
              </button>
              <input ref={imageInput} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { void upload(e.target.files?.[0], false); e.target.value = ''; }} />
              <p className="hint">PNG, JPEG or WebP. Large files are resized and compressed in your browser.</p>
            </>
          )}

          {tab === 'shapes' && (
            <>
              <h3>Shapes</h3>
              <button className="btn" onClick={() => place(shapeElement('rect', { width: 400 * scale, height: 240 * scale, radius: 24 * scale }))}><Square size={16} /> Rectangle</button>
              <button className="btn" onClick={() => place(shapeElement('ellipse', { width: 300 * scale, height: 300 * scale }))}><Circle size={16} /> Circle</button>
              <button className="btn" onClick={() => place(shapeElement('line', { width: 600 * scale }))}><Minus size={16} /> Line</button>
            </>
          )}

          {tab === 'goal' && (
            <>
              <h3>Subscriber goal</h3>
              <GoalFields goal={design.goal} onChange={(goal) => update({ ...design, goal }, 'goal')} />
              <h4>Add to canvas</h4>
              <button className="btn" onClick={() => text('{title}', 56)}>Goal title</button>
              <button className="btn" onClick={bar}>Progress bar</button>
              <button className="btn" onClick={() => text('{current}', 120)}>Subscriber count</button>
              <button className="btn" onClick={() => text('{goal}', 120)}>Goal count</button>
              <button className="btn" onClick={() => text('{current} / {goal}', 52)}>Count / goal</button>
              <button className="btn" onClick={() => text('{percent}%', 72)}>Percentage label</button>
              <button className="btn" onClick={() => text('Only {remaining} to go!', 48, { fontWeight: 400 })}>Milestone text</button>
              <p className="hint">Words in braces are live: {'{current} {goal} {percent} {remaining} {title}'}.</p>
            </>
          )}

          {tab === 'background' && (
            <>
              <h3>Background</h3>
              <div className="bg-swatches">
                {BACKGROUNDS.map((fill, i) => (
                  <button
                    key={i}
                    aria-label={`Background preset ${i + 1}`}
                    style={{ background: fill.type === 'solid' ? fill.color : `linear-gradient(${fill.angle}deg, ${fill.from}, ${fill.to})` }}
                    onClick={() => update({ ...design, background: { ...design.background, fill, image: undefined, opacity: banner ? 1 : design.background.opacity || 0.9 } })}
                  />
                ))}
              </div>
              <FillField label="Background" value={design.background.fill} onChange={(fill) => update({ ...design, background: { ...design.background, fill, opacity: banner ? 1 : design.background.opacity || 0.9 } }, 'bg-fill')} />
              {banner ? (
                <>
                  <button className="btn" onClick={() => bgInput.current?.click()}><Upload size={16} /> Background image</button>
                  <input ref={bgInput} type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={(e) => { void upload(e.target.files?.[0], true); e.target.value = ''; }} />
                  {design.background.image && (
                    <button className="btn" onClick={() => update({ ...design, background: { ...design.background, image: undefined } })}>Remove image</button>
                  )}
                </>
              ) : (
                <>
                  <Slider label="Panel opacity" value={design.background.opacity} min={0} max={1} step={0.01} onChange={(opacity) => update({ ...design, background: { ...design.background, opacity } }, 'bg-opacity')} />
                  <Slider label="Corner radius" value={design.background.radius} min={0} max={200} onChange={(radius) => update({ ...design, background: { ...design.background, radius } }, 'bg-radius')} />
                  <p className="hint">Opacity 0 is fully transparent in OBS.</p>
                </>
              )}
              {!banner && <ColorField label="Panel color" value={design.background.fill.type === 'solid' ? design.background.fill.color : design.background.fill.from} onChange={(color) => update({ ...design, background: { ...design.background, fill: solid(color), opacity: design.background.opacity || 0.9 } }, 'bg-color')} />}
            </>
          )}

          {tab === 'layers' && (
            <>
              <h3>Layers</h3>
              {design.elements.length === 0 && <p className="hint">Nothing here yet. Add text, shapes or subscriber elements.</p>}
              <ul className="layers">
                {design.elements.map((el, index) => ({ el, index })).reverse().map(({ el, index }) => (
                  <li
                    key={el.id}
                    className={el.id === selectedId ? 'active' : ''}
                    draggable
                    onDragStart={(e) => { setDragId(el.id); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', el.id); }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => { e.preventDefault(); if (dragId) reorder(dragId, index); setDragId(null); }}
                  >
                    <button className="layer-name" onClick={() => onSelect(el.id)}>
                      {el.type === 'text' ? el.text.split('\n')[0] || el.name : el.name}
                    </button>
                    <button className="icon-btn" aria-label="Bring forward" onClick={() => reorder(el.id, index + 1)}><ChevronUp size={14} /></button>
                    <button className="icon-btn" aria-label="Send backward" onClick={() => reorder(el.id, index - 1)}><ChevronDown size={14} /></button>
                    <button className="icon-btn" aria-label={el.hidden ? 'Show layer' : 'Hide layer'} onClick={() => patch(el.id, { hidden: !el.hidden })}>{el.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</button>
                    <button className="icon-btn" aria-label={el.locked ? 'Unlock layer' : 'Lock layer'} onClick={() => patch(el.id, { locked: !el.locked })}>{el.locked ? <Lock size={14} /> : <LockOpen size={14} />}</button>
                    <button className="icon-btn" aria-label="Delete layer" disabled={el.locked} onClick={() => update({ ...design, elements: design.elements.filter((x) => x.id !== el.id) })}><Trash2 size={14} /></button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
