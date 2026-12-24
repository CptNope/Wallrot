import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { readPng } from '../tools/hd-lib.mjs';
import { ROOT, manifest } from './helpers.mjs';

// A character or prop frame is one figure. A separate piece beside it is almost always background
// the cutout missed (a checkerboard square, rubble) or a sliver of the next frame in its strip
// (the Brute's death had four). Things that really do come apart are listed here.
const APART = [/^enm_gib_/, /^dcl_/, /^fx_/, /^prp_.*(debris|rubble|glass)/];
const CATS = new Set(['enemies', 'bosses', 'props', 'pickups']);

/** Separate 8-connected pieces lying wholly to the left or right of the largest one (3+ px). */
function piecesBeside({ w, h, data }) {
  const lab = new Int32Array(w * h).fill(-1), pieces = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] >= 0 || data[s * 4 + 3] === 0) continue;
    const id = pieces.length, stack = [s];
    let n = 0, x0 = w, x1 = -1;
    lab[s] = id;
    while (stack.length) {
      const i = stack.pop(), x = i % w, y = (i - x) / w;
      n++; if (x < x0) x0 = x; if (x > x1) x1 = x;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy, j = ny * w + nx;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h || lab[j] >= 0 || data[j * 4 + 3] === 0) continue;
        lab[j] = id; stack.push(j);
      }
    }
    pieces.push({ n, x0, x1 });
  }
  if (pieces.length < 2) return [];
  const body = pieces.reduce((a, b) => (b.n > a.n ? b : a));
  return pieces.filter((p) => p !== body && p.n >= 3 && (p.x0 > body.x1 || p.x1 < body.x0));
}

test('no enemy, prop or pickup frame has a stray piece beside the figure', () => {
  const bad = [];
  for (const a of manifest.assets) {
    if (!CATS.has(a.category) || APART.some((r) => r.test(a.id))) continue;
    for (const f of a.jobs.flatMap((j) => j.files)) {
      if (!existsSync(join(ROOT, f))) continue;
      const p = piecesBeside(readPng(join(ROOT, f)));
      if (p.length) bad.push(`${f}: ${p.map((q) => `${q.n} px at x ${q.x0}-${q.x1}`).join(', ')}`);
    }
  }
  assert.deepEqual(bad, [], 'remove the stray pieces (and narrow the frame\'s hd-map box if its 4x copy has them too)');
});
