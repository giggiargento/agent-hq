// The herdr-office strip (ported, MIT) driven by engine data. Ported mod: ./herdr/main.ts; gpui shim: ./herdr/kit.tsx.
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { Snapshot } from '../api/client';
import Office from './herdr/main';
import { toReact, setCx } from './herdr/kit';
import { setEngine } from './herdr/herdrApi';

export function HerdrOffice({ snap, names, height, selected, onSelect }: {
  snap: Snapshot | null; names: Record<string, string>; height: number; selected: string | null; onSelect: (id: string | null) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [width, setWidth] = useState(1400);
  const office = useMemo(() => new Office(), []);
  const sel = useRef({ selected, onSelect });
  sel.current = { selected, onSelect };
  const timers = useRef<number[]>([]);
  const cx = useMemo(() => ({
    notify: () => bump(),
    timer: {
      every: (ms: number, fn: (cx: any) => void) => { timers.current.push(window.setInterval(() => fn(cx), ms)); },
      after: (ms: number, fn: (cx: any) => void) => { timers.current.push(window.setTimeout(() => fn(cx), ms)); },
    },
    spawn: () => {},
  }), []);

  setCx(cx);
  useEffect(() => { office.mount(cx); return () => { timers.current.forEach((t) => { clearInterval(t); clearTimeout(t); }); timers.current = []; }; }, [office, cx]);
  useLayoutEffect(() => {
    const el = box.current; if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el); setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // Engine -> office: the adapter replaces herdr's agents()/terminals()/...
  setEngine(snap, names, selected, (id) => sel.current.onSelect(sel.current.selected === id ? null : id));
  office.size = { width, height };
  useEffect(() => { bump(); }, [snap, selected, names]);

  // Horizontal scroll: wheel, grab-to-pan (small threshold so clicks on people still work) and edge arrows.
  const pan = useRef<{ x: number; left: number; moved: boolean } | null>(null);
  const suppress = useRef(false);
  const [more, setMore] = useState({ l: false, r: false });
  const [grabbing, setGrabbing] = useState(false);
  const upd = () => { const el = box.current; if (el) setMore({ l: el.scrollLeft > 2, r: el.scrollLeft + el.clientWidth < el.scrollWidth - 2 }); };
  useEffect(() => { upd(); });
  useEffect(() => {
    const el = box.current; if (!el) return;
    const wheel = (e: WheelEvent) => { if (el.scrollWidth > el.clientWidth && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); el.scrollLeft += e.deltaY; } };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);
  const go = (dir: number) => box.current?.scrollBy({ left: dir * Math.max(200, (box.current?.clientWidth || 600) * 0.6), behavior: 'smooth' });
  const cw = (office as any).contentW || width;

  return (
    <div style={{ position: 'relative', height }}>
      <div ref={box} className="strip-scroll" style={{ height, cursor: grabbing ? 'grabbing' : 'grab' }} role="region" aria-label="Oficina" onScroll={upd}
        onPointerDown={(e) => { if (e.button === 0) pan.current = { x: e.clientX, left: box.current!.scrollLeft, moved: false }; }}
        onPointerMove={(e) => {
          const p = pan.current; if (!p) return;
          if (!p.moved && Math.abs(e.clientX - p.x) > 5) { p.moved = true; setGrabbing(true); box.current!.setPointerCapture(e.pointerId); }
          if (p.moved) box.current!.scrollLeft = p.left - (e.clientX - p.x);
        }}
        onPointerUp={() => { if (pan.current?.moved) { suppress.current = true; setTimeout(() => { suppress.current = false; }, 0); } pan.current = null; setGrabbing(false); }}
        onPointerCancel={() => { pan.current = null; setGrabbing(false); }}
        onClickCapture={(e) => { if (suppress.current) { e.stopPropagation(); e.preventDefault(); } }}>
        <div style={{ position: 'relative', width: cw, height }}>{toReact(office.render(cx))}</div>
      </div>
      {more.l && <button className="strip-arrow l" onClick={() => go(-1)} aria-label="Ver a la izquierda">‹</button>}
      {more.r && <button className="strip-arrow r" onClick={() => go(1)} aria-label="Ver a la derecha">›</button>}
    </div>
  );
}
