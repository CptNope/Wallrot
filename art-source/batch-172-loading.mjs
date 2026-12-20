// Run from repository root: node art-source/batch-172-loading.mjs
// Loads the nine batch-172 frames through the game's AssetStore and checks sizes,
// anchors, binary alpha and the high-res copies.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import { AssetStore } from '../src/engine/assets.js';
import { Texture } from '../src/engine/texture.js';

const frames = JSON.parse(readFileSync('art-source/batch-172-processing.json', 'utf8')).frames;
const manifest = JSON.parse(readFileSync('assets/manifest.json', 'utf8'));
const store = new AssetStore({
  manifest,
  loadImage: async (file) => {
    const p = PNG.sync.read(readFileSync(file));
    return new Texture(p.width, p.height, new Uint32Array(new Uint8Array(p.data).buffer)).finalize();
  },
});
const ids = [...new Set(frames.map((f) => f.id))];
await store.load(ids);
assert.equal(store.stats.real, frames.length);
assert.equal(store.stats.placeholder, 0);

const index = JSON.parse(readFileSync('assets-hd/index.json', 'utf8')).files;
const map = JSON.parse(readFileSync('art-source/hd-map.json', 'utf8'));
for (const p of frames) {
  const im = PNG.sync.read(readFileSync(p.file));
  const [w, h] = p.nativeCanvas;
  assert.deepEqual([im.width, im.height], [w, h], p.file);
  let bottom = -1, left = w, right = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = im.data[(y * w + x) * 4 + 3];
    assert.ok(a === 0 || a === 255, `${p.file} binary alpha`);
    if (a) { bottom = Math.max(bottom, y); left = Math.min(left, x); right = Math.max(right, x); }
  }
  assert.ok(left >= 1 && right <= w - 2, `${p.file} side clearance`);
  if (p.file.includes('/pickups/')) assert.equal(bottom, h - 1, `${p.file} rests on the bottom edge`);
  const hi = PNG.sync.read(readFileSync(p.file.replace('assets/', 'assets-hd/')));
  assert.deepEqual([hi.width, hi.height], [w * 4, h * 4]);
  assert.deepEqual(index[p.file], [w * 4, h * 4]);
  assert.equal(map[p.file].raw, p.raw);
  assert.deepEqual(map[p.file].box, p.sourceBox);
}
const report = { parent: 'c5fcad32dee5e723c112a935a7b5821c83d6b741', real: frames.length, placeholders: 0, ids, hdFrames: frames.length,
  kind: 'AssetStore loading plus PNG, anchor and HD metadata checks; not an in-browser render' };
writeFileSync('art-source/batch-172-loading.json', JSON.stringify(report, null, 2) + '\n');
console.log(JSON.stringify(report));
