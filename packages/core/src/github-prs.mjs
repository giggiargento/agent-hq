// Read-only: my open Whalemate PRs with CodeRabbit review threads nobody answered yet.
// Uses the local `gh` login (giggi-whalemate). No LLM, no writes to GitHub. Stored in kv flag `github.prs`.
import { execFile } from 'node:child_process';

const QUERY = `query($q: String!) { search(query: $q, type: ISSUE, first: 30) { nodes { ... on PullRequest {
  number title url updatedAt isDraft repository { nameWithOwner }
  reviewThreads(first: 100) { nodes { isResolved isOutdated path line comments(first: 30) { nodes { author { login } body createdAt url } } } }
} } } }`;

const gh = (args) => new Promise((resolve, reject) => {
  execFile('gh', args, { timeout: 60_000, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim().slice(0, 300))) : resolve(out)));
});

const isRabbit = (login = '') => /coderabbit/i.test(login);
const KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/;

/** CodeRabbit comment → { severity, kind, title, text }. Its body: icon + "Major · Category · Effort", bold title, paragraphs, then hidden agent prompt. */
export function parseRabbit(body = '') {
  const clean = String(body).replace(/<!--[\s\S]*?-->/g, '').split(/<details>/)[0];
  const head = clean.match(/<\/picture>\s*([^*]+)\*\*((?:\s*·\s*\*\*[^*]+\*\*)*)/);
  const severity = head ? head[1].trim() : '';
  const kind = head ? (head[2].match(/\*\*([^*]+)\*\*/g) || []).map((x) => x.replace(/\*/g, '').trim()).join(' · ') : '';
  const bolds = [...clean.matchAll(/^\*\*([^<*][^*]*)\*\*\s*$/gm)].map((m) => m[1].trim());
  const title = bolds[0] || clean.replace(/<[^>]+>/g, '').trim().split('\n').find((l) => l.trim())?.slice(0, 140) || '';
  const text = clean.replace(/<[^>]+>/g, '').split('\n').map((l) => l.trim())
    .filter((l) => l && !l.startsWith('**') && !l.startsWith('```')).slice(0, 3).join(' ').replace(/\(\[[^\]]+\]\([^)]+\)\)/g, '').slice(0, 500);
  return { severity, kind, title, text };
}

export async function syncPrs(core) {
  const out = await gh(['api', 'graphql', '-f', `query=${QUERY}`, '-f', 'q=is:pr is:open author:@me org:Whalemate']);
  const nodes = JSON.parse(out).data?.search?.nodes || [];
  const prs = nodes.filter((p) => p?.number).map((p) => {
    const threads = (p.reviewThreads?.nodes || [])
      .filter((t) => !t.isResolved && isRabbit(t.comments.nodes[0]?.author?.login) && !t.comments.nodes.some((c) => !isRabbit(c.author?.login)))
      .map((t) => ({ path: t.path, line: t.line, outdated: t.isOutdated, url: t.comments.nodes[0].url, at: t.comments.nodes[0].createdAt, ...parseRabbit(t.comments.nodes[0].body) }));
    return { repo: p.repository.nameWithOwner, number: p.number, title: p.title, url: p.url, updatedAt: p.updatedAt, draft: p.isDraft, ticket: (p.title.match(KEY_RE) || [])[0] || null, threads };
  }).sort((a, b) => b.threads.length - a.threads.length);
  const pending = prs.reduce((n, p) => n + p.threads.length, 0);
  core.store.setFlag('github.prs', { at: new Date().toISOString(), prs, pending });
  return { prs: prs.length, pending };
}
