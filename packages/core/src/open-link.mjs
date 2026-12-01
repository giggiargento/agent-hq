// Opens an external https link in Google Chrome (Giggi's signed-in browser), whatever window the app runs in.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

function chromePath() {
  if (process.platform === 'win32') {
    return [join(process.env.ProgramFiles || 'C:\\Program Files', 'Google\\Chrome\\Application\\chrome.exe'),
      join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google\\Chrome\\Application\\chrome.exe'),
      join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe')].find((p) => existsSync(p)) || null;
  }
  return null;
}

export function openLink(url) {
  let u;
  try { u = new URL(String(url)); } catch { throw new Error('URL inválida'); }
  if (u.protocol !== 'https:') throw new Error('solo links https');
  const opts = { detached: true, stdio: 'ignore', windowsHide: false };
  if (process.platform === 'darwin') spawn('open', ['-a', 'Google Chrome', u.href], opts).unref();
  else if (chromePath()) spawn(chromePath(), [u.href], opts).unref();
  else if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '""', u.href], opts).unref();
  else spawn('xdg-open', [u.href], opts).unref();
  return { opened: u.href };
}
