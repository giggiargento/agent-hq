// Generates the per-run Claude Code settings file: permission deny/allow rules + the guard hook.
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const GUARD_PATH = resolve(here, '../../guard/src/pre-tool-use.mjs');

/**
 * @param {object} o
 * @param {string} o.outDir            where to write the settings JSON (inside the workspace dataDir)
 * @param {string} o.name              file name stem, e.g. run id
 * @param {string[]} [o.deny]          Claude Code permission deny rules
 * @param {string[]} [o.allow]         Claude Code permission allow rules
 * @returns {string} path to the written settings file
 */
export function writeRunSettings({ outDir, name, deny = [], allow = [] }) {
  mkdirSync(outDir, { recursive: true });
  const guardCmd = `node "${GUARD_PATH.replace(/\\/g, '/')}"`;
  const settings = {
    permissions: { deny: [...new Set(deny)], allow: [...new Set(allow)] },
    hooks: {
      PreToolUse: [{ matcher: '*', hooks: [{ type: 'command', command: guardCmd, timeout: 15 }] }],
    },
  };
  const file = join(outDir, `${name}.settings.json`);
  writeFileSync(file, JSON.stringify(settings, null, 2));
  return file;
}
