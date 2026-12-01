// Agent worktrees: an agent with `worktree: { repo, build?, previewDir? }` works on its own git worktree + branch
// per thread (e.g. branch agente/dev-4950), never on Giggi's checkout. The core creates the worktree, commits after
// every turn, serves the previews, and merges into Giggi's branch only when she approves in the app.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve, sep, basename } from 'node:path';
import { pathById } from './runner.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
const tryGit = (cwd, ...args) => { try { return git(cwd, ...args); } catch { return null; } };

export const refSlug = (ref) => String(ref).replace(/^(ticket|decision):/, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-');

/** Where an agent's worktree for a thread lives (outside Giggi's repo folder, next to it). */
export function worktreeSpec(ws, agent, ref) {
  const cfg = agent?.worktree;
  if (!cfg?.repo) return null;
  const repo = pathById(ws, cfg.repo);
  if (!repo) return null;
  const slug = refSlug(ref);
  return {
    repo, repoId: cfg.repo, slug, branch: `agente/${slug}`,
    dir: join(dirname(repo), 'agent-worktrees', `${cfg.repo}-${slug}`),
    build: cfg.build || null, previewDir: cfg.previewDir || null, agentId: agent.id,
  };
}

/** Creates (or reuses) the worktree on its own branch, starting from Giggi's current HEAD. */
export function ensureWorktree(spec) {
  if (existsSync(join(spec.dir, '.git'))) return spec;
  const hasBranch = tryGit(spec.repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${spec.branch}`);
  tryGit(spec.repo, 'worktree', 'prune');
  if (hasBranch) git(spec.repo, 'worktree', 'add', spec.dir, spec.branch);
  else git(spec.repo, 'worktree', 'add', '-b', spec.branch, spec.dir);
  return spec;
}

/** Saves the turn's changes as one commit on the agent branch. Returns the short hash or null if nothing changed. */
export function commitWorktree(spec, message) {
  if (!existsSync(join(spec.dir, '.git'))) return null;
  git(spec.dir, 'add', '-A');
  if (!git(spec.dir, 'status', '--porcelain')) return null;
  git(spec.dir, '-c', 'user.name=Agent HQ', '-c', 'user.email=agent-hq@localhost', 'commit', '-q', '--no-verify', '-m', message.slice(0, 300));
  return git(spec.dir, 'rev-parse', '--short', 'HEAD');
}

/** State for the app: files the agent changed vs Giggi's branch, commits, and previewable pages. */
export function worktreeInfo(spec) {
  if (!spec) return null;
  const exists = existsSync(join(spec.dir, '.git'));
  const hasBranch = !!tryGit(spec.repo, 'rev-parse', '--verify', '--quiet', `refs/heads/${spec.branch}`);
  if (!exists && !hasBranch) return null;
  const base = tryGit(spec.repo, 'rev-parse', '--abbrev-ref', 'HEAD') || 'main';
  const files = (tryGit(spec.repo, 'diff', '--name-only', `${base}...${spec.branch}`) || '').split('\n').filter(Boolean);
  const commits = (tryGit(spec.repo, 'log', '--format=%h %s', `${base}..${spec.branch}`) || '').split('\n').filter(Boolean);
  let previews = [];
  if (exists && spec.previewDir) {
    const dir = join(spec.dir, spec.previewDir);
    const all = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.html')) : [];
    const changed = all.filter((f) => files.includes(`${spec.previewDir}/${f}`));
    previews = (changed.length ? changed : all).map((f) => ({ file: f, changed: changed.includes(f) }));
  }
  return { slug: spec.slug, branch: spec.branch, base, dir: spec.dir, exists, files, commits, previews, agentId: spec.agentId };
}

/** Reads one preview page from the worktree (only .html directly inside previewDir). */
export function readPreview(spec, file) {
  if (!spec?.previewDir || !/^[\w.-]+\.html$/.test(file)) return null;
  const root = resolve(spec.dir, spec.previewDir);
  const f = resolve(root, basename(file));
  if (!f.startsWith(root + sep) || !existsSync(f)) return null;
  return readFileSync(f);
}

/** Giggi approved: merge the agent branch into her current branch, then remove the worktree and branch. */
export function mergeWorktree(spec) {
  const base = git(spec.repo, 'rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = git(spec.repo, 'status', '--porcelain', '--untracked-files=no');
  if (dirty) throw new Error('Tu prototipo tiene cambios sin guardar (commit). Guardalos o descartalos y probá de nuevo.');
  try { git(spec.repo, 'merge', '--no-ff', '-m', `Prototipo: trabajo de ${spec.agentId} en ${spec.slug} (aprobado por Giggi)`, spec.branch); }
  catch (e) { tryGit(spec.repo, 'merge', '--abort'); throw new Error(`No se pudo juntar con tu prototipo (conflicto): ${String(e.stderr || e.message).slice(0, 200)}`); }
  const head = git(spec.repo, 'rev-parse', '--short', 'HEAD');
  removeWorktree(spec);
  return { merged: true, into: base, head };
}

export function removeWorktree(spec) {
  if (existsSync(spec.dir)) tryGit(spec.repo, 'worktree', 'remove', '--force', spec.dir);
  tryGit(spec.repo, 'worktree', 'prune');
  tryGit(spec.repo, 'branch', '-D', spec.branch);
  return { removed: true };
}
