// Where an art file is read from: its own path, or a pack.
//
// Some hosts limit how many files a game may have (itch.io: 1,000; the art alone is over 1,900).
// `npm run build:itch` joins the PNGs into a few packs and sets `globalThis.WALLROT_PACKS` in
// the page: [{ prefix: 'assets-hd/', index: 'packs/hd.json', data: 'packs/hd.bin' }]. A pack is
// fetched the first time a file under its prefix is asked for, so the high-res art costs nothing
// until it's used. Without packs this is only `root + path`.

const open = new Map(); // pack -> Promise<{ files, blob, urls }>

const load = (root, pack) => {
  if (!open.has(pack)) {
    open.set(pack, Promise.all([
      fetch(root + pack.index).then((r) => { if (!r.ok) throw new Error(`${pack.index}: ${r.status}`); return r.json(); }),
      fetch(root + pack.data).then((r) => { if (!r.ok) throw new Error(`${pack.data}: ${r.status}`); return r.blob(); }),
    ]).then(([files, blob]) => ({ files, blob, urls: new Map() })));
  }
  return open.get(pack);
};

/** The URL to read `path` (relative to `root`) from. */
export async function fileURL(root, path) {
  const pack = globalThis.WALLROT_PACKS?.find((p) => path.startsWith(p.prefix) && path.endsWith('.png'));
  if (!pack) return root + path;
  const p = await load(root, pack);
  const at = p.files[path];
  if (!at) return root + path;
  if (!p.urls.has(path)) p.urls.set(path, URL.createObjectURL(p.blob.slice(at[0], at[0] + at[1], 'image/png')));
  return p.urls.get(path);
}
