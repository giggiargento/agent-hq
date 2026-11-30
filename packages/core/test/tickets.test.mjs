import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Knowledge } from '../src/knowledge.mjs';
import { listTickets, cycleBucket } from '../src/tickets.mjs';
import { SEED_TICKETS } from '../src/seed-tickets.mjs';

const entities = { types: { ticket: { folder: 'tickets', fields: { key: { type: 'string', required: true }, title: { type: 'string', required: true }, state: { type: 'string' }, assignee: { type: 'string' }, priority: { type: 'number' }, cycleNumber: { type: 'number' }, cycleName: { type: 'string' }, cycleStartsAt: { type: 'date' }, cycleEndsAt: { type: 'date' }, url: { type: 'url' }, team: { type: 'string' }, initiative: { type: 'ref' } } } } };
const prov = { agentId: 't', taskId: 't', runId: 't', at: new Date().toISOString() };

test('tickets: cycle buckets and filters (previous/current/next/backlog)', () => {
  const k = new Knowledge({ root: tmpdir(), entities, base: mkdtempSync(join(tmpdir(), 'acore-tk-')) });
  for (const t of SEED_TICKETS((id) => id)) k.record({ type: 'ticket', data: t.data, provenance: prov });
  const all = listTickets(k, {});
  assert.equal(all.available, true);
  assert.equal(all.items.length, 12);
  assert.ok(all.groups.previous.length && all.groups.current.length && all.groups.next.length && all.groups.backlog.length);
  assert.ok(all.items.every((t) => t.title.startsWith('[PRUEBA]')));
  assert.ok(listTickets(k, { cycle: 'current' }).items.every((t) => t.bucket === 'current' && t.cycle.number === 42));
  assert.ok(listTickets(k, { cycle: 'backlog' }).items.every((t) => !t.cycle));
  const mine = listTickets(k, { assignee: 'ux-research' }).items;
  assert.ok(mine.length > 0 && mine.every((t) => t.assignee === 'ux-research'));
  assert.ok(all.items.some((t) => t.initiative));
  assert.equal(cycleBucket({ cycle: { startsAt: '2026-01-01', endsAt: '2026-01-14' } }, new Date('2026-06-01')), 'previous');
});

test('tickets: workspace without ticket type degrades to empty', () => {
  const k = new Knowledge({ root: tmpdir(), entities: { types: {} }, base: mkdtempSync(join(tmpdir(), 'acore-tk-')) });
  assert.deepEqual(listTickets(k, {}).items, []);
  assert.equal(listTickets(k, {}).available, false);
});
