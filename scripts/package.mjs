// Builds release/WhalemateAgentHQ-<version>.zip. Usage: npm run package
import { cpSync, rmSync, mkdirSync, existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const WS_SRC = process.env.AGENTHQ_WORKSPACE_SRC || 'E:/Whalemate/Producto/product-os/.agentcore';
const name = `WhalemateAgentHQ-${version}`;
const stageRoot = join(root, 'release', '_stage');
const stage = join(stageRoot, name);
const zip = join(root, 'release', `${name}.zip`);

if (!existsSync(join(root, 'apps/hq/dist/index.html'))) {
  console.log('Building app...');
  execFileSync('npm', ['run', 'build'], { cwd: join(root, 'apps/hq'), stdio: 'inherit', shell: true });
}
rmSync(stageRoot, { recursive: true, force: true });
rmSync(zip, { force: true });
mkdirSync(join(stage, 'app'), { recursive: true });
const app = join(stage, 'app');

// Engine
cpSync(join(root, 'packages'), join(app, 'packages'), { recursive: true, filter: (s) => !/[\\/](test|tests|node_modules)([\\/]|$)/.test(s) && !/\.test\.mjs$/.test(s) });
cpSync(join(root, 'package.json'), join(app, 'package.json'));
mkdirSync(join(app, 'node_modules'));
for (const d of readdirSync(join(root, 'node_modules'))) {
  if (d.startsWith('.') || d === '@agent-core') continue;
  cpSync(join(root, 'node_modules', d), join(app, 'node_modules', d), { recursive: true });
}
cpSync(join(root, 'apps/hq/dist'), join(app, 'apps/hq/dist'), { recursive: true });
cpSync(join(root, 'scripts/windows'), join(app, 'scripts/windows'), { recursive: true });
cpSync(join(root, 'scripts/check-claude.mjs'), join(app, 'scripts/check-claude.mjs'));

// Workspace template: .agentcore config only (no knowledge/, no data)
const ws = join(stage, 'workspace', '.agentcore');
cpSync(WS_SRC, ws, { recursive: true, filter: (s) => !/[\\/](knowledge|data|node_modules)([\\/]|$)/.test(s) });

// Secret scan
const rx = [/sk-ant-[\w-]{10,}/, /sk-[A-Za-z0-9]{20,}/, /lin_api_[A-Za-z0-9]+/i, /ghp_[A-Za-z0-9]{20,}/, /xox[bap]-[A-Za-z0-9-]+/, /AKIA[0-9A-Z]{16}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /(api[_-]?key|token|secret|password)\s*[:=]\s*["']?[A-Za-z0-9_\-]{16,}/i];
const bad = [];
(function scan(d) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) { scan(p); continue; }
    if (/^\.env/.test(f) || f === 'api-token') bad.push(`${p} (archivo sensible)`);
    if (!/\.(ya?ml|json|md|txt)$/i.test(f)) continue;
    const t = readFileSync(p, 'utf8');
    for (const r of rx) if (r.test(t)) bad.push(`${p} (${r})`);
  }
})(ws);
if (bad.length) { console.error('SECRETS DETECTED, packaging aborted:\n' + bad.join('\n')); process.exit(1); }

// Installers
for (const f of ['install-windows.ps1', 'Instalar.cmd', 'install-mac.command', 'README-INSTALAR.md']) cpSync(join(root, f), join(stage, f));

// Zip via python (keeps the exec bit on the .command); falls back to tar
const pyZip = [
  'import zipfile,os,sys',
  'src,dst=sys.argv[1],sys.argv[2]',
  "z=zipfile.ZipFile(dst,'w',zipfile.ZIP_DEFLATED)",
  'base=os.path.dirname(src)',
  'for r,_,fs in os.walk(src):',
  '    for f in fs:',
  '        p=os.path.join(r,f)',
  "        i=zipfile.ZipInfo.from_file(p,os.path.relpath(p,base).replace(os.sep,'/'))",
  '        i.compress_type=zipfile.ZIP_DEFLATED',
  "        if f.endswith('.command'): i.external_attr=0o100755<<16",
  "        z.writestr(i,open(p,'rb').read())",
  'z.close()',
].join('\n');
try { execFileSync('python', ['-c', pyZip, stage, zip], { stdio: 'inherit' }); }
catch { execFileSync('tar', ['-a', '-c', '-f', zip, '-C', stageRoot, name], { stdio: 'inherit' }); }
rmSync(stageRoot, { recursive: true, force: true });
console.log(`OK ${zip} (${(statSync(zip).size / 1048576).toFixed(1)} MB)`);
