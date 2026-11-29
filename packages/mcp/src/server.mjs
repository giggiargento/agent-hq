#!/usr/bin/env node
// Minimal MCP server over stdio (newline-delimited JSON-RPC 2.0). No external SDK.
import { createInterface } from 'node:readline';
import { makeContext, listTools, callTool } from './tools.mjs';

let ctx;
let ctxError = null;
try { ctx = makeContext(); } catch (e) { ctxError = e.message; }

const send = (msg) => process.stdout.write(JSON.stringify(msg) + '\n');
const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { return; }
  const { id, method, params } = msg;
  if (id === undefined || id === null) return; // notifications (e.g. notifications/initialized)
  try {
    switch (method) {
      case 'initialize':
        return reply(id, {
          protocolVersion: params?.protocolVersion || '2025-06-18',
          capabilities: { tools: {} },
          serverInfo: { name: 'agentcore', version: '0.1.0' },
          instructions: 'agent-core: canal único para escribir conocimiento, delegar, proponer acciones externas y pedir decisiones. Terminá siempre con complete_task.',
        });
      case 'ping':
        return reply(id, {});
      case 'tools/list':
        return reply(id, { tools: listTools() });
      case 'tools/call': {
        if (ctxError) return reply(id, { content: [{ type: 'text', text: `agentcore no disponible: ${ctxError}` }], isError: true });
        try {
          const out = await callTool(ctx, params.name, params.arguments);
          return reply(id, { content: [{ type: 'text', text: JSON.stringify(out ?? null, null, 2) }] });
        } catch (e) {
          return reply(id, { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true });
        }
      }
      default:
        return fail(id, -32601, `method not found: ${method}`);
    }
  } catch (e) {
    return fail(id, -32603, e.message);
  }
});
