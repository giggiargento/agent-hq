// "Idioma Giggi" layer: global toggle (Giggi ⇄ Técnico, remembered) + plain-language map from the engine snapshot.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export interface PlainItem { title: string; text: string; at: string }
interface Ctx { on: boolean; setOn: (v: boolean) => void; map: Record<string, PlainItem>; setMap: (m: Record<string, PlainItem>) => void }
const PlainCtx = createContext<Ctx>({ on: false, setOn: () => {}, map: {}, setMap: () => {} });
export const usePlain = () => useContext(PlainCtx);

export function PlainProvider({ children }: { children: ReactNode }) {
  const [on, setOn] = useState(() => { try { return localStorage.getItem('hq.plain') !== '0'; } catch { return true; } });
  const [map, setMap] = useState<Record<string, PlainItem>>({});
  useEffect(() => { try { localStorage.setItem('hq.plain', on ? '1' : '0'); } catch { /* ignore */ } }, [on]);
  return <PlainCtx.Provider value={{ on, setOn, map, setMap }}>{children}</PlainCtx.Provider>;
}

export function PlainToggle() {
  const { on, setOn } = usePlain();
  return <button className="btn ghost sm" onClick={() => setOn(!on)} aria-pressed={on} data-tip="Cambia entre texto simple (idioma Giggi) y el texto técnico original">{on ? 'Idioma Giggi ⇄ Técnico' : 'Técnico ⇄ Idioma Giggi'}</button>;
}

export const Untranslated = () => <span className="chip mute" data-tip="Todavía no hay versión en idioma Giggi">sin traducir</span>;
