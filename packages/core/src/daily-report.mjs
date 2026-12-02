// Giggi's daily report (Ayer / Hoy / Bloqueos), written once per weekday into `knowledge/daily-reports.md`
// (newest entry on top; earlier entries are never edited). Read-only sources: local git and GitHub via `gh` (no LLM),
// then ONE Haiku run with read-only Linear + Granola connector tools to compose the report.
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { itemsFromLlm } from './sensors.mjs';
import { prsTodo, syncPrs } from './github-prs.mjs';

const TZ = 'America/Argentina/Buenos_Aires';
// Per-workspace config (workspace.yaml → dailyReport: { authorEmail, repos: [{ name, path, github? }] }). No personal defaults here.
const DEFAULTS = { authorEmail: '', repos: [] };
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
    // Full message: Giggi's commits often list every change in the body, not the subject.
    const out = await run('git', ['log', '--all', `--author=${email}`, `--since=${since}T00:00:00-03:00`, `--until=${until}T00:00:00-03:00`, '--format=%h%x1f%D%x1f%B%x1e'], repo.path);
    return { repo: repo.name, commits: out.split('\x1e').map((x) => x.trim()).filter(Boolean).map((l) => { const [sha, refs, msg] = l.split('\x1f'); return { sha, refs, message: String(msg || '').trim().slice(0, 1500) }; }) };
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

/** Giggi's own Claude / Claude Code sessions that day (local transcripts): her requests per project + artifacts she created.
 *  Catches work that leaves no commit (decks, artifacts, reviews). Free: plain file read, no LLM. */
export function claudeSessions(fromIso, toIso) {
  const base = join(homedir(), '.claude', 'projects');
  if (!existsSync(base)) return { error: 'sin sesiones locales' };
  const out = [];
  for (const proj of readdirSync(base)) {
    const dir = join(base, proj);
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.jsonl')).map((f) => join(dir, f)).filter((f) => statSync(f).mtime.toISOString() >= fromIso); } catch { continue; }
    const asks = [], artifacts = new Set();
    for (const f of files) {
      for (const line of readFileSync(f, 'utf8').split('\n')) {
        if (!line.includes('"timestamp"')) continue;
        let e; try { e = JSON.parse(line); } catch { continue; }
        if (!(e.timestamp >= fromIso && e.timestamp < toIso)) continue;
        const c = e.message?.content;
        if (e.type === 'user' && !e.isMeta) {
          const txt = typeof c === 'string' ? c : Array.isArray(c) ? c.filter((b) => b.type === 'text').map((b) => b.text).join(' ') : '';
          const t = txt.replace(/<[^>]+>[\s\S]*?<\/[^>]+>/g, '').replace(/\s+/g, ' ').trim();
          if (t.length > 12 && !t.startsWith('[') && !/^(sí|si|ok|dale|listo|gracias)\b/i.test(t)) asks.push(t.slice(0, 180));
        }
        if (Array.isArray(c)) for (const b of c) if (b.type === 'tool_use' && b.name === 'Artifact' && b.input?.title) artifacts.add(String(b.input.title));
      }
    }
    if (asks.length || artifacts.size) out.push({ project: proj.replace(/^[A-Z]--/, '').replace(/-/g, '/'), asks: asks.slice(-25), artifactsCreated: [...artifacts] });
  }
  return out;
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
  if (!cfg.repos.length) throw new Error('Configurá dailyReport.repos en workspace.yaml');
  if (!cfg.authorEmail) cfg.authorEmail = (await run('git', ['config', 'user.email'], cfg.repos[0].path).catch(() => '')).trim();
  const ayer = previousBusinessDay(today);
  await syncPrs(core).catch(() => {}); // fresh PR state, so the daily and the PRs tab say the same thing
  const [git, gh] = await Promise.all([
    Promise.all(cfg.repos.map((r) => gitCommits(r, cfg.authorEmail, ayer, today))),
    githubPrs(cfg.repos, ayer),
  ]);
  const unavailable = [...git.filter((g) => g.error && g.error !== 'repo no encontrado').map((g) => `Git (${g.repo})`), ...(gh.error ? ['GitHub'] : [])];
  // What Giggi approved from Agent HQ that day (tickets created in Linear, replies posted on GitHub): free, from the local store.
  const from = new Date(`${ayer}T03:00:00Z`).toISOString(), to = new Date(`${today}T03:00:00Z`).toISOString();
  const approved = core.store.listDecisions({ status: 'approved', limit: 200 })
    .filter((d) => d.resolvedAt >= from && d.resolvedAt < to && d.applyStatus === 'applied')
    .map((d) => ({ action: d.actionClass, title: d.title, ...(d.proposedAction?.args?.pr ? { pr: d.proposedAction.args.pr } : {}) }));
  const items = await itemsFromLlm(core.ws, core.store, {
    id: 'daily-report', model: 'haiku', maxTurns: 18,
    tools: ['mcp__claude_ai_Linear__list_issues', 'mcp__claude_ai_Linear__list_comments', 'mcp__claude_ai_Granola__search_meetings', 'mcp__claude_ai_Granola__get_meetings',
      'mcp__claude_ai_Google_Calendar__list_events', 'mcp__claude_ai_Google_Calendar__list_calendars'],
    prompt: [
      `Armá el daily report de Gisela (Giggi), Product Designer en Whalemate. Hoy es ${today}; "Ayer" = ${ayer} (día hábil anterior).`,
      'Fuentes ya leídas (JSON): commits de Giggi de ayer y PRs de GitHub.',
      `GIT: ${JSON.stringify(git)}`,
      `GITHUB: ${JSON.stringify(gh)}`,
      `LO QUE LOS PRS ABIERTOS LE PIDEN HOY A GIGGI (fuente de verdad, la misma que la pestaña PRs; si un PR no aparece acá, no tiene nada pendiente): ${JSON.stringify(prsTodo(core))}`,
      `APROBADO POR GIGGI DESDE AGENT HQ ESE DÍA (ya aplicado): ${JSON.stringify(approved)}`,
      `SESIONES DE CLAUDE DE GIGGI ESE DÍA (sus pedidos por proyecto y artifacts creados; sirven para detectar trabajo sin commit, como presentaciones, revisiones o decks): ${JSON.stringify(claudeSessions(from, to))}`,
      'En "ayer" una línea por cambio concreto (no una sola línea por commit): si el cuerpo de un commit lista varios cambios, desglosalos agrupando por pantalla o tema (máximo ~12 líneas en total), con el ticket si aparece. Sumá presentaciones/artifacts y revisiones que surjan de las sesiones.',
      'Incluí en "ayer" TODOS los repos con commits (también Agent HQ y product-os: son la app de agentes que Giggi está construyendo para su trabajo; resumí sus commits en 1 o 2 líneas por tema, en palabras de producto), los tickets creados en Linear y las respuestas a CodeRabbit publicadas (agrupadas por PR).',
      `Además, solo lectura: (1) Linear: mcp__claude_ai_Linear__list_issues con assignee "me" y updatedAt desde ${ayer} para ver issues que cambiaron de estado o tuvieron comentarios de Giggi ayer (usá list_comments solo si hace falta, máximo 5 issues);`,
      'y list_issues con assignee "me" para las que hoy están "In Progress" o "Todo" con prioridad 1 o 2.',
      `(2) Google Calendar (la fuente de verdad de SUS reuniones): mcp__claude_ai_Google_Calendar__list_events en el calendario principal de Giggi, de ${ayer} 00:00 a ${today} 23:59 (hora de Buenos Aires, -03:00).`,
      '    Contá solo eventos donde Giggi participa y no rechazó (responseStatus distinto de "declined"); ignorá eventos de todo el día, bloqueos personales (almuerzo, focus, OOO) y cancelados.',
      `(3) Granola: mcp__claude_ai_Granola__search_meetings con attended_only=true de ${ayer} a ${today} y get_meetings SOLO de reuniones que estén en su calendario, para decisiones, pedidos y próximos pasos que involucren a Giggi.`,
      '    Nunca uses reuniones que no estén en el calendario de Giggi (notas de otras personas o de otros equipos no cuentan).',
      'Si una fuente falla o no responde, agregala a "unavailable" y seguí con las demás. No inventes nada.',
      'Devolvé UN solo item: id = "daily", summary = "daily", data = { "ayer": [..], "hoy": [..], "bloqueos": [..], "unavailable": [..] } con strings cortos:',
      '- ayer: una línea por tarea (juntá varios commits de la misma tarea), con ticket o PR, ej. "InfoButton sin hover gris: PR #110 contra staging (DEV-5066)".',
      '- reuniones: en "hoy", primero las reuniones de HOY de su calendario que importan (con hora 24 h y título corto, ej. "11:00 Revisión de Risk Score con Cele"; nombrá solo a quienes no rechazaron); la daily del equipo y recurrentes sin agenda no van. En "ayer", las reuniones de ayer donde se decidió o se pidió algo (con el resultado en pocas palabras, si Granola lo tiene).',
      '- hoy: máximo 8 líneas (reuniones incluidas). Usá SOLO "LO QUE LOS PRS ABIERTOS LE PIDEN": en UNA línea los PRs con responderCodeRabbit > 0 (ej. "Responder comentarios de CodeRabbit: PR #105, #108"); en UNA línea los PRs con cambiosPrometidosSinHacer > 0 (ej. "Aplicar los cambios que acordaste con CodeRabbit: PR #105, #108"); una línea por pedido de una persona (responderPersonas o pedidosDeRevisores, decí quién y qué pide en pocas palabras); si no hay nada de PRs, no pongas líneas de PRs. Después, issues en curso (agrupadas) y pedidos de reuniones con fecha cercana. Sin contar threads ni detalles técnicos.',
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
