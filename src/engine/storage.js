// What the game keeps in browser storage: settings, campaign progress and
// levels imported or sent over from the editor. Storage can be unavailable
// (private windows, blocked cookies); everything still works, it just isn't kept.

export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch { return false; } },
  remove(k) { try { localStorage.removeItem(k); } catch { /* nothing to do */ } },
  json(k, fallback = null) { try { return JSON.parse(this.get(k)) ?? fallback; } catch { return fallback; } },
};

// ------------------------------------------------------------- the rename
// The game was called Rotline until December 2026, and zone 6 was z6_rotline. Levels that
// were renamed, by their old ID, so old saves and old ?level= links still work.
export const LEVEL_RENAMES = Object.freeze({ z6_rotline: 'z6_wall' });
export const renamedLevel = (id) => LEVEL_RENAMES[id] || id;

/**
 * Copy anything saved under the old name (rotline.*) to the new one (wallrot.*), once,
 * without overwriting anything already saved under the new name. The old keys stay, so
 * going back to an older build loses nothing either.
 */
export function migrateStorage(ls = globalThis.localStorage) {
  try {
    if (!ls || ls.getItem('wallrot.migrated')) return 0;
    let moved = 0;
    for (let i = 0; i < ls.length; i++) {
      const k = ls.key(i);
      if (!k || !k.startsWith('rotline.')) continue;
      const to = `wallrot.${k.slice(8)}`;
      if (ls.getItem(to) != null) continue;
      let v = ls.getItem(k);
      if (k === 'rotline.progress') {
        try { const p = JSON.parse(v); if (p?.levelId) { p.levelId = renamedLevel(p.levelId); v = JSON.stringify(p); } } catch { /* keep as is */ }
      }
      ls.setItem(to, v);
      moved++;
    }
    ls.setItem('wallrot.migrated', '1');
    return moved;
  } catch { return 0; }
}
migrateStorage();

// ------------------------------------------------------------------ settings
export const DEFAULT_SETTINGS = Object.freeze({
  video: 'arcade', // arcade | clean | off (src/engine/present.js)
  renderScale: 'auto', // 'auto' or 1..4: the 3D view at 384 x 216 times this (src/engine/renderer.js)
  artDetail: 'auto', // 'auto' | 'classic' | 'high': draw with the high-res art in assets-hd/ (src/engine/detail.js)
  master: 0.8, sfx: 0.9, music: 0.6, // 0..1
  captions: false, // subtitles for sounds (src/game/captions.js)
  sensitivity: 1, // mouse look multiplier
  invertY: false,
  aimHelp: true, // on a touchscreen or a pad: ease the aim onto enemies (src/game/aim.js)
  vibrate: true, // a phone buzzes when you're hit
  binds: null, // keys the player changed: { action: [KeyboardEvent.code] } (src/engine/binds.js)
  viewBob: true,
  calm: false, // "Reduce flashing"; on from the start if the system asks for reduced motion
  showFps: false,
  difficulty: 'normal', // easy | normal | hard (src/game/difficulty.js)
  god: false, // "Invincible": take no damage
});

export function loadSettings() {
  const saved = store.json('wallrot.settings', {});
  const s = { ...DEFAULT_SETTINGS, ...saved };
  if (saved.calm === undefined) s.calm = Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  // The video preset used to be saved on its own.
  const oldVideo = store.get('wallrot.video');
  if (!saved.video && oldVideo) s.video = oldVideo;
  return s;
}

export function saveSettings(s) {
  store.set('wallrot.settings', JSON.stringify(s));
}

// ------------------------------------------------------------------ progress
/** The campaign level you're on and the gear you arrived with, for Continue. */
export const progress = {
  get: () => { const p = store.json('wallrot.progress'); if (p?.levelId) p.levelId = renamedLevel(p.levelId); return p; },
  set: (levelId, kit) => store.set('wallrot.progress', JSON.stringify({ levelId, kit, at: Date.now() })),
  clear: () => store.remove('wallrot.progress'),
};

// ------------------------------------------------------------------ custom levels
const KEY = 'wallrot.customLevels';

/** Levels kept in this browser: imported files and levels sent from the editor. */
export const customLevels = {
  list() {
    return store.json(KEY, []).filter((l) => l?.json?.id);
  },
  get(id) {
    return this.list().find((l) => l.json.id === id)?.json || null;
  },
  /** Add or replace a level by its id. Returns false if storage is full or unavailable. */
  put(json, source = 'import') {
    const all = this.list().filter((l) => l.json.id !== json.id);
    all.push({ json, source, at: Date.now() });
    return store.set(KEY, JSON.stringify(all));
  },
  remove(id) {
    store.set(KEY, JSON.stringify(this.list().filter((l) => l.json.id !== id)));
  },
};
