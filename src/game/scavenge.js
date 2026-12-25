// Scavenge runs ([ADR 0019](../../docs/adr/0019-scavenge-runs.md)): generated floors, one after
// another, in a zone you've reached in the campaign. Each floor's exit asks: extract now and
// bank the run's score, or go deeper with your gear for more. Dying loses the run's score.

import { store } from '../engine/storage.js';
import { generateFloor } from '../procgen/generate.js';
import { KITS, ZONES } from '../procgen/kits.js';
import { newSeed } from '../procgen/rng.js';
import { difficultyKey, difficultyOf } from './difficulty.js';

/** Points: clearing a floor and each kill are worth more the deeper the floor; secrets don't scale. */
export const SCORE = { floor: 500, kill: 25, secret: 250 };

export class ScavengeRun {
  constructor({ zone, seed = newSeed(), difficulty = 'normal' }) {
    if (!KITS[zone]) throw new Error(`No Scavenge zone ${zone}`);
    this.zone = zone;
    this.seed = seed;
    this.difficulty = difficultyKey(difficulty); // fixed for the whole run, since it scales the score
    this.depth = 1; // the floor being played
    this.score = 0; // from floors already cleared; banked only by extracting
    this.kills = 0;
    this.kit = null; // the gear carried into the current floor (null on floor 1: the start kit)
  }

  /** The run as plain data, for a save, and back. */
  toJSON() {
    const { zone, seed, difficulty, depth, score, kills, kit } = this;
    return { zone, seed, difficulty, depth, score, kills, kit };
  }

  static from(data) {
    return Object.assign(new ScavengeRun(data), structuredClone(data), { difficulty: difficultyKey(data.difficulty) });
  }

  get zoneName() { return KITS[this.zone].name; }

  /** The current floor's level file. */
  floor(context) {
    return generateFloor({ seed: this.seed, zone: this.zone, depth: this.depth, context });
  }

  /** What a cleared floor is worth, from World.stats(). */
  floorScore(stats) {
    const m = difficultyOf(this.difficulty).score, pts = (n) => Math.round(n * m);
    const clear = pts(SCORE.floor * this.depth), kills = pts(SCORE.kill * stats.kills * this.depth), secrets = pts(SCORE.secret * stats.secrets);
    return { clear, kills, secrets, total: clear + kills + secrets };
  }

  /** Points from the floor in progress so far (kills and secrets), for the HUD. */
  liveScore(stats) {
    const s = this.floorScore(stats);
    return this.score + s.kills + s.secrets;
  }

  /** The current floor is cleared: add its score and get ready for the next one. */
  clearFloor(stats, kit) {
    const s = this.floorScore(stats);
    this.score += s.total;
    this.kills += stats.kills;
    this.kit = kit;
    this.depth++;
    return s;
  }

  /** The record kept for an extracted run. */
  record() {
    return { score: this.score, zone: this.zone, floors: this.depth - 1, kills: this.kills, seed: this.seed, difficulty: this.difficulty, at: Date.now() };
  }
}

// ---------------------------------------------------------------- best runs
const BEST = 'wallrot.scavenge.best';

export const scavengeRecords = {
  /** Extracted runs, best first (at most 10). */
  list() {
    return store.json(BEST, []).filter((r) => r && typeof r.score === 'number');
  },
  /** Keep an extracted run. Returns its place in the list (1 = best), or 0 if it didn't make it. */
  add(record) {
    const all = [...this.list(), record].sort((a, b) => b.score - a.score || a.at - b.at).slice(0, 10);
    store.set(BEST, JSON.stringify(all));
    return all.indexOf(record) + 1;
  },
};

// ---------------------------------------------------------------- unlocked zones
const REACHED = 'wallrot.reached';
const zoneOfLevel = (id) => { const m = /^z(\d)/i.exec(id || ''); return m ? `Z${m[1]}` : null; };

export const unlocks = {
  /** How far into the campaign this browser has got: the index of the furthest level started. */
  reached() {
    return Number(store.get(REACHED) ?? -1);
  },
  reach(index) {
    if (index > this.reached()) store.set(REACHED, String(index));
  },
  /** Zones open to Scavenge: those of every campaign level reached. `all` opens them all (?unlock=all). */
  zones(levels, all = false) {
    if (all) return new Set(ZONES);
    const out = new Set();
    levels.slice(0, this.reached() + 1).forEach((l) => { const z = zoneOfLevel(l.id); if (z && KITS[z]) out.add(z); });
    return out;
  },
  /** The campaign level that opens a zone (for "reach … in the campaign"). */
  levelFor(zone, levels) {
    return levels.find((l) => zoneOfLevel(l.id) === zone) || null;
  },
};
