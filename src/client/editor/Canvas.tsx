import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { resizeBox, rotatePoint, type Handle } from '../../shared/geometry';
import { renderSvg } from '../../shared/render';
import { SAFE_AREAS, type Design, type DesignElement } from '../../shared/types';

const HANDLES: Handle[] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

interface Drag {
  mode: 'move' | 'rotate' | 'resize';
  /** Set when resizing. */
  handle: Handle;
  start: { x: number; y: number };
  el: DesignElement;
  before: Design;
}

interface Props {
  design: Design;
  zoom: number;
  selectedId: string | null;
  guides: boolean;
  onSelect: (id: string | null) => void;
  onPreview: (design: Design) => void;
  onCommit: (before: Design) => void;
  onEditText: () => void;
}

export function Canvas({ design, zoom, selectedId, guides, onSelect, onPreview, onCommit, onEditText }: Props) {
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<Drag | null>(null);
  const [snap, setSnap] = useState<{ x?: number; y?: number }>({});
  const selected = design.elements.find((el) => el.id === selectedId && !el.hidden);

  // Fonts load lazily; repaint once they arrive.
  const [, setFontTick] = useState(0);
  useEffect(() => {
    const repaint = () => setFontTick((n) => n + 1);
    document.fonts.addEventListener('loadingdone', repaint);
    return () => document.fonts.removeEventListener('loadingdone', repaint);
  }, []);

  const toDesign = (e: PointerEvent) => {
    const rect = svg.current!.getBoundingClientRect();
    return { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
  };

  function start(e: PointerEvent, el: DesignElement, mode: Drag['mode'], handle?: Handle) {
    e.stopPropagation();
    if (e.button !== 0) return;
    onSelect(el.id);
    if (el.locked) return;
    svg.current!.setPointerCapture(e.pointerId);
    drag.current = { mode, handle: handle ?? [0, 0], start: toDesign(e), el, before: design };
  }

  function move(e: PointerEvent) {
    const d = drag.current;
    if (!d) return;
    const p = toDesign(e);
    let el: DesignElement = d.el;
    const guidesHit: { x?: number; y?: number } = {};

    if (d.mode === 'move') {
      let x = d.el.x + p.x - d.start.x;
      let y = d.el.y + p.y - d.start.y;
      if (!e.altKey) {
        const threshold = 8 / zoom;
        const safe = design.kind === 'banner' ? SAFE_AREAS[0] : { width: design.width, height: design.height };
        const left = (design.width - safe.width) / 2;
        const top = (design.height - safe.height) / 2;
        const snapAxis = (pos: number, size: number, targets: number[]) => {
          for (const target of targets) {
            for (const offset of [size / 2, 0, size]) {
              if (Math.abs(pos + offset - target) < threshold) return { pos: target - offset, target };
            }
          }
          return { pos, target: undefined };
        };
        const sx = snapAxis(x, d.el.width, [design.width / 2, left, left + safe.width]);
        const sy = snapAxis(y, d.el.height, [design.height / 2, top, top + safe.height]);
        x = sx.pos;
        y = sy.pos;
        guidesHit.x = sx.target;
        guidesHit.y = sy.target;
      }
      el = { ...d.el, x: Math.round(x), y: Math.round(y) };
    } else if (d.mode === 'rotate') {
      const cx = d.el.x + d.el.width / 2;
      const cy = d.el.y + d.el.height / 2;
      let angle = (Math.atan2(p.y - cy, p.x - cx) * 180) / Math.PI + 90;
      if (angle > 180) angle -= 360;
      if (e.shiftKey) angle = Math.round(angle / 15) * 15;
      el = { ...d.el, rotation: Math.round(angle) };
    } else {
      const corner = d.handle[0] !== 0 && d.handle[1] !== 0;
      // Corners keep proportions for text and images; Shift inverts that.
      const keep = corner && (d.el.type === 'text' || d.el.type === 'image') !== e.shiftKey;
      const box = resizeBox(d.el, d.handle, p, keep);
      el = { ...d.el, ...box };
      if (el.type === 'text' && d.el.type === 'text' && keep) {
        el.fontSize = Math.max(4, Math.min(1000, Math.round((d.el.fontSize * box.width) / d.el.width)));
      }
    }

    setSnap(guidesHit);
    onPreview({ ...d.before, elements: d.before.elements.map((item) => (item.id === el.id ? el : item)) });
  }

  function end() {
    if (!drag.current) return;
    onCommit(drag.current.before);
    drag.current = null;
    setSnap({});
  }

  const px = 1 / zoom;
  const { width, height } = design;
  const html = renderSvg(design, { idPrefix: 'canvas' });

  return (
    <div className={`canvas ${design.kind === 'overlay' ? 'checker' : ''}`} style={{ width: width * zoom, height: height * zoom }}>
      <div className="canvas-art" dangerouslySetInnerHTML={{ __html: html }} />
      <svg
        ref={svg}
        className="canvas-ui"
        viewBox={`0 0 ${width} ${height}`}
        onPointerDown={() => onSelect(null)}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        aria-label="Design canvas. Select a layer, then drag it or use the arrow keys."
      >
        {design.elements.map((el) =>
          el.hidden ? null : (
            <rect
              key={el.id}
              data-element={el.name}
              className={el.locked ? 'hit locked' : 'hit'}
              x={el.x}
              // Thin lines still need a grabbable target.
              y={el.y - Math.max(0, (14 * px - el.height) / 2)}
              width={el.width}
              height={Math.max(el.height, 14 * px)}
              strokeWidth={px}
              transform={`rotate(${el.rotation} ${el.x + el.width / 2} ${el.y + el.height / 2})`}
              // Locked layers let clicks through; pick them from the layer list.
              onPointerDown={el.locked ? undefined : (e) => start(e, el, 'move')}
              onDoubleClick={el.type === 'text' ? onEditText : undefined}
            />
          ),
        )}

        {guides && design.kind === 'banner' && (
          <g className="safe-guides">
            {SAFE_AREAS.map((area) => (
              <g key={area.id} className={`guide-${area.id}`}>
                <rect x={(width - area.width) / 2 + px} y={(height - area.height) / 2} width={area.width - 2 * px} height={area.height} strokeWidth={1.5 * px} strokeDasharray={`${6 * px} ${5 * px}`} />
                <text x={(width - area.width) / 2 + 6 * px} y={(height - area.height) / 2 + (area.id === 'tablet' ? area.height + 13 * px : -6 * px)} fontSize={10 * px}>
                  {area.id === 'desktop' ? 'Desktop' : area.label}
                </text>
              </g>
            ))}
          </g>
        )}

        {snap.x !== undefined && <line className="snap" x1={snap.x} y1={0} x2={snap.x} y2={height} strokeWidth={px} />}
        {snap.y !== undefined && <line className="snap" x1={0} y1={snap.y} x2={width} y2={snap.y} strokeWidth={px} />}

        {selected && (
          <g className="selection" transform={`rotate(${selected.rotation} ${selected.x + selected.width / 2} ${selected.y + selected.height / 2})`}>
            <rect x={selected.x} y={selected.y} width={selected.width} height={selected.height} strokeWidth={1.5 * px} />
            {!selected.locked && (
              <>
                <line x1={selected.x + selected.width / 2} y1={selected.y} x2={selected.x + selected.width / 2} y2={selected.y - 26 * px} strokeWidth={px} />
                <circle className="rotate-handle" data-handle="rotate" cx={selected.x + selected.width / 2} cy={selected.y - 26 * px} r={6 * px} strokeWidth={1.5 * px} onPointerDown={(e) => start(e, selected, 'rotate')} />
                {HANDLES.map(([hx, hy]) => (
                  <rect
                    key={`${hx}${hy}`}
                    className="handle"
                    data-handle={`${hx},${hy}`}
                    x={selected.x + ((hx + 1) * selected.width) / 2 - 5 * px}
                    y={selected.y + ((hy + 1) * selected.height) / 2 - 5 * px}
                    width={10 * px}
                    height={10 * px}
                    rx={2 * px}
                    strokeWidth={1.5 * px}
                    style={{ cursor: cursorFor([hx, hy], selected.rotation) }}
                    onPointerDown={(e) => start(e, selected, 'resize', [hx, hy])}
                  />
                ))}
              </>
            )}
          </g>
        )}
      </svg>
    </div>
  );
}

function cursorFor([hx, hy]: Handle, rotation: number) {
  const d = rotatePoint({ x: hx, y: hy }, rotation);
  const angle = (((Math.atan2(d.y, d.x) * 180) / Math.PI) + 180) % 180;
  if (angle < 22.5 || angle >= 157.5) return 'ew-resize';
  if (angle < 67.5) return 'nwse-resize';
  if (angle < 112.5) return 'ns-resize';
  return 'nesw-resize';
}
