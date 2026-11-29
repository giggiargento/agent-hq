// Local HTTP API + SSE + dashboard for one workspace. Binds to 127.0.0.1 only; mutating calls need the local token.
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import YAML from 'yaml';
import { Knowledge } from './knowledge.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const DASHBOARD = resolve(here, '../../dashboard/index.html');

const CONFIG_KEYS = [/^model\.(agent|intent)\.[\w.-]+$/, /^budget\.(workspace|agent\.[\w-]+)\.(runs|costUsd)$/, /^level\.[\w.*-]+$/, /^agent\.[\w-]+\.enabled$/, /^sensor\.[\w-]+\.enabled$/, /^runtime\.(mode|maxParallelRuns)$/];

export function startServer(core, { port } = {}) {
  const tokenFile = join(core.ws.runtime.dataDir, 'api-token');
  if (!existsSync(tokenFile)) writeFileSync(tokenFile, randomBytes(24).toString('hex'));
  const token = readFileSync(tokenFile, 'utf8').trim();
  const knowledge = () => new Knowledge({ root: core.ws.root, entities: core.ws.entities });
  let busy = null; // current manual cycle

  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch { ok({}); } }); });
  const background = (label, fn) => {
    if (busy) return { started: false, busy };
    busy = label;
    fn().catch((e) => core.log(`[${label}] ${e.message}`)).finally(() => { busy = null; });
    return { started: true };
  };

  const server = createServer(async (req, res) => {
    const host = (req.headers.host || '').split(':')[0];
    if (!['127.0.0.1', 'localhost'].includes(host)) return json(res, 403, { error: 'forbidden host' });
    const url = new URL(req.url, 'http://127.0.0.1');
    const p = url.pathname;
    try {
      if (req.method === 'GET' && p === '/') {
        const html = readFileSync(DASHBOARD, 'utf8').replace('__AGENTCORE_TOKEN__', token);
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(html);
      }
      if (req.method === 'GET' && p === '/api/state') return json(res, 200, { ...core.snapshot(), busy });
      if (req.method === 'GET' && p === '/api/presentation') return json(res, 200, core.ws.presentation || {});
      if (req.method === 'GET' && p === '/api/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        let seq = Number(url.searchParams.get('since') || core.store.recentEvents(1)[0]?.seq || 0);
        const timer = setInterval(() => {
          for (const e of core.store.eventsSince(seq, 200)) { seq = e.seq; res.write(`id: ${e.seq}\nevent: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); }
          res.write(': ping\n\n');
        }, 1000);
        req.on('close', () => clearInterval(timer));
        return;
      }
      if (req.method === 'GET' && p === '/api/events/recent') return json(res, 200, core.store.recentEvents(Number(url.searchParams.get('limit') || 100)));
      if (req.method === 'GET' && p.startsWith('/api/tasks/')) {
        const id = p.split('/')[3];
        const task = core.store.getTask(id);
        if (!task) return json(res, 404, { error: 'not found' });
        return json(res, 200, { task, runs: core.store.q('SELECT * FROM runs WHERE task_id = ? ORDER BY started_at', id), decisions: core.store.listDecisions({ limit: 500 }).filter((d) => d.taskId === id), children: core.store.q('SELECT id, agent_id, intent, status FROM tasks WHERE parent_task_id = ?', id) });
      }
      if (req.method === 'GET' && p === '/api/knowledge') {
        const folder = url.searchParams.get('folder');
        if (folder) return json(res, 200, knowledge().listDocuments(folder));
        return json(res, 200, knowledge().query({ type: url.searchParams.get('type') || undefined, limit: 200 }));
      }
      if (req.method === 'GET' && p === '/api/knowledge/doc') return json(res, 200, { content: knowledge().readDocument(url.searchParams.get('path') || '') });

      if (req.method !== 'POST') return json(res, 404, { error: 'not found' });
      if (req.headers['x-agentcore-token'] !== token) return json(res, 401, { error: 'missing or invalid token' });
      const body = await readBody(req);

      let m;
      if ((m = p.match(/^\/api\/decisions\/([\w-]+)\/resolve$/))) {
        if (!['approved', 'rejected', 'edited'].includes(body.status)) return json(res, 400, { error: 'status must be approved|rejected|edited' });
        return json(res, 200, core.resolveDecision(m[1], body));
      }
      if ((m = p.match(/^\/api\/agents\/([\w-]+)\/message$/))) return json(res, 200, core.message(m[1], String(body.text || '').slice(0, 4000)));
      if ((m = p.match(/^\/api\/agents\/([\w-]+)\/tasks$/))) return json(res, 200, core.createManualTask({ agentId: m[1], intent: body.intent, input: body.input, model: body.model }));
      if (p === '/api/config') {
        if (!CONFIG_KEYS.some((re) => re.test(body.key))) return json(res, 400, { error: `key not editable: ${body.key}` });
        if (body.key.startsWith('model.') && body.value && /fable/i.test(body.value)) return json(res, 400, { error: 'fable requires explicit authorization (models.forbidden)' });
        if (body.key.startsWith('level.') && body.value && !['A2', 'A3'].includes(body.value)) return json(res, 400, { error: 'only A2/A3 can be set from the app' });
        core.store.setOverride(body.key, body.value);
        return json(res, 200, { ok: true });
      }
      if (p === '/api/cycle') return json(res, 202, background('cycle', () => core.tick({ sensors: body.sensors !== false, force: !!body.force, manual: true, maxRuns: body.maxRuns ?? Infinity })));
      if (p === '/api/queue/run') return json(res, 202, background('queue', () => core.runQueue({ manual: true, maxRuns: body.maxRuns ?? Infinity, agentId: body.agentId })));
      if ((m = p.match(/^\/api\/sensors\/([\w-]+)\/run$/))) return json(res, 202, background(`sensor:${m[1]}`, async () => { await core.runSensors({ ids: [m[1]], force: true }); core.processTriggers(); }));
      if (p === '/api/stop') { core.setStopped(!!body.on); return json(res, 200, { stopped: core.isStopped() }); }
      if (p === '/api/resume') { core.store.setFlag('paused', false); core.store.setFlag('pausedUntil', null); core.store.setFlag('pausedReason', null); core.store.emit('system.resumed', { payload: { by: 'human' } }); return json(res, 200, { ok: true }); }
      if ((m = p.match(/^\/api\/tasks\/([\w-]+)\/cancel$/))) {
        const t = core.store.getTask(m[1]);
        if (!t || !['queued', 'paused_budget', 'blocked'].includes(t.status)) return json(res, 400, { error: 'only queued/paused/blocked tasks can be cancelled' });
        return json(res, 200, core.store.updateTask(m[1], { status: 'cancelled', finishedAt: new Date().toISOString() }));
      }
      return json(res, 404, { error: 'not found' });
    } catch (e) {
      return json(res, 500, { error: e.message });
    }
  });
  const listenPort = port || core.W.runtime.port || 4317;
  server.listen(listenPort, '127.0.0.1');
  return { server, port: listenPort, token };
}

export function presentationYaml(core) { return YAML.stringify(core.ws.presentation || {}); }
