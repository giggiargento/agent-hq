// Tiny markdown renderer for ticket descriptions and agent replies: headings, bullets, numbered lists, **bold**, `code`.
// Ticket keys stay clickable (Linkify). No HTML is injected.
import { Fragment, useState, type ReactNode } from 'react';
import { Linkify } from '../features/common';

function inline(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0, m: RegExpExecArray | null, i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(<Linkify key={i++} text={text.slice(last, m.index)} />);
    out.push(m[1] ? <b key={i++}><Linkify text={m[1]} /></b> : <code key={i++} className="mono">{m[2]}</code>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(<Linkify key={i++} text={text.slice(last)} />);
  return out;
}

/** Text an agent prepared for Giggi to paste somewhere (message, comment): shown as a block with a Copy button. */
function CopyBlock({ text }: { text: string }) {
  const [ok, setOk] = useState(false);
  const copy = () => navigator.clipboard?.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); });
  return (
    <div className="md-copy">
      <button className="btn sm" onClick={copy}>{ok ? '✓ Copiado' : 'Copiar'}</button>
      <pre>{text}</pre>
    </div>
  );
}

export function Md({ text, className = '' }: { text: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let table: string[][] | null = null;
  const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const flushTable = () => {
    if (!table) return; const [head, ...rows] = table; table = null;
    blocks.push(<div key={blocks.length} className="md-tbl"><table><thead><tr>{head.map((c, j) => <th key={j}>{inline(c)}</th>)}</tr></thead><tbody>{rows.map((r, k) => <tr key={k}>{r.map((c, j) => <td key={j}>{inline(c)}</td>)}</tr>)}</tbody></table></div>);
  };
  const flush = () => { flushTable(); if (!list) return; const L = list; blocks.push(L.ordered ? <ol key={blocks.length}>{L.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ol> : <ul key={blocks.length}>{L.items.map((x, j) => <li key={j}>{inline(x)}</li>)}</ul>); list = null; };
  // Linear mentions come as <issue id=".." label="DEV-123" href=".." /> (or other tags): keep just the label/text.
  const clean = String(text || '')
    .replace(/<(issue|user|project|document)\b[^>]*\blabel="([^"]+)"[^>]*?\/?>(?:[^<]*<\/\1>)?/g, '$2')
    .replace(/<\/?[a-z][^>]*>/gi, '');
  let fence: string[] | null = null;
  for (const raw of clean.split('\n')) {
    const line = raw.trimEnd();
    if (/^\s*```/.test(line)) {
      if (fence) { blocks.push(<CopyBlock key={blocks.length} text={fence.join('\n').trim()} />); fence = null; }
      else { flush(); fence = []; }
      continue;
    }
    if (fence) { fence.push(raw); continue; }
    if (/^\s*\|.*\|\s*$/.test(line)) {
      if (/^\s*\|[\s:|-]+\|\s*$/.test(line)) continue; // separator row
      if (!table) { flush(); table = []; }
      table.push(cells(line)); continue;
    }
    flushTable();
    const h = line.match(/^#{1,6}\s+(.*)$/) || line.match(/^\*\*([^*]+)\*\*:?\s*$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (h) { flush(); blocks.push(<div key={blocks.length} className="md-h">{inline(h[1])}</div>); }
    else if (ul || ol) { const ordered = !!ol; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] }; } list.items.push((ul || ol)![1]); }
    else if (!line.trim()) flush();
    else { flush(); blocks.push(<p key={blocks.length}>{inline(line)}</p>); }
  }
  if (fence) blocks.push(<CopyBlock key={blocks.length} text={(fence as string[]).join('\n').trim()} />);
  flush();
  return <div className={`md ${className}`}>{blocks.map((b, i) => <Fragment key={i}>{b}</Fragment>)}</div>;
}
