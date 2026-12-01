// My open Whalemate PRs with CodeRabbit review threads nobody answered yet (kv flag `github.prs`), read with the local
// `gh` login (giggi-whalemate), no LLM. Frontend proposes replies as decisions; only replies Giggi approves get posted.
import { execFile } from 'node:child_process';
import { itemsFromLlm } from './sensors.mjs';

const QUERY = `query($q: String!) { search(query: $q, type: ISSUE, first: 30) { nodes { ... on PullRequest {
  number title url updatedAt isDraft repository { nameWithOwner }
  reviewThreads(first: 100) { nodes { isResolved isOutdated path line comments(first: 30) { nodes { databaseId author { login } body createdAt url diffHunk } } } }
} } } }`;

const gh = (args) => new Promise((resolve, reject) => {
  execFile('gh', args, { timeout: 60_000, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim().slice(0, 300))) : resolve(out)));
});

const isRabbit = (login = '') => /coderabbit/i.test(login);
const KEY_RE = /\b[A-Z][A-Z0-9]{1,9}-\d+\b/;

/** CodeRabbit comment → { severity, kind, title, text }. Its body: icon + "Major · Category · Effort", bold title, paragraphs, then hidden agent prompt. */
export function parseRabbit(body = '') {
  // Drop hidden blocks (static-analysis evidence, agent prompt) wherever they are; the comment text can come after them.
  let clean = String(body).replace(/<!--[\s\S]*?-->/g, '');
  for (let i = 0; i < 5 && /<details>[\s\S]*?<\/details>/.test(clean); i++) clean = clean.replace(/<details>(?:(?!<details>)[\s\S])*?<\/details>/g, '');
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
  const out = await gh(['api', 'graphql', '-f', `query=${QUERY}`, '-f', `q=is:pr is:open author:@me${core.W?.github?.org ? ' org:' + core.W.github.org : ''}`]);
  const nodes = JSON.parse(out).data?.search?.nodes || [];
  const prs = nodes.filter((p) => p?.number).map((p) => {
    const threads = (p.reviewThreads?.nodes || [])
      .filter((t) => isRabbit(t.comments.nodes[0]?.author?.login))
      .map((t) => {
        // pending = nobody answered yet; answered = a person replied; resolved = thread closed on GitHub
        const human = t.comments.nodes.filter((c) => !isRabbit(c.author?.login));
        const state = t.isResolved ? 'resolved' : human.length ? 'answered' : 'pending';
        const reply = human.at(-1);
        return { state, reply: reply ? { by: reply.author?.login, at: reply.createdAt, text: String(reply.body || '').slice(0, 600) } : null, ...thread(t) };
      })
      .sort((a, b) => ['pending', 'answered', 'resolved'].indexOf(a.state) - ['pending', 'answered', 'resolved'].indexOf(b.state));
    return { repo: p.repository.nameWithOwner, number: p.number, title: p.title, url: p.url, updatedAt: p.updatedAt, draft: p.isDraft, ticket: (p.title.match(KEY_RE) || [])[0] || null, threads, pending: threads.filter((t) => t.state === 'pending').length };
  }).sort((a, b) => b.pending - a.pending || b.threads.length - a.threads.length);
  const pending = prs.reduce((n, p) => n + p.pending, 0);
  core.store.setFlag('github.prs', { at: new Date().toISOString(), prs, pending });
  return { prs: prs.length, pending };
}
const thread = (t) => ({ commentId: t.comments.nodes[0].databaseId, hunk: String(t.comments.nodes[0].diffHunk || '').split('\n').slice(-25).join('\n'), path: t.path, line: t.line, outdated: t.isOutdated, url: t.comments.nodes[0].url, at: t.comments.nodes[0].createdAt, ...parseRabbit(t.comments.nodes[0].body) });

// ---- Frontend proposes replies (1 LLM run per PR, no tools); Giggi approves each one in the Bandeja.
export const REPLY_TOOL = 'github.reply';

/** Next PR that has CodeRabbit threads without a proposal yet, or null. */
export function nextPrToPropose(core) {
  const proposed = core.store.getFlag('github.proposed') || {};
  return (core.store.getFlag('github.prs')?.prs || []).find((p) => p.threads.some((t) => t.state === 'pending' && t.commentId && !proposed[t.commentId])) || null;
}

export async function proposeReplies(core, pr) {
  if (core.isStopped()) throw new Error('kill switch activo');
  const proposed = core.store.getFlag('github.proposed') || {};
  const threads = pr.threads.filter((t) => t.state === 'pending' && t.commentId && !proposed[t.commentId]).slice(0, 8);
  if (!threads.length) return { created: 0 };
  const markAll = (v) => { for (const t of threads) proposed[t.commentId] ??= v; core.store.setFlag('github.proposed', proposed); };
  const items = await itemsFromLlm(core.ws, core.store, {
    id: 'frontend-rabbit-replies', model: 'sonnet', maxTurns: 3, tools: [],
    prompt: [
      'Sos el agente Frontend de Whalemate. CodeRabbit (revisor automático) dejó comentarios en un PR de Giggi (Product Designer) y hay que responderlos.',
      `PR ${pr.repo}#${pr.number}: ${pr.title}`,
      'Para cada comentario decidí una postura: "acepto" (tiene razón, se corrige en este PR), "no aplica" (no corresponde, con el motivo concreto) o "duda" (hace falta que lo mire alguien de desarrollo).',
      'Devolvé un item por comentario: id = el id numérico del comentario, summary = título en idioma Giggi (máx. 90 caracteres, qué es en palabras de producto),',
      'data = { "stance": "acepto" | "no aplica" | "duda", "why": 1 o 2 oraciones en idioma Giggi (español rioplatense con vos, sin jerga) que explican qué marca el conejo y por qué esa postura,',
      '"reply": la respuesta para publicar en GitHub, en español, corta (1 a 3 oraciones), técnica y cordial, sin prometer fechas; si es "acepto" decí qué se va a cambiar; si es "no aplica" explicá por qué; si es "duda" pedí opinión a desarrollo }.',
      'No inventes código que no ves. Comentarios:',
      JSON.stringify(threads.map((t) => ({ id: t.commentId, file: t.path, line: t.line, severity: t.severity, title: t.title, text: t.text, code: t.hunk }))),
    ].join('\n'),
  }).catch((e) => { markAll('failed'); throw e; }); // a failed run is not retried every tick (button in PRs retries)
  const byId = new Map(threads.map((t) => [String(t.commentId), t]));
  const plain = core.store.getFlag('plain.items') || {};
  let created = 0;
  for (const it of items) {
    const t = byId.get(String(it.id)); const d = it.data || {};
    if (!t || !d.reply) continue;
    const stance = ['acepto', 'no aplica', 'duda'].includes(d.stance) ? d.stance : 'duda';
    const { decision } = core.store.createDecision({
      agentId: 'frontend', title: `PR #${pr.number} · Responder al conejo: ${t.title}`.slice(0, 200),
      context: `Comentario de CodeRabbit (${t.severity || 'sin nivel'}) en ${t.path}${t.line ? ':' + t.line : ''}:\n${t.title}\n${t.text}\n\nPostura propuesta: ${stance}.\n${t.url}`,
      proposedAction: { tool: REPLY_TOOL, args: { repo: pr.repo, pr: pr.number, commentId: t.commentId, url: t.url, body: String(d.reply).slice(0, 2000) } },
      actionClass: 'github.reply_review', level: 'A2',
    });
    proposed[t.commentId] = decision.id;
    plain[decision.id] = { title: `${pr.ticket ? pr.ticket + ' · ' : ''}${it.summary || t.title}`.slice(0, 120), text: `${d.why || ''}\nPostura: ${stance}. Si aprobás, se publica la respuesta en GitHub con tu cuenta.`.trim(), at: new Date().toISOString() };
    created++;
  }
  // Threads the model skipped still count as proposed, so a bad answer doesn't loop forever.
  for (const t of threads) proposed[t.commentId] ??= 'skipped';
  core.store.setFlag('github.proposed', proposed);
  core.store.setFlag('plain.items', plain);
  return { pr: `${pr.repo}#${pr.number}`, created };
}

/** Posts an approved reply on the CodeRabbit thread (as the gh user). Giggi's note, if any, goes as an extra paragraph. */
export async function postReply(args, note) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(args.repo) || !Number.isInteger(Number(args.pr)) || !Number.isInteger(Number(args.commentId))) throw new Error('args inválidos');
  const body = [String(args.body || '').trim(), String(note || '').trim()].filter(Boolean).join('\n\n');
  await gh(['api', '-X', 'POST', `repos/${args.repo}/pulls/${Number(args.pr)}/comments/${Number(args.commentId)}/replies`, '-f', `body=${body}`]);
  return true;
}
