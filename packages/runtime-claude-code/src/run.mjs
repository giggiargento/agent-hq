// Runs Claude Code headless for one agent task, isolated per workspace.
// Subscription auth: ANTHROPIC_API_KEY is removed from the child env and CLAUDE_CONFIG_DIR points
// to the workspace's own login. Never uses --bare (it ignores OAuth and hooks).
import { spawn, execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** Environment for any child claude process of a workspace. */
export function workspaceEnv({ claudeConfigDir, extraEnv = {} }) {
  const env = { ...process.env, ...extraEnv, CLAUDE_CONFIG_DIR: claudeConfigDir };
  for (const k of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']) delete env[k];
  return env;
}

/** `claude auth status` for the workspace login. */
export function authStatus({ bin, claudeConfigDir }) {
  try {
    const out = execFileSync(bin, ['auth', 'status'], {
      env: workspaceEnv({ claudeConfigDir }),
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 30_000,
    });
    return JSON.parse(out);
  } catch (e) {
    const txt = (e.stdout || '').toString();
    try { return JSON.parse(txt); } catch { return { loggedIn: false, error: (e.stderr || e.message || '').toString().slice(0, 500) }; }
  }
}

/**
 * @param {object} o
 * @param {string} o.bin
 * @param {string} o.claudeConfigDir
 * @param {string} o.cwd
 * @param {string} o.prompt                     sent via stdin
 * @param {string} [o.model]
 * @param {number} [o.maxTurns]
 * @param {string} [o.settingsPath]             generated settings (deny rules + guard hook)
 * @param {string} [o.mcpConfigPath]
 * @param {boolean} [o.strictMcpConfig]
 * @param {string[]} [o.allowedTools]
 * @param {string[]} [o.disallowedTools]
 * @param {string} [o.appendSystemPrompt]
 * @param {object} [o.agents]                   --agents JSON (subagent definitions)
 * @param {string} [o.agent]                    --agent <name> to run as that subagent
 * @param {string[]} [o.addDirs]
 * @param {string} [o.permissionMode]           default 'dontAsk' (deny anything not pre-allowed)
 * @param {object} [o.extraEnv]
 * @param {number} [o.timeoutMs]
 * @param {(ev:object)=>void} [o.onEvent]
 */
export function runClaude(o) {
  const args = ['-p', '--output-format', 'stream-json', '--verbose'];
  args.push('--permission-mode', o.permissionMode || 'dontAsk');
  if (o.model) args.push('--model', o.model);
  if (o.maxTurns) args.push('--max-turns', String(o.maxTurns));
  if (o.settingsPath) args.push('--settings', o.settingsPath);
  if (o.mcpConfigPath) args.push('--mcp-config', o.mcpConfigPath);
  if (o.strictMcpConfig) args.push('--strict-mcp-config');
  if (o.allowedTools?.length) args.push('--allowedTools', o.allowedTools.join(','));
  if (o.disallowedTools?.length) args.push('--disallowedTools', o.disallowedTools.join(','));
  if (o.appendSystemPrompt) args.push('--append-system-prompt', o.appendSystemPrompt);
  if (o.agents) args.push('--agents', JSON.stringify(o.agents));
  if (o.agent) args.push('--agent', o.agent);
  for (const d of o.addDirs || []) args.push('--add-dir', d);

  return new Promise((resolvePromise) => {
    const started = Date.now();
    const child = spawn(o.bin, args, {
      cwd: o.cwd,
      env: workspaceEnv({ claudeConfigDir: o.claudeConfigDir, extraEnv: o.extraEnv }),
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    const events = [];
    let init = null;
    let result = null;
    let buf = '';
    let stderr = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; child.kill(); }, o.timeoutMs || 10 * 60_000);
    let aborted = false;
    if (o.signal) {
      if (o.signal.aborted) { aborted = true; child.kill(); }
      else o.signal.addEventListener('abort', () => { aborted = true; child.kill(); }, { once: true });
    }

    child.stdout.on('data', (chunk) => {
      buf += chunk.toString();
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        events.push(ev);
        if (ev.type === 'system' && ev.subtype === 'init') init = ev;
        if (ev.type === 'result') result = ev;
        if (ev.type === 'rate_limit_event') savePlanUsage(ev.rate_limit_info, o.extraEnv?.AGENTCORE_DATA_DIR);
        o.onEvent?.(ev);
      }
    });
    child.stderr.on('data', (c) => { stderr += c.toString(); });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolvePromise({
        exitCode: code,
        timedOut,
        aborted,
        durationMs: Date.now() - started,
        init,
        result,
        events,
        stderr: stderr.slice(-4000),
        args,
      });
    });
    child.stdin.end(o.prompt);
  });
}

/** Normalizes the result event into a Run ledger record (see contracts runtime.schema.json#Run). */
export function toRunRecord(r) {
  const res = r.result || {};
  const u = res.usage || {};
  return {
    sessionId: res.session_id || r.init?.session_id,
    model: r.init?.model,
    turns: res.num_turns,
    inputTokens: u.input_tokens,
    outputTokens: u.output_tokens,
    cacheReadTokens: u.cache_read_input_tokens,
    costUsdEstimate: res.total_cost_usd,
    modelUsage: res.modelUsage,
    permissionDenials: res.permission_denials || [],
    // Note: the CLI can report subtype "success" together with is_error=true (e.g. "Not logged in").
    exit: r.aborted ? 'killed' : r.timedOut ? 'timeout'
      : res.subtype === 'error_max_turns' ? 'max_turns'
      : res.subtype === 'success' && !res.is_error ? 'success' : 'error',
    error: res.is_error ? String(res.result || res.terminal_reason || '').slice(0, 300) : undefined,
    durationMs: r.durationMs,
  };
}

/** Claude plan limits as reported by each run (5-hour and weekly utilization). Shared file so the app can show it. */
function savePlanUsage(info, dataDir) {
  if (!info || !dataDir) return;
  try {
    const w = info.unifiedWindows || {};
    const pick = (x) => (x ? { pct: Math.round((x.utilization ?? 0) * 100), resetsAt: x.resetsAt ? new Date(x.resetsAt * 1000).toISOString() : null, status: x.status || null } : null);
    writeFileSync(join(dataDir, 'plan-usage.json'), JSON.stringify({ at: new Date().toISOString(), status: info.status, fiveHour: pick(w.five_hour), sevenDay: pick(w.seven_day), overage: !!info.isUsingOverage }));
  } catch { /* best effort */ }
}
