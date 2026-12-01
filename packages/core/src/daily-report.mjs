// Giggi's daily report (Ayer / Hoy / Bloqueos), written once per weekday into `knowledge/daily-reports.md`
// (newest entry on top; earlier entries are never edited). Read-only sources: local git and GitHub via `gh` (no LLM),
// then ONE Haiku run with read-only Linear + Granola connector tools to compose the report.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { itemsFromLlm } from './sensors.mjs';

const TZ = 'America/Argentina/Buenos_Aires';
const DEFAULTS = {
  authorEmail: 'gisela@whalemate.com',
  repos: [
    { name: 'Discovery Engine', path: 'E:/Whalemate/Producto/Discovery/Discovery Engine', github: 'Whalemate/discovery-engine' },
    { name: 'whalemate-ui', path: 'E:/Whalemate/Producto/whalemate-ui', github: 'Whalemate/whalemate-ui' },
  ],
};
const FILE = (root) => join(root, 'knowledge', 'daily-reports.md');

const run = (cmd, args, cwd) => new Promise((resolve, reject) => {
  execFile(cmd, args, { cwd, timeout: 60_000, maxBuffer: 20 * 1024 * 1024, windowsHide: true }, (err, out, errOut) => (err ? reject(new Error(String(errOut || err.message).trim().slice(0, 300))) : resolve(out)));
});

/** YYYY-MM-DD in Buenos Aires. */
export const dayOf = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
/** Previous business day (Monday → Friday). */
export function previousBusinessDay(today = dayOf()) {
  const d = new Date(`${today}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() - 1); while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
}
const weekday = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

async function gitCommits(repo, email, since, until) {
  if (!existsSync(repo.path)) return { repo: repo.name, error: 'repo no encontrado' };
  try {
    // -03:00 = Buenos Aires; the whole previous business day up to the start of today.
    const out = await run('git', ['log', '--all', `--author=${email}`, `--since=${since}T00:00:00-03:00`, `--until=${until}T00:00:00-03:00`, '--format=%h%x09%s%x09%D'], repo.path);
    return { repo: repo.name, commits: out.split('\n').filter(Boolean).map((l) => { const [sha, subject, refs] = l.split('\t'); return { sha, subject, refs }; }) };
  } catch (e) { return { repo: repo.name, error: e.message }; }
}

const PR_FIELDS = `number title url state isDraft createdAt updatedAt baseRefName reviewDecision author { login }
  reviews(last: 10) { nodes { author { login } state submittedAt } }
  reviewThreads(first: 50) { nodes { isResolved } }`;
async function githubPrs(repos, since) {
  const scope = repos.filter((r) => r.github).map((r) => `repo:${r.github}`).join(' ');
  const q = (s) => `query { search(query: "${s}", type: ISSUE, first: 40) { nodes { ... on PullRequest { ${PR_FIELDS} repository { name } } } } }`;
  try {
    const [touched, open] = await Promise.all([
      run('gh', ['api', 'graphql', '-f', `query=${q(`is:pr involves:@me ${scope} updated:>=${since}`)}`]),
      run('gh', ['api', 'graphql', '-f', `query=${q(`is:pr is:open author:@me ${scope}`)}`]),
    ]);
    const slim = (p) => ({ repo: p.repository?.name, number: p.number, title: p.title, url: p.url, state: p.isDraft ? 'DRAFT' : p.state, base: p.baseRefName, author: p.author?.login,
      createdAt: p.createdAt?.slice(0, 10), updatedAt: p.updatedAt?.slice(0, 10), reviewDecision: p.reviewDecision,
      reviews: (p.reviews?.nodes || []).map((r) => `${r.author?.login}:${r.state}:${r.submittedAt?.slice(0, 10)}`),
      unresolvedThreads: (p.reviewThreads?.nodes || []).filter((t) => !t.isResolved).length });
    const nodes = (o) => (JSON.parse(o).data?.search?.nodes || []).filter((p) => p?.number).map(slim);
    return { touchedSinceYesterday: nodes(touched), myOpenPrs: nodes(open) };
  } catch (e) { return { error: e.message }; }
}

export function readReports(root, limit = 15) {
  const f = FILE(root);
  if (!existsSync(f)) return [];
  return readFileSync(f, 'utf8').split(/^## (?=\d{4}-\d{2}-\d{2})/m).slice(1).slice(0, limit)
    .map((chunk) => { const [head, ...rest] = chunk.split('\n'); return { date: head.trim().slice(0, 10), text: rest.join('\n').trim() }; });
}

function prependReport(root, date, text) {
  const f = FILE(root);
  mkdirSync(dirname(f), { recursive: true });
  const prev = existsSync(f) ? readFileSync(f, 'utf8') : '# Daily reports\n\n';
  const [title, ...body] = prev.split(/(?=^## \d{4}-\d{2}-\d{2})/m);
  const entries = body.filter((e) => !e.startsWith(`## ${date}`)); // only today's own entry can be regenerated
  writeFileSync(f, `${title.trimEnd()}\n\n## ${date}\n\n${text.trim()}\n\n${entries.join('')}`.replace(/\n{3,}/g, '\n\n'));
}

const bullets = (xs) => (Array.isArray(xs) ? xs : []).map((x) => String(x).trim()).filter(Boolean).map((x) => `- ${x.replace(/^[-•*]\s*/, '')}`);

export async function generateDailyReport(core, { today = dayOf() } = {}) {
  if (core.isStopped()) throw new Error('kill switch activo');
  const cfg = { ...DEFAULTS, ...(core.W.dailyReport || {}) };
  const ayer = previousBusinessDay(today);
  const [git, gh] = await Promise.all([
    Promise.all(cfg.repos.map((r) => gitCommits(r, cfg.authorEmail, ayer, today))),
    githubPrs(cfg.repos, ayer),
  ]);
  const unavailable = [...git.filter((g) => g.error).map((g) => `Git (${g.repo})`), ...(gh.error ? ['GitHub'] : [])];
  const items = await itemsFromLlm(core.ws, core.store, {
    id: 'daily-report', model: 'haiku', maxTurns: 14,
    tools: ['mcp__claude_ai_Linear__list_issues', 'mcp__claude_ai_Linear__list_comments', 'mcp__claude_ai_Granola__search_meetings', 'mcp__claude_ai_Granola__get_meetings'],
    prompt: [
      `Armá el daily report de Gisela (Giggi), Product Designer en Whalemate. Hoy es ${today}; "Ayer" = ${ayer} (día hábil anterior).`,
      'Fuentes ya leídas (JSON): commits de Giggi de ayer y PRs de GitHub.',
      `GIT: ${JSON.stringify(git)}`,
      `GITHUB: ${JSON.stringify(gh)}`,
      `Además, solo lectura: (1) Linear: mcp__claude_ai_Linear__list_issues con assignee "me" y updatedAt desde ${ayer} para ver issues que cambiaron de estado o tuvieron comentarios de Giggi ayer (usá list_comments solo si hace falta, máximo 5 issues);`,
      'y list_issues con assignee "me" para las que hoy están "In Progress" o "Todo" con prioridad 1 o 2.',
      `(2) Granola: mcp__claude_ai_Granola__search_meetings de ${ayer} a ${today} y get_meetings de las relevantes, para decisiones, pedidos y próximos pasos que involucren a Giggi.`,
      'Si una fuente falla o no responde, agregala a "unavailable" y seguí con las demás. No inventes nada.',
      'Devolvé UN solo item: id = "daily", summary = "daily", data = { "ayer": [..], "hoy": [..], "bloqueos": [..], "unavailable": [..] } con strings cortos:',
      '- ayer: una línea por tarea (juntá varios commits de la misma tarea), con ticket o PR, ej. "InfoButton sin hover gris: PR #110 contra staging (DEV-5066)".',
      '- hoy: máximo 6 líneas. Juntá en UNA línea los PRs con comentarios de CodeRabbit por responder (ej. "Responder comentarios de CodeRabbit: PR #105, #108, #109"). Una línea por PR con cambios pedidos por una persona (decí quién), issues en curso (agrupadas) y pedidos de reuniones con fecha cercana. Sin contar threads ni detalles técnicos. No incluyas reuniones de rutina (daily) sin pedidos concretos.',
      `- bloqueos: SOLO si Giggi depende de otra persona: PR abierto esperando review humana hace más de 2 días al ${today} sin ninguna review humana (decí de quién se espera si se sabe), issue en estado bloqueado, o dependencia explícita de alguien. Cambios pedidos o comentarios de CodeRabbit NO son bloqueos (son trabajo de Giggi). Si no hay, [].`,
      'Español neutro, bullets cortos, sin primera persona hacia el lector, sin preguntas, sin ofrecimientos.',
    ].join('\n'),
  });
  const d = (items.find((x) => x.id === 'daily') || items[0])?.data || {};
  const blk = bullets(d.bloqueos);
  const missing = [...new Set([...unavailable, ...(Array.isArray(d.unavailable) ? d.unavailable.map(String) : [])])];
  const text = ['**Ayer**', ...(bullets(d.ayer).length ? bullets(d.ayer) : ['- Sin actividad registrada']), '**Hoy**', ...(bullets(d.hoy).length ? bullets(d.hoy) : ['- Sin pendientes registrados']),
    '**Bloqueos**', ...(blk.length ? blk : ['- Sin bloqueos']), ...(missing.length ? ['', `Fuente no disponible: ${missing.join(', ')}`] : [])].join('\n');
  prependReport(core.ws.root, today, text);
  core.store.setFlag('daily.last', { date: today, at: new Date().toISOString() });
  return { date: today, ayer, lines: text.split('\n').length };
}

/** Due when: weekday, 09:10+ in Buenos Aires, and no report for today yet. */
export function dailyDue(core, now = new Date()) {
  const today = dayOf(now);
  if ([0, 6].includes(weekday(today))) return false;
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(now);
  if (hm < '09:10') return false;
  const last = core.store.getFlag('daily.last')?.date;
  const tried = core.store.getFlag('daily.lastAttempt')?.date;
  return last !== today && tried !== today;
}
