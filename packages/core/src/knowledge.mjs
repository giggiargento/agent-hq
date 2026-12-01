// Workspace knowledge: typed entities (markdown + YAML frontmatter, defined by entities.yaml) and free documents.
// Every write records provenance (agent, task, run, timestamp) for traceability.
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync, unlinkSync } from 'node:fs';
import { join, resolve, relative, sep } from 'node:path';
import YAML from 'yaml';

const slug = (s) => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';

export class Knowledge {
  constructor({ root, entities, base }) {
    this.base = base ? resolve(base) : resolve(root, entities?.storage?.root || 'knowledge');
    this.types = entities?.types || {};
  }

  safePath(...parts) {
    const p = resolve(this.base, ...parts);
    if (p !== this.base && !p.startsWith(this.base + sep)) throw new Error('path escapes knowledge root');
    return p;
  }

  parse(file) {
    const raw = readFileSync(file, 'utf8');
    const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
    return m ? { data: YAML.parse(m[1]) || {}, body: m[2] } : { data: {}, body: raw };
  }

  validate(type, data) {
    const t = this.types[type];
    if (!t) return [`unknown entity type "${type}" (known: ${Object.keys(this.types).join(', ')})`];
    const errs = [];
    for (const [name, f] of Object.entries(t.fields || {})) {
      const v = data[name];
      if (f.required && (v === undefined || v === null || v === '')) errs.push(`${name} is required`);
      if (v != null && f.type === 'enum' && f.values && !f.values.includes(v)) errs.push(`${name} must be one of ${f.values.join('|')}`);
    }
    for (const k of Object.keys(data)) if (!(k in (t.fields || {}))) errs.push(`unknown field ${name0(k)}`);
    return errs;
    function name0(k) { return `"${k}"`; }
  }

  /** Create or update an entity. Returns { id, path, created }. */
  record({ type, id, data, body = '', provenance }) {
    const errs = this.validate(type, data || {});
    if (errs.length) throw new Error(`invalid ${type}: ${errs.join('; ')}`);
    const t = this.types[type];
    const dir = this.safePath(t.folder);
    mkdirSync(dir, { recursive: true });
    const titleField = data.title || data.statement || data.summary || data.name || type;
    const eid = id || `${type.slice(0, 3)}-${slug(titleField)}`;
    const file = this.safePath(t.folder, `${eid}.md`);
    const created = !existsSync(file);
    const prev = created ? { data: {}, body: '' } : this.parse(file);
    const history = Array.isArray(prev.data._history) ? prev.data._history : [];
    const meta = {
      ...prev.data,
      ...data,
      id: eid,
      type,
      _createdBy: prev.data._createdBy || provenance,
      _updatedBy: provenance,
      _history: [...history, { ...provenance, action: created ? 'created' : 'updated', fields: Object.keys(data) }].slice(-20),
    };
    const text = `---\n${YAML.stringify(meta).trim()}\n---\n${body || prev.body || ''}`;
    writeFileSync(file, text.endsWith('\n') ? text : text + '\n');
    return { id: eid, path: relative(resolve(this.base, '..'), file).replace(/\\/g, '/'), created };
  }

  get(type, id) {
    const t = this.types[type];
    if (!t) throw new Error(`unknown entity type "${type}"`);
    const file = this.safePath(t.folder, `${id}.md`);
    if (!existsSync(file)) return null;
    return this.parse(file);
  }

  query({ type, where = {}, text, limit = 50 }) {
    const types = type ? [type] : Object.keys(this.types);
    const out = [];
    for (const ty of types) {
      const t = this.types[ty];
      if (!t) throw new Error(`unknown entity type "${ty}"`);
      const dir = this.safePath(t.folder);
      if (!existsSync(dir)) continue;
      for (const f of readdirSync(dir).filter((x) => x.endsWith('.md'))) {
        const { data, body } = this.parse(join(dir, f));
        if (Object.entries(where).some(([k, v]) => String(data[k]) !== String(v))) continue;
        if (text && !(`${JSON.stringify(data)} ${body}`.toLowerCase().includes(String(text).toLowerCase()))) continue;
        const { _history, _createdBy, _updatedBy, ...fields } = data;
        out.push({ ...fields, _updatedBy: _updatedBy?.agentId, _updatedAt: _updatedBy?.at });
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  /** Free-form markdown document (digests, meeting prep, audits) under an allowed folder. */
  writeDocument({ folder, name, content, provenance }) {
    const dir = this.safePath(folder);
    mkdirSync(dir, { recursive: true });
    const file = this.safePath(folder, `${slug(name)}.md`);
    const header = `<!-- agent-core: ${provenance.agentId} · task ${provenance.taskId} · run ${provenance.runId} · ${provenance.at} -->\n`;
    writeFileSync(file, header + content + (content.endsWith('\n') ? '' : '\n'));
    return relative(resolve(this.base, '..'), file).replace(/\\/g, '/');
  }

  readDocument(path) {
    const file = this.safePath(path.replace(/^knowledge[\\/]/, ''));
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  }

  docExists(path) {
    try { return existsSync(this.safePath(path.replace(/^knowledge[\\/]/, ''))); } catch { return false; }
  }

  /** Deletes one markdown document (only .md inside the knowledge root). */
  deleteDocument(path) {
    if (!/\.md$/.test(path)) throw new Error('solo documentos .md');
    const file = this.safePath(path.replace(/^knowledge[\\/]/, ''));
    if (!existsSync(file)) return false;
    unlinkSync(file);
    return true;
  }

  listDocuments(folder) {
    const dir = this.safePath(folder);
    if (!existsSync(dir)) return [];
    return readdirSync(dir).filter((f) => f.endsWith('.md')).sort().reverse();
  }
}
