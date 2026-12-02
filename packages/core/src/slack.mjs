// Send a daily report to Slack when Giggi presses "Enviar a Slack" (her explicit action, never automatic).
// Isolated Haiku run that may call exactly one tool: the claude.ai Slack connector's send_message. Formats the report
// as standard markdown (the Slack connector converts it): **Ayer** / **Hoy** / **Bloqueos** with bullets, like in the app.
import { join } from 'node:path';
import { readdirSync, readFileSync } from 'node:fs';
import { findClaude } from '../../runtime-claude-code/src/find-claude.mjs';
import { runClaude, toRunRecord } from '../../runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../../runtime-claude-code/src/settings.mjs';
import { readReports } from './daily-report.mjs';

export const SLACK_SEND = 'mcp__claude_ai_Slack__slack_send_message';
const CHANNEL_FLAG = 'daily.slackChannel';
const SENT_FLAG = 'daily.slackSent';

/** https://linear.app/<workspace>, from any synced ticket's URL. */
function linearBase(core) {
  try {
    const dir = join(core.ws.knowledgeRoot || join(core.ws.root, 'knowledge'), 'tickets');
    for (const f of readdirSync(dir).slice(0, 20)) {
      const m = readFileSync(join(dir, f), 'utf8').match(/https:\/\/linear\.app\/[\w-]+/);
      if (m) { core.store.setFlag('daily.linearBase', m[0]); return m[0]; }
    }
  } catch { /* no tickets synced yet */ }
  return null;
}

export const slackConfig = (store) => ({ channel: store.getFlag(CHANNEL_FLAG) || null, sent: store.getFlag(SENT_FLAG) || {} });
export function setSlackChannel(store, channel) {
  const c = String(channel || '').trim();
  if (c && !/^[CG][A-Z0-9]{6,}$/.test(c)) throw new Error('el id del canal empieza con C y tiene letras y números (ej. C0CNCPLA8PL)');
  store.setFlag(CHANNEL_FLAG, c || null);
  return slackConfig(store);
}

const DAY_FMT = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

/**
 * Links for the message: tickets → Linear, PRs → GitHub. "PR #110" is whalemate-ui (Giggi's usual repo);
 * "PR admin #969" / "PR training #12" / "PR discovery #3" point to that repo.
 */
export function linkify(text, { linear, repos = {} } = {}) {
  let t = String(text);
  const pr = (repo, n) => (repos[repo] ? `https://github.com/${repos[repo]}/pull/${n}` : null);
  // "PR #104", "PR admin #969", and lists like "PR #104, #105 y #109": every #N of the list links to that repo.
  t = t.replace(/\bPRs? (?:(admin|training|discovery) )?#\d+(?:(?:,\s*|\s+y\s+|\s+and\s+)#\d+)*/gi, (m, which) => {
    const repo = { admin: 'whalemate-admin-new', training: 'whalemate-training', discovery: 'Discovery Engine' }[(which || '').toLowerCase()] || 'whalemate-ui';
    if (!repos[repo]) return m;
    const lead = m.match(/^PRs? (?:\w+ )?/i)[0];
    return lead + m.slice(lead.length).replace(/#(\d+)/g, (_, n) => `[#${n}](${pr(repo, n)})`);
  });
  if (linear) t = t.replace(/(?<![\[/\w-])([A-Z][A-Z0-9]{1,9}-\d+)(?![\w\]])/g, (k) => `[${k}](${linear}/issue/${k})`);
  return t;
}

/** App markdown → the message for the Slack connector (standard markdown: **bold**, - lists, [links](url)). */
export function toSlack(date, text, links) {
  const lines = String(text).split('\n').filter((l) => !/^Fuente no disponible/.test(l.trim()));
  const out = [`**Daily · ${DAY_FMT(date)}**`];
  for (const raw of lines) {
    const l = raw.trim();
    const h = l.match(/^\*\*(.+?)\*\*:?$/);
    if (h) { out.push('', `**${h[1]}**`); continue; }
    if (!l) continue;
    out.push(linkify(l.replace(/^[-*•]\s+/, '- '), links));
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

export async function sendDailyToSlack(core, { date }) {
  if (core.isStopped()) throw new Error('kill switch activo');
  const { channel } = slackConfig(core.store);
  if (!channel) throw new Error('falta el canal de Slack');
  const entry = readReports(core.ws.root).find((e) => e.date === date);
  if (!entry) throw new Error('no encontré ese daily');
  const repos = Object.fromEntries((core.W.dailyReport?.repos || []).filter((r) => r.github).map((r) => [r.name, r.github]));
  const anyTicket = core.store.getFlag('daily.linearBase') || linearBase(core);
  const message = toSlack(entry.date, entry.text, { linear: anyTicket, repos });
  const ws = core.ws;
  const settingsPath = writeRunSettings({ outDir: join(ws.runtime.dataDir, 'runs'), name: `slack-daily-${date}`, deny: [] });
  const runId = core.store.startRun({ taskId: null, agentId: 'giggi:slack-daily', kind: 'applier', model: 'haiku' });
  const r = await runClaude({
    bin: findClaude(ws.runtime.claudeBin).path, claudeConfigDir: ws.runtime.claudeConfigDir, cwd: ws.root, model: 'haiku', maxTurns: 4, settingsPath,
    allowedTools: [SLACK_SEND, 'ToolSearch'], permissionMode: 'dontAsk', timeoutMs: 120_000,
    extraEnv: { AGENTCORE_WORKSPACE: ws.root, AGENTCORE_DATA_DIR: ws.runtime.dataDir, AGENTCORE_AGENT_ID: 'giggi:slack-daily', AGENTCORE_APPLY_TOOL: SLACK_SEND },
    prompt: [
      `Cargá la herramienta ${SLACK_SEND} con ToolSearch si hace falta y hacé exactamente UNA llamada con channel_id "${channel}", unfurl_app_links false y este mensaje, copiado tal cual (sin cambiar ni agregar nada, links incluidos):`,
      '<<<', message, '>>>',
      'Después respondé solo "SENT" o "FAILED: <motivo>".',
    ].join('\n'),
  });
  const rec = toRunRecord(r);
  core.store.finishRun(runId, rec);
  const reply = String(r.result?.result || rec.error || rec.exit || '');
  if (!(rec.exit === 'success' && /\bSENT\b/.test(reply))) {
    const auth = /auth|connect|not found|no such tool|unknown tool|ToolSearch/i.test(reply);
    throw new Error(auth ? 'Slack no está conectado para los agentes: conectalo en claude.ai → Ajustes → Conectores → Slack.' : `Slack no lo mandó: ${reply.slice(0, 200)}`);
  }
  const sent = { ...(core.store.getFlag(SENT_FLAG) || {}), [date]: { at: new Date().toISOString(), channel } };
  core.store.setFlag(SENT_FLAG, sent);
  core.store.emit('daily.sent_slack', { payload: { date, channel } });
  return { sent: true, date, channel };
}
