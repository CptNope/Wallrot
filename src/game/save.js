// Saving in the middle of a level (ADR 0026). A save is the whole running World written out as
// plain JSON: every object in it once, with references between them kept (an enemy's target is
// still that enemy). Nothing here knows what an enemy or a door is, so new fields and new kinds
// of thing are saved without touching this file, as long as their class is listed in CLASSES.
//
// What isn't written is anything the game already has: the art, the tables in defs.js and the
// level file. A reference to one of those is saved as its path ('defs.ENEMIES.enm_runner') and
// looked up again on loading, which is why a save only fits the level file it was made on.

import { Decals } from '../engine/decals.js';
import { Door, Level, storeysOf } from '../engine/level.js';
import { store } from '../engine/storage.js';
import * as defs from './defs.js';
import { DIFFICULTIES, present } from './difficulty.js';
import { Anim, Effect, Enemy, Marker, Pickup, Projectile, Prop, Thing } from './entities.js';
import { Player } from './player.js';
import { ScavengeRun } from './scavenge.js';
import { TriggerRunner } from './triggers.js';
import { World, absentPlayer } from './world.js';

/** Raise when a save from an older build would load wrongly: a field renamed, or given a new meaning. */
export const SAVE_VERSION = 1;

const CLASSES = { World, Level, Door, Decals, TriggerRunner, Player, Thing, Enemy, Pickup, Prop, Effect, Projectile, Marker, Anim };
const NAME_OF = new Map(Object.entries(CLASSES).map(([k, c]) => [c.prototype, k]));
const ARRAYS = { Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array };

/** Everything a world can refer to that isn't its own: object -> path, and path -> object. */
function known(assets, json) {
  const paths = new Map(), objects = new Map();
  const add = (o, path, deep) => {
    if (!o || typeof o !== 'object' || paths.has(o)) return;
    paths.set(o, path);
    objects.set(path, o);
    if (deep) for (const k of Object.keys(o)) add(o[k], `${path}.${k}`, true);
  };
  add(assets, 'assets', false);
  for (const k of ['ENEMIES', 'WEAPONS', 'PICKUPS', 'PROPS', 'FLOORS']) add(defs[k], `defs.${k}`, true);
  add(DIFFICULTIES, 'difficulties', true);
  storeysOf(json).forEach((s, i) => add(s.json, `level.${i}`, true));
  return { paths, objects };
}

const bytes = (a) => { let s = ''; const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
const unbytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;

/** Write a world out as plain JSON data. Throws if it holds something that can't be saved. */
export function packWorld(world, json) {
  const { paths } = known(world.assets, json);
  // The level objects made by World's own storeysOf() are copies; the parts in them are the file's.
  world.storeys.forEach((st, i) => paths.set(st.level.json, `level.${i}`));
  paths.set(world.absent, 'absent');
  const table = [], ids = new Map();
  const ref = (v) => {
    if (v === null || typeof v === 'string' || typeof v === 'boolean') return v;
    if (typeof v === 'number') return Number.isFinite(v) ? v : { n: String(v) };
    if (v === undefined) return { n: 'undefined' };
    if (paths.has(v)) return { p: paths.get(v) };
    if (!ids.has(v)) { ids.set(v, table.length); table.push(v); }
    return [ids.get(v)];
  };
  const root = ref(world), out = [];
  for (let i = 0; i < table.length; i++) { // grows as references are found
    const o = table[i], proto = Object.getPrototypeOf(o);
    if (Array.isArray(o)) {
      const plain = o.length > 64 && o.every((v) => v === null || typeof v === 'string');
      if (!plain) { out.push({ a: o.map(ref) }); continue; }
      const runs = []; // map grids: long runs of the same tile
      for (const v of o) if (runs.length && runs[runs.length - 2] === v) runs[runs.length - 1]++; else runs.push(v, 1);
      out.push({ r: runs });
    } else if (o instanceof Map) out.push({ m: [...o].map(([k, v]) => [ref(k), ref(v)]) });
    else if (o instanceof Set) out.push({ s: [...o].map(ref) });
    else if (ArrayBuffer.isView(o)) out.push({ t: o.constructor.name, b: bytes(o) });
    else {
      const c = NAME_OF.get(proto);
      if (!c && proto !== Object.prototype && proto !== null) throw new Error(`Can't save a ${proto.constructor?.name}`);
      const f = {};
      for (const [k, v] of Object.entries(o)) {
        if (typeof v !== 'function') f[k] = ref(v);
        else if (o !== world) throw new Error(`Can't save the function ${c || 'object'}.${k}`);
      }
      out.push(c ? { c, f } : { f });
    }
  }
  return { root, table: out };
}

/** Build the world a save describes, on the same level file. Throws if anything doesn't fit. */
export function unpackWorld(data, assets, json, { difficulty, rand = Math.random } = {}) {
  const { objects } = known(assets, json);
  objects.set('absent', absentPlayer());
  // Make every object first, then fill them in, so references can go round in circles.
  const made = data.table.map((e) => {
    if (e.a || e.r) return [];
    if (e.m) return new Map();
    if (e.s) return new Set();
    if (e.t) return new ARRAYS[e.t](unbytes(e.b));
    if (!e.c) return {};
    if (!CLASSES[e.c]) throw new Error(`Unknown ${e.c} in the save`);
    return Object.create(CLASSES[e.c].prototype);
  });
  const get = (v) => {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) { if (!(v[0] in made)) throw new Error('The save is damaged'); return made[v[0]]; }
    if (v.n) return v.n === 'undefined' ? undefined : Number(v.n);
    if (!objects.has(v.p)) throw new Error(`The save refers to ${v.p}, which this build doesn't have`);
    return objects.get(v.p);
  };
  data.table.forEach((e, i) => {
    const o = made[i];
    if (e.a) for (const v of e.a) o.push(get(v));
    else if (e.r) for (let k = 0; k < e.r.length; k += 2) for (let n = e.r[k + 1]; n > 0; n--) o.push(e.r[k]);
    else if (e.m) for (const [k, v] of e.m) o.set(get(k), get(v));
    else if (e.s) for (const v of e.s) o.add(get(v));
    else if (e.f) for (const [k, v] of Object.entries(e.f)) o[k] = get(v);
  });
  const world = get(data.root);
  if (!(world instanceof World)) throw new Error('The save is damaged');
  world.rand = rand;
  world.present = (spec) => present(spec, difficulty);
  world.events = []; // sounds already heard
  return world;
}

/** A short fingerprint of a level file: a save only fits the exact level it was made on. */
export function levelPrint(json) {
  let h = 0x811c9dc5;
  const s = JSON.stringify(json);
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

// ------------------------------------------------------------------ slots
// Two for the campaign: `auto` is where you stopped, written when the game is paused or closed
// and used by Continue; `manual` is the player's own Save game. `run` is a Scavenge run put
// aside: it's there only while the run isn't being played, so it can't be used to undo a death.
const KEY = { auto: 'wallrot.save.auto', manual: 'wallrot.save.manual', run: 'wallrot.save.run' };

export const saves = {
  /** Save the world. Returns false if it can't be: storage full or blocked, or something unsaveable. */
  put(slot, world, json, { levelId, levelName, kit, difficulty }) {
    try {
      const data = packWorld(world, json);
      const save = { v: SAVE_VERSION, print: levelPrint(json), levelId, levelName, kit, difficulty, time: Math.round(world.time), at: Date.now(), data };
      return store.set(KEY[slot], JSON.stringify(save));
    } catch (err) {
      console.error('Saving failed:', err);
      return false;
    }
  },
  /**
   * Put a Scavenge run aside. In the middle of a floor `world` and `json` are that floor; at its
   * exit, with the choice to extract still to make, they're null and `result` is what it was worth.
   */
  putRun(run, { world = null, json = null, result = null }) {
    try {
      const floor = world ? { print: levelPrint(json), data: packWorld(world, json) } : { print: null, data: null };
      return store.set(KEY.run, JSON.stringify({ v: SAVE_VERSION, run, result, difficulty: run.difficulty, at: Date.now(), ...floor }));
    } catch (err) {
      console.error('Saving the run failed:', err);
      return false;
    }
  },
  /** The save in a slot, or null: none, or from a build whose saves no longer load. */
  get(slot) {
    const s = store.json(KEY[slot]);
    if (slot === 'run') {
      if (!s?.run) return null;
      try { ScavengeRun.from(s.run); } catch { return null; }
      if (s.v !== SAVE_VERSION) s.data = null; // the run itself still counts: its floor starts over
      return s;
    }
    return s?.v === SAVE_VERSION && s.data ? s : null;
  },
  clear(slot) { store.remove(KEY[slot]); },
};
