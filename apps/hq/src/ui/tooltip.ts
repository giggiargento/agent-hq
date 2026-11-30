// Global tooltip for any element with [data-tip]. One floating node, placed below the target (or above when
// there is no room) and clamped to the viewport so it is never cut off by a screen edge.
const GAP = 8, MARGIN = 6;

export function installTooltips() {
  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let target: HTMLElement | null = null;

  const place = () => {
    if (!target) return;
    const r = target.getBoundingClientRect();
    const vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
    tip.style.maxWidth = `${Math.min(360, vw - MARGIN * 2)}px`;
    tip.style.left = '0px'; tip.style.top = '0px';
    const t = tip.getBoundingClientRect();
    let top = r.bottom + GAP;
    if (top + t.height > vh - MARGIN) top = Math.max(MARGIN, r.top - GAP - t.height); // flip above
    let left = r.left + r.width / 2 - t.width / 2;
    left = Math.min(Math.max(MARGIN, left), vw - MARGIN - t.width);
    tip.style.left = `${Math.round(left)}px`; tip.style.top = `${Math.round(top)}px`;
  };
  const show = (el: HTMLElement) => {
    const text = el.getAttribute('data-tip');
    if (!text) return;
    target = el; tip.textContent = text; tip.hidden = false; place();
  };
  const hide = () => { target = null; tip.hidden = true; };
  const find = (n: EventTarget | null) => (n instanceof Element ? (n.closest('[data-tip]') as HTMLElement | null) : null);

  document.addEventListener('mouseover', (e) => { const el = find(e.target); if (el && el !== target) show(el); else if (!el && target) hide(); });
  document.addEventListener('focusin', (e) => { const el = find(e.target); if (el) show(el); });
  document.addEventListener('focusout', hide);
  document.addEventListener('mousedown', hide);
  window.addEventListener('scroll', hide, true);
  window.addEventListener('resize', hide);
  // Hide if the target disappears (window closed, re-render).
  setInterval(() => { if (target && !document.body.contains(target)) hide(); }, 500);
}
