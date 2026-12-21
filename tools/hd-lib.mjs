// Shared code for the high-res art tools (hd-match.mjs, build-hd.mjs).
//
// High-res art is cut from the same raw AI generations as the shipped art, at
// DENSITY times the pixel density. Raws are read through summed-area tables, so
// averaging any box of a raw down to any size costs one lookup per output pixel.

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { PNG } from 'pngjs';
import { COLORS } from './palette.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const DENSITY = 4;
export const MAP_FILE = 'art-source/hd-map.json';
export const HD_DIR = 'assets-hd';
/** Categories drawn in the 3D view. HUD and menu art stays pixel art. */
export const HD_CATEGORIES = new Set(['walls', 'flats', 'weapons', 'enemies', 'bosses', 'pickups', 'props', 'doors', 'fx']);

export const PAL = COLORS.map((c) => c.rgb);
export const IS_GLOW = COLORS.map((c) => c.fullbright);
const NORMAL = PAL.map((_, i) => i).filter((i) => !IS_GLOW[i]);
const GLOW = PAL.map((_, i) => i).filter((i) => IS_GLOW[i]);

export function readPng(path) {
  const p = PNG.sync.read(readFileSync(isAbsolute(path) ? path : join(ROOT, path)));
  return { w: p.width, h: p.height, data: p.data };
}

/** Index of the nearest palette colour, from all colours or only glowing / non-glowing ones. */
export function nearest(r, g, b, set = 'all') {
  const idx = set === 'glow' ? GLOW : set === 'normal' ? NORMAL : PAL.map((_, i) => i);
  let best = 0, bd = Infinity;
  for (const i of idx) {
    const p = PAL[i], d = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return best;
}
const NEAREST_CACHE = new Map();
/** nearest() on 5-bit-per-channel buckets, cached: fast enough to classify whole raws. */
function nearestFast(r, g, b) {
  const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let v = NEAREST_CACHE.get(k);
  if (v === undefined) NEAREST_CACHE.set(k, (v = nearest((r & ~7) + 4, (g & ~7) + 4, (b & ~7) + 4)));
  return v;
}

/** The flat magenta background (#FF00FF) and its blends into the art. No palette colour is close. */
export const isKey = (r, g, b) => r > 90 && b > 90 && g < Math.min(r, b) - 50;

/**
 * A raw image as summed-area tables: foreground count, foreground RGB sums, and the
 * same for pixels whose nearest palette colour glows.
 */
export class RawImage {
  constructor(path) {
    const { w, h, data } = readPng(path);
    this.path = path; this.w = w; this.h = h;
    const grid = gridLines(w, h, data);
    this.gridLines = grid.count;
    const W = w + 1, n = W * (h + 1);
    const t = (this.t = {});
    for (const k of ['c', 'r', 'g', 'b', 'gc', 'gr', 'gg', 'gb']) t[k] = new Uint32Array(n);
    const row = new Float64Array(8);
    let keyed = 0;
    for (let y = 0; y < h; y++) {
      row.fill(0);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
        if (data[i + 3] >= 128 && !isKey(r, g, b) && !grid.col[x] && !grid.row[y]) {
          row[0]++; row[1] += r; row[2] += g; row[3] += b;
          if (IS_GLOW[nearestFast(r, g, b)]) { row[4]++; row[5] += r; row[6] += g; row[7] += b; }
        } else keyed++;
        const o = (y + 1) * W + x + 1, u = y * W + x + 1;
        t.c[o] = t.c[u] + row[0]; t.r[o] = t.r[u] + row[1]; t.g[o] = t.g[u] + row[2]; t.b[o] = t.b[u] + row[3];
        t.gc[o] = t.gc[u] + row[4]; t.gr[o] = t.gr[u] + row[5]; t.gg[o] = t.gg[u] + row[6]; t.gb[o] = t.gb[u] + row[7];
      }
    }
    this.keyed = keyed / (w * h);
  }
  sum(a, x0, y0, x1, y1) {
    const W = this.w + 1;
    return a[y1 * W + x1] - a[y0 * W + x1] - a[y1 * W + x0] + a[y0 * W + x0];
  }
  /** Foreground pixels in a box. */
  count(x0, y0, x1, y1) { return this.sum(this.t.c, x0, y0, x1, y1); }

  /** Integer source spans for each of n output cells across [a, b). */
  static spans(a, b, n, limit) {
    const s = (b - a) / n, lo = new Int32Array(n), hi = new Int32Array(n);
    for (let i = 0; i < n; i++) {
      let p = Math.floor(a + i * s), q = Math.floor(a + (i + 1) * s);
      if (q <= p) { p = Math.floor(a + (i + 0.5) * s); q = p + 1; } // finer than the source: nearest pixel
      lo[i] = Math.max(0, Math.min(limit - 1, p)); hi[i] = Math.max(lo[i] + 1, Math.min(limit, q));
    }
    return [lo, hi];
  }

  /**
   * Average the box [x0,x1) x [y0,y1) down (or up) to W x H. Per output pixel: coverage
   * (foreground share), average foreground colour, glowing share and average glowing colour.
   */
  sample(x0, y0, x1, y1, W, H) {
    const [xl, xh] = RawImage.spans(x0, x1, W, this.w), [yl, yh] = RawImage.spans(y0, y1, H, this.h);
    const n = W * H, o = { W, H, cov: new Float32Array(n), rgb: new Float32Array(n * 3), glow: new Float32Array(n), grgb: new Float32Array(n * 3) };
    const t = this.t;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const a = xl[i], b = xh[i], c = yl[j], d = yh[j], k = j * W + i;
        const area = (b - a) * (d - c), fg = this.sum(t.c, a, c, b, d);
        o.cov[k] = fg / area;
        if (fg > 0) {
          o.rgb[k * 3] = this.sum(t.r, a, c, b, d) / fg; o.rgb[k * 3 + 1] = this.sum(t.g, a, c, b, d) / fg; o.rgb[k * 3 + 2] = this.sum(t.b, a, c, b, d) / fg;
          const gc = this.sum(t.gc, a, c, b, d);
          if (gc > 0) {
            o.glow[k] = gc / fg;
            o.grgb[k * 3] = this.sum(t.gr, a, c, b, d) / gc; o.grgb[k * 3 + 1] = this.sum(t.gg, a, c, b, d) / gc; o.grgb[k * 3 + 2] = this.sum(t.gb, a, c, b, d) / gc;
          }
        }
      }
    }
    return o;
  }
}

/**
 * For tiling art: how much harder colour changes across the wrap-around edges (right
 * edge to left edge, bottom to top) than between neighbouring pixels anywhere else.
 * About 1 means the seam is invisible when tiled; 2 or more shows.
 */
export function seamScore(rgb, w, h) {
  const d = (a, b) => Math.hypot(rgb[a * 3] - rgb[b * 3], rgb[a * 3 + 1] - rgb[b * 3 + 1], rgb[a * 3 + 2] - rgb[b * 3 + 2]);
  let edge = 0, inner = 0;
  for (let y = 0; y < h; y++) {
    edge += d(y * w, y * w + w - 1);
    for (let x = 1; x < w; x++) inner += d(y * w + x, y * w + x - 1) / (w - 1);
  }
  for (let x = 0; x < w; x++) {
    edge += d(x, (h - 1) * w + x);
    for (let y = 1; y < h; y++) inner += d(y * w + x, (y - 1) * w + x) / (h - 1);
  }
  return inner ? edge / inner : 1;
}

/**
 * Sheets drawn as grids (a magenta background split into cells by dark lines) have lines
 * that run almost the whole width or height of the image; no art does that. Those
 * columns and rows count as background. Only on keyed raws: textures have long dark
 * mortar lines that are part of the art.
 */
export function gridLines(w, h, data) {
  const col = new Uint8Array(w), row = new Uint8Array(h);
  let keyed = 0;
  const colDark = new Uint32Array(w), rowDark = new Uint32Array(h);
  // Columns and rows that are dark or a dark-to-magenta blend: the anti-aliased edges of a line.
  const colSoft = new Uint32Array(w), rowSoft = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
    if (isKey(r, g, b)) keyed++;
    else if (Math.max(r, g, b) < 60) { colDark[x]++; rowDark[y]++; }
    if (!isKey(r, g, b) && (Math.max(r, g, b) < 60 || (g < 0.45 * Math.min(r, b) && Math.max(r, b) < 235))) { colSoft[x]++; rowSoft[y]++; }
  }
  let count = 0;
  if (keyed / (w * h) <= 0.02) return { col, row, count };
  const key = (x, y) => { const i = (y * w + x) * 4; return isKey(data[i], data[i + 1], data[i + 2]); };
  // A line is a thin run (at most MAX_T px) of near-full-length dark columns or rows with
  // magenta just beside it, on one side or the other, along at least a third of its length.
  const MAX_T = Math.max(8, Math.round(Math.min(w, h) * 0.012));
  // The magenta is looked for up to 4 px out, past anti-aliased edges, and those edge
  // columns (dark-to-magenta blends) are taken into the line too.
  const lines = (dark, soft, n, len, along, beside) => {
    for (let a = 0; a < n;) {
      if (dark[a] <= len * 0.85) { a++; continue; }
      let b = a;
      while (b < n && dark[b] > len * 0.85) b++;
      if (b - a <= MAX_T) {
        let m = 0;
        for (let t = 0; t < len; t += 2) {
          let hit = false;
          for (let d = 2; d <= 4 && !hit; d++) hit = (a >= d && beside(a - d, t)) || (b - 1 + d < n && beside(b - 1 + d, t));
          if (hit) m++;
        }
        if (m * 2 >= len / 3) {
          let lo = a, hi = b;
          while (lo > 0 && a - lo < 3 && soft[lo - 1] > len * 0.5) lo--;
          while (hi < n && hi - b < 3 && soft[hi] > len * 0.5) hi++;
          for (let k = lo; k < hi; k++) { along[k] = 1; count++; }
        }
      }
      a = b;
    }
  };
  lines(colDark, colSoft, w, h, col, (x, y) => key(x, y));
  lines(rowDark, rowSoft, h, w, row, (y, x) => key(x, y));
  return { col, row, count };
}

/** The opaque bounding box of a shipped frame, or null if it is empty. */
export function opaqueBox(img) {
  let x0 = img.w, y0 = img.h, x1 = -1, y1 = -1;
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    if (img.data[(y * img.w + x) * 4 + 3] >= 128) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

/** Raw generations saved for an asset: art-source/<asset id>/*.png. */
export function rawsFor(assetId) {
  const dir = join(ROOT, 'art-source', assetId);
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.png')).sort().map((f) => `art-source/${assetId}/${f}`);
}

/** Every shipped file of the manifest with its asset, job and canvas. */
export function shippedFiles() {
  const manifest = JSON.parse(readFileSync(join(ROOT, 'assets/manifest.json'), 'utf8'));
  const out = [];
  for (const asset of manifest.assets) for (const job of asset.jobs) for (const file of job.files || []) {
    if (existsSync(join(ROOT, file))) out.push({ file, asset, job, canvas: asset.canvas });
  }
  return out;
}

/** For a recolour job: the asset whose finished frames it recolours. */
export function recolourBase(job) {
  const m = /finished (\S+) frames/.exec(job.instructions || '');
  return m ? m[1] : null;
}

// ------------------------------------------------------------------ PNG writing
// Indexed PNG (palette + transparency): palette-locked art compresses far better than RGBA.

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
/** idx: Uint8Array of palette indices, 255 = transparent. */
export function encodeIndexedPng(w, h, idx) {
  const used = [...new Set(idx)].filter((i) => i !== 255).sort((a, b) => a - b);
  const hasAlpha = idx.includes(255);
  const slot = new Map(used.map((c, i) => [c, i + (hasAlpha ? 1 : 0)]));
  const pal = Buffer.alloc((used.length + (hasAlpha ? 1 : 0)) * 3);
  used.forEach((c, i) => PAL[c].forEach((v, k) => (pal[(i + (hasAlpha ? 1 : 0)) * 3 + k] = v)));
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = idx[y * w + x];
    raw[y * (w + 1) + 1 + x] = v === 255 ? 0 : slot.get(v);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3;
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', pal)];
  if (hasAlpha) parts.push(chunk('tRNS', Buffer.from([0])));
  parts.push(chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}
