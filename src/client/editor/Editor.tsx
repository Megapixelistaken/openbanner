import { Download, Eye, Grid3x3, Link2, Redo2, Save, SlidersHorizontal, Undo2, Upload, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { blankDesign, uid } from '../../shared/factory';
import { historyReducer, initHistory, type History, type HistoryAction } from '../../shared/history';
import { OVERLAY_PRESETS, TEMPLATES, type Template } from '../../shared/templates';
import type { Design, DesignElement } from '../../shared/types';
import { useCelebrate } from '../components/Celebrate';
import { SiteHeader } from '../components/Layout';
import { useToast } from '../components/ui';
import { errorMessage } from '../lib/api';
import { download, renderBanner } from '../lib/export';
import { useSession } from '../lib/session';
import { storeFor } from '../lib/storage';
import { Canvas } from './Canvas';
import { LeftPanel } from './LeftPanel';
import { OwnBannerDialog } from './OwnBanner';
import { OverlayDialog, PreviewDialog, PublishDialog, syncOverlay } from './dialogs';
import { RightPanel } from './RightPanel';

interface Loaded {
  id?: string;
  name: string;
  design: Design;
}

/** Resolves ?id= / ?template= before mounting the studio, so history starts clean. */
export function Editor({ kind }: { kind: Design['kind'] }) {
  const [params] = useSearchParams();
  const { signedIn, loading } = useSession();
  const [loaded, setLoaded] = useState<(Loaded & { key: string }) | null>(null);
  const toast = useToast();
  const id = params.get('id') ?? undefined;
  const templateId = params.get('template') ?? undefined;
  const key = `${kind}:${id ?? ''}:${templateId ?? ''}`;
  const savedId = useRef<string>(undefined);

  useEffect(() => {
    // Saving a new design rewrites the URL; the studio already holds that design.
    if (loading || (id && id === savedId.current)) return;
    let cancelled = false;
    const fresh = (): Loaded => {
      const list = kind === 'banner' ? TEMPLATES : OVERLAY_PRESETS;
      const template = list.find((t) => t.id === templateId) ?? list[0]!;
      return {
        name: templateId || kind === 'overlay' ? template.name : 'Untitled banner',
        design: templateId || kind === 'overlay' ? structuredClone(template.design) : { ...blankDesign('banner'), elements: structuredClone(template.design.elements), background: structuredClone(template.design.background) },
      };
    };
    (async () => {
      let next: Loaded | null = null;
      if (id) {
        try {
          next = await storeFor(id, signedIn).get(id);
          if (!next) toast('That design was not found. Starting a new one.', 'error');
        } catch (e) {
          toast(errorMessage(e), 'error');
        }
      }
      if (!cancelled) setLoaded({ ...(next ?? fresh()), key });
    })();
    return () => void (cancelled = true);
  }, [key, loading, signedIn]);

  if (!loaded) return <div className="editor-loading" aria-busy="true"><div className="skeleton" /></div>;
  return <Studio key={loaded.key} initial={loaded} onCreated={(newId) => (savedId.current = newId)} />;
}

function Studio({ initial, onCreated }: { initial: Loaded; onCreated: (id: string) => void }) {
  const wantsOwn = useSearchParams()[0].has('own');
  const [history, dispatch] = useReducer(
    historyReducer as (s: History<Design>, a: HistoryAction<Design>) => History<Design>,
    initial.design,
    initHistory<Design>,
  );
  const design = history.present;
  const kind = design.kind;
  const [name, setName] = useState(initial.name);
  const [designId, setDesignId] = useState(initial.id);
  const [saved, setSaved] = useState({ design: initial.id ? initial.design : null, name: initial.name });
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [guides, setGuides] = useState(true);
  const [zoom, setZoom] = useState<number | 'fit'>('fit');
  const [fitZoom, setFitZoom] = useState(0.3);
  const [dialog, setDialog] = useState<'preview' | 'publish' | 'overlay' | 'own' | null>(wantsOwn && initial.design.kind === 'banner' ? 'own' : null);
  const [busy, setBusy] = useState(false);
  const [inspector, setInspector] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const { signedIn } = useSession();
  const toast = useToast();
  const celebrate = useCelebrate();
  const navigate = useNavigate();
  const scale = zoom === 'fit' ? fitZoom : zoom;
  const element = design.elements.find((el) => el.id === selectedId);
  const dirty = saved.design !== design || saved.name !== name;

  useLayoutEffect(() => {
    const node = viewport.current!;
    const measure = () => setFitZoom(Math.max(0.05, Math.min((node.clientWidth - 48) / design.width, (node.clientHeight - 48) / design.height, 1)));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [design.width, design.height]);

  const update = (value: Design, key?: string) => dispatch({ type: 'set', value, key, now: Date.now() });

  function add(el: DesignElement) {
    if (design.elements.length >= 150) return toast('A design can hold up to 150 elements.', 'error');
    update({ ...design, elements: [...design.elements, el] });
    setSelectedId(el.id);
  }

  function duplicate() {
    if (element) add({ ...structuredClone(element), id: uid(), x: element.x + 30, y: element.y + 30, locked: false });
  }

  function remove() {
    if (!element || element.locked) return;
    update({ ...design, elements: design.elements.filter((el) => el.id !== element.id) });
    setSelectedId(null);
  }

  function applyTemplate(template: Template) {
    update({ ...structuredClone(template.design), goal: design.goal });
    setSelectedId(null);
  }

  async function save() {
    setSaving(true);
    try {
      const store = storeFor(designId, signedIn);
      const record = await store.save({ id: designId, name: name.trim() || 'Untitled', design });
      // The server swaps inline images for asset URLs; adopt that without a new undo step.
      if (store.kind === 'cloud') dispatch({ type: 'preview', value: record.design });
      setSaved({ design: store.kind === 'cloud' ? record.design : design, name });
      if (record.id !== designId) {
        setDesignId(record.id);
        onCreated(record.id);
        navigate(`/editor/${kind}?id=${record.id}`, { replace: true });
      }
      const live = kind === 'overlay' ? await syncOverlay(record.id, record.name, record.design) : false;
      toast(live ? 'Saved. Your live overlay is updated.' : store.kind === 'cloud' ? 'Saved to your account.' : 'Saved in this browser.');
      return record.id;
    } catch (e) {
      toast(errorMessage(e), 'error');
      return undefined;
    } finally {
      setSaving(false);
    }
  }

  async function exportPng() {
    setBusy(true);
    try {
      const { png, jpeg } = await renderBanner(design);
      const file = (name.trim() || 'banner').replace(/[^\p{L}\p{N}_-]+/gu, '-').toLowerCase();
      const mb = (b: Blob) => `${(b.size / 1048576).toFixed(2)} MB`;
      if (jpeg) {
        download(jpeg, `${file}.jpg`);
        toast(`The PNG is ${mb(png)}, over YouTube’s 6 MB limit, so a ${mb(jpeg)} JPEG was downloaded instead.`, 'info');
      } else {
        download(png, `${file}.png`);
        if (png.size > 6 * 1048576) toast(`Downloaded, but ${mb(png)} is over YouTube’s 6 MB limit. Simplify images and try again.`, 'error');
        else toast(`Downloaded ${design.width}×${design.height} PNG (${mb(png)}).`);
      }
      if (jpeg || png.size <= 6 * 1048576) celebrate('Your banner is downloaded!');
    } catch (e) {
      toast(errorMessage(e), 'error');
    } finally {
      setBusy(false);
    }
  }

  // Keyboard shortcuts; the latest closure is read through a ref.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  keyHandler.current = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    if (mod && k === 's') {
      e.preventDefault();
      void save();
      return;
    }
    if (dialog || (e.target as HTMLElement).closest('input, textarea, select')) return;
    if (mod && k === 'z') {
      e.preventDefault();
      dispatch({ type: e.shiftKey ? 'redo' : 'undo' });
    } else if (mod && k === 'y') {
      e.preventDefault();
      dispatch({ type: 'redo' });
    } else if (mod && k === 'd') {
      e.preventDefault();
      duplicate();
    } else if (k === 'delete' || k === 'backspace') {
      remove();
    } else if (k === 'escape') {
      setSelectedId(null);
    } else if (element && !element.locked && k.startsWith('arrow')) {
      e.preventDefault();
      const step = e.shiftKey ? 10 : 1;
      const dx = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0;
      const dy = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0;
      update({ ...design, elements: design.elements.map((el) => (el.id === element.id ? { ...el, x: el.x + dx, y: el.y + dy } : el)) }, `nudge:${element.id}`);
    }
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!dirty || history.past.length === 0) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty, history.past.length]);

  const leave = (e: { preventDefault(): void }) => {
    if (dirty && history.past.length > 0 && !confirm('Leave without saving your changes?')) e.preventDefault();
  };

  return (
    <div className="studio-page">
    <SiteHeader onLeave={leave} />
    <div className={inspector ? 'editor show-inspector' : 'editor'}>
      <header className="toolbar">
        <input className="design-name" aria-label="Design name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        <span className="save-state">{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
        <div className="toolbar-group">
          <button className="icon-btn" aria-label="Undo" title="Undo (Ctrl+Z)" disabled={!history.past.length} onClick={() => dispatch({ type: 'undo' })}><Undo2 size={18} /></button>
          <button className="icon-btn" aria-label="Redo" title="Redo (Ctrl+Y)" disabled={!history.future.length} onClick={() => dispatch({ type: 'redo' })}><Redo2 size={18} /></button>
        </div>
        <div className="toolbar-group zoom">
          <button className="icon-btn" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.05, scale / 1.25))}><ZoomOut size={18} /></button>
          <button className="zoom-value" title="Fit to screen" onClick={() => setZoom('fit')}>{Math.round(scale * 100)}%</button>
          <button className="icon-btn" aria-label="Zoom in" onClick={() => setZoom(Math.min(2, scale * 1.25))}><ZoomIn size={18} /></button>
          {kind === 'banner' && (
            <button className={guides ? 'icon-btn active' : 'icon-btn'} aria-label="Safe-area guides" aria-pressed={guides} title="Safe-area guides" onClick={() => setGuides(!guides)}><Grid3x3 size={18} /></button>
          )}
        </div>
        <div className="toolbar-actions">
          <button className="btn inspector-toggle" aria-pressed={inspector} onClick={() => setInspector(!inspector)}><SlidersHorizontal size={16} /><span>Properties</span></button>
          <button className="btn" onClick={() => setDialog('preview')}><Eye size={16} /><span>Preview</span></button>
          <button className="btn" onClick={() => void save()} disabled={saving}><Save size={16} /><span>Save</span></button>
          {kind === 'banner' ? (
            <>
              <button className="btn" onClick={() => void exportPng()} disabled={busy}><Download size={16} /><span>{busy ? 'Rendering…' : 'Download'}</span></button>
              <button className="btn primary" onClick={() => setDialog('publish')}><Upload size={16} /><span>Publish</span></button>
            </>
          ) : (
            <button className="btn primary" onClick={() => void save().then((id) => id && setDialog('overlay'))}><Link2 size={16} /><span>Get OBS URL</span></button>
          )}
        </div>
      </header>

      <LeftPanel design={design} selectedId={selectedId} onSelect={setSelectedId} update={update} add={add} onTemplate={applyTemplate} onOwnBanner={() => setDialog('own')} />

      <main className="viewport" ref={viewport} onPointerDown={(e) => e.target === e.currentTarget && setSelectedId(null)}>
        <div className="viewport-inner">
          <Canvas
            design={design}
            zoom={scale}
            selectedId={selectedId}
            guides={guides}
            onSelect={setSelectedId}
            onPreview={(value) => dispatch({ type: 'preview', value })}
            onCommit={(before) => dispatch({ type: 'commit', before })}
            onEditText={() => {
              setInspector(true);
              requestAnimationFrame(() => textRef.current?.select());
            }}
          />
        </div>
      </main>

      <RightPanel design={design} element={element} update={update} onDuplicate={duplicate} onDelete={remove} textRef={textRef} />

      {dialog === 'own' && <OwnBannerDialog design={design} onClose={() => setDialog(null)} onApply={(next) => { update(next); setSelectedId(next.elements.at(-1)!.id); setDialog(null); }} />}
      {dialog === 'preview' && <PreviewDialog design={design} onClose={() => setDialog(null)} />}
      {dialog === 'publish' && <PublishDialog design={design} onClose={() => setDialog(null)} onDownload={() => void exportPng()} />}
      {dialog === 'overlay' && designId && <OverlayDialog sourceId={designId} name={name} design={design} onClose={() => setDialog(null)} />}
    </div>
    </div>
  );
}
