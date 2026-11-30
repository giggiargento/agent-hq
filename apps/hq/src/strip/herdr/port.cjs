// One-off port script: copies herdr-office mod files into TS, rewriting imports. (Run once; kept for traceability.)
const fs = require('fs');
const S = process.argv[2];
const rd = (n) => fs.readFileSync(S + "/" + n + ".js", "utf8").split(String.fromCharCode(13)).join("");
const hdr = (f) => `// @ts-nocheck\n// Ported from herdr-office (MIT, see public/office-strip/LICENSE-herdr-office.txt): mods/office/${f}\n`;
let a = rd("art");
a = a.replace('import { div, image } from "gpui-kit";', 'import { div, image } from "./kit";')
  .replace('import { SIZE, ANIM, CAST, LIVE } from "./sprites.js";', 'import { SIZE, ANIM, CAST, LIVE } from "./sprites";')
  .replace('const file = (name, ext) => `mods/office/assets/${name}.${ext}`;', 'const file = (name, ext) => `${import.meta.env.BASE_URL}office-strip/${name}.${ext}`;');
fs.writeFileSync('art.ts', hdr('art.js') + a);
fs.writeFileSync('sprites.ts', hdr('sprites.js') + fs.readFileSync(S + '/sprites.js', 'utf8'));
let d = rd("decor");
d = d.replace('import { div } from "gpui-kit";\nimport { run } from "herdr";\nimport * as A from "./art.js";', 'import { div } from "./kit";\nimport { run } from "./herdrApi";\nimport * as A from "./art";');
fs.writeFileSync('decor.ts', hdr('decor.js') + d);
let m = rd("main");
m = m.replace('import { View, div, svg } from "gpui-kit";\nimport { agents, terminals, spaces, panes, shared, run, setAgentOrder } from "herdr";\nimport * as A from "./art.js";\nimport * as D from "./decor.js";',
  'import { View, div, svg } from "./kit";\nimport { agents, terminals, spaces, panes, shared, run, setAgentOrder } from "./herdrApi";\nimport * as A from "./art";\nimport * as D from "./decor";');
m = m.replace('    cx.timer.every(30000, (cx) => { this.now = new Date(); cx.notify(); });\n    cx.timer.every(9000, (cx) => { if (this.wanderCat()) cx.notify(); });\n    if (WEATHER) {\n      this.refreshWeather(cx);\n      cx.timer.every(30 * 60 * 1000, (cx) => this.refreshWeather(cx));\n    }\n  }',
  '  }\n\n  mount(cx) {\n    cx.timer.every(30000, (cx) => { this.now = new Date(); cx.notify(); });\n    cx.timer.every(9000, (cx) => { if (this.wanderCat()) cx.notify(); });\n  }');
m = m.replace('export default class Office extends View {\n  init(_props, cx) {', 'export default class Office extends View {\n  constructor() {\n    super();\n    this.init();\n  }\n\n  init() {');
m = m.replace(/const mugOf = \(a\) => \{[\s\S]*?\n\};/, 'const mugOf = () => "t-mug-claude"; // everyone gets the Claude mug');
m = m.replace('const WEATHER = false;', 'const WEATHER = false; // stays off (no network calls)');
fs.writeFileSync('main.ts', hdr('main.js') + m);
