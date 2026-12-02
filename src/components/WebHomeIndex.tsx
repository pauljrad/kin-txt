import { useEffect, useId, useRef, useState, type PointerEvent, type ReactNode } from 'react';
import { useReducedMotion } from 'framer-motion';
import { useTheme } from 'next-themes';
import './WebHomeIndex.css';

export type HomeChapter = 'my-texts' | 'library' | 'news';

const chapters = [
  { id: 'my-texts', label: 'My TXTs', cue: 'Bring something to read', number: '01' },
  { id: 'library', label: 'Ebooks', cue: 'Open a different world', number: '02' },
  { id: 'news', label: 'News', cue: 'Read beyond the headline', number: '03' },
] as const;

export function WebHomeIndex({ chapter, onChapter, title, shortcut }: {
  chapter: HomeChapter;
  onChapter: (chapter: HomeChapter) => void;
  title: ReactNode;
  shortcut: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const touchStart = useRef<{ x: number; y: number; pointerId: number } | null>(null);
  const reduced = useReducedMotion();
  const [tilt, setTilt] = useState(false);
  const [tiltMessage, setTiltMessage] = useState('');
  const [canTilt, setCanTilt] = useState(false);
  const selected = chapters.find((item) => item.id === chapter) ?? chapters[0];

  useEffect(() => {
    setCanTilt(typeof window.DeviceOrientationEvent !== 'undefined' && window.matchMedia('(pointer: coarse)').matches);
  }, []);

  function resetMotion() {
    stage.current?.style.removeProperty('--frame-x');
    stage.current?.style.removeProperty('--frame-y');
  }

  useEffect(() => {
    if (!tilt || reduced) return;
    const move = (event: DeviceOrientationEvent) => {
      if (event.gamma == null || event.beta == null) return;
      const x = Math.max(-10, Math.min(10, event.gamma / 3));
      const y = Math.max(-8, Math.min(8, (event.beta - 35) / 4));
      stage.current?.style.setProperty('--frame-x', x + 'px');
      stage.current?.style.setProperty('--frame-y', y + 'px');
    };
    window.addEventListener('deviceorientation', move);
    return () => {
      window.removeEventListener('deviceorientation', move);
      stage.current?.style.removeProperty('--frame-x');
      stage.current?.style.removeProperty('--frame-y');
    };
  }, [tilt, reduced]);

  async function toggleTilt() {
    if (tilt) {
      setTilt(false);
      setTiltMessage('');
      return;
    }
    try {
      const orientation = window.DeviceOrientationEvent as typeof DeviceOrientationEvent & {
        requestPermission?: () => Promise<string>;
      };
      if (orientation.requestPermission && await orientation.requestPermission() !== 'granted') {
        setTiltMessage('Motion access is off. The reader still works normally.');
        return;
      }
      setTiltMessage('');
      setTilt(true);
    } catch {
      setTiltMessage('Tilt isn’t available in this browser.');
    }
  }

  function point(event: PointerEvent<HTMLDivElement>) {
    if (reduced || tilt || event.pointerType !== 'mouse') return;
    const bounds = event.currentTarget.getBoundingClientRect();
    stage.current?.style.setProperty('--frame-x', ((event.clientX - bounds.left) / bounds.width - 0.5) * 16 + 'px');
    stage.current?.style.setProperty('--frame-y', ((event.clientY - bounds.top) / bounds.height - 0.5) * 12 + 'px');
  }

  function startSwipe(event: PointerEvent<HTMLDivElement>) {
    if (event.pointerType !== 'touch' || !event.isPrimary ||
        (event.target instanceof Element && event.target.closest('button, a, [role="button"]'))) return;
    touchStart.current = { x: event.clientX, y: event.clientY, pointerId: event.pointerId };
  }

  function finishSwipe(event: PointerEvent<HTMLDivElement>) {
    const start = touchStart.current;
    touchStart.current = null;
    if (!start || start.pointerId !== event.pointerId) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dx) < 54 || Math.abs(dx) < Math.abs(dy) * 1.6) return;
    const next = chapters[chapters.indexOf(selected) + (dx < 0 ? 1 : -1)];
    if (next) onChapter(next.id);
  }

  return (
    <div className="kh-index">
      <div className="kh-frame" data-chapter={chapter} ref={stage}
        onPointerMove={point} onPointerDown={startSwipe} onPointerUp={finishSwipe}
        onPointerCancel={() => { touchStart.current = null; }}
        onPointerLeave={() => { if (!tilt) resetMotion(); }}>
        <div className="kh-plates" aria-hidden="true">
          <span className="kh-plate kh-plate-a" />
          <span className="kh-plate kh-plate-b" />
          <span className="kh-plate kh-plate-c" />
        </div>
        <div className="kh-eyebrow" aria-hidden="true"><span>THE READING ROOM</span><span>FIG. {selected.number} / 03</span></div>
        <div className="kh-wordmark">{title}</div>
        <div className="kh-cue" key={chapter} aria-hidden="true">{selected.cue}</div>
        <nav className="kh-chapters" aria-label="Reading destinations">
          {chapters.map((item) => (
            <button key={item.id} type="button" aria-pressed={item.id === chapter} onClick={() => onChapter(item.id)}>
              <span className="kh-number" aria-hidden="true">{item.number}</span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>
      {(canTilt && !reduced) && (
        <div className="kh-tilt">
          <button type="button" aria-pressed={tilt} onClick={toggleTilt}>{tilt ? 'Tilt on' : 'Enable tilt'}</button>
          <span role="status">{tiltMessage}</span>
        </div>
      )}
      {shortcut}
    </div>
  );
}

export const homeMenuItemClass = 'kh-menu-item';

export function WebHomeMenu({ children, hidden }: {
  hidden: boolean;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const shell = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const expanded = open && !hidden;

  useEffect(() => {
    if (!expanded) return;
    const outside = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || shell.current?.contains(target)) return;
      if (target.closest('[role="dialog"], [role="menu"], [data-radix-popper-content-wrapper]')) return;
      setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [expanded]);

  return (
    <div ref={shell} hidden={hidden} onKeyDown={(event) => {
      if (event.key === 'Escape' && expanded && !event.defaultPrevented) {
        event.stopPropagation();
        setOpen(false);
        trigger.current?.focus();
      }
    }}>
      <button ref={trigger} className="kh-menu-trigger" type="button" aria-expanded={expanded} aria-controls={panelId} onClick={() => setOpen(!expanded)}>
        <span aria-hidden="true" className="kh-menu-glyph" />
        Menu
      </button>
      <section className="kh-menu-panel" aria-label="KiN-TXT menu" id={panelId} hidden={!expanded}>
        <p className="kh-menu-title" aria-hidden="true">Index</p>
        <div className="kh-menu-list">
          {children(() => setOpen(false))}
          <button type="button" className={homeMenuItemClass} onClick={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
            {resolvedTheme === 'dark' ? 'Light theme' : 'Dark theme'}
          </button>
        </div>
      </section>
    </div>
  );
}
