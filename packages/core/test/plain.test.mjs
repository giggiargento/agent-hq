import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { systemPrompt } from '../src/prompt.mjs';
import { plainPromptFor } from '../src/plain.mjs';

test('plain: style guide is appended to agent prompts when the workspace has one', () => {
  const root = mkdtempSync(join(tmpdir(), 'acore-pl-'));
  const ws = { root, workspace: { name: 'x' } }, agent = { id: 'a', name: 'A', objective: 'o' };
  assert.ok(!systemPrompt({ ws, agent }).includes('Estilo para lo que lee'));
  mkdirSync(join(root, '.agentcore', 'style'), { recursive: true });
  writeFileSync(join(root, '.agentcore', 'style', 'idioma-giggi.md'), '# Idioma Giggi\nvos');
  const p = systemPrompt({ ws, agent });
  assert.ok(p.includes('Estilo para lo que lee') && p.includes('# Idioma Giggi'));
});
test('plain: translate prompt carries ids and rules', () => {
  const p = plainPromptFor({ decisions: [{ id: 'd1', title: 't', context: 'c' }], tasks: [{ id: 'k1', summary: 's' }] });
  assert.ok(p.includes('"d1"') && p.includes('"k1"') && p.includes('rioplatense'));
});
