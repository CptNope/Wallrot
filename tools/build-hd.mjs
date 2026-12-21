#!/usr/bin/env node
// Builds the high-res art set: npm run build:hd (after npm run match:hd).
//
// For every frame in art-source/hd-map.json that matched its raw, cuts the same box out
// of the raw at DENSITY times the shipped frame's size and writes it to assets-hd/ at the
// same path, on a canvas DENSITY times the shipped canvas, so it lines up pixel for pixel
// with the 1× frame (each 1× pixel becomes a DENSITY x DENSITY block).
//
//   - Colours: each pixel is the average of its share of the raw, locked to the palette.
//   - Glow: a pixel may only glow where the shipped frame glows (or right next to it), so
//     the hand-made glow decisions carry over, and every glowing 1× pixel still glows.
//   - Recolours (hi-vis shambler, blue keycard...) apply the colour changes between the
//     shipped base and recoloured frames to the high-res base frame.
//   - Frames marked "check" or "hd": false in the map, hand-drawn art and the HUD stay 1×.
//
// Writes assets-hd/index.json, the list the game reads to know which frames have a
// high-res version.

import { mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  DENSITY, HD_CATEGORIES, HD_DIR, IS_GLOW, MAP_FILE, PAL, ROOT, RawImage, encodeIndexedPng, nearest, opaqueBox, readPng, recolourBase, seamScore, shippedFiles,
} from './hd-lib.mjs';

const D = DENSITY;
const GLOW_SHARE = 0.25;
const GLOW_LUMA = 0.6;
const luma = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

const palIndex = new Map(PAL.map((p, i) => [p.join(), i]));
/** Palette index of every pixel of a shipped frame (255 = transparent). */
function indexed(img) {
  const out = new Uint8Array(img.w * img.h);
  for (let i = 0; i < out.length; i++) {
    const p = i * 4;
    out[i] = img.data[p + 3] < 128 ? 255 : palIndex.get(`${img.data[p]},${img.data[p + 1]},${img.data[p + 2]}`) ?? nearest(img.data[p], img.data[p + 1], img.data[p + 2]);
  }
  return out;
}

const rawCache = new Map();
function raw(path) {
  if (!rawCache.has(path)) {
    if (rawCache.size > 6) rawCache.delete(rawCache.keys().next().value);
    rawCache.set(path, new RawImage(path));
  }
  return rawCache.get(path);
}

/** Optional non-emissive ramp restriction; existing entries keep their quantizer. */
export function normalQuantizer(indices) {
  if (indices === undefined) return (r, g, b) => nearest(r, g, b, 'normal');
  if (!Array.isArray(indices) || !indices.length || indices.some(i => !Number.isInteger(i) || i < 0 || i >= PAL.length || IS_GLOW[i])) throw new Error('normalPalette must contain non-emissive palette indices');
  return (r, g, b) => {
    let best = indices[0], error = Infinity;
    for (const i of indices) {
      const p = PAL[i], e = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
      if (e < error) { error = e; best = i; }
    }
    return best;
  };
}

/** Optional emissive ramp restriction, for effects whose glow has a fixed hue. */
export function glowQuantizer(indices) {
  if (indices === undefined) return (r, g, b) => nearest(r, g, b, 'glow');
  if (!Array.isArray(indices) || !indices.length || indices.some(i => !Number.isInteger(i) || i < 0 || i >= PAL.length || !IS_GLOW[i])) throw new Error('glowPalette must contain emissive palette indices');
  return (r, g, b) => {
    let best = indices[0], error = Infinity;
    for (const i of indices) {
      const p = PAL[i], e = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
      if (e < error) { error = e; best = i; }
    }
    return best;
  };
}

/** Cut one frame at D times its size. Returns palette indices on the D x canvas. */
export function buildFrame(entry, shipped) {
  const normal = normalQuantizer(entry.normalPalette);
  const glow = glowQuantizer(entry.glowPalette);
  const cw = shipped.w, ch = shipped.h, W = cw * D, H = ch * D;
  const lo = indexed(shipped);
  if (entry.glowPalette && lo.some(v => v !== 255 && IS_GLOW[v] && !entry.glowPalette.includes(v))) throw new Error('glowPalette omits a native emissive colour');
  const fb = opaqueBox(shipped);
  const out = new Uint8Array(W * H).fill(255);
  if (!fb) return { w: W, h: H, idx: out };
  const r = raw(entry.raw), b = entry.box;
  const s = r.sample(b[0], b[1], b[2], b[3], fb.w * D, fb.h * D);

  // Where the shipped frame glows, dilated by one 1× pixel.
  const glowOk = new Uint8Array(cw * ch);
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const v = lo[y * cw + x];
    if (v === 255 || !IS_GLOW[v]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const yy = y + dy, xx = x + dx;
      if (xx >= 0 && yy >= 0 && xx < cw && yy < ch) glowOk[yy * cw + xx] = 1;
    }
  }

  const SW = fb.w * D;
  for (let j = 0; j < fb.h * D; j++) for (let i = 0; i < SW; i++) {
    const k = j * SW + i;
    if (s.cov[k] < 0.5) continue;
    const px = fb.x + ((i / D) | 0), py = fb.y + ((j / D) | 0);
    const o = (fb.y * D + j) * W + fb.x * D + i;
    const v = lo[py * cw + px], r0 = s.rgb[k * 3], g0 = s.rgb[k * 3 + 1], b0 = s.rgb[k * 3 + 2];
    if (glowOk[py * cw + px] && s.glow[k] >= GLOW_SHARE) out[o] = glow(s.grgb[k * 3], s.grgb[k * 3 + 1], s.grgb[k * 3 + 2]);
    // Inside a glowing 1× pixel, anything nearly as bright as that glow colour glows too
    // (raws draw fire and screens a little duller than the fullbright ramp).
    else if (v !== 255 && IS_GLOW[v] && luma(r0, g0, b0) >= luma(...PAL[v]) * GLOW_LUMA) out[o] = glow(r0, g0, b0);
    else out[o] = normal(r0, g0, b0);
  }

  // Every glowing 1× pixel keeps its glow: if its block came out without any (the raw's
  // eyes were dull, or the glow was painted in by hand), the block takes the 1× colour.
  let added = 0;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
    const v = lo[y * cw + x];
    if (v === 255 || !IS_GLOW[v]) continue;
    let lit = false;
    for (let j = 0; j < D && !lit; j++) for (let i = 0; i < D; i++) {
      const c = out[(y * D + j) * W + x * D + i];
      if (c !== 255 && IS_GLOW[c]) { lit = true; break; }
    }
    if (lit) continue;
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) out[(y * D + j) * W + x * D + i] = v;
    added++;
  }
  return { w: W, h: H, idx: out, glowAdded: added };
}

/** Apply a recolour (base 1× -> recoloured 1×) to a high-res base frame. */
export function recolour(hdBase, baseLo, recLo, cw) {
  const votes = new Map();
  for (let i = 0; i < baseLo.length; i++) {
    const a = baseLo[i], b = recLo[i];
    if (a === 255 || b === 255 || a === b) continue;
    const m = votes.get(a) || new Map();
    m.set(b, (m.get(b) || 0) + 1);
    votes.set(a, m);
  }
  const map = new Map([...votes].map(([a, m]) => [a, [...m].sort((p, q) => q[1] - p[1])[0][0]]));
  const out = hdBase.idx.slice();
  for (let j = 0; j < hdBase.h; j++) for (let i = 0; i < hdBase.w; i++) {
    const o = j * hdBase.w + i, c = out[o];
    if (c === 255) continue;
    const p = ((j / D) | 0) * cw + ((i / D) | 0);
    if (baseLo[p] === recLo[p]) continue; // this part of the frame wasn't recoloured
    out[o] = map.has(c) ? map.get(c) : recLo[p] === 255 ? c : recLo[p];
  }
  return { ...hdBase, idx: out };
}

/** seamScore() on palette indices. */
export function seam(idx, w, h) {
  const rgb = new Float32Array(w * h * 3);
  for (let i = 0; i < w * h; i++) if (idx[i] !== 255) PAL[idx[i]].forEach((v, k) => (rgb[i * 3 + k] = v));
  return seamScore(rgb, w, h);
}

const TILES = new Set(['walls', 'flats']);
export const MAX_OFFSET = 4;
/** How far, in 1× pixels, the high-res content's edges are from the 1× content's. */
export function offset(shipped, frame) {
  const lo = opaqueBox(shipped);
  let x0 = frame.w, y0 = frame.h, x1 = -1, y1 = -1;
  for (let y = 0; y < frame.h; y++) for (let x = 0; x < frame.w; x++) if (frame.idx[y * frame.w + x] !== 255) {
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (!lo || x1 < 0) return 0;
  return Math.max(Math.abs(x0 - lo.x * D), Math.abs(y0 - lo.y * D), Math.abs(x1 + 1 - (lo.x + lo.w) * D), Math.abs(y1 + 1 - (lo.y + lo.h) * D)) / D;
}
/**
 * A high-res tile whose edges don't meet (the raw box isn't exactly one repeat) gets its
 * outer band blended toward the 1× tile, which does repeat: at the edge every pixel is the
 * 1× pixel, fading to the high-res picture SEAM_BAND pixels in, picked by a fixed hash so
 * builds stay identical. Returns the healed indices, or null if it doesn't help.
 */
export const SEAM_BAND = 3 * D;
export function healSeam(idx, w, h, lo, lw) {
  const out = Uint8Array.from(idx);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.min(x, w - 1 - x, y, h - 1 - y);
    if (d >= SEAM_BAND) continue;
    let r = Math.imul(x * 73856093 ^ y * 19349663, 2654435761) >>> 0;
    r = ((r ^ (r >>> 15)) >>> 0) / 4294967296;
    if (r < 1 - d / SEAM_BAND) out[y * w + x] = lo[Math.floor(y / D) * lw + Math.floor(x / D)];
  }
  return out;
}
const iou = (a, b) => {
  const w = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), h = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
};

/**
 * Frames hand-edited from another frame (the switch's lever-down frame, the keypad's green
 * light) match the same box of the same raw. Such a variant gets its source's high-res
 * pixels, with the pixels the hand edit changed painted in as D x D blocks.
 * Returns null when the frames differ too much to be an edit of one another.
 */
export function handVariant(src, srcLo, varLo, cw) {
  let opaque = 0, changed = 0;
  for (let i = 0; i < srcLo.length; i++) {
    if (srcLo[i] !== 255 || varLo[i] !== 255) opaque++;
    if (srcLo[i] !== varLo[i]) changed++;
  }
  if (!changed || changed > opaque * 0.25) return null;
  const out = src.idx.slice();
  for (let p = 0; p < srcLo.length; p++) {
    if (srcLo[p] === varLo[p]) continue;
    const x = p % cw, y = (p / cw) | 0;
    for (let j = 0; j < D; j++) for (let i = 0; i < D; i++) out[(y * D + j) * src.w + x * D + i] = varLo[p];
  }
  // Glow the source had next to a changed area (a lit panel's edge) can't stay where the
  // variant has no glow nearby (the panel switched off).
  const ch = srcLo.length / cw;
  const glowNear = (x, y) => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < cw && yy < ch && varLo[yy * cw + xx] !== 255 && IS_GLOW[varLo[yy * cw + xx]]) return true;
    }
    return false;
  };
  for (let k = 0; k < out.length; k++) {
    if (out[k] === 255 || !IS_GLOW[out[k]]) continue;
    const x = ((k % src.w) / D) | 0, y = ((k / src.w | 0) / D) | 0;
    if (!glowNear(x, y)) out[k] = varLo[y * cw + x];
  }
  return { ...src, idx: out, changed };
}

/** Transfer a sparse native edit onto an explicitly selected HD base asset. */
export function mappedVariant(base, target) {
  if (!base || !target || base.cw !== target.cw || base.lo.length !== target.lo.length ||
      base.frame.w !== target.frame.w || base.frame.h !== target.frame.h) {
    throw new Error('HD variant and base must have matching canvases');
  }
  const v = handVariant(base.frame, base.lo, target.lo, base.cw);
  if (v) return v;
  if (base.lo.every((value, i) => value === target.lo[i])) return { ...base.frame, changed: 0 };
  throw new Error('HD variant must be a sparse native edit of its base');
}

function main() {
  const map = JSON.parse(readFileSync(join(ROOT, MAP_FILE), 'utf8'));
  const files = shippedFiles().filter((f) => HD_CATEGORIES.has(f.asset.category));
  if (existsSync(join(ROOT, HD_DIR))) rmSync(join(ROOT, HD_DIR), { recursive: true });
  const built = new Map(); // shipped path -> high-res frame
  const writtenFrames = new Map();
  const index = {}, report = { built: 0, recoloured: 0, kept: [], offset: [], seams: [], healed: [], glowAdded: [], bytes: 0 };
  const write = (file, frame) => {
    writtenFrames.set(file, frame);
    const out = join(ROOT, HD_DIR, file.replace(/^assets\//, ''));
    mkdirSync(dirname(out), { recursive: true });
    const png = encodeIndexedPng(frame.w, frame.h, frame.idx);
    writeFileSync(out, png);
    report.bytes += png.length;
    index[file] = [frame.w, frame.h];
  };
  const t0 = Date.now();
  for (const f of files.filter((f) => f.job.type === 'generate' || f.job.type === 'render' || f.job.type === 'redraw')) {
    const e = map[f.file];
    if (!e || e.hd === false || !(e.status === 'ok' || e.locked) || !e.raw) { report.kept.push(f.file); continue; }
    const shipped = readPng(f.file);
    const frame = buildFrame(e, shipped);
    // The high-res content must sit where the 1× content does. More than MAX_OFFSET 1×
    // pixels out (the shipped frame was extended or moved by hand): keep 1×.
    const off = offset(shipped, frame);
    if (off > MAX_OFFSET) { report.kept.push(f.file); report.offset.push([f.file, off]); continue; }
    built.set(f.file, { frame, lo: indexed(shipped), cw: shipped.w });
    if (frame.glowAdded) report.glowAdded.push([f.file, frame.glowAdded]);
    if (TILES.has(f.asset.category) && !f.asset.id.startsWith('sky')) {
      let hi = seam(frame.idx, frame.w, frame.h);
      const lo = seam(indexed(shipped), shipped.w, shipped.h);
      if (hi > 1.6 && hi > lo * 1.3) {
        const healed = healSeam(frame.idx, frame.w, frame.h, indexed(shipped), shipped.w);
        // seamScore divides by the average step inside the tile, which is smaller at 4× than at
        // 1×, so a healed edge can score above the raw one while looking like the 1× tile.
        const after = seam(healed, frame.w, frame.h);
        if (after < hi || lo < 1.6) { frame.idx = healed; report.healed.push([f.file, +hi.toFixed(2), +after.toFixed(2)]); hi = after; }
      }
      if (hi > 1.6 && hi > lo * 1.3) report.seams.push([f.file, +hi.toFixed(2), +lo.toFixed(2)]);
    }
    write(f.file, frame);
    report.built++;
    if (report.built % 25 === 0) process.stdout.write(`\r${report.built} frames (${((Date.now() - t0) / 1000).toFixed(0)} s)   `);
  }
  // Hand-edited variants: frames of one asset cut from (nearly) the same box of the same raw.
  report.variants = [];
  const gen = [...built.keys()].map((file) => ({ file, e: map[file], asset: files.find((f) => f.file === file).asset.id }));
  for (const a of gen) {
    const twins = gen.filter((b) => b !== a && b.asset === a.asset && b.e.raw === a.e.raw && iou(a.e.box, b.e.box) > 0.9);
    if (!twins.length) continue;
    const src = [a, ...twins].sort((p, q) => p.e.score - q.e.score || (p.file < q.file ? -1 : 1))[0];
    if (src === a) continue;
    const s = built.get(src.file), me = built.get(a.file);
    const v = handVariant(s.frame, s.lo, me.lo, s.cw);
    if (!v) continue;
    write(a.file, v);
    report.variants.push([a.file, src.file, v.changed]);
  }

  // Explicit map variants can cross asset IDs, e.g. a secret wall with one crack.
  // Use the latest written base so automatic same-asset edits are retained too.
  const resolved = new Set(), resolving = new Set();
  const resolveVariant = (file) => {
    const target = built.get(file), baseFile = map[file]?.variantOf;
    if (!baseFile || resolved.has(file)) return target;
    if (resolving.has(file)) throw new Error(`Cyclic HD variant: ${file}`);
    resolving.add(file);
    const source = resolveVariant(baseFile);
    const base = source && { ...source, frame: writtenFrames.get(baseFile) || source.frame };
    const frame = mappedVariant(base, target);
    built.set(file, { ...target, frame });
    write(file, frame);
    report.variants.push([file, baseFile, frame.changed]);
    resolving.delete(file); resolved.add(file);
    return built.get(file);
  };
  for (const file of built.keys()) if (map[file]?.variantOf) resolveVariant(file);

  for (const f of files.filter((f) => f.job.type === 'recolour')) {
    const baseId = recolourBase(f.job);
    const baseFile = baseId && f.file.replace(f.asset.id, baseId);
    const base = baseFile && built.get(baseFile);
    if (!base) { report.kept.push(f.file); continue; }
    write(f.file, recolour(base.frame, base.lo, indexed(readPng(f.file)), base.cw));
    report.recoloured++;
  }
  const sorted = Object.fromEntries(Object.keys(index).sort().map((k) => [k, index[k]]));
  writeFileSync(join(ROOT, HD_DIR, 'index.json'), JSON.stringify({ density: D, generatedBy: 'npm run build:hd', files: sorted }, null, 1) + '\n');
  writeFileSync(join(ROOT, HD_DIR, 'report.json'), JSON.stringify(report, null, 1) + '\n');
  console.log(`\n${report.built} frames and ${report.recoloured} recolours at ${D}× in ${HD_DIR}/ (${(report.bytes / 1048576).toFixed(1)} MB); ${report.kept.length} stay 1×`);
  if (report.healed.length) console.log(`${report.healed.length} tiles had their high-res edges blended so they repeat cleanly`);
  if (report.seams.length) console.log(`${report.seams.length} tiles show a seam when tiled that the 1× version doesn't (see ${HD_DIR}/report.json)`);
  if (report.variants.length) console.log(`${report.variants.length} frames are hand edits of another frame and were patched onto it`);
  if (report.glowAdded.length) console.log(`${report.glowAdded.length} frames had glow added where the raw's was dull`);
}

if (process.argv[1] && process.argv[1].endsWith('build-hd.mjs')) main();
