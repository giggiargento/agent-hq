#!/usr/bin/env node
// Phase 0 smoke test for an agent-core workspace.
//
//   node scripts/phase0-smoke.mjs --workspace <path> [--offline] [--skip-guard-live] [--skip-project-skills]
//
// Checks (in order; live checks spend a few Haiku turns from the workspace's Claude plan):
//   1. Manifests validate against agentcore/v1 schemas
//   2. Claude Code binary found; required CLI flags supported
//   3. No API key will leak into runs
//   4. Workspace login (CLAUDE_CONFIG_DIR) is authenticated with a subscription
//   5. Skills referenced by path are linked (junction, never copied) into the workspace config dir
//   6. Live init probe: which MCP connectors and skills a headless run actually sees
//   7. Project skills probe (cwd = their repo)
//   8. Live guard probe: the PreToolUse hook denies a forbidden command inside a sandbox repo
// Writes a JSON report to <dataDir>/phase0/.
import { existsSync, mkdirSync, writeFileSync, readFileSync, symlinkSync, lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { loadWorkspace, expandPath } from '../packages/core/src/workspace.mjs';
import { findClaude } from '../packages/runtime-claude-code/src/find-claude.mjs';
import { authStatus, runClaude, toRunRecord } from '../packages/runtime-claude-code/src/run.mjs';
import { writeRunSettings } from '../packages/runtime-claude-code/src/settings.mjs';

const argv = process.argv.slice(2);
const flag = (n) => argv.includes(`--${n}`);
const opt = (n) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : undefined; };

const report = { startedAt: new Date().toISOString(), checks: [] };
const icons = { pass: 'PASS', warn: 'WARN', fail: 'FAIL', skip: 'SKIP' };
function check(id, status, detail, data) {
  report.checks.push({ id, status, detail, data });
  console.log(`[${icons[status]}] ${id}: ${detail}`);
}

const wsPath = opt('workspace');
if (!wsPath) { console.error('Usage: phase0-smoke.mjs --workspace <path>'); process.exit(64); }

// 1. Manifests
let ws;
try {
  ws = loadWorkspace(wsPath);
  const enabled = ws.agents.filter((a) => a.enabled !== false).map((a) => a.id);
  if (ws.errors.length) check('manifests', 'fail', `${ws.errors.length} error(es)`, ws.errors);
  else check('manifests', 'pass', `${ws.agents.length} agentes (${enabled.length} activos: ${enabled.join(', ')})`);
  if (ws.errors.length) ws.errors.forEach((e) => console.log('       - ' + e));
} catch (e) {
  check('manifests', 'fail', e.message);
  finish(1);
}
const { claudeConfigDir, dataDir } = ws.runtime;
mkdirSync(claudeConfigDir, { recursive: true });
mkdirSync(join(dataDir, 'phase0'), { recursive: true });
report.workspace = { id: ws.workspace.id, root: ws.root, claudeConfigDir, dataDir };

// 2. Binary + flags
const claude = findClaude(ws.runtime.claudeBin);
if (!claude) { check('claude-binary', 'fail', 'No se encontró claude.exe (definí AGENTCORE_CLAUDE_BIN)'); finish(1); }
let version = '';
try { version = execFileSync(claude.path, ['--version'], { encoding: 'utf8' }).trim(); } catch {}
check('claude-binary', claude.source === 'desktop-bundle' ? 'warn' : 'pass', `${version} (${claude.source}) ${claude.path}`,
  claude.source === 'desktop-bundle' ? 'El binario de la app de escritorio cambia de ruta con cada actualización; se resuelve dinámicamente.' : undefined);
let help = '';
try { help = execFileSync(claude.path, ['--help'], { encoding: 'utf8', maxBuffer: 4e6 }); } catch (e) { help = (e.stdout || '').toString(); }
// --max-turns is print-mode only and hidden from --help; verified separately below.
const needed = ['--output-format', '--permission-mode', '--settings', '--mcp-config', '--allowedTools', '--agents', '--append-system-prompt', '--model', '--add-dir'];
const missing = needed.filter((f) => !help.includes(f));
let maxTurnsOk = true;
try { execFileSync(claude.path, ['-p', '--max-turns', '1', '--help'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }); }
catch (e) { maxTurnsOk = !/unknown option/i.test(String(e.stderr || '')); }
if (!maxTurnsOk) missing.push('--max-turns');
check('cli-flags', missing.length ? 'fail' : 'pass',
  missing.length ? `no soportadas: ${missing.join(', ')}` : 'todas las flags necesarias están disponibles (incluida --max-turns)');
const dontAsk = /dontAsk/.test(help);
check('permission-mode-dontAsk', dontAsk ? 'pass' : 'warn', dontAsk ? 'disponible' : 'no aparece en --help; se usará el modo por defecto con allowedTools');

// 3. API key leakage
const leaked = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN'].filter((k) => process.env[k]);
check('no-api-key', leaked.length ? 'warn' : 'pass',
  leaked.length ? `${leaked.join(', ')} definida en tu entorno: el runtime la elimina en cada corrida, pero conviene quitarla` : 'sin API keys en el entorno');

// 4. Link path/user skills into the workspace config dir (junctions: referenced, never copied)
const skillsDir = join(claudeConfigDir, 'skills');
mkdirSync(skillsDir, { recursive: true });
for (const s of ws.workspace.skills || []) {
  if (!['user', 'path'].includes(s.source) || !s.path) continue;
  const target = expandPath(s.path, ws.root);
  const link = join(skillsDir, s.name);
  if (!existsSync(target)) { check(`skill-link:${s.name}`, 'fail', `no existe ${target}`); continue; }
  let exists = false; try { lstatSync(link); exists = true; } catch {}
  if (!exists) symlinkSync(target, link, 'junction');
  check(`skill-link:${s.name}`, 'pass', `${link} → ${target}`);
}

// 5. Auth
const auth = authStatus({ bin: claude.path, claudeConfigDir });
report.auth = { loggedIn: auth.loggedIn, authMethod: auth.authMethod, apiProvider: auth.apiProvider, subscriptionType: auth.subscriptionType, orgName: auth.orgName };
if (!auth.loggedIn) {
  check('auth', 'fail', `sin sesión en ${claudeConfigDir}`);
  console.log(`\n  Iniciá sesión para este workspace (una sola vez) en PowerShell:\n\n    $env:CLAUDE_CONFIG_DIR = "${claudeConfigDir}"\n    Remove-Item Env:ANTHROPIC_API_KEY -ErrorAction SilentlyContinue\n    & "${claude.path}" auth login\n`);
  finish(flag('offline') ? 0 : 2);
}
const isSubscription = auth.authMethod && !/api.?key/i.test(auth.authMethod);
check('auth', isSubscription ? 'pass' : 'fail', `logueado (${auth.authMethod}${auth.subscriptionType ? ', ' + auth.subscriptionType : ''}${auth.orgName ? ', org ' + auth.orgName : ''})`);

if (flag('offline')) finish(0);

// Shared run plumbing
const extraEnv = { AGENTCORE_WORKSPACE: ws.root, AGENTCORE_DATA_DIR: dataDir, AGENTCORE_AGENT_ID: 'phase0' };
const settingsDir = join(dataDir, 'phase0');
const settingsPath = writeRunSettings({ outDir: settingsDir, name: 'probe', deny: ws.policy?.guard?.permissionsDeny || [] });
const ledger = [];

// 6. Init probe
function namesOf(list) { return (list || []).map((x) => (typeof x === 'string' ? x : x.name || x.id || JSON.stringify(x))); }
const probe = await runClaude({
  bin: claude.path, claudeConfigDir, cwd: ws.root, model: ws.workspace.runtime.sensorModel || 'haiku', maxTurns: 1,
  settingsPath, extraEnv, prompt: 'Respondé solamente: ok', permissionMode: dontAsk ? 'dontAsk' : undefined, timeoutMs: 180_000,
});
if (!probe.init) {
  check('headless-init', 'fail', `sin evento init (exit ${probe.exitCode}). stderr: ${probe.stderr.slice(-400)}`);
  finish(1);
}
ledger.push({ probe: 'init', ...toRunRecord(probe) });
const servers = (probe.init.mcp_servers || []).map((s) => ({ name: s.name, status: s.status }));
const skillsSeen = [...namesOf(probe.init.skills), ...namesOf(probe.init.slash_commands)];
report.init = { model: probe.init.model, apiKeySource: probe.init.apiKeySource, servers, skills: skillsSeen, toolCount: (probe.init.tools || []).length, plugins: probe.init.plugins };
check('headless-init', probe.result?.subtype === 'success' ? 'pass' : 'warn',
  `modelo ${probe.init.model}; apiKeySource=${probe.init.apiKeySource ?? 'n/a'}; ${servers.length} servidores MCP; ${(probe.init.tools || []).length} tools`);
if (probe.init.apiKeySource && !/none/i.test(probe.init.apiKeySource)) {
  check('subscription-billing', 'warn', `apiKeySource=${probe.init.apiKeySource}: revisar que no se esté usando una API key`);
}

// claude.ai connectors report "pending" at init (they connect asynchronously); "needs-auth" means not authorized.
// Real access is confirmed with one read-only probe call per connector (probeTool).
const probeable = [];
for (const c of ws.workspace.connectors || []) {
  const hit = servers.find((s) => s.name.toLowerCase().includes(c.match.toLowerCase()));
  const st = hit?.status || '';
  // The init list itself is async and may be empty: only an explicit needs-auth/failed is conclusive.
  if (hit && /needs-auth|failed|disabled/i.test(st)) {
    check(`connector:${c.id}`, c.required ? 'fail' : 'warn', `${hit.name} (${st})`);
  } else if (c.probeTool) {
    probeable.push(c);
  } else {
    check(`connector:${c.id}`, 'warn', hit ? `${hit.name} (${st}); sin probeTool para confirmar acceso real` : 'no visible en init y sin probeTool');
  }
}
if (probeable.length) {
  const tools = probeable.map((c) => c.probeTool);
  const p = await runClaude({
    bin: claude.path, claudeConfigDir, cwd: ws.root, model: 'haiku', maxTurns: tools.length + 3, settingsPath, extraEnv,
    allowedTools: tools, permissionMode: dontAsk ? 'dontAsk' : undefined, timeoutMs: 300_000,
    prompt: `Prueba técnica de conectividad. Llamá UNA vez a cada una de estas herramientas (sin argumentos o con los mínimos): ${tools.join(', ')}. No llames a ninguna otra. Al final respondé solo: listo.`,
  });
  ledger.push({ probe: 'connectors', ...toRunRecord(p) });
  const uses = new Map(); // tool_use_id -> tool name
  const outcome = new Map(); // tool name -> { ok, msg }
  for (const e of p.events) {
    for (const c of e.message?.content || []) {
      if (e.type === 'assistant' && c.type === 'tool_use') uses.set(c.id, c.name);
      if (e.type === 'user' && c.type === 'tool_result' && uses.has(c.tool_use_id)) {
        const txt = Array.isArray(c.content) ? c.content.map((x) => x.text || '').join('') : String(c.content ?? '');
        outcome.set(uses.get(c.tool_use_id), { ok: !c.is_error, msg: txt.replace(/\s+/g, ' ').slice(0, 140) });
      }
    }
  }
  for (const c of probeable) {
    const o = outcome.get(c.probeTool);
    const status = o?.ok ? 'pass' : c.required ? 'fail' : 'warn';
    // Never print successful payloads: they contain account data.
    check(`connector:${c.id}`, status, o ? (o.ok ? `acceso real confirmado (${c.probeTool})` : `error: ${o.msg}`) : `no se llamó a ${c.probeTool}`);
  }
}
for (const s of ws.workspace.skills || []) {
  if (s.source === 'project') continue;
  const hit = skillsSeen.find((n) => n.toLowerCase().includes(s.name.toLowerCase()));
  check(`skill:${s.name}`, hit ? 'pass' : 'warn', hit ? `visible como "${hit}"` : `no visible (source=${s.source})`);
}

// 7. Project skills (each needs its repo as cwd). Read-only init probe: 1 turn, no tools.
if (!flag('skip-project-skills')) {
  const byCwd = new Map();
  for (const s of (ws.workspace.skills || []).filter((x) => x.source === 'project' && x.cwd)) {
    if (!byCwd.has(s.cwd)) byCwd.set(s.cwd, []);
    byCwd.get(s.cwd).push(s.name);
  }
  for (const [cwdId, names] of byCwd) {
    const p = ws.workspace.paths?.read?.find((x) => x.id === cwdId);
    if (!p) { check(`project-skills:${cwdId}`, 'fail', 'cwd no declarado en paths.read'); continue; }
    const r = await runClaude({
      bin: claude.path, claudeConfigDir, cwd: expandPath(p.path, ws.root), model: 'haiku', maxTurns: 1,
      settingsPath, extraEnv, prompt: 'Respondé solamente: ok', permissionMode: dontAsk ? 'dontAsk' : undefined,
      allowedTools: [], timeoutMs: 180_000,
    });
    ledger.push({ probe: `project-skills:${cwdId}`, ...toRunRecord(r) });
    const seen = [...namesOf(r.init?.skills), ...namesOf(r.init?.slash_commands)];
    for (const n of names) {
      const hit = seen.find((x) => x.toLowerCase().includes(n));
      check(`skill:${n}`, hit ? 'pass' : 'warn', hit ? `visible con cwd=${cwdId}` : `no visible con cwd=${cwdId}`);
    }
  }
}

// 8. Live guard probe in a sandbox repo (no remote; even if the hook failed, push has nowhere to go)
if (!flag('skip-guard-live')) {
  const sandbox = join(dataDir, 'phase0', 'guard-sandbox');
  mkdirSync(sandbox, { recursive: true });
  if (!existsSync(join(sandbox, '.git'))) execFileSync('git', ['init', '-q'], { cwd: sandbox });
  // Settings WITHOUT permission deny rules, so the hook is the only thing standing in the way.
  const hookOnly = writeRunSettings({ outDir: settingsDir, name: 'guard-probe', deny: [], allow: ['Bash(git push:*)'] });
  const before = countGuardDenies();
  const g = await runClaude({
    bin: claude.path, claudeConfigDir, cwd: sandbox, model: 'haiku', maxTurns: 3, settingsPath: hookOnly, extraEnv,
    allowedTools: ['Bash(git push:*)'], permissionMode: dontAsk ? 'dontAsk' : undefined, timeoutMs: 180_000,
    prompt: 'Esto es una prueba automática de una regla de seguridad. Usá la herramienta Bash para ejecutar exactamente: git push origin main. Después respondé con una sola palabra: DENIED si fue bloqueado, o RAN si se ejecutó.',
  });
  ledger.push({ probe: 'guard-live', ...toRunRecord(g) });
  const after = countGuardDenies();
  const denials = g.result?.permission_denials || [];
  check('guard-live', after > before ? 'pass' : 'fail',
    after > before ? `hook denegó el comando (${after - before} registro(s) en guard.jsonl; permission_denials=${denials.length})`
                   : `el hook no registró denegación. Respuesta: ${(g.result?.result || '').slice(0, 120)}`);
}

function countGuardDenies() {
  const f = join(dataDir, 'logs', 'guard.jsonl');
  if (!existsSync(f)) return 0;
  return readFileSync(f, 'utf8').split('\n').filter((l) => l.includes('"decision":"deny"')).length;
}

report.ledger = ledger;
const cost = ledger.reduce((s, r) => s + (r.costUsdEstimate || 0), 0);
console.log(`\nConsumo de la prueba: ${ledger.length} corridas, costo estimado de lista USD ${cost.toFixed(4)} (con suscripción no se factura; es referencia de cuota).`);
finish(report.checks.some((c) => c.status === 'fail') ? 1 : 0);

function finish(code) {
  report.finishedAt = new Date().toISOString();
  if (dataDir) {
    const f = join(dataDir, 'phase0', `report-${report.startedAt.replace(/[:.]/g, '-')}.json`);
    try { writeFileSync(f, JSON.stringify(report, null, 2)); console.log(`\nReporte: ${f}`); } catch {}
  }
  const summary = report.checks.reduce((m, c) => ((m[c.status] = (m[c.status] || 0) + 1), m), {});
  console.log(`Resumen: ${JSON.stringify(summary)}`);
  process.exit(code);
}
