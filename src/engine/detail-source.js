// Where the high-res art comes from in the browser: assets-hd/index.json (written by
// `npm run build:hd`) lists the frames; a few workers fetch and decode them and build their
// detail levels, so streaming high-res art in never holds up a frame. Without module
// workers (very old browsers), the same work runs on the main thread.

import { detailLevels, levelsFrom } from './detail.js';
import { fileURL } from './files.js';

/**
 * @param {string} root      where assets-hd/ is
 * @param {object} index     the parsed assets-hd/index.json
 * @param {function} loadImage  main-thread fallback: (path) => Promise<Texture|null>
 * @returns {{ density, has(file), levels(file) => Promise<Level[]|null> }}
 */
export function detailSource(root, index, loadImage) {
  const hdPath = (file) => file.replace(/^assets\//, 'assets-hd/');
  const pool = [];
  const waiting = new Map();
  let next = 0, id = 0;
  try {
    const n = Math.max(1, Math.min(3, (navigator.hardwareConcurrency || 2) - 1));
    for (let i = 0; i < n; i++) {
      const w = new Worker(new URL('./detail-worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => { waiting.get(data.id)?.(data.levels); waiting.delete(data.id); };
      pool.push(w);
    }
  } catch {
    pool.length = 0;
  }
  return {
    density: index.density,
    has: (file) => Object.hasOwn(index.files, file),
    async levels(file) {
      if (!pool.length) {
        const t = await loadImage(hdPath(file));
        return t && detailLevels(t, index.density);
      }
      const from = await fileURL(root, hdPath(file));
      const data = await new Promise((resolve) => {
        const job = ++id;
        waiting.set(job, resolve);
        pool[next++ % pool.length].postMessage({ id: job, url: new URL(from, location.href).href, density: index.density });
      });
      return data && levelsFrom(data);
    },
  };
}
