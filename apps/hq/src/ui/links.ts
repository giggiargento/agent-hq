import { post } from '../api/client';

// External links (Linear, GitHub, ...) open in Giggi's Google Chrome via the engine, not in the app's own window/browser.
const external = (href: string) => { try { const u = new URL(href, location.href); return u.protocol === 'https:' && u.origin !== location.origin ? u.href : null; } catch { return null; } };
const openInChrome = (href: string) => post('/api/open', { url: href }).catch(() => window.open(href, '_blank', 'noopener'));

export function installExternalLinks() {
  document.addEventListener('click', (e) => {
    const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
    const href = a && external(a.getAttribute('href') || '');
    if (!href) return;
    e.preventDefault();
    openInChrome(href);
  }, true);
  const orig = window.open.bind(window);
  window.open = ((url?: string | URL, target?: string, features?: string) => {
    const href = url ? external(String(url)) : null;
    if (href) { openInChrome(href); return null; }
    return orig(url as any, target, features);
  }) as typeof window.open;
}
