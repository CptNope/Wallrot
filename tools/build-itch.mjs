#!/usr/bin/env node
// npm run build:itch: the game as one zip for itch.io, in dist/ (not committed).
//
// itch.io takes at most 1,000 files in a browser game, so the PNGs go into two packs, one for
// the classic art and one for the high-res set (src/engine/files.js reads them). Everything
// else is copied as it is.

import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { ROOT } from './hd-lib.mjs';

const OUT = join(ROOT, 'dist/itch'), ZIP = join(ROOT, 'dist/wallrot-itch.zip');
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const rel = (f) => relative(ROOT, f).split('\\').join('/');

rmSync(join(ROOT, 'dist'), { recursive: true, force: true });
mkdirSync(join(OUT, 'packs'), { recursive: true });

const PACKS = [{ prefix: 'assets/', name: 'art' }, { prefix: 'assets-hd/', name: 'hd' }];
for (const { prefix, name } of PACKS) {
  const files = {}, parts = [];
  let at = 0;
  for (const f of walk(join(ROOT, prefix)).sort()) {
    if (rel(f) === 'assets-hd/report.json') continue;
    if (!f.endsWith('.png')) { cpSync(f, join(OUT, rel(f))); continue; }
    const data = readFileSync(f);
    files[rel(f)] = [at, data.length];
    parts.push(data);
    at += data.length;
  }
  writeFileSync(join(OUT, `packs/${name}.json`), JSON.stringify(files));
  writeFileSync(join(OUT, `packs/${name}.bin`), Buffer.concat(parts));
}
for (const p of ['src', 'levels', 'editor', 'LICENSE']) cpSync(join(ROOT, p), join(OUT, p), { recursive: true });
// The palette module lives in tools/ and is a .mjs, which not every host serves as JavaScript.
cpSync(join(ROOT, 'tools/palette.mjs'), join(OUT, 'src/palette.js'));
for (const f of walk(join(OUT, 'src')).filter((n) => n.endsWith('.js'))) {
  const js = readFileSync(f, 'utf8');
  const up = relative(join(f, '..'), join(OUT, 'src/palette.js')).split('\\').join('/');
  const fixed = js.replace(/(['"])(?:\.\.\/)+tools\/palette\.mjs\1/g, `'${up.startsWith('.') ? up : `./${up}`}'`);
  if (/from ['"][^'"]*\.mjs['"]/.test(fixed)) throw new Error(`${relative(OUT, f)} imports a .mjs`);
  if (fixed !== js) writeFileSync(f, fixed);
}
const packs = PACKS.map(({ prefix, name }) => ({ prefix, index: `packs/${name}.json`, data: `packs/${name}.bin` }));
for (const page of ['index.html', 'editor/index.html']) {
  const html = readFileSync(join(ROOT, page), 'utf8');
  const at = html.indexOf('<script type="module"');
  if (at < 0) throw new Error(`${page}: no module script`);
  writeFileSync(join(OUT, page), `${html.slice(0, at)}<script>globalThis.WALLROT_PACKS = ${JSON.stringify(packs)};</script>\n  ${html.slice(at)}`);
}

const all = walk(OUT);
if (all.length > 1000) throw new Error(`${all.length} files; itch.io takes 1,000`);
execFileSync('zip', ['-qr9', ZIP, '.'], { cwd: OUT });
console.log(`dist/wallrot-itch.zip: ${all.length} files, ${(statSync(ZIP).size / 1e6).toFixed(1)} MB`);
