// Run after python art-source/batch-172-process.py, then npm run build:hd.
// Writes locked hd-map entries from the exact boxes the 1x frames were cut from.
import { readFileSync, writeFileSync } from 'node:fs';
const path = 'art-source/hd-map.json', map = JSON.parse(readFileSync(path, 'utf8'));
const frames = JSON.parse(readFileSync('art-source/batch-172-processing.json', 'utf8')).frames;
for (const p of frames) {
  map[p.file] = { raw: p.raw, box: p.sourceBox, at: p.destination, status: 'ok', normalPalette: p.normalPalette, locked: true };
}
const sorted = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
writeFileSync(path, JSON.stringify(sorted, null, 1) + '\n');
console.log(`${frames.length} hd-map entries written`);
