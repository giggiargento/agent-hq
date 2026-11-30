// Locates the Claude Code executable.
// Order: explicit option → AGENTCORE_CLAUDE_BIN → `claude` on PATH → newest copy bundled with Claude Desktop (Windows/macOS).
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { execFileSync } from 'node:child_process';

function semverKey(v) {
  return v.split('.').map((n) => n.padStart(6, '0')).join('.');
}

function fromPath() {
  try {
    const cmd = process.platform === 'win32' ? 'where' : 'which';
    const out = execFileSync(cmd, ['claude'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const first = out.split(/\r?\n/).find((l) => l.trim());
    return first?.trim() || null;
  } catch {
    return null;
  }
}

function fromDesktopBundle() {
  if (process.platform !== 'win32' || !process.env.LOCALAPPDATA) return null;
  const base = join(process.env.LOCALAPPDATA, 'Claude-Data');
  if (!existsSync(base)) return null;
  const found = [];
  for (const profile of readdirSync(base)) {
    const cc = join(base, profile, 'claude-code');
    if (!existsSync(cc) || !statSync(cc).isDirectory()) continue;
    for (const ver of readdirSync(cc)) {
      if (!/^\d+\.\d+\.\d+$/.test(ver)) continue;
      const vdir = join(cc, ver);
      for (const hash of readdirSync(vdir)) {
        const exe = join(vdir, hash, 'claude.exe');
        if (existsSync(exe)) found.push({ ver, exe });
      }
    }
  }
  found.sort((a, b) => semverKey(b.ver).localeCompare(semverKey(a.ver)));
  return found[0]?.exe || null;
}

function fromUnixCandidates() {
  if (process.platform === 'win32') return null;
  const home = homedir();
  for (const c of [join(home, '.local/bin/claude'), join(home, '.claude/local/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude']) {
    if (existsSync(c)) return c;
  }
  return null;
}

function fromMacDesktopBundle() {
  if (process.platform !== 'darwin') return null;
  const support = join(homedir(), 'Library', 'Application Support');
  if (!existsSync(support)) return null;
  const found = [];
  for (const dir of readdirSync(support)) {
    if (!dir.startsWith('Claude')) continue;
    const cc = join(support, dir, 'claude-code');
    try {
      if (!statSync(cc).isDirectory()) continue;
      for (const ver of readdirSync(cc)) {
        if (!/^\d+\.\d+\.\d+$/.test(ver)) continue;
        const vdir = join(cc, ver);
        const direct = join(vdir, 'claude');
        if (existsSync(direct) && statSync(direct).isFile()) found.push({ ver, exe: direct });
        for (const hash of readdirSync(vdir)) {
          const exe = join(vdir, hash, 'claude');
          if (existsSync(exe) && statSync(exe).isFile()) found.push({ ver, exe });
        }
      }
    } catch { /* ignore unreadable dirs */ }
  }
  found.sort((a, b) => semverKey(b.ver).localeCompare(semverKey(a.ver)));
  return found[0]?.exe || null;
}

/** @returns {{ path: string, source: 'option'|'env'|'path'|'desktop-bundle'|'known-path' } | null} */
export function findClaude(explicit) {
  if (explicit && existsSync(explicit)) return { path: explicit, source: 'option' };
  const env = process.env.AGENTCORE_CLAUDE_BIN;
  if (env && existsSync(env)) return { path: env, source: 'env' };
  const p = fromPath();
  if (p) return { path: p, source: 'path' };
  const u = fromUnixCandidates();
  if (u) return { path: u, source: 'known-path' };
  const d = fromDesktopBundle() || fromMacDesktopBundle();
  if (d) return { path: d, source: 'desktop-bundle' };
  return null;
}
