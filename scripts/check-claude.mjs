// Usage: node check-claude.mjs [claudeConfigDir]
// Exit 0 = Claude found (and logged in, if a dir is given); 3 = not found; 4 = not logged in. Prints the binary path on line 1.
import { findClaude } from '../packages/runtime-claude-code/src/find-claude.mjs';
import { authStatus } from '../packages/runtime-claude-code/src/run.mjs';
const c = findClaude();
if (!c) process.exit(3);
console.log(c.path);
const dir = process.argv[2];
if (dir) {
  let ok = false;
  try { ok = !!authStatus({ bin: c.path, claudeConfigDir: dir }).loggedIn; } catch {}
  if (!ok) process.exit(4);
}
