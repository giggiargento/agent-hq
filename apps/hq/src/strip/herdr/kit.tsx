// Minimal gpui-kit shim: the builder API the herdr-office mod uses, rendered to React/DOM.
// Loops -> CSS keyframes, transition -> CSS transition, frames -> text cycling. Pixel art stays crisp.
import { createElement, useEffect, useState, type CSSProperties, type ReactNode } from 'react';

export class Node {
  tag: 'div' | 'img'; style: CSSProperties = {}; kids: any[] = []; key?: string; src?: string; click?: () => void; hover?: (h: boolean, cx: any) => void; tip?: string;
  anims: { prop: string; from: number; to: number; period: number; easing: string }[] = []; trans: string[] = []; frameList?: { list: string[]; period: number };
  constructor(tag: 'div' | 'img' = 'div') { this.tag = tag; }
  private s(o: CSSProperties) { Object.assign(this.style, o); return this; }
  id(k: string) { this.key = k; return this; }
  absolute() { return this.s({ position: 'absolute' }); } relative() { return this.s({ position: 'relative' }); }
  left(n: number) { return this.s({ left: n }); } top(n: number) { return this.s({ top: n }); } right(n: number) { return this.s({ right: n }); } bottom(n: number) { return this.s({ bottom: n }); }
  w(n: number) { return this.s({ width: n }); } h(n: number) { return this.s({ height: n }); } size(n: number) { return this.s({ width: n, height: n }); }
  w_full() { return this.s({ width: '100%' }); } h_full() { return this.s({ height: '100%' }); } size_full() { return this.s({ width: '100%', height: '100%' }); }
  max_w(n: number) { return this.s({ maxWidth: n }); } max_h(n: number) { return this.s({ maxHeight: n }); }
  rounded(n: number) { return this.s({ borderRadius: n }); } rounded_full() { return this.s({ borderRadius: 9999 }); } rounded_b(n: number) { return this.s({ borderBottomLeftRadius: n, borderBottomRightRadius: n }); }
  bg(c: string) { return this.s({ background: c }); }
  border_1() { return this.s({ borderWidth: 1, borderStyle: 'solid' }); } border_2() { return this.s({ borderWidth: 2, borderStyle: 'solid' }); } border_3() { return this.s({ borderWidth: 3, borderStyle: 'solid' }); }
  border_color(c: string) { return this.s({ borderColor: c }); }
  overflow_hidden() { return this.s({ overflow: 'hidden' }); } opacity(n: number) { return this.s({ opacity: n }); }
  flex() { return this.s({ display: 'flex' }); } flex_col() { return this.s({ display: 'flex', flexDirection: 'column' }); } flex_none() { return this.s({ flex: 'none' }); } flex_wrap() { return this.s({ flexWrap: 'wrap' }); }
  items_center() { return this.s({ alignItems: 'center' }); } justify_center() { return this.s({ justifyContent: 'center' }); } justify_between() { return this.s({ justifyContent: 'space-between' }); }
  gap(n: number) { return this.s({ gap: n }); } p(n: number) { return this.s({ padding: n }); } px(n: number) { return this.s({ paddingLeft: n, paddingRight: n }); } py(n: number) { return this.s({ paddingTop: n, paddingBottom: n }); } pt(n: number) { return this.s({ paddingTop: n }); } mt(n: number) { return this.s({ marginTop: n }); }
  text_size(n: number) { return this.s({ fontSize: n }); } font_bold() { return this.s({ fontWeight: 700 }); } text_color(c: string) { return this.s({ color: c }); }
  whitespace_nowrap() { return this.s({ whiteSpace: 'nowrap' }); } truncate() { return this.s({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }); }
  cursor_pointer() { return this.s({ cursor: 'pointer' }); }
  /** Purely visual layer (night wash, glows, alarm): never swallows clicks meant for the people underneath. */
  passthrough() { return this.s({ pointerEvents: 'none' }); }
  tooltip(t: string) { this.tip = t; return this; }
  on_click(f: () => void) { this.click = f; return this; } on_hover(f: (h: boolean, cx: any) => void) { this.hover = f; return this; } on_size_change() { return this; }
  when(c: boolean, f: (n: Node) => Node) { return c ? f(this) : this; }
  child(c: any) { this.kids.push(c); return this; } children(cs: any[]) { this.kids.push(...cs); return this; }
  loop(prop: string, o: { from: number; to: number; period: number; easing?: string }) { this.anims.push({ prop, from: o.from, to: o.to, period: o.period, easing: o.easing || 'ease-in-out' }); return this; }
  frames(list: string[], period: number) { this.frameList = { list, period }; return this; }
  transition(prop: string, o: { duration: number; easing?: string }) { this.trans.push(`${prop} ${Math.round(o.duration)}ms ${o.easing || 'ease'}`); return this; }
}
let CX: any = null;
export const setCx = (c: any) => { CX = c; };
export const div = () => new Node('div');
export const svg = () => new Node('div');
export const image = (src: string) => { const n = new Node('img'); n.src = src; return n; };

/** Base for the ported mod: render(cx) returns a Node tree. */
export class View { size = { width: 1400, height: 250 }; }

// ---- node tree -> React
const sheet = (() => { let el: HTMLStyleElement | null = null; const seen = new Set<string>(); return (name: string, css: string) => { if (seen.has(name)) return; seen.add(name); if (!el) { el = document.createElement('style'); document.head.appendChild(el); } el.appendChild(document.createTextNode(css)); }; })();
const unit = (p: string, v: number) => (p === 'opacity' ? `${v}` : `${v}px`);
function animCss(a: Node['anims'][number]) {
  const name = `kf${[a.prop, a.from, a.to].join('_').replace(/[^\w]/g, 'x')}`;
  sheet(name, `@keyframes ${name}{from{${a.prop}:${unit(a.prop, a.from)}}to{${a.prop}:${unit(a.prop, a.to)}}}`);
  // falling things (rain, confetti: linear "top") restart; everything else swings back and forth
  const restart = a.prop === 'top' && a.easing === 'linear';
  return `${name} ${a.period}ms ${a.easing} infinite ${restart ? 'normal' : 'alternate'}`;
}
function Frames({ list, period }: { list: string[]; period: number }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((n) => (n + 1) % list.length), period); return () => clearInterval(t); }, [list, period]);
  return <>{list[i % list.length]}</>;
}
export function toReact(n: any, key: string | number = 0): ReactNode {
  if (n == null || n === false) return null;
  if (typeof n === 'string' || typeof n === 'number') return n;
  if (Array.isArray(n)) return n.map((c, i) => toReact(c, i));
  const node = n as Node;
  const style: CSSProperties = { boxSizing: 'border-box', ...node.style };
  if (node.anims.length) style.animation = node.anims.map(animCss).join(',');
  // With animations off (reduced motion) the element rests at the loop's lighter end, not full opacity.
  const op = node.anims.find((a) => a.prop === 'opacity'); if (op && style.opacity == null) style.opacity = Math.min(op.from, op.to) || op.to;
  if (node.trans.length) style.transition = node.trans.join(',');
  const props: any = { key: node.key ?? key, style, title: node.tip, 'data-hid': node.key };
  if (node.click) { props.onClick = node.click; style.cursor = style.cursor || 'pointer'; }
  if (node.hover) { props.onMouseEnter = () => node.hover!(true, CX); props.onMouseLeave = () => node.hover!(false, CX); }
  if (node.tag === 'img') return createElement('img', { ...props, src: node.src, alt: '', draggable: false, style: { ...style, imageRendering: 'pixelated' } });
  const kids = node.kids.map((c, i) => toReact(c, i));
  if (node.frameList) kids.push(<Frames key="fr" list={node.frameList.list} period={node.frameList.period} />);
  return createElement('div', props, ...kids);
}
