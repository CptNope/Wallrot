// AssetStore: reads assets/manifest.json and hands out Textures by asset ID,
// state and frame. A PNG that exists is used; a missing one becomes a
// placeholder of the same size, so the game always runs.

import { clearDetailCache } from './detail.js';
import { fileURL } from './files.js';
import { makePlaceholder } from './placeholder.js';
import { Texture } from './texture.js';

/** Default PNG loader for the browser. Resolves to a Texture, or null if missing. */
export function browserImageLoader(root) {
  const canvas = typeof OffscreenCanvas !== 'undefined' ? null : document.createElement('canvas');
  return (file) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = canvas || new OffscreenCanvas(img.width, img.height);
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d', { willReadFrequently: true });
        ctx.clearRect(0, 0, img.width, img.height);
        ctx.drawImage(img, 0, 0);
        const { data } = ctx.getImageData(0, 0, img.width, img.height);
        const tex = new Texture(img.width, img.height, new Uint32Array(data.buffer.slice(0)));
        resolve(tex.finalize());
      };
      img.onerror = () => resolve(null);
      fileURL(root, file).then((url) => { img.src = url; }, () => resolve(null));
    });
}

export class AssetStore {
  /**
   * @param {object} opts
   * @param {object} opts.manifest   the parsed manifest
   * @param {function} [opts.loadImage]  (file) => Promise<Texture|null>; omit to use placeholders only
   * @param {object} [opts.detail]  high-res art to draw with (see setDetail)
   */
  constructor({ manifest, loadImage = null, detail = null }) {
    this.manifest = manifest;
    this.loadImage = loadImage;
    this.byId = new Map(manifest.assets.map((a) => [a.id, a]));
    this.textures = new Map(); // file path -> Texture
    this.loaded = new Set(); // asset IDs already loaded
    this.stats = { real: 0, placeholder: 0 };
    this.detail = detail;
    this.detailPending = new Set();
  }

  /**
   * Draw with high-res art (Settings → Art detail), or stop (null).
   * `detail`: { density, has(file), levels(file) => Promise<detail levels|null> }, the
   * assets-hd/ set (src/engine/detail-source.js). Frames already loaded get their detail
   * levels (or lose them); frames loaded later get them too. Either way they arrive in the
   * background: a frame is drawn at 1× until its levels are ready. detailReady() waits.
   */
  setDetail(detail) {
    this.detail = detail;
    if (!detail) clearDetailCache();
    for (const [file, tex] of this.textures) {
      if (!detail) delete tex.detail;
      else if (!tex.detail) this.attachDetail(file, tex);
    }
    return this.detailReady();
  }

  /** Resolves when every high-res frame asked for so far has arrived. */
  async detailReady() {
    while (this.detailPending.size) await Promise.all(this.detailPending);
  }

  attachDetail(file, tex) {
    const d = this.detail;
    if (!d || tex.placeholder || !d.has(file)) return;
    const job = d.levels(file).then((levels) => {
      // Only if it is exactly `density` times the 1× frame, so it lines up with it, and
      // the setting didn't change while it loaded.
      if (levels && this.detail === d && levels[0].w === tex.w * d.density && levels[0].h === tex.h * d.density) tex.detail = levels;
    }).catch(() => {}).finally(() => this.detailPending.delete(job));
    this.detailPending.add(job);
  }

  has(id) {
    return this.byId.has(id);
  }

  asset(id) {
    const a = this.byId.get(id);
    if (!a) throw new Error(`Unknown asset ${id}`);
    return a;
  }

  /** Names of the animation states of an asset (null for single-state assets). */
  states(id) {
    return this.asset(id).jobs.map((j) => j.state);
  }

  /** The job (state) of an asset; falls back to the first job. */
  job(id, state = null) {
    const a = this.asset(id);
    return a.jobs.find((j) => j.state === state) || a.jobs[0];
  }

  frameCount(id, state = null) {
    return this.job(id, state).files.length;
  }

  /** Load every frame of the given assets. Safe to call repeatedly. */
  async load(ids) {
    const todo = [...new Set(ids)].filter((id) => !this.loaded.has(id) && this.has(id));
    await Promise.all(todo.map((id) => this.loadAsset(id)));
  }

  async loadAsset(id) {
    const a = this.asset(id);
    this.loaded.add(id);
    await Promise.all(a.jobs.flatMap((job) => job.files.map(async (file, i) => {
      let tex = this.loadImage ? await this.loadImage(file) : null;
      if (tex) {
        this.stats.real++;
      } else {
        tex = makePlaceholder(a, job.state, i, job.files.length);
        this.stats.placeholder++;
      }
      this.textures.set(file, tex);
      if (this.detail) this.attachDetail(file, tex);
    })));
  }

  /** Texture for one frame. Loads synchronously as a placeholder if it wasn't preloaded. */
  frame(id, state = null, index = 0) {
    const job = this.job(id, state);
    const n = job.files.length;
    const i = ((index % n) + n) % n;
    const file = job.files[i];
    let tex = this.textures.get(file);
    if (!tex) {
      tex = makePlaceholder(this.asset(id), job.state, i, n);
      this.textures.set(file, tex);
      this.stats.placeholder++;
    }
    return tex;
  }

  /** Frame of a looping animation at time `t` seconds. */
  animated(id, t, fps = 6, state = null, seed = 0) {
    const n = this.frameCount(id, state);
    if (n < 2) return this.frame(id, state, 0);
    if (this.anim(id) === 'flicker') return this.frame(id, state, flickerFrame(t, seed, n));
    return this.frame(id, state, Math.floor(t * fps) % n);
  }

  /** The asset's animation style from the manifest ('flicker'), or null for a plain loop. */
  anim(id) {
    return this.byId?.get(id)?.anim || null;
  }
}

let calm = false;
/** "Reduce flashing" in Settings: lights that flicker stay lit. */
export const setCalm = (on) => { calm = Boolean(on); };

/**
 * Fluorescent-tube flicker: lit (frame 0) about 95% of the time, with short,
 * irregular blips to the other frames. `seed` (a cell index) keeps neighbouring
 * lights out of step.
 */
export function flickerFrame(t, seed, n) {
  if (calm) return 0;
  const slot = Math.floor(t * 12);
  let h = Math.imul(slot ^ Math.imul(seed + 1, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  const r = (h >>> 0) / 4294967296;
  return r < 0.05 ? 1 + Math.floor(r * 20 * (n - 1)) % (n - 1) : 0;
}
