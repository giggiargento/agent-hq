// Loads and validates a workspace's .agentcore/ manifests against agentcore/v1 schemas.
// Domain-agnostic: it only knows the contract shapes, never their content.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, isAbsolute, dirname } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

const here = dirname(fileURLToPath(import.meta.url));
const SCHEMAS = resolve(here, '../../contracts/schemas');

function loadSchema(name) {
  return JSON.parse(readFileSync(join(SCHEMAS, `${name}.schema.json`), 'utf8'));
}

let _ajv;
function ajv() {
  if (_ajv) return _ajv;
  _ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(_ajv);
  for (const n of ['workspace', 'agent', 'policy', 'presentation', 'entity-types', 'runtime']) {
    _ajv.addSchema(loadSchema(n), n);
  }
  return _ajv;
}

export function expandPath(p, base) {
  if (!p) return p;
  const out = p.replace(/^~(?=$|[\\/])/, homedir());
  return isAbsolute(out) ? resolve(out) : resolve(base, out);
}

function readYaml(file) {
  return YAML.parse(readFileSync(file, 'utf8'));
}

function validate(schemaName, data, file, errors) {
  const v = ajv().getSchema(schemaName);
  if (!v(data)) {
    for (const e of v.errors) errors.push(`${file}: ${e.instancePath || '/'} ${e.message}${e.params?.allowedValues ? ' ' + JSON.stringify(e.params.allowedValues) : ''}`);
  }
}

/**
 * @param {string} root  Workspace root (folder containing .agentcore/)
 * @returns {{ root, dir, workspace, policy, agents, entities, presentation, runtime, errors: string[] }}
 */
export function loadWorkspace(root) {
  root = resolve(root);
  const dir = join(root, '.agentcore');
  const errors = [];
  if (!existsSync(join(dir, 'workspace.yaml'))) {
    throw new Error(`No .agentcore/workspace.yaml under ${root}`);
  }
  const workspace = readYaml(join(dir, 'workspace.yaml'));
  validate('workspace', workspace, 'workspace.yaml', errors);

  const opt = (name, schema) => {
    const f = join(dir, name);
    if (!existsSync(f)) return null;
    const d = readYaml(f);
    validate(schema, d, name, errors);
    return d;
  };
  const policy = opt('policy.yaml', 'policy');
  const entities = opt('entities.yaml', 'entity-types');
  const presentation = opt('presentation.yaml', 'presentation');

  const agents = [];
  const agentsDir = join(dir, 'agents');
  if (existsSync(agentsDir)) {
    for (const f of readdirSync(agentsDir).filter((x) => /\.ya?ml$/.test(x)).sort()) {
      const a = readYaml(join(agentsDir, f));
      validate('agent', a, `agents/${f}`, errors);
      agents.push(a);
    }
  }

  // Cross-reference checks (still generic: ids must resolve inside the workspace)
  const ids = new Set(agents.map((a) => a.id));
  const skillNames = new Set((workspace.skills || []).map((s) => s.name));
  const connectorIds = new Set((workspace.connectors || []).map((c) => c.id));
  const readIds = new Set((workspace.paths?.read || []).map((p) => p.id));
  const writeIds = new Set((workspace.paths?.write || []).map((p) => p.id));
  const sensorIds = new Set((workspace.sensors || []).map((s) => s.id));
  for (const a of agents) {
    for (const d of a.canDelegateTo || []) if (!ids.has(d)) errors.push(`agents/${a.id}: canDelegateTo unknown agent "${d}"`);
    for (const s of a.skills || []) if (!skillNames.has(s.name)) errors.push(`agents/${a.id}: skill "${s.name}" not declared in workspace.skills`);
    for (const c of a.connectors || []) if (!connectorIds.has(c)) errors.push(`agents/${a.id}: connector "${c}" not declared in workspace.connectors`);
    for (const p of a.readPaths || []) if (!readIds.has(p)) errors.push(`agents/${a.id}: readPath "${p}" not declared in workspace.paths.read`);
    for (const p of a.writePaths || []) if (!writeIds.has(p)) errors.push(`agents/${a.id}: writePath "${p}" not declared in workspace.paths.write`);
    for (const t of a.triggers || []) {
      const [kind, ref] = t.on.split(':');
      if (kind === 'sensor' && !sensorIds.has(ref)) errors.push(`agents/${a.id}: trigger sensor "${ref}" not declared in workspace.sensors`);
    }
  }
  if (presentation?.agents) {
    for (const id of Object.keys(presentation.agents)) if (!ids.has(id)) errors.push(`presentation.yaml: unknown agent "${id}"`);
  }

  const runtime = {
    claudeConfigDir: expandPath(workspace.runtime.claudeConfigDir, root),
    dataDir: expandPath(workspace.runtime.dataDir, root),
    claudeBin: workspace.runtime.claudeBin ? expandPath(workspace.runtime.claudeBin, root) : undefined,
  };
  return { root, dir, workspace, policy, agents, entities, presentation, runtime, errors };
}
