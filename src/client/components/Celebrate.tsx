/** Confetti and a request for a GitHub star, shown when someone finishes something. */
import { Star, X } from 'lucide-react';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { REPO_URL } from '../lib/links';

const ASKED = 'openbanner-starred';
const COLOURS = ['#e9b11c', '#f5f7f2', '#ffd45c', '#8ff0b4', '#ff7a59'];

const CelebrateCtx = createContext<(message: string) => void>(() => {});
export const useCelebrate = () => useContext(CelebrateCtx);

function Confetti({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pieces] = useState(() =>
    Array.from({ length: 90 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: COLOURS[i % COLOURS.length],
      animationDelay: `${Math.random() * 0.5}s`,
      animationDuration: `${1.8 + Math.random() * 1.4}s`,
      '--drift': `${(Math.random() - 0.5) * 220}px`,
      '--spin': `${(Math.random() - 0.5) * 1080}deg`,
    }) as CSSProperties),
  );
  useEffect(() => {
    // The top layer keeps it above an open dialog.
    ref.current?.showPopover?.();
    const timer = setTimeout(onDone, 3800);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div ref={ref} popover="manual" className="confetti" aria-hidden="true">
      {pieces.map((style, i) => <i key={i} style={style} />)}
    </div>
  );
}

function starred() {
  try {
    return localStorage.getItem(ASKED) === '1';
  } catch {
    return false;
  }
}

export function CelebrateProvider({ children }: { children: ReactNode }) {
  const [message, setMessage] = useState('');
  const [burst, setBurst] = useState(0);
  const celebrate = useCallback((text: string) => {
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) setBurst((n) => n + 1);
    // Someone who already went to star it is not asked again.
    if (!starred()) setMessage(text);
  }, []);

  const remember = () => {
    try {
      localStorage.setItem(ASKED, '1');
    } catch {
      // Private browsing: they may be asked again.
    }
    setMessage('');
  };

  return (
    <CelebrateCtx value={celebrate}>
      {children}
      {burst > 0 && <Confetti key={burst} onDone={() => setBurst(0)} />}
      {message && (
        <section className="star-card sheet" aria-label="Star OpenBanner on GitHub">
          <button className="icon-btn" aria-label="Close" onClick={() => setMessage('')}><X size={18} /></button>
          <h2 role="status">{message}</h2>
          <p>OpenBanner is free. If it helped, a star on GitHub helps other creators find it.</p>
          <div className="button-row">
            <a className="btn primary" href={REPO_URL} target="_blank" rel="noreferrer" onClick={remember}><Star size={16} /> Star on GitHub</a>
            <button className="btn" onClick={() => setMessage('')}>Not now</button>
          </div>
        </section>
      )}
    </CelebrateCtx>
  );
}
