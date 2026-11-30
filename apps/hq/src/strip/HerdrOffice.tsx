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

  return <div ref={box} style={{ position: 'relative', width: '100%', height, overflow: 'hidden' }} role="region" aria-label="Oficina">{toReact(office.render(cx))}</div>;
}
