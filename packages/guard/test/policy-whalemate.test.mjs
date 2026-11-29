// Policy regression test against a real workspace policy (skipped if the workspace is not present).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import YAML from 'yaml';
import { evaluate } from '../src/pre-tool-use.mjs';

const FILE = process.env.AGENTCORE_POLICY_UNDER_TEST || 'E:/Whalemate/Producto/product-os/.agentcore/policy.yaml';
const skip = !existsSync(FILE);
const policy = skip ? null : YAML.parse(readFileSync(FILE, 'utf8'));
const d = (toolName, toolInput, extra = {}) => evaluate({ toolName, toolInput, policy, ...extra }).decision;

test('personal folders and credentials are blocked for file tools', { skip }, () => {
  assert.equal(d('Read', { file_path: 'C:\\Users\\Giggi\\Documents\\x.txt' }), 'deny');
  assert.equal(d('Read', { file_path: 'E:/x/.env.local' }), 'deny');
  assert.equal(d('Grep', { pattern: 'x', path: 'C:/Users/Giggi/.ssh' }), 'deny');
});
test('corporate repos are readable, not writable', { skip }, () => {
  assert.equal(d('Read', { file_path: 'E:\\Whalemate\\Producto\\whalemate-ui\\README.md' }), 'allow');
  assert.equal(d('Edit', { file_path: 'E:\\Whalemate\\Producto\\whalemate-ui\\README.md' }), 'deny');
});
test('content mentioning credentials is not blocked for core tools', { skip }, () => {
  assert.equal(d('mcp__agentcore__write_document', { content: 'rotate credentials' }), 'allow');
});
test('discovery engine: read-only script allowed, writes denied', { skip }, () => {
  assert.equal(d('Bash', { command: 'npm run responses -- --list --env=prod' }), 'allow');
  assert.equal(d('Bash', { command: 'npm run save-analysis -- a.json --env=prod' }), 'deny');
});
test('git: read allowed, network/write denied', { skip }, () => {
  assert.equal(d('Bash', { command: 'git log -3' }), 'allow');
  for (const c of ['git fetch', 'git push origin main', 'git commit -m x', 'git checkout -b x']) assert.equal(d('Bash', { command: c }), 'deny', c);
});
test('connector writes denied, reads allowed', { skip }, () => {
  assert.equal(d('mcp__claude_ai_Linear__save_comment', {}), 'deny');
  assert.equal(d('mcp__claude_ai_Google_Calendar__create_event', {}), 'deny');
  assert.equal(d('mcp__claude_ai_Figma__use_figma', {}), 'deny');
  assert.equal(d('mcp__claude_ai_Linear__list_issues', {}), 'allow');
});
test('applier can only call its approved tool', { skip }, () => {
  const applyTool = 'mcp__claude_ai_Linear__save_comment';
  assert.equal(d(applyTool, {}, { applyTool }), 'allow');
  assert.equal(d('Bash', { command: 'ls' }, { applyTool }), 'deny');
  assert.equal(d('mcp__claude_ai_Linear__delete_comment', {}, { applyTool }), 'deny');
});
