// World: one running level. Owns the level, the player, every thing in it,
// the trigger runner and the rules that connect them (damage, pickups, use).

import { EYE, HEADROOM, MAX_DROP, PROJ, STEP_UP, USE_RANGE } from '../config.js';
import { Level, joinStoreys, storeysOf } from '../engine/level.js';
import { castRay, heightClear, lineOfSight } from '../engine/raycast.js';
import { Decals, faceOf } from '../engine/decals.js';
import { PICKUPS, PROPS, WEAPONS, hostile, rollDamage } from './defs.js';
import { difficultyOf, present } from './difficulty.js';
import { Effect, Enemy, Marker, Pickup, Projectile, Prop, createThing } from './entities.js';
import { MOVE_SPEED, Player } from './player.js';
import { TriggerRunner } from './triggers.js';

// Things every level needs whether or not the level file mentions them.
export const ALWAYS_LOAD = [
  ...WEAPONS.map((w) => w.id), 'enm_gib',
  'fx_puff', 'fx_blood', 'fx_explosion', 'fx_spawn_dirt', 'fx_ceiling_dust', 'fx_pipebomb_fly', 'fx_flame_stream',
  'fx_acid_spit', 'fx_acid_splash', 'fx_firebomb_fly', 'fx_fire_loop', 'fx_toxic_cloud', 'fx_scream_ring', 'fx_spore', 'fx_tracer',
  'tex_z0_collapse', 'int_door_jamb',
  'dcl_bullethole', 'dcl_blood_floor_a', 'dcl_blood_floor_b', 'dcl_blood_wall_a', 'dcl_blood_wall_b', 'dcl_scorch', // left in play
  'ui_statusbar', 'ui_face_hp_c', 'ui_face_hp_l', 'ui_face_hp_r', 'ui_face_special', 'ui_key_icons', 'ui_crosshair', 'ui_overlay_gasmask', 'ui_intermission_bg', 'ui_panel',
];

/** Stairwell kinds (`ed_stairs` `kind`): how long a lift's doors take to close and its ride, and a climb. */
const LIFT_CLOSE = 0.35, LIFT_RIDE = 1.1, LADDER_TIME = 0.7;
/** Enemies that can't climb a ladder after the player. */
const NO_LADDERS = new Set(['enm_dog', 'enm_crawler', 'enm_bloater', 'enm_brute']);
/** Attacks that reach the storey above or below through a shaft. */
const FAR = ['hitscan', 'projectile'];

/** Who the storeys the player isn't on see instead of the player (ADR 0024): nobody. */
export const absentPlayer = () => ({ x: -1e4, y: -1e4, z: 0, viewZ: 0, angle: 0, pitch: 0, radius: 0.3, dead: true, alive: false, health: 0, damage() {}, give() { return false; } });

/** What walking through a cell with a prop in it counts as, in cells: worth this long a way round. */
const PROP_COST = 8;

export class World {
  constructor(assets, levelJson, opts = {}) {
    this.assets = assets;
    this.rand = opts.rand || Math.random;
    this.difficulty = difficultyOf(opts.difficulty);
    this.present = (spec) => present(spec, opts.difficulty);
    // Every storey is built up front; the active one's level, things, decals and triggers are
    // this.level, this.things, this.decals and this.triggers (see enterStorey).
    this.absent = absentPlayer();
    this.lures = null; // the stairs to the player's storey, while another storey runs
    this.storeys = storeysOf(levelJson).map(({ id, name, json }) => this.buildStorey(id, name, json));
    joinStoreys(this.storeys.map((st) => st.level));
    const first = this.storeys.find((s) => s.level.json.things?.some((t) => t.type === 'ed_player_start')) || this.storeys[0];
    this.storey = null;
    this.enterStorey(first);
    this.player = new Player(this.level.start);
    this.player.z = this.player.viewZ = this.level.floorZ(this.player.x, this.player.y);
    // Carried gear from the last level wins; otherwise the level's own starting kit.
    this.player.applyKit(opts.kit || levelJson.startKit || null);
    this.time = 0;
    this.kills = 0;
    this.secrets = 0;
    this.god = Boolean(opts.god);
    this.messages = [];
    this.events = [];
    this.state = 'playing'; // playing | dead | complete
    this.next = null;
    this.alarm = false;
    this.collapsing = [];
    this.arrivals = []; // enemies on their way up or down a stairwell after the player
    this.transit = null; // a lift ride or a ladder climb under way (updateTransit)
    this.fade = 0; // 1 just after taking the stairs, down to 0
    this.totalEnemies = this.storeys.reduce((n, st) => n + st.things.filter((t) => t instanceof Enemy).length, 0);
    this.flow = new Int16Array(this.level.w * this.level.h).fill(-1);
    this.flowFrom = -1;
    this.flowTimer = 0;
  }

  /** One storey's level, live things, decals, triggers and stairwells. */
  buildStorey(id, name, json) {
    const level = new Level(json);
    const st = { id, name, level, things: null, decals: null, triggers: null, stairs: [] };
    this.withStorey(st, () => {
      // Decals placed in the level lie on its floors and walls; the rest of the things live.
      this.decals = st.decals = new Decals(level);
      for (const spec of level.things) if (spec.type.startsWith('dcl_')) this.placeDecal(spec);
      this.things = st.things = level.things.filter((spec) => !spec.type.startsWith('dcl_') && this.present(spec)).map((spec) => createThing(spec, this.assets));
      this.triggers = st.triggers = new TriggerRunner(this, level.triggers);
    });
    for (const t of level.things) {
      if (t.type === 'ed_stairs') st.stairs.push({ id: t.id, to: t.to, x: t.x, y: t.y, angle: ((t.angle || 0) * Math.PI) / 180, kind: t.kind || 'stairs', up: t.dir !== 'down', inside: false });
    }
    // Alarm lights stay dark until an alarm action turns them on.
    level.walls.forEach((wid, i) => { if (wid === 'int_alarm') level.wallFrame[i] = 1; });
    return st;
  }

  /** Make a storey the active one (what's drawn, simulated and walked on). */
  enterStorey(st) {
    if (this.storey) this.storey.things = this.things; // the live list is replaced every tick
    this.storey = st;
    this.level = st.level;
    this.things = st.things;
    this.decals = st.decals;
    this.triggers = st.triggers;
    this.flowFrom = -1;
    this.noiseFlow = null;
  }

  /** Run fn with another storey active (a script or an arrival there), then come back. */
  withStorey(st, fn) {
    if (st === this.storey) return fn();
    const prev = { storey: this.storey, level: this.level, things: this.things, decals: this.decals, triggers: this.triggers };
    if (this.storey) this.storey.things = this.things;
    Object.assign(this, { storey: st, level: st.level, things: st.things, decals: st.decals, triggers: st.triggers });
    try { return fn(); } finally {
      st.things = this.things;
      Object.assign(this, prev);
      if (prev.storey) this.things = prev.storey.things;
    }
  }

  /** The trigger with this id on any storey, and the storey it belongs to. */
  findTrigger(id) {
    for (const st of this.storeys) { const t = st.triggers.byId(id); if (t) return { st, t }; }
    return null;
  }

  /** Fire a trigger by id wherever it is; its actions act on its own storey. */
  fireTrigger(id) {
    const f = this.findTrigger(id);
    return f ? this.withStorey(f.st, () => f.st.triggers.fire(f.t)) : false;
  }

  /**
   * Stairwells: stepping onto an `ed_stairs` marker's cell takes the player to the marker it
   * names in `to`, on its storey, facing that marker's angle. Arriving on a stairwell doesn't
   * send you back: you have to step off it and on again. Awake enemies close behind follow.
   * A marker's `kind` can make it a lift (a ride in the dark, nobody follows) or a ladder (a
   * short climb first; only enemies with hands follow).
   */
  updateStairs(dt) {
    const p = this.player;
    if (this.transit) { this.updateTransit(dt); return; }
    if (p.dead || this.state !== 'playing') return;
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    // Open storeys (ADR 0024): on stairs you can see, past halfway up the player is on the storey
    // above, below halfway on the one below. They look the same there, so there's no fade.
    const l = this.level, ci = l.inside(cx, cy) ? cy * l.w + cx : -1;
    if (ci >= 0 && l.upShaft && l.upShaft[ci] && p.z >= 0.5) { this.crossStorey(l.up, 1); return; }
    if (ci >= 0 && l.downShaft && l.downShaft[ci] && p.z < -0.5) { this.crossStorey(l.down, -1); return; }
    for (const s of this.storey.stairs) {
      const inside = Math.floor(s.x) === cx && Math.floor(s.y) === cy;
      if (inside && !s.inside) {
        const dest = this.stairsById(s.to);
        if (dest) { s.inside = true; this.startStairs(s, dest); return; }
      }
      s.inside = inside;
    }
  }

  /** The storeys seen from this one through shafts (ADR 0024): they run too, with the player away. */
  neighbours() {
    const l = this.level;
    return [l.up, l.down].map((g) => g && this.storeys.find((o) => o.level === g)).filter(Boolean);
  }

  /**
   * One tick of a storey the player can see into but isn't on. Its things move, fight and die,
   * but to them the player isn't there (a stand-in, dead and far away), except that enemies
   * hunting the player (they saw them through a shaft, were shot from there, or were left behind
   * chasing them) head for the stairs that lead to the player's storey.
   */
  runNeighbour(st, dt) {
    const real = this.player, here = this.level;
    const lures = this.stairsToward(st.level, here, real, this.flow);
    this.withStorey(st, () => {
      // Enemies that can see the player through the shaft notice them.
      for (const t of this.things) {
        if (!(t instanceof Enemy) || !t.alive || t.def.static || t.ambush && !t.awake) continue;
        if ((t.crossLook = (t.crossLook || 0) - dt) > 0) continue;
        t.crossLook = 0.5;
        if (Math.hypot(t.x - real.x, t.y - real.y) < 20 && !real.dead && this.crossSight(st.level, t.x, t.y, 0.6, here, real.x, real.y, (real.viewZ || 0) + EYE)) {
          if (!t.awake) t.wake(this);
          t.hunting = true;
        }
      }
      // Hunters with a gun, or something to throw or spit, use it across the shaft on a player
      // they can see and reach.
      for (const t of this.things) {
        if (!(t instanceof Enemy) || !t.alive || !t.awake || !t.hunting || t.mode !== 'chase' || t.cooldown > 0) continue;
        const atk = [t.def.attack, t.def.alt].find((a) => a && FAR.includes(a.type));
        if (!atk || real.dead || Math.hypot(t.x - real.x, t.y - real.y) > atk.range) continue;
        if (!this.crossSight(st.level, t.x, t.y, 0.6, here, real.x, real.y, (real.viewZ || 0) + EYE)) continue;
        t.mode = 'attack'; t.current = atk; t.attackDone = false; t.crossShot = { thing: real, level: here, st: null };
        t.cooldown = atk.cooldown * t.cooldownMul * this.difficulty.cooldown * (0.8 + Math.random() * 0.4);
        t.angle = Math.atan2(real.y - t.y, real.x - t.x);
        t.play(atk.state, 10, false);
      }
      this.player = this.absent;
      this.lures = lures;
      try {
        st.level.update(dt);
        for (const t of this.things) t.update(dt, this);
        this.things = this.things.filter((t) => !t.removed);
      } finally { this.player = real; this.lures = null; }
    });
    this.crossThings(st);
  }

  /**
   * Factions fight across a shaft too: an enemy on storey st with a gun, and nothing to shoot on
   * its own storey, fires at the nearest rival it can see on the storey above or below.
   */
  crossFights(st, dt) {
    const l = st.level, list = st === this.storey ? this.things : st.things;
    const eye = (lv, t) => lv.floorZ(t.x, t.y) + 0.6;
    for (const e of [...list]) {
      if (!(e instanceof Enemy) || !e.alive || e.cooldown > 0 || (e.awake ? e.mode !== 'chase' : e.ambush)) continue;
      const atk = [e.def.attack, e.def.alt].find((a) => a && FAR.includes(a.type));
      if (!atk || (e.crossAim = (e.crossAim || 0) - dt) > 0) continue;
      e.crossAim = 0.3;
      const own = e.target instanceof Enemy ? e.target : st === this.storey ? this.player : null;
      if (e.awake && own && !own.dead && own.alive !== false && Math.hypot(own.x - e.x, own.y - e.y) <= atk.range && lineOfSight(l, e.x, e.y, own.x, own.y)) continue;
      let best = null, bestD = atk.range, bestSt = null;
      for (const to of this.storeys) {
        if (to.level !== l.up && to.level !== l.down) continue;
        for (const t of to === this.storey ? this.things : to.things) {
          if (!(t instanceof Enemy) || !t.alive || !hostile(e.faction, t.faction)) continue;
          const d = Math.hypot(t.x - e.x, t.y - e.y);
          if (d < bestD && this.crossSight(l, e.x, e.y, eye(l, e), to.level, t.x, t.y, eye(to.level, t))) { best = t; bestD = d; bestSt = to; }
        }
      }
      if (!best) continue;
      if (!e.awake) { this.withStorey(st, () => e.wake(this)); continue; }
      e.mode = 'attack'; e.current = atk; e.attackDone = false; e.crossShot = { thing: best, level: bestSt.level, st: bestSt };
      e.cooldown = atk.cooldown * e.cooldownMul * this.difficulty.cooldown * (0.8 + this.rand() * 0.4);
      e.angle = Math.atan2(best.y - e.y, best.x - e.x);
      e.play(atk.state, 10, false);
    }
  }

  /**
   * Where on storey `from` the stairs lead to storey `to`: the shaft cells you cross on, nearest
   * p first. Only stairs that lead on to p, if any do (`reach`: a distance field to p on `to`).
   */
  stairsToward(from, to, p, reach = null) {
    const shaft = from.up === to ? from.upShaft : from.down === to ? from.downShaft : null;
    if (!shaft) return [];
    const all = [];
    for (let c = 0; c < shaft.length; c++) {
      if (!shaft[c]) continue;
      // A step past halfway: stairs, not the floor at the bottom of a drop.
      const z = from.heights[c];
      if (from.up === to ? z < 0.5 : z >= -0.5 || z <= -1 + 1e-6) continue;
      const x = (c % from.w) + 0.5, y = Math.floor(c / from.w) + 0.5;
      all.push({ x, y, d: Math.hypot(x - p.x, y - p.y), on: !reach || reach[c] >= 0 });
    }
    const on = all.filter((s) => s.on);
    return (on.length ? on : all).sort((a, b) => a.d - b.d);
  }

  /** The first of these stairs that t, on the storey being run, can walk to; null if none. */
  stairsFor(t, stairs) {
    const l = this.level, cell = Math.floor(t.y) * l.w + Math.floor(t.x);
    for (const s of stairs || []) if (this.flowTo(s.x, s.y)?.[cell] >= 0) return { x: s.x, y: s.y };
    return null;
  }

  /**
   * Enemies on storey st standing in a shaft past halfway (as the player crosses) go on to the
   * storey above or below. Those hunting the player stop hunting once they're on its storey.
   */
  crossThings(st) {
    const l = st.level;
    if (!l.upShaft && !l.downShaft) return;
    const stay = [];
    for (const t of st === this.storey ? this.things : st.things) {
      const cx = Math.floor(t.x), cy = Math.floor(t.y), ci = l.inside(cx, cy) ? cy * l.w + cx : -1;
      let to = null;
      if (t instanceof Enemy && t.alive && ci >= 0) {
        const z = l.heights[ci];
        if (this.leadsOff(l, ci)) to = l.upShaft?.[ci] && z >= 0.5 ? l.up : l.down;
      }
      if (t.crossTo) { to = t.crossTo; t.crossTo = null; } // a bomb falling, or a shot on its way
      const dest = to && this.storeys.find((o) => o.level === to);
      if (!dest) { stay.push(t); continue; }
      if (t instanceof Projectile) { if (dest === this.storey) this.things.push(t); else dest.things.push(t); continue; }
      if (dest === this.storey) { t.hunting = false; t.target = null; }
      // Off the player's storey on its way to them (down one slab and up the next): still after them.
      else if (st === this.storey && t.awake && !t.heard?.by && t.victim(this) === this.player) t.hunting = true;
      // Up (or down) after whoever shot it: now it goes for them.
      const by = t.heard?.by;
      t.heard = null;
      if (by && by.alive && !by.removed) this.withStorey(dest, () => {
        t.grudge = { thing: by, until: this.time + 10 };
        t.target = by;
        t.heard = { x: by.x, y: by.y, until: this.time + 10, flow: this.flowTo(by.x, by.y) };
      });
      if (dest === this.storey) this.things.push(t); else dest.things.push(t);
    }
    if (st === this.storey) this.things = stay; else st.things = stay;
  }

  /**
   * Sight between storeys (ADR 0024): from (ax, ay) at height az on level a to (bx, by) at bz
   * on the level above or below it. The line must cross between them in a shaft, and be clear on
   * each storey's side of the crossing. Heights are each storey's own.
   */
  crossSight(a, ax, ay, az, b, bx, by, bz) {
    const up = a.up === b, down = a.down === b;
    if (!up && !down) return false;
    const plane = up ? 1 : 0, bAbs = bz + (up ? 1 : -1); // b's height in a's terms
    if (up ? bAbs <= plane || az >= plane : bAbs >= plane || az <= plane) return false;
    const t = (plane - az) / (bAbs - az);
    const cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;
    const ix = Math.floor(cx), iy = Math.floor(cy);
    if (!a.inside(ix, iy) || !(up ? a.upShaft : a.downShaft)[iy * a.w + ix]) return false;
    return lineOfSight(a, ax, ay, cx, cy, az, plane) && lineOfSight(b, cx, cy, bx, by, 1 - plane, bz);
  }

  /**
   * Walk onto the storey above (dz 1) or below (-1) through a shaft. Awake enemies close behind
   * follow, as through a stairwell, coming up (or down) the same stairs a moment later.
   */
  crossStorey(level, dz) {
    const st = this.storeys.find((o) => o.level === level);
    if (!st) return;
    const p = this.player, old = this.storey;
    const at = { x: p.x, y: p.y, angle: p.angle + Math.PI, kind: 'shaft' };
    for (const e of this.things) {
      if (!(e instanceof Enemy) || !e.alive || !e.awake || e.def.boss || e.def.static) continue;
      if (e.target && e.target !== p) continue;
      const d = Math.hypot(e.x - p.x, e.y - p.y);
      if (d > 7 || !lineOfSight(this.level, e.x, e.y, p.x, p.y) && d > 3) { e.hunting = true; continue; }
      this.arrivals.push({ e, from: old, to: st, stairs: at, at: this.time + 0.4 + d / Math.max(0.5, e.def.speed || 1) });
    }
    this.enterStorey(st);
    p.z -= dz; p.viewZ -= dz;
    this.unwedge(p);
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    for (const o of st.stairs) o.inside = Math.floor(o.x) === cx && Math.floor(o.y) === cy;
    if (st.name) this.message(st.name, 2);
  }

  /**
   * After a drop: a body whose middle has cleared an edge can still overlap a wall under it (the
   * side of the container it stepped off), and could never move again. Push it clear.
   */
  unwedge(b) {
    const l = this.level, cx = Math.floor(b.x), cy = Math.floor(b.y), r = b.radius + 1e-3;
    if (l.blocks(cx - 1, cy)) b.x = Math.max(b.x, cx + r);
    if (l.blocks(cx + 1, cy)) b.x = Math.min(b.x, cx + 1 - r);
    if (l.blocks(cx, cy - 1)) b.y = Math.max(b.y, cy + r);
    if (l.blocks(cx, cy + 1)) b.y = Math.min(b.y, cy + 1 - r);
    // Only a corner in the way: out along whichever side is nearer.
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
      if (!l.blocks(Math.floor(b.x + sx * r), Math.floor(b.y + sy * r))) continue;
      const ox = sx < 0 ? cx + r : cx + 1 - r, oy = sy < 0 ? cy + r : cy + 1 - r;
      if (Math.abs(ox - b.x) < Math.abs(oy - b.y)) b.x = ox; else b.y = oy;
    }
  }

  stairsById(id) {
    for (const st of this.storeys) for (const s of st.stairs) if (s.id === id) return { st, s };
    return null;
  }

  /** Stairs are taken at once; a lift or a ladder first runs its transit (updateTransit). */
  startStairs(s, dest) {
    if (s.kind === 'stairs') { this.takeStairs(s, dest); return; }
    const p = this.player;
    this.transit = { s, dest, t: 0, pitch: p.pitch };
    this.sfx(s.kind === 'elevator' ? 'elevator' : 'ladder');
  }

  /**
   * A lift: the doors close (the screen darkens), the player arrives, and the car rides on in
   * the dark for a moment before a ding and the doors open. A ladder: the view tips up (or down)
   * the rungs and bobs with each hand-over-hand pull, the weapon lowered, then the next storey.
   * The player can't move or shoot meanwhile.
   */
  updateTransit(dt) {
    const tr = this.transit, p = this.player;
    tr.t += dt;
    if (tr.s.kind === 'ladder') {
      const k = Math.min(1, tr.t / 0.25);
      p.pitch = tr.pitch + (tr.s.up ? 1 : -1) * 38 * k * k * (3 - 2 * k) - tr.pitch * k;
      p.viewBob = Math.sin(tr.t * 21) * 3;
      p.switchT = 1;
      this.fade = Math.max(0, (tr.t - LADDER_TIME + 0.2) / 0.2);
      if (tr.t >= LADDER_TIME) { this.transit = null; p.pitch = tr.pitch; this.takeStairs(tr.s, tr.dest); }
      return;
    }
    if (!tr.arrived) {
      this.fade = Math.min(1, tr.t / LIFT_CLOSE);
      if (tr.t >= LIFT_CLOSE) { tr.arrived = true; this.takeStairs(tr.s, tr.dest, { lift: true }); }
    } else {
      this.fade = 1;
      if (tr.t >= LIFT_CLOSE + LIFT_RIDE) {
        this.transit = null;
        this.sfx('elevator_ding');
        // The car's doors: the first plain door within two cells in front of the arrival marker opens.
        const s = tr.dest.s;
        for (const r of [1, 2]) {
          const d = this.level.doorAt(Math.floor(s.x + Math.cos(s.angle) * r), Math.floor(s.y + Math.sin(s.angle) * r));
          if (d) { if (!d.key && !d.locked && !d.secret) d.target = 1; break; }
        }
      }
    }
  }

  takeStairs(from, { st, s }, { lift = false } = {}) {
    const old = this.storey;
    const p = this.player;
    // Who follows: awake enemies that are after the player and close to the stairwell. Nobody
    // squeezes into the lift, and only things with hands climb a ladder.
    for (const e of (lift ? [] : this.things)) {
      if (!(e instanceof Enemy) || !e.alive || !e.awake || e.def.boss || e.def.static) continue;
      if (from.kind === 'ladder' && NO_LADDERS.has(e.type.replace(/_(hivis|scrubs)$/, ''))) continue;
      if (e.target && e.target !== p) continue;
      const d = Math.hypot(e.x - from.x, e.y - from.y);
      if (d > 7 || !lineOfSight(this.level, e.x, e.y, from.x, from.y) && d > 3) continue;
      this.arrivals.push({ e, from: old, to: st, stairs: s, at: this.time + 1 + d / Math.max(0.5, e.def.speed || 1) });
    }
    this.enterStorey(st);
    for (const o of st.stairs) o.inside = o === s;
    p.x = s.x; p.y = s.y; p.angle = s.angle;
    p.z = p.viewZ = st.level.floorZ(s.x, s.y);
    this.fade = 1;
    if (!lift) this.sfx(from.kind === 'ladder' ? 'ladder' : 'stairs');
    if (st.name) this.message(st.name, lift ? 2 + LIFT_RIDE : 2);
  }

  /** Enemies that followed the player through a stairwell come out of it. */
  updateArrivals() {
    const due = this.arrivals.filter((a) => a.at <= this.time);
    if (!due.length) return;
    this.arrivals = this.arrivals.filter((a) => a.at > this.time);
    for (const a of due) {
      if (!a.e.alive) continue;
      const src = a.from === this.storey ? this.things : a.from.things;
      const i = src.indexOf(a.e);
      if (i < 0) continue;
      src.splice(i, 1);
      // Out of the stairwell, a little in front of it, wherever there's room.
      let x = a.stairs.x, y = a.stairs.y;
      for (const r of a.stairs.kind === 'shaft' ? [0] : [0.8, 0.5, 0]) { // through a shaft: where the player crossed
        const nx = a.stairs.x + Math.cos(a.stairs.angle) * r, ny = a.stairs.y + Math.sin(a.stairs.angle) * r;
        if (!a.to.level.blocks(Math.floor(nx), Math.floor(ny))) { x = nx; y = ny; break; }
      }
      a.e.x = x; a.e.y = y;
      a.e.target = null; a.e.heard = null;
      if (a.to === this.storey) { this.things.push(a.e); this.sfx(a.stairs.kind === 'ladder' ? 'ladder' : 'stairs', x, y); } else a.to.things.push(a.e);
    }
  }

  /**
   * A decal from the level file: on the floor at its x, y turned to its angle, or for a wall
   * decal on the wall it faces (its angle points at the wall, its z is the height, 0 to 1).
   * `size`: cells for a floor decal, wall heights for a wall decal.
   */
  placeDecal(spec) {
    if (!this.assets.has(spec.type)) return null;
    const a = this.assets.asset(spec.type);
    const angle = ((spec.angle || 0) * Math.PI) / 180;
    const base = (a.canvas?.[0] || 64) / 64;
    if (a.tags?.surface === 'wall') {
      return this.decals.onWall(spec.type, spec.x, spec.y, angle, { reach: 1.5, height: spec.z ?? 0.5, size: spec.size ?? base * 0.6 });
    }
    return this.decals.addFloor(spec.type, spec.x, spec.y, { size: spec.size ?? base, angle });
  }

  /** Blood on the floor where a body falls: bigger for big things and for a burst body. */
  bleed(t, { gib = false } = {}) {
    const size = Math.min(2.6, 0.7 + t.radius * 1.3) * (gib ? 1.4 : 1);
    this.decals.addFloor(this.rand() < 0.5 ? 'dcl_blood_floor_a' : 'dcl_blood_floor_b', t.x, t.y,
      { size, angle: this.rand() * Math.PI * 2, dynamic: 'blood' });
  }

  /** Sometimes blood sprays onto a wall close behind something that's hit, along the hit. */
  spatter(t, angle, chance = 0.3) {
    if (this.rand() >= chance) return;
    this.decals.onWall(this.rand() < 0.75 ? 'dcl_blood_wall_a' : 'dcl_blood_wall_b', t.x, t.y, angle,
      { reach: 1.4, height: 0.3 + this.rand() * 0.35, size: 0.4 + this.rand() * 0.3, dynamic: 'blood' });
  }

  /** Everything a level needs loaded. With a `difficulty`, not what only appears on another one. */
  static assetIds(levelJson, difficulty = 'hard') {
    const storeys = storeysOf(levelJson).map(({ json }) => ({ ...json, things: (json.things || []).filter((t) => present(t, difficulty)) }));
    const ids = [...new Set(storeys.flatMap((json) => new Level(json).assetIds()))];
    // A prop with views (`<id>_views`, see Prop.view) needs them too; ids that don't exist are skipped by the loader.
    // So does whatever a breakable prop can leave behind.
    const drops = ids.flatMap((id) => PROPS[id]?.drops || []);
    const named = storeys.flatMap((json) => json.things.map((t) => t.drops).filter((d) => typeof d === 'string'));
    return [...new Set([...ids, ...ids.map((id) => `${id}_views`), ...ids.map((id) => `${id}_angles`), ...drops, ...named, ...ALWAYS_LOAD])];
  }

  // ---------------------------------------------------------------- tick
  update(dt, input) {
    this.time += dt;
    this.events.length = 0;
    this.level.update(dt);
    // A door starting to move makes a sound, whoever moved it (player, enemy or script).
    for (const d of this.level.doors.values()) {
      if (d.heard !== d.target) {
        if (d.heard !== undefined) this.sfx(d.target > 0.5 ? 'door_open' : 'door_close', d.x + 0.5, d.y + 0.5);
        d.heard = d.target;
      }
    }
    if (this.alarm && (this.alarmT -= dt) <= 0) { this.alarmT = 9; this.sfx('alarm'); }
    if (this.state === 'playing' && !this.transit) this.player.update(dt, input, this);
    else this.player.update(dt, { forward: 0, strafe: 0, turn: 0, mouseX: 0 }, this);
    this.updateStairs(dt);
    this.updateArrivals();
    if (this.fade > 0 && !this.transit) this.fade = Math.max(0, this.fade - dt * 2.5);
    this.flowTimer -= dt;
    if (this.flowTimer <= 0) { this.flowTimer = 0.4; this.updateFlow(); }
    for (const t of this.things) t.update(dt, this);
    this.things = this.things.filter((t) => !t.removed);
    for (const st of this.neighbours()) this.runNeighbour(st, dt);
    if (this.level.up || this.level.down) for (const st of [this.storey, ...this.neighbours()]) this.crossFights(st, dt);
    this.crossThings(this.storey);
    this.triggers.update(dt);
    // Scripts started on other storeys keep running (a wait, then a door opens upstairs).
    for (const st of this.storeys) if (st !== this.storey && st.triggers.scripts.length) this.withStorey(st, () => st.triggers.updateScripts(dt));
    this.updateCollapses(dt);
    for (const m of this.messages) m.t -= dt;
    this.messages = this.messages.filter((m) => m.t > 0);
  }

  sprites() {
    const out = [];
    const l = this.level;
    for (const t of this.things) {
      if (!t.visible) continue;
      const s = t.sprite(this);
      if (!s) continue;
      // On a level with heights, things stand on the floor of their cell.
      if (l.hasHeights) s.z = (s.z || 0) + l.floorZ(s.x, s.y);
      out.push(s);
    }
    // Open storeys (ADR 0024): the things on the storeys above and below, seen through shafts.
    // They wait while the player is away, so they show the frame they stopped on.
    for (const g of [l.up, l.down]) {
      const st = g && this.storeys.find((o) => o.level === g);
      if (!st) continue;
      this.withStorey(st, () => {
        for (const t of st.things) {
          if (!t.visible) continue;
          const s = t.sprite(this);
          if (!s) continue;
          s.z = (s.z || 0) + g.floorZ(s.x, s.y) + (g.z - l.z);
          s.storey = g;
          out.push(s);
        }
      });
    }
    return out;
  }

  message(text, seconds = 2.5) {
    this.messages.push({ text, t: seconds });
    if (this.messages.length > 4) this.messages.shift();
  }

  /** Queue a sound for the audio system. With x, y it comes from that spot; without, from the player. */
  sfx(id, x, y) {
    this.events.push({ type: 'sound', id, x, y });
  }

  /** The `sound` trigger action: anywhere, or at a marker. */
  sound(id, at) {
    if (at == null) return this.sfx(id);
    try { const p = this.markerPos(at); this.sfx(id, p.x, p.y); } catch { this.sfx(id); }
  }

  onPlayerDied() {
    this.sfx('player_death');
    this.state = 'dead';
    this.message(this.runMode ? 'You died. The run is over.' : this.canReload ? 'You died. Press Enter to load your save.' : 'You died. Press Enter to try again.', 999);
  }

  complete(next) {
    if (this.state !== 'playing') return;
    this.sfx('level_complete');
    this.state = 'complete';
    this.next = next;
  }

  // ---------------------------------------------------------------- movement
  /** Move a body by (dx, dy), sliding along walls, doors and blocking things. */
  moveThing(body, dx, dy) {
    const r = body.radius;
    const l0 = this.level;
    const here = l0.hasHeights ? l0.floorZ(body.x, body.y) : 0;
    // Jammed: two of a crowd in a doorway can pin each other for good. An enemy that has tried to
    // move for a while and got nowhere may squeeze past its own side for a moment, though not
    // when what it's after is within reach (then it's waiting its turn, not stuck).
    const crowd = body instanceof Enemy ? body : null;
    if (crowd) {
      if (!(this.time - crowd.triedAt < 0.3)) crowd.movedAt = this.time;
      crowd.triedAt = this.time;
      if (this.time - crowd.movedAt > 0.8) {
        crowd.movedAt = this.time;
        const v = crowd.victim(this);
        if (Math.hypot(v.x - crowd.x, v.y - crowd.y) > 1.6) { crowd.squeeze = this.time + 0.5; crowd.dodge = ((crowd.dodge || 0) + 1) % 3; }
      }
    }
    const squeeze = crowd && this.time < crowd.squeeze;
    if (squeeze && crowd.dodge !== 1) {
      // Still stuck after squeezing straight on: something solid (a barrel) is dead ahead, so
      // step round it, one side and then the other.
      const s = crowd.dodge ? 0.87 : -0.87;
      [dx, dy] = [dx * 0.5 - dy * s, dy * 0.5 + dx * s];
    }
    const x0 = body.x, y0 = body.y;
    // Stepping off the side of a stair leaves a shoulder over it, inside what is now a ledge too
    // high to climb. That only stops the body going further in (it may slide along the side), or
    // it could never move again. `depth`: how far the body reaches into a cell.
    const ledge = (l, i) => l.heights[i] - here > STEP_UP || l.ceilz[i] - Math.max(l.heights[i], here) < HEADROOM;
    const depth = (cx, cy, x, y) => r - Math.max(cx - x, 0, x - cx - 1, cy - y, y - cy - 1);
    let sunk = null; // how deep it already is in a ledge; worked out only once it meets one
    const deeper = (l, cx, cy, x, y) => {
      if (sunk === null) {
        sunk = 0;
        for (let yy = Math.floor(y0 - r); yy <= Math.floor(y0 + r); yy++) for (let xx = Math.floor(x0 - r); xx <= Math.floor(x0 + r); xx++) {
          if (l.inside(xx, yy) && ledge(l, yy * l.w + xx)) sunk = Math.max(sunk, depth(xx, yy, x0, y0));
        }
      }
      return sunk <= 1e-6 || depth(cx, cy, x, y) > sunk + 1e-6;
    };
    const free = (x, y) => {
      const l = this.level;
      // An enemy won't jump off a catwalk, but its edge may hang over (its middle decides).
      if (l.hasHeights && body instanceof Enemy && here - l.floorZ(x, y) > MAX_DROP) return false;
      for (const [cx, cy] of [[x - r, y - r], [x + r, y - r], [x - r, y + r], [x + r, y + r]]) {
        if (l.hasHeights && l.inside(Math.floor(cx), Math.floor(cy))) {
          // A ledge too high to step up, or a gap too low to fit under, is a wall.
          const i = Math.floor(cy) * l.w + Math.floor(cx);
          if (ledge(l, i) && deeper(l, Math.floor(cx), Math.floor(cy), x, y)) return false;
        }
        if (l.blocks(Math.floor(cx), Math.floor(cy))) {
          // Enemies open plain doors they walk into.
          const d = l.doorAt(Math.floor(cx), Math.floor(cy));
          if (d && body instanceof Enemy && !d.key && !d.locked && !d.secret) d.target = 1;
          return false;
        }
      }
      for (const t of this.things) {
        if (!t.blocks || t === body) continue;
        if (squeeze && t instanceof Enemy && t.faction === crowd.faction) continue;
        const rr = t.radius + r;
        const was = Math.hypot(body.x - t.x, body.y - t.y), now = Math.hypot(x - t.x, y - t.y);
        if (now < rr && now < was) {
          // Heading into it (within 60 degrees) is blocked; sliding past it is not, or
          // a crowd pressed together in a doorway locks solid: each body pinned by the next.
          const mx = x - body.x, my = y - body.y;
          if (((t.x - body.x) * mx + (t.y - body.y) * my) > 0.5 * Math.hypot(mx, my) * (was || 1)) return false;
        }
      }
      if (body !== this.player && !this.player.dead) {
        const rr = this.player.radius + r;
        if (Math.hypot(x - this.player.x, y - this.player.y) < rr) return false;
      }
      return true;
    };
    if (free(body.x + dx, body.y)) body.x += dx;
    if (free(body.x, body.y + dy)) body.y += dy;
    if (crowd && Math.hypot(body.x - x0, body.y - y0) > 0.2 * Math.hypot(dx, dy)) crowd.movedAt = this.time;
  }

  /** Breadth-first distance field from the player's cell, for enemies that can't see the player. */
  updateFlow() {
    const { level, player } = this;
    const start = Math.floor(player.y) * level.w + Math.floor(player.x);
    if (start === this.flowFrom) return;
    this.flowFrom = start;
    this.fillFlow(this.flow, start);
  }

  /** Whether standing in cell c takes a body off storey `l`, up or down a shaft (crossThings). */
  leadsOff(l, c) {
    return Boolean((l.upShaft?.[c] && l.heights[c] >= 0.5) || (l.downShaft?.[c] && l.heights[c] < -0.5));
  }

  /**
   * Distances, in cells, from `start` over walkable cells into `flow` (-1 = unreachable). A cell
   * with a car or a crate in it counts as PROP_COST, so the way round is taken when there is one.
   */
  fillFlow(flow, start) {
    const { level } = this;
    flow.fill(-1);
    const cost = new Uint8Array(flow.length).fill(1);
    for (const t of this.things) {
      if (!t.blocks || !(t instanceof Prop)) continue;
      const r = t.radius + 0.25; // someone standing in the middle of the cell would touch it
      for (let y = Math.floor(t.y - r); y <= Math.floor(t.y + r); y++) for (let x = Math.floor(t.x - r); x <= Math.floor(t.x + r); x++) {
        if (level.inside(x, y) && Math.hypot(x + 0.5 - t.x, y + 0.5 - t.y) < r) cost[y * level.w + x] = PROP_COST;
      }
    }
    const passable = (x, y) => {
      if (!level.inside(x, y) || level.walls[y * level.w + x] !== null) return false;
      const d = level.doorAt(x, y);
      return !d || d.passable || (!d.key && !d.locked && !d.secret);
    };
    // With heights, a step is one way: from the lower cell up only if it's low enough to climb.
    // The field runs from the player outwards, so the walker goes from ni back to i.
    const H = level.hasHeights ? level.heights : null, C = level.ceilz;
    // Nor across the part of a stair that leads off the storey, unless that's where it's going.
    const climb = (i, ni) => !H || (!this.leadsOff(level, ni) && H[i] - H[ni] <= STEP_UP && H[ni] - H[i] <= MAX_DROP && C[ni] - H[ni] >= HEADROOM && C[i] - Math.max(H[i], H[ni]) >= HEADROOM);
    // Cells by distance, nearest first. A cell can be reached again more cheaply until its turn comes.
    const rings = [[start]];
    flow[start] = 0;
    for (let d = 0; d < rings.length; d++) {
      for (const i of rings[d] || []) {
        if (flow[i] !== d) continue; // a shorter way was found since
        const x = i % level.w, y = Math.floor(i / level.w);
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          const ni = ny * level.w + nx, nd = d + (cost[ni] || 1);
          if (passable(nx, ny) && (flow[ni] < 0 || nd < flow[ni]) && climb(i, ni)) { flow[ni] = nd; (rings[nd] ||= []).push(ni); }
        }
      }
    }
    return flow;
  }

  /** Whether a prop stands in body's way within the next step or so towards (x, y). */
  propAhead(body, x, y) {
    const dx = x - body.x, dy = y - body.y, len = Math.hypot(dx, dy);
    if (len < 0.01) return false;
    const reach = Math.min(1.3, len);
    for (const t of this.things) {
      if (!t.blocks || !(t instanceof Prop)) continue;
      const rx = t.x - body.x, ry = t.y - body.y, along = (rx * dx + ry * dy) / len;
      if (along <= 0 || along > reach + t.radius) continue;
      if (Math.abs(rx * dy - ry * dx) / len < (t.radius + body.radius) * 0.9) return true;
    }
    return false;
  }

  /**
   * Heights: can a body walk straight from one point to the other, with no ledge to climb
   * higher than a step and room overhead all the way? (Sampled every quarter cell.)
   */
  walkable(x0, y0, x1, y1) {
    const l = this.level;
    if (!l.hasHeights) return true;
    const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len / 0.25));
    let z = l.floorZ(x0, y0);
    const end = Math.floor(y1) * l.w + Math.floor(x1);
    for (let k = 1; k <= n; k++) {
      const x = x0 + ((x1 - x0) * k) / n, y = y0 + ((y1 - y0) * k) / n;
      const nz = l.floorZ(x, y);
      if (nz - z > STEP_UP || z - nz > MAX_DROP || l.ceilZ(x, y) - Math.max(z, nz) < HEADROOM) return false;
      const c = Math.floor(y) * l.w + Math.floor(x);
      if (c !== end && this.leadsOff(l, c)) return false;
      z = nz;
    }
    return true;
  }

  /** Centre of the neighbouring cell that is one step closer to the player (or to a noise's source, given its field). */
  flowStep(x, y, flow = this.flow) {
    const { level } = this;
    const cx = Math.floor(x), cy = Math.floor(y);
    const here = flow[cy * level.w + cx];
    if (here < 0) return null;
    let best = null, bestD = here;
    for (const [nx, ny] of [[cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]]) {
      if (!level.inside(nx, ny)) continue;
      const ni = ny * level.w + nx, d = flow[ni];
      // Only a step it can take: a lower neighbour on the field may be a drop too far (a catwalk's edge).
      if (level.hasHeights) { const dz = level.heights[ni] - level.heights[cy * level.w + cx]; if (dz > STEP_UP || -dz > MAX_DROP) continue; }
      if (d >= 0 && d < bestD) { bestD = d; best = { x: nx + 0.5, y: ny + 0.5 }; }
    }
    return best;
  }

  /**
   * A distance field to any cell, for an enemy after something other than the player (another
   * faction) that it can't walk straight to. Shared by everyone after that cell and refreshed after
   * a second, since doors open and the target moves. Kept per storey.
   */
  flowTo(x, y) {
    const { level } = this;
    const cx = Math.floor(x), cy = Math.floor(y);
    if (!level.inside(cx, cy)) return null;
    if (!this.flowCaches) this.flowCaches = new Map();
    if (!this.flowCaches.has(level)) this.flowCaches.set(level, new Map());
    const cell = cy * level.w + cx, cells = this.flowCaches.get(level), hit = cells.get(cell);
    if (hit && this.time - hit.t < 1) return hit.flow;
    if (cells.size > 24) cells.clear();
    const flow = this.fillFlow(hit?.flow || new Int16Array(level.w * level.h), cell);
    cells.set(cell, { flow, t: this.time });
    return flow;
  }

  // ---------------------------------------------------------------- spawning
  spawnEffect(type, x, y, opts = {}) {
    if (!this.assets.has(type)) return null;
    const e = new Effect(type, x, y, this.assets, opts);
    this.things.push(e);
    return e;
  }

  spawnPickup(type, x, y) {
    if (!this.assets.has(type)) return;
    // Dropped over a shaft it lands on the storey below, where it can be picked up.
    const l = this.level, c = Math.floor(y) * l.w + Math.floor(x);
    const below = l.downShaft?.[c] && this.leadsOff(l, c) && this.storeys.find((s) => s.level === l.down);
    const item = new Pickup({ type, x, y });
    if (below) this.withStorey(below, () => this.things.push(item));
    else this.things.push(item);
  }

  markerPos(at) {
    if (Array.isArray(at)) return { x: at[0], y: at[1] };
    const m = this.things.find((t) => t.id === at);
    if (!m) throw new Error(`No marker "${at}"`);
    return { x: m.x, y: m.y };
  }

  spawnEnemies(type, at, count) {
    const { x, y } = this.markerPos(at);
    for (let i = 0; i < count; i++) {
      const ang = (i / Math.max(1, count)) * Math.PI * 2;
      let sx = x, sy = y;
      if (count > 1) {
        const ox = x + Math.cos(ang) * 0.7, oy = y + Math.sin(ang) * 0.7;
        if (!this.level.blocks(Math.floor(ox), Math.floor(oy))) { sx = ox; sy = oy; }
      }
      const e = new Enemy({ type, x: sx, y: sy }, this.assets);
      this.things.push(e);
      this.totalEnemies++;
      e.hunting = true; // sent for the player, on whichever joined storey they are
      e.wake(this);
      this.spawnEffect('fx_spawn_dirt', sx, sy, { z: 0.3 });
    }
  }

  // ---------------------------------------------------------------- level changes
  collapse(x, y) {
    const l = this.level;
    if (!l.inside(x, y)) return;
    const i = l.idx(x, y);
    if (l.walls[i] === null) return;
    l.walls[i] = 'tex_z0_collapse';
    l.wallFrame[i] = 0;
    this.collapsing.push({ l, i, t: 0 });
    this.sfx('collapse', x + 0.5, y + 0.5);
    this.spawnEffect('fx_ceiling_dust', x + 0.5, y + 0.5, { z: 0.6 });
  }

  updateCollapses(dt) {
    const frames = this.assets.frameCount('tex_z0_collapse');
    for (const c of this.collapsing) {
      const l = c.l; // the storey it is on
      c.t += dt;
      const f = Math.floor(c.t * 6);
      if (f >= frames) {
        l.walls[c.i] = null;
        l.wallFrame[c.i] = -1;
        c.done = true;
        this.flowFrom = -1;
      } else {
        l.wallFrame[c.i] = f;
      }
    }
    this.collapsing = this.collapsing.filter((c) => !c.done);
  }

  setAlarm(on) {
    if (on && !this.alarm) this.alarmT = 0; // sounds on the next tick, then every 9 s
    this.alarm = on;
    this.level.walls.forEach((id, i) => { if (id === 'int_alarm') this.level.wallFrame[i] = on ? -1 : 1; });
    if (on) for (const t of this.things) if (t instanceof Enemy && !t.waitsForScene) t.wake(this);
  }

  // ---------------------------------------------------------------- player actions
  use() {
    const p = this.player;
    const hit = castRay(this.level, p.x, p.y, Math.cos(p.angle), Math.sin(p.angle), USE_RANGE);
    if (!hit) return;
    if (hit.door) {
      const d = hit.door;
      if (d.locked) { this.message("It's locked.", 1.5); this.sfx('door_locked'); return; }
      if (d.key && !p.keys.has(d.key)) { this.message(`You need the ${d.key} keycard.`, 2); this.sfx('door_locked'); return; }
      if (d.secret && !d.found) { d.found = true; this.secrets++; this.message('A secret!', 2); this.sfx('secret'); }
      d.target = d.target > 0.5 ? 0 : 1;
      return;
    }
    const handled = this.triggers.use(hit.cellX, hit.cellY);
    const id = this.level.wallAt(hit.cellX, hit.cellY);
    if (handled && id && /^int_(switch|keypad)/.test(id)) { this.level.wallFrame[this.level.idx(hit.cellX, hit.cellY)] = 1; this.sfx('switch'); }
    else if (!handled) this.sfx('use_fail');
  }

  /**
   * The nearest enemy or shootable prop along a shot, before the wall.
   * Pixel-accurate: the shot must cross an opaque pixel of the target's
   * current sprite at the height it's aimed (slope = world units of rise per
   * unit of distance; 0 = level with the eye). `assist` widens the vertical
   * window in proportion to distance, like Doom's vertical autoaim.
   */
  traceShot(x, y, ang, { maxRange = 64, slope = 0, assist = 0.12 } = {}) {
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const wall = castRay(this.level, x, y, dx, dy, maxRange);
    let wallDist = wall ? wall.dist : maxRange;
    // Heights: shots start at the eye over the floor, and a ledge or low ceiling stops them.
    const l = this.level, base = l.hasHeights ? this.player.viewZ ?? l.floorZ(x, y) : 0;
    let ledge = null;
    if (l.hasHeights) {
      const stop = heightClear(l, x, y, dx, dy, base + EYE, slope, wallDist);
      if (stop < wallDist) { wallDist = stop; ledge = { dist: stop, ledge: true, cellX: -1, cellY: -1 }; }
    }
    let best = null, bestT = wallDist, bestSt = null;
    // Open storeys (ADR 0024): things on the storeys above and below can be hit through a shaft,
    // past this storey's walls, if the shot crosses between the storeys in the shaft.
    const pools = [[this.things, null], ...this.neighbours().map((st) => [st.things, st])];
    for (const [things, st] of pools) for (const t of things) {
      const target = (t instanceof Enemy && t.alive) || (t instanceof Prop && t.shootable);
      if (!target) continue;
      const rx = t.x - x, ry = t.y - y;
      const along = rx * dx + ry * dy;
      if (along <= 0 || along >= (st ? (best ? bestT : Infinity) : bestT)) continue;
      const s = st ? this.withStorey(st, () => t.sprite(this)) : t.sprite(this);
      const tex = s?.tex;
      if (!tex) continue;
      const scale = s.scale || 1;
      const wWorld = (tex.w / 64) * scale, hWorld = (tex.h / 64) * scale;
      const right = -rx * dy + ry * dx; // offset to the right of the shot, as seen on screen
      const u = Math.floor((0.5 + right / wWorld) * tex.w);
      if (u < 0 || u >= tex.w) continue;
      // Take the widest opaque span of the column and its neighbours, so thin gaps don't eat shots.
      let span = null;
      for (const cu of [u - 1, u, u + 1]) {
        const sp = cu >= 0 && cu < tex.w ? tex.span(cu) : null;
        if (sp) span = span ? [Math.min(span[0], sp[0]), Math.max(span[1], sp[1])] : sp;
      }
      if (!span) continue;
      const lift = st ? st.level.z - l.z : 0; // the other storey's heights in this storey's terms
      const z0 = (s.z || 0) + (l.hasHeights ? (st ? st.level : l).floorZ(t.x, t.y) : 0) + lift;
      const topZ = z0 + hWorld - (span[0] / tex.h) * hWorld;
      const botZ = z0 + hWorld - ((span[1] + 1) / tex.h) * hWorld;
      const h = base + EYE + slope * along;
      const tol = assist * along + 0.04;
      if (h > topZ + tol || h < botZ - tol) continue;
      if (st && !this.crossSight(l, x, y, base + EYE, st.level, x + dx * along, y + dy * along, Math.max(botZ, Math.min(topZ, h)) - lift)) continue;
      best = t;
      bestT = along;
      bestSt = st;
    }
    return { thing: best, storey: bestSt, dist: bestT, wallHit: !best ? ledge || wall : null, x: x + dx * bestT, y: y + dy * bestT };
  }

  /** Vertical aim of the crosshair, from how far the player is looking up or down. */
  aimSlope() {
    return this.player.pitch / PROJ;
  }

  playerHitscan(d) {
    const p = this.player;
    for (let i = 0; i < d.pellets; i++) {
      const ang = p.angle + (this.rand() - 0.5) * 2 * d.spread;
      const shot = this.traceShot(p.x, p.y, ang, { slope: this.aimSlope() });
      if (shot.thing && shot.storey) {
        // On the storey above or below: hit there, and it comes for the player by the stairs.
        const t = shot.thing, lift = shot.storey.level.z - this.level.z;
        const z = Math.max(0.1, Math.min(0.9, EYE + (p.viewZ || 0) + this.aimSlope() * shot.dist - lift - shot.storey.level.floorZ(shot.x, shot.y)));
        this.withStorey(shot.storey, () => {
          t.damage(rollDamage(d.damage, this.rand), this);
          if (t instanceof Enemy) {
            if (t.alive) { if (!t.awake) t.wake(this); t.hunting = true; }
            this.spawnEffect('fx_blood', shot.x, shot.y, { z });
          }
        });
      } else if (shot.thing) {
        shot.thing.damage(rollDamage(d.damage, this.rand), this);
        // Heights: the hit's height over the floor where it lands (0 everywhere on a flat level).
        const lift = this.level.hasHeights ? (p.viewZ || 0) - this.level.floorZ(shot.x, shot.y) : 0;
        const z = Math.max(0.1, Math.min(0.9, EYE + lift + this.aimSlope() * shot.dist));
        if (shot.thing instanceof Enemy) {
          this.spawnEffect('fx_blood', shot.x, shot.y, { z });
          this.spatter(shot.thing, ang, 0.3 / Math.sqrt(d.pellets));
        }
      } else if (shot.wallHit) {
        const back = Math.max(0, shot.dist - 0.05);
        if (i === 0) this.sfx('impact', p.x + Math.cos(ang) * back, p.y + Math.sin(ang) * back);
        const lift = this.level.hasHeights ? (p.viewZ || 0) - this.level.floorZ(p.x + Math.cos(ang) * back, p.y + Math.sin(ang) * back) : 0;
        const z = Math.max(0.05, Math.min(0.95, EYE + lift + this.aimSlope() * shot.dist));
        this.spawnEffect('fx_puff', p.x + Math.cos(ang) * back, p.y + Math.sin(ang) * back, { z });
        const w = shot.wallHit;
        if (!w.door && !w.jamb && this.level.inside(w.cellX, w.cellY)) {
          // Shots spread sideways only, so give each hole a little height of its own.
          const v = Math.max(0.04, Math.min(0.96, 1 - z + (this.rand() - 0.5) * d.spread * shot.dist));
          this.decals.addWall('dcl_bullethole', w.cellX, w.cellY, faceOf(w.side, Math.cos(ang), Math.sin(ang)), w.u, v, { size: 0.1, dynamic: 'holes' });
        }
      }
    }
    this.noise(p.x, p.y, 14);
  }

  playerMelee(d) {
    const p = this.player;
    let best = null, bestD = d.range;
    for (const t of this.things) {
      if (!((t instanceof Enemy && t.alive) || (t instanceof Prop && t.shootable))) continue;
      const dx = t.x - p.x, dy = t.y - p.y;
      const dist = Math.hypot(dx, dy) - t.radius;
      const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.angle), Math.cos(Math.atan2(dy, dx) - p.angle)));
      if (dist < bestD && diff < 0.6) { best = t; bestD = dist; }
    }
    if (!best) return;
    this.sfx('axe_hit', best.x, best.y);
    const mult = p.power.rage > 0 ? 5 : 1;
    best.damage(rollDamage(d.damage, this.rand) * mult, this);
    if (best instanceof Enemy) {
      this.spawnEffect('fx_blood', best.x, best.y, { z: 0.5 });
      this.spatter(best, p.angle, 0.5);
    }
  }

  playerFlame(d) {
    const p = this.player;
    // A stream, not a fireball: small puffs leave the nozzle along the aim with a little spread,
    // slow as they go and swell, so the fire fans out to the weapon's reach and licks walls.
    for (let i = 0; i < 2; i++) {
      const a = p.angle + (this.rand() - 0.5) * 0.16, sp = 8.5 + this.rand() * 2;
      const r = 0.45 + i * 0.25;
      this.spawnEffect('fx_flame_stream', p.x + Math.cos(a) * r, p.y + Math.sin(a) * r, {
        z: 0.33, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, vz: 0.15, drag: 1.8, scale: [0.3, 1.25], fullbright: true, fps: 7,
      });
    }
    for (const t of this.things) {
      if (!(t instanceof Enemy && t.alive)) continue;
      const dx = t.x - p.x, dy = t.y - p.y;
      const dist = Math.hypot(dx, dy);
      const diff = Math.abs(Math.atan2(Math.sin(Math.atan2(dy, dx) - p.angle), Math.cos(Math.atan2(dy, dx) - p.angle)));
      if (dist < d.range && diff < d.arc && lineOfSight(this.level, p.x, p.y, t.x, t.y)) t.damage(rollDamage(d.damage, this.rand), this, { explosive: true });
    }
    this.noise(p.x, p.y, 8);
  }

  playerThrow(d) {
    const p = this.player;
    this.things.push(new Projectile({
      fx: 'fx_pipebomb_fly', x: p.x + Math.cos(p.angle) * 0.4, y: p.y + Math.sin(p.angle) * 0.4,
      dx: Math.cos(p.angle), dy: Math.sin(p.angle), speed: 7, friction: 6, fuse: d.fuse, owner: 'player',
      explode: { damage: d.damage, radius: d.radius }, damage: [0, 0],
    }, this.assets));
  }

  /** Wake enemies that can hear a noise at (x, y). Ambushers only wake by sight. */
  /**
   * A loud sound at x, y: wakes enemies in range (not ambushers), and zombies remember where it
   * came from and head there when they have nothing in sight, so a firefight draws the horde.
   */
  noise(x, y, radius) {
    let flow = null; // a path to the noise, made once and shared by every zombie that heard it
    for (const t of this.things) {
      if (!(t instanceof Enemy) || !t.alive || t.ambush || Math.hypot(t.x - x, t.y - y) >= radius) continue;
      if (!t.awake) t.wake(this);
      if (t.faction !== 'rot') continue;
      if (t.heard?.near && this.time < t.heard.until) continue; // on its way up to whoever shot it
      if (!flow && this.level.inside(Math.floor(x), Math.floor(y))) {
        // Automatic fire makes a noise every few frames from the same spot: reuse that cell's path.
        const cell = Math.floor(y) * this.level.w + Math.floor(x);
        if (this.noiseFlow?.cell !== cell || this.noiseFlow.level !== this.level) this.noiseFlow = { cell, level: this.level, flow: this.fillFlow(new Int16Array(this.level.w * this.level.h), cell) };
        flow = this.noiseFlow.flow;
      }
      t.heard = { x, y, until: this.time + 5, flow };
    }
  }

  // ---------------------------------------------------------------- enemy actions
  /**
   * What the player's movement adds to a gun's chance to miss: all of the attack's `sidestep` at a
   * full run across the line of fire, none standing still or running straight at it or away.
   */
  sidestep(e, atk) {
    if (!atk.sidestep) return 0;
    const p = this.player, dx = p.x - e.x, dy = p.y - e.y, across = Math.abs(p.vx * dy - p.vy * dx) / (Math.hypot(dx, dy) || 1);
    return atk.sidestep * Math.min(1, across / MOVE_SPEED);
  }

  /** One bullet's damage to the player, before armour; `ease` on the attack softens it on the settings it names. */
  gunDamage(atk) {
    return rollDamage(atk.damage, this.rand) * (atk.ease?.[this.difficulty.name] ?? 1);
  }

  /** An enemy's attack lands on what it is after: the player or another faction's enemy. */
  enemyAttack(e, atk) {
    if (e.crossShot) {
      // A shot across a shaft, at the player (runNeighbour) or a rival (crossFights) on the
      // storey above or below.
      const { thing: v, level, st } = e.crossShot;
      e.crossShot = null;
      this.sfx(atk.type === 'hitscan' ? 'raider_shot' : atk.fire ? 'throw' : 'spit', e.x, e.y);
      const dist = Math.hypot(v.x - e.x, v.y - e.y);
      if (atk.type === 'projectile') { this.throwAcross(e, atk, v, level, dist); return; }
      if (st) { this.crossHit(e, atk, v, st, dist); return; }
      const p = v;
      for (let i = 0; i < (atk.pellets || 1); i++) {
        const miss = (dist / atk.range) * 0.5 + atk.spread + this.sidestep(e, atk);
        if (!p.dead && this.crossSight(this.level, e.x, e.y, 0.6, level, p.x, p.y, (p.viewZ || 0) + EYE) && this.rand() > miss) p.damage(this.gunDamage(atk), this, e);
      }
      return;
    }
    const p = this.player;
    const v = e.victim(this);
    const hit = (amount) => (v === p ? p.damage(amount, this, e) : v.damage(amount, this, { source: e }));
    const dist = Math.hypot(v.x - e.x, v.y - e.y);
    const sound = { melee: `${e.voice}_attack`, hitscan: 'raider_shot', projectile: atk.fire ? 'throw' : 'spit', scream: 'scream' }[atk.type];
    if (sound) this.sfx(sound, e.x, e.y);
    if (e.faction === 'raider' && (atk.type === 'hitscan' || atk.type === 'projectile')) this.noise(e.x, e.y, 14);
    if (atk.type === 'melee') {
      if (dist <= atk.range + 0.3) hit(rollDamage(atk.damage, this.rand));
    } else if (atk.type === 'hitscan') {
      for (let i = 0; i < (atk.pellets || 1); i++) {
        const miss = (dist / atk.range) * 0.5 + atk.spread + (v === p ? this.sidestep(e, atk) : 0);
        if (lineOfSight(this.level, e.x, e.y, v.x, v.y) && this.rand() > miss) hit(v === p ? this.gunDamage(atk) : rollDamage(atk.damage, this.rand));
      }
    } else if (atk.type === 'projectile') {
      const len = dist || 1;
      this.things.push(new Projectile({
        fx: atk.fx, x: e.x, y: e.y, dx: (v.x - e.x) / len, dy: (v.y - e.y) / len, speed: atk.speed,
        damage: atk.damage, owner: 'enemy', hitFx: atk.hitFx, fire: atk.fire, source: e, faction: e.faction,
      }, this.assets));
    } else if (atk.type === 'summon') {
      for (let i = 0; i < (atk.count || 1); i++) {
        for (let k = 0; k < 8; k++) {
          const a = this.rand() * Math.PI * 2, r = (e.radius || 0.5) + 0.9;
          const sx = e.x + Math.cos(a) * r, sy = e.y + Math.sin(a) * r;
          if (this.level.blocks(Math.floor(sx), Math.floor(sy))) continue;
          const s = new Enemy({ type: atk.what, x: sx, y: sy }, this.assets);
          this.things.push(s);
          this.totalEnemies++;
          e.summoned.push(s);
          s.wake(this);
          s.hunting = e.hunting;
          this.spawnEffect('fx_spawn_dirt', sx, sy, { z: 0.3 });
          break;
        }
      }
    } else if (atk.type === 'scream') {
      this.spawnEffect(atk.fx, e.x, e.y, { z: 0.5 });
      this.message('A scream echoes. Everything nearby heard it.', 2);
      for (const t of this.things) if (t instanceof Enemy && !t.waitsForScene && Math.hypot(t.x - e.x, t.y - e.y) < atk.range) t.wake(this);
    }
  }

  /** Something spat or thrown at v on `level`, the storey above or below: it flies there (Projectile.fly). */
  throwAcross(e, atk, v, level, dist) {
    const z = this.level.floorZ(e.x, e.y) + 0.6, len = Math.max(0.3, dist);
    const to = (v instanceof Enemy ? level.floorZ(v.x, v.y) : v.z || 0) + 0.5 + (level === this.level.up ? 1 : -1);
    this.things.push(new Projectile({
      fx: atk.fx, x: e.x, y: e.y, dx: (v.x - e.x) / len, dy: (v.y - e.y) / len, speed: atk.speed, aimed: true, z, dz: (to - z) / len,
      damage: atk.damage, owner: 'enemy', hitFx: atk.hitFx, fire: atk.fire, source: e, faction: e.faction,
    }, this.assets));
  }

  /** Rot on this storey, hit by e from the storey above or below, goes for it by the stairs, if any. */
  climbTo(v, e) {
    const st = e && this.storeys.find((s) => (s === this.storey ? this.things : s.things).includes(e));
    if (!st || st === this.storey || !v.alive || v.faction !== 'rot') return;
    const stairs = this.stairsFor(v, this.stairsToward(this.level, st.level, e));
    if (stairs) v.heard = { ...stairs, near: 0.1, by: e, until: this.time + 12, flow: this.flowTo(stairs.x, stairs.y) };
  }

  /**
   * A shot at a rival on storey st, above or below. The rot it hits comes for the shooter by the
   * stairs, if any lead there; the noise draws the rest on both storeys.
   */
  crossHit(e, atk, v, st, dist) {
    const from = this.level, z = (l, t) => l.floorZ(t.x, t.y) + 0.6;
    this.noise(e.x, e.y, 14);
    this.withStorey(st, () => {
      this.noise(e.x, e.y, 14);
      if (!this.things.includes(v)) return; // it took the stairs while the shot was being aimed
      for (let i = 0; i < (atk.pellets || 1) && v.alive; i++) {
        const miss = (dist / atk.range) * 0.5 + atk.spread;
        if (this.crossSight(from, e.x, e.y, z(from, e), st.level, v.x, v.y, z(st.level, v)) && this.rand() > miss) v.damage(rollDamage(atk.damage, this.rand), this, { source: null });
      }
      if (v.alive) this.climbTo(v, e);
    });
  }

  // ---------------------------------------------------------------- area damage
  explode(x, y, damage, radius, { fx = 'fx_explosion', acid = false, source = null } = {}) {
    if (fx) this.spawnEffect(fx, x, y, { z: 0.6, fullbright: !acid, fps: 14 });
    if (!acid) {
      this.sfx('explosion', x, y);
      this.decals.addFloor('dcl_scorch', x, y, { size: Math.min(2.4, radius * 0.8), angle: this.rand() * Math.PI * 2, dynamic: 'scorch' });
    }
    const hurt = (t, dist) => Math.round(rollDamage(damage, this.rand) * (1 - dist / radius));
    const p = this.player;
    const pd = Math.hypot(p.x - x, p.y - y);
    if (pd < radius && lineOfSight(this.level, x, y, p.x, p.y)) p.damage(hurt(p, pd), this, source || { x, y });
    // Who gets the blame: the thrower of a bomb (the player's own have no source), a bursting enemy, or nobody.
    const blame = source instanceof Projectile ? source.source || (source.owner === 'player' ? 'player' : null)
      : source instanceof Enemy ? source : null;
    for (const t of [...this.things]) {
      if (t === source) continue;
      const d = Math.hypot(t.x - x, t.y - y);
      if (d >= radius || !lineOfSight(this.level, x, y, t.x, t.y)) continue;
      if (t instanceof Enemy && t.alive) t.damage(hurt(t, d), this, { explosive: true, source: blame });
      else if (t instanceof Prop && t.shootable) t.damage(hurt(t, d), this);
    }
    this.noise(x, y, 16);
  }

  areaHurt(x, y, { damage, radius, toxic = false }) {
    const p = this.player;
    if (Math.hypot(p.x - x, p.y - y) < radius) p.damage(damage, this, null, { toxic });
    if (!toxic) for (const t of this.things) if (t instanceof Enemy && t.alive && Math.hypot(t.x - x, t.y - y) < radius) t.damage(damage, this, { explosive: true, source: null });
  }

  // ---------------------------------------------------------------- pickups
  tryPickup(item) {
    const p = this.player;
    const d = item.def;
    let took = false;
    if (d.health && p.health < (d.max || 100)) { p.health = Math.min(d.max || 100, p.health + d.health); took = true; }
    if (d.armor && p.armor < (d.max || 100)) { p.armor = Math.min(d.max || 100, p.armor + d.armor); took = true; }
    if (d.backpack && !p.backpack) {
      p.backpack = true;
      for (const k of Object.keys(p.ammoMax)) p.ammoMax[k] *= 2;
      took = true;
    }
    if (d.ammo) {
      for (const [k, n] of Object.entries(d.ammo)) {
        if (p.ammo[k] < p.ammoMax[k]) { p.ammo[k] = Math.min(p.ammoMax[k], p.ammo[k] + Math.round(n * this.difficulty.ammo)); took = true; }
      }
    }
    if (d.weapon) {
      if (p.give(d.weapon)) { took = true; p.lastGrinAt = this.time; }
    }
    if (d.key && !p.keys.has(d.key)) { p.keys.add(d.key); took = true; }
    if (d.power) for (const [k, s] of Object.entries(d.power)) { p.power[k] = Math.max(p.power[k], s); took = true; }
    if (d.map && !p.hasMap) { p.hasMap = true; took = true; }
    if (d.tape) { this.tapes = (this.tapes || 0) + 1; took = true; }
    if (took) {
      p.flash = 1;
      this.sfx(d.weapon && !d.ammo?.bombs ? 'pickup_weapon' : d.key ? 'pickup_key'
        : d.power || d.backpack || d.map || d.tape ? 'pickup_power' : d.health || d.armor ? 'pickup_health' : 'pickup_item');
      this.message(`Picked up: ${d.msg || item.type}`, 2);
    }
    return took;
  }

  stats() {
    return { kills: this.kills, enemies: this.totalEnemies, secrets: this.secrets, totalSecrets: this.storeys.reduce((n, st) => n + st.level.secrets, 0), time: this.time };
  }
}

export { Marker, PICKUPS };
