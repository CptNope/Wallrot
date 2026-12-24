// Sound effects and music, synthesized in code so the game has audio before any
// recordings exist (the same idea as placeholder art, ADR 0010 and ADR 0014).
// Everything here is pure: it returns Float32Arrays of mono samples at RATE,
// so it runs and is tested in Node. src/audio/audio.js plays the results.

export const RATE = 22050;

// ------------------------------------------------------------------ helpers
export function rng(seed = 1) {
  let s = (seed >>> 0) || 1;
  return () => {
    s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const lerpExp = (a, b, t) => a * (b / a) ** t;
const pair = (v) => (Array.isArray(v) ? v : [v, v]);

/** Zavalishin's TPT state-variable filter: stable at any cutoff. */
class SVF {
  constructor(q = 0.7) { this.k = 1 / q; this.ic1 = 0; this.ic2 = 0; this.set(1000); }
  set(fc) {
    const g = Math.tan(Math.PI * Math.min(fc, RATE * 0.45) / RATE);
    this.a1 = 1 / (1 + g * (g + this.k));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }
  run(x) {
    const v3 = x - this.ic2;
    const v1 = this.a1 * this.ic1 + this.a2 * v3;
    const v2 = this.ic2 + this.a2 * this.ic1 + this.a3 * v3;
    this.ic1 = 2 * v1 - this.ic1;
    this.ic2 = 2 * v2 - this.ic2;
    this.lp = v2; this.bp = v1; this.hp = x - this.k * v1 - v2;
    return this;
  }
}

/** Smoothed random signal in -1..1, for wobble and grit. */
function wanderer(rate, rand) {
  let a = rand() * 2 - 1, b = rand() * 2 - 1, p = 0;
  return () => {
    p += rate / RATE;
    if (p >= 1) { p -= 1; a = b; b = rand() * 2 - 1; }
    const s = p * p * (3 - 2 * p);
    return a + (b - a) * s;
  };
}

/**
 * Render one layer into `out`, starting at sample `at`, wrapping round the end
 * if `wrap` (seamless music loops).
 *
 * Layer fields: type sine|square|saw|tri|noise, dur, f (Hz or [from, to], exponential),
 * amp, a (attack), h (hold), d (decay time), lp / hp / bp (cutoff or [from, to]), q,
 * vib [rate, depth], wob [rate, depth] (random pitch), trem [rate, depth] (random amplitude
 * grit), crush (levels), detune (cents, adds a second oscillator).
 */
export function layer(out, L, at, rand, wrap = false) {
  const n = Math.floor(L.dur * RATE);
  const [f0, f1] = pair(L.f ?? 440);
  const amp = L.amp ?? 1;
  const a = L.a ?? 0.002, h = L.h ?? 0, d = L.d ?? L.dur;
  const filt = (spec) => (spec ? { svf: new SVF(L.q ?? 0.8), c: pair(spec) } : null);
  const lp = filt(L.lp), hp = filt(L.hp), bp = filt(L.bp);
  const vib = L.vib, wob = L.wob ? wanderer(L.wob[0], rand) : null, trem = L.trem ? wanderer(L.trem[0], rand) : null;
  const det = L.detune ? 2 ** (L.detune / 1200) : 0;
  let ph = rand(), ph2 = rand();
  const len = out.length;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, u = i / n;
    let f = f0 === f1 ? f0 : lerpExp(f0, f1, u);
    if (vib) f *= 1 + Math.sin(TAU * vib[0] * t) * vib[1];
    if (wob) f *= 1 + wob() * L.wob[1];
    let s;
    if (L.type === 'noise') s = rand() * 2 - 1;
    else {
      s = osc(L.type, ph);
      ph = (ph + f / RATE) % 1;
      if (det) { s = (s + osc(L.type, ph2)) * 0.6; ph2 = (ph2 + (f * det) / RATE) % 1; }
    }
    if ((i & 15) === 0) {
      if (lp) lp.svf.set(lerpExp(lp.c[0], lp.c[1], u));
      if (hp) hp.svf.set(lerpExp(hp.c[0], hp.c[1], u));
      if (bp) bp.svf.set(lerpExp(bp.c[0], bp.c[1], u));
    }
    if (hp) s = hp.svf.run(s).hp;
    if (bp) s = bp.svf.run(s).bp;
    if (lp) s = lp.svf.run(s).lp;
    let e = t < a ? t / a : t < a + h ? 1 : Math.exp(-((t - a - h) / d) * 5);
    if (i > n - 64) e *= (n - i) / 64;
    if (trem) e *= 1 - L.trem[1] * (0.5 + 0.5 * trem());
    s *= e * amp;
    if (L.crush) s = Math.round(s * L.crush) / L.crush;
    let j = at + i;
    if (j >= len) { if (!wrap) break; j %= len; }
    out[j] += s;
  }
}

function osc(type, ph) {
  switch (type) {
    case 'square': return ph < 0.5 ? 0.7 : -0.7;
    case 'saw': return 2 * ph - 1;
    case 'tri': return 1 - 4 * Math.abs(ph - 0.5);
    default: return Math.sin(TAU * ph);
  }
}

function finish(out, { drive = 0, peak = 0.9 } = {}) {
  if (drive) for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i] * drive);
  let m = 0;
  for (let i = 0; i < out.length; i++) m = Math.max(m, Math.abs(out[i]));
  if (m > 0) { const g = peak / m; for (let i = 0; i < out.length; i++) out[i] *= g; }
  return out;
}

// ------------------------------------------------------------------ sound effects
// Each recipe is a list of layers (with an optional `at` start time and `rep`
// [count, every] to repeat), plus `drive`, `peak` and `vary` (pitch jitter per variant).

const growl = (f, dur, bp = [500, 750], extra = {}) => ({ type: 'saw', f, dur, a: 0.06, d: dur * 0.9, wob: [9, 0.08], trem: [24, 0.55], bp, q: 2.5, amp: 1, ...extra });
const breath = (dur, bp = 900, amp = 0.3) => ({ type: 'noise', dur, a: 0.05, d: dur, bp, q: 1, trem: [20, 0.6], amp });
const thud = (at = 0, amp = 0.8) => [{ at, type: 'sine', f: [120, 45], dur: 0.25, d: 0.15, amp }, { at, type: 'noise', dur: 0.12, d: 0.08, lp: 700, amp: amp * 0.7 }];
const click = (at, f = 1800, amp = 0.6) => ({ at, type: 'noise', dur: 0.03, d: 0.02, bp: f, q: 1.5, amp });
const whoosh = (dur = 0.3, from = 400, to = 2000, amp = 0.6) => ({ type: 'noise', dur, a: dur * 0.35, d: dur * 0.6, bp: [from, to], q: 1.6, amp });
const note = (at, m, dur, type = 'square', amp = 0.4, extra = {}) => ({ at, type, f: mtof(m), dur, d: dur, amp, ...extra });

export const SOUNDS = {
  // weapons
  axe_swing: { layers: [whoosh(0.3, 350, 2200, 0.7)] },
  axe_hit: { layers: [...thud(0, 1), { type: 'square', f: [110, 70], dur: 0.06, amp: 0.4, crush: 6 }, { type: 'noise', dur: 0.2, d: 0.15, bp: 2500, q: 1, amp: 0.3 }], vary: 0.1 },
  pistol: { layers: [{ type: 'noise', dur: 0.25, d: 0.12, lp: [6000, 900], amp: 1 }, { type: 'sine', f: [190, 55], dur: 0.12, d: 0.1, amp: 0.9 }, { at: 0.02, type: 'noise', dur: 0.5, d: 0.4, lp: [1600, 300], amp: 0.25 }], drive: 1.6, vary: 0.06 },
  shotgun: { layers: [{ type: 'noise', dur: 0.5, d: 0.3, lp: [7500, 600], amp: 1 }, { type: 'sine', f: [125, 38], dur: 0.25, d: 0.2, amp: 1 }, { at: 0.03, type: 'noise', dur: 1, d: 0.8, lp: [1300, 200], amp: 0.35 }], drive: 2, vary: 0.05 },
  shotgun_pump: { layers: [click(0, 1200, 0.7), { at: 0.01, type: 'square', f: 700, dur: 0.02, amp: 0.2 }, click(0.17, 900, 0.7), { at: 0.18, type: 'square', f: 500, dur: 0.02, amp: 0.25 }] },
  sawnoff: { layers: [{ type: 'noise', dur: 0.8, d: 0.45, lp: [8000, 500], amp: 1 }, { type: 'sine', f: [95, 30], dur: 0.35, d: 0.3, amp: 1 }, { at: 0.03, type: 'noise', dur: 1.3, d: 1.1, lp: [1100, 150], amp: 0.4 }], drive: 3, vary: 0.04 },
  rifle: { layers: [{ type: 'noise', dur: 0.16, d: 0.07, lp: [6500, 1300], amp: 1 }, { type: 'sine', f: [230, 80], dur: 0.06, amp: 0.8 }, { type: 'noise', dur: 0.03, hp: 3500, amp: 0.5 }, { at: 0.02, type: 'noise', dur: 0.35, d: 0.3, lp: 1200, amp: 0.2 }], drive: 1.8, vary: 0.07 },
  nailgun: { layers: [{ type: 'noise', dur: 0.07, d: 0.04, bp: 2600, q: 2, amp: 0.9 }, { type: 'square', f: [950, 420], dur: 0.035, amp: 0.35 }, click(0.03, 3500, 0.4)], vary: 0.1 },
  flamer: { layers: [{ type: 'noise', dur: 0.16, a: 0.02, h: 0.08, d: 0.06, lp: [800, 1500], q: 0.6, amp: 1 }, { type: 'noise', dur: 0.16, a: 0.01, d: 0.16, bp: 3200, trem: [45, 0.95], amp: 0.35 }], vary: 0.15 },
  pipebomb_light: { layers: [{ type: 'noise', dur: 0.06, d: 0.05, bp: 2200, amp: 0.7 }, { at: 0.04, type: 'noise', dur: 0.8, a: 0.1, h: 0.4, d: 0.3, hp: 3200, trem: [26, 0.6], amp: 0.4 }] },
  throw: { layers: [whoosh(0.25, 500, 1800, 0.6)] },
  explosion: { layers: [{ type: 'noise', dur: 1.6, d: 1.2, lp: [3500, 140], amp: 1 }, { type: 'sine', f: [75, 24], dur: 0.9, d: 0.6, amp: 1 }, { at: 0.08, type: 'noise', dur: 2, d: 1.6, lp: 420, amp: 0.5 }, { at: 0.05, type: 'noise', dur: 0.8, d: 0.6, bp: 2500, trem: [30, 0.9], amp: 0.2 }], drive: 3, vary: 0.08 },
  reload: { layers: [click(0.05, 1400), { at: 0.06, type: 'square', f: 300, dur: 0.03, amp: 0.2 }, { at: 0.45, type: 'noise', dur: 0.09, d: 0.07, bp: 900, amp: 0.5 }, click(0.55, 1600, 0.8), click(0.85, 1100, 0.7), click(0.95, 2200, 0.6)] },
  reload_shells: { layers: [{ ...click(0.1, 1300, 0.7), rep: [4, 0.3] }, { at: 0.11, type: 'square', f: 420, dur: 0.02, amp: 0.2, rep: [4, 0.3] }] },
  dryfire: { layers: [{ type: 'square', f: 1300, dur: 0.015, amp: 0.4 }, click(0, 3000, 0.4)] },
  weapon_up: { layers: [{ type: 'noise', dur: 0.12, d: 0.1, bp: 1500, amp: 0.35 }, click(0.08, 2000, 0.4)] },

  // the player
  player_pain: { layers: [{ type: 'saw', f: [175, 135], dur: 0.26, a: 0.01, d: 0.22, wob: [14, 0.04], bp: 750, q: 2, amp: 1 }, breath(0.22, 1300, 0.25)], vary: 0.1 },
  player_death: { layers: [{ type: 'saw', f: [210, 70], dur: 1.1, a: 0.02, d: 1, wob: [10, 0.05], trem: [18, 0.4], bp: [950, 380], q: 2, amp: 1 }, breath(1, 900, 0.3), ...thud(0.95, 0.8)] },
  use_fail: { layers: [{ type: 'saw', f: [160, 130], dur: 0.12, d: 0.1, bp: 600, q: 2, amp: 0.6 }, { type: 'noise', dur: 0.06, d: 0.05, lp: 500, amp: 0.5 }] },
  splash: { layers: [{ type: 'noise', dur: 0.22, a: 0.01, d: 0.18, bp: [900, 2200], q: 1.2, amp: 0.7 }, { type: 'noise', dur: 0.15, d: 0.12, lp: 600, amp: 0.4 }, { type: 'sine', f: [600, 1400], dur: 0.06, amp: 0.15 }], vary: 0.15, variants: 3 },
  heartbeat: { layers: [{ type: 'sine', f: [70, 45], dur: 0.15, d: 0.12, amp: 1 }, { at: 0.2, type: 'sine', f: [60, 40], dur: 0.15, d: 0.12, amp: 0.7 }] },

  // pickups
  pickup_item: { layers: [note(0, 79, 0.06, 'square', 0.4, { crush: 16 }), note(0.06, 86, 0.1, 'square', 0.4, { crush: 16 })] },
  pickup_health: { layers: [note(0, 72, 0.08, 'tri', 0.6), note(0.07, 79, 0.16, 'tri', 0.6)] },
  pickup_weapon: { layers: [click(0, 1000, 0.8), { at: 0.01, type: 'sine', f: [160, 90], dur: 0.08, amp: 0.5 }, click(0.13, 1500, 0.8), note(0.2, 67, 0.12, 'square', 0.3, { crush: 12 }), note(0.3, 74, 0.2, 'square', 0.3, { crush: 12 })] },
  pickup_key: { layers: [note(0, 72, 0.07), note(0.07, 76, 0.07), note(0.14, 79, 0.07), note(0.21, 84, 0.25)] },
  pickup_power: { layers: [{ type: 'square', f: [280, 1100], dur: 0.45, d: 0.4, vib: [14, 0.03], lp: 3500, amp: 0.45 }, { type: 'sine', f: [560, 2200], dur: 0.45, d: 0.4, amp: 0.3 }] },
  secret: { layers: [note(0, 69, 0.9, 'sine', 0.5), note(0.18, 72, 0.9, 'sine', 0.5), note(0.36, 75, 1.2, 'sine', 0.5), note(0.54, 81, 1.4, 'tri', 0.3)] },
  level_complete: { layers: [note(0, 55, 0.25, 'saw', 0.4, { lp: 1500 }), note(0.25, 58, 0.25, 'saw', 0.4, { lp: 1500 }), note(0.5, 62, 0.25, 'saw', 0.4, { lp: 1500 }), note(0.75, 67, 1.3, 'saw', 0.5, { lp: [2200, 600] }), note(0.75, 43, 1.3, 'square', 0.4, { lp: 600 })], drive: 1.5 },

  // impacts
  flesh_hit: { layers: [{ type: 'noise', dur: 0.08, d: 0.05, lp: 1300, amp: 0.8 }, { type: 'sine', f: [170, 90], dur: 0.05, amp: 0.6 }], vary: 0.15 },
  impact: { layers: [{ type: 'noise', dur: 0.05, d: 0.03, bp: 1700, q: 1.2, amp: 0.7 }, { type: 'noise', dur: 0.02, hp: 4000, amp: 0.3 }], vary: 0.2 },
  gib: { layers: [{ type: 'noise', dur: 0.45, d: 0.3, lp: [2600, 280], amp: 1 }, { type: 'sine', f: [210, 50], dur: 0.2, amp: 0.7 }, { at: 0.05, type: 'noise', dur: 0.35, d: 0.3, bp: 2400, trem: [35, 0.9], amp: 0.35 }], drive: 2 },
  acid: { layers: [{ type: 'noise', dur: 0.9, a: 0.02, d: 0.85, hp: 2400, trem: [30, 0.5], amp: 0.6 }, { type: 'sine', f: [300, 700], dur: 0.2, trem: [40, 0.8], amp: 0.3 }] },
  fire: { layers: [{ type: 'noise', dur: 0.6, a: 0.06, d: 0.5, lp: [400, 2200], amp: 0.9 }, { type: 'noise', dur: 0.6, bp: 3000, trem: [40, 0.95], amp: 0.25 }] },

  // enemies: zombie (shamblers, hazmat), runner, crawler, bloater, spitter, screamer, brute, dog, raider, boss
  zombie_wake: { layers: [growl([95, 80], 1), breath(0.9, 900, 0.3)], vary: 0.14, variants: 3 },
  zombie_pain: { layers: [growl([140, 110], 0.3, [700, 900]), breath(0.25, 1200, 0.25)], vary: 0.12, variants: 3 },
  zombie_die: { layers: [growl([120, 50], 1.2, [750, 300]), ...thud(0.9, 0.6)], vary: 0.1, variants: 2 },
  zombie_attack: { layers: [whoosh(0.16, 700, 2200, 0.6), growl([130, 115], 0.25, [600, 800], { amp: 0.6 })], vary: 0.1, variants: 2 },
  runner_wake: { layers: [{ type: 'saw', f: [420, 300], dur: 0.7, a: 0.02, d: 0.65, wob: [12, 0.06], trem: [40, 0.4], bp: [1600, 1100], q: 2.5, amp: 1 }, breath(0.6, 2200, 0.3)], vary: 0.12, variants: 3 },
  runner_pain: { layers: [{ type: 'saw', f: [460, 380], dur: 0.2, d: 0.18, bp: 1400, q: 2, trem: [35, 0.4], amp: 1 }], vary: 0.12, variants: 2 },
  runner_die: { layers: [{ type: 'saw', f: [430, 120], dur: 0.8, d: 0.75, bp: [1500, 500], q: 2, trem: [30, 0.5], amp: 1 }, ...thud(0.65, 0.5)], vary: 0.1 },
  runner_attack: { layers: [whoosh(0.12, 900, 2600, 0.6), { type: 'saw', f: 380, dur: 0.12, bp: 1300, q: 2, amp: 0.5 }], vary: 0.12 },
  crawler_wake: { layers: [growl([70, 62], 1.1, [380, 520]), { type: 'noise', dur: 1, bp: 600, trem: [12, 0.9], amp: 0.35 }], vary: 0.12, variants: 2 },
  crawler_pain: { layers: [growl([100, 85], 0.3, [500, 650])], vary: 0.12 },
  crawler_die: { layers: [growl([90, 40], 1, [500, 250]), ...thud(0.7, 0.4)] },
  bloater_wake: { layers: [growl([62, 55], 1.3, [300, 420], { trem: [11, 0.8] }), { type: 'noise', dur: 1.2, lp: 500, trem: [9, 0.95], amp: 0.5 }], vary: 0.1 },
  bloater_pain: { layers: [growl([85, 70], 0.4, [350, 450], { trem: [11, 0.8] }), { type: 'noise', dur: 0.4, lp: 500, trem: [9, 0.95], amp: 0.4 }] },
  bloater_die: { layers: [{ type: 'noise', dur: 0.9, d: 0.6, lp: [1800, 200], amp: 1 }, { type: 'sine', f: [320, 55], dur: 0.35, amp: 0.9 }, { at: 0.04, type: 'noise', dur: 0.7, bp: 2600, trem: [38, 0.95], amp: 0.4 }], drive: 2.5 },
  spitter_wake: { layers: [growl([150, 120], 0.7, [900, 1200], { trem: [30, 0.7] })], vary: 0.12, variants: 2 },
  spitter_pain: { layers: [growl([180, 150], 0.25, [1000, 1200])] },
  spitter_die: { layers: [growl([160, 60], 0.9, [1000, 400]), ...thud(0.7, 0.4)] },
  spit: { layers: [{ type: 'noise', dur: 0.25, d: 0.2, bp: [1100, 3200], q: 1.5, amp: 0.8 }, { type: 'sine', f: [480, 950], dur: 0.12, trem: [40, 0.8], amp: 0.5 }], vary: 0.1 },
  scream: { layers: [{ type: 'saw', f: [640, 980], dur: 1.5, a: 0.08, h: 0.6, d: 0.8, vib: [7, 0.05], wob: [9, 0.04], bp: [2100, 1500], q: 2.5, amp: 1 }, { type: 'noise', dur: 1.4, a: 0.1, d: 1.3, hp: 2200, trem: [30, 0.5], amp: 0.4 }], drive: 1.6 },
  brute_wake: { layers: [growl([68, 58], 1.3, [330, 520], { trem: [15, 0.6] }), { type: 'square', f: [136, 116], dur: 1.2, d: 1.1, lp: 500, trem: [15, 0.6], amp: 0.4 }], drive: 2 },
  brute_pain: { layers: [growl([90, 80], 0.35, [400, 500])], drive: 1.8 },
  brute_die: { layers: [growl([80, 35], 1.8, [500, 200]), ...thud(1.4, 1)], drive: 1.8 },
  brute_attack: { layers: [whoosh(0.25, 300, 1200, 0.8), ...thud(0.15, 0.6)] },
  dog_wake: { layers: [{ type: 'saw', f: [440, 300], dur: 0.12, d: 0.1, bp: 1000, q: 2, amp: 1, rep: [2, 0.2] }, { type: 'noise', dur: 0.12, d: 0.1, bp: 1800, amp: 0.3, rep: [2, 0.2] }], vary: 0.1, variants: 2 },
  dog_pain: { layers: [{ type: 'saw', f: [950, 620], dur: 0.2, d: 0.18, bp: 1500, q: 2, amp: 1 }] },
  dog_die: { layers: [{ type: 'saw', f: [760, 280], dur: 0.7, d: 0.65, vib: [9, 0.04], bp: [1400, 600], q: 2, amp: 0.9 }] },
  dog_attack: { layers: [{ type: 'noise', dur: 0.04, hp: 2200, amp: 0.8 }, { type: 'saw', f: [300, 250], dur: 0.2, trem: [30, 0.7], bp: 800, q: 2, amp: 0.7 }] },
  raider_wake: { layers: [{ type: 'saw', f: [205, 240], dur: 0.32, a: 0.02, d: 0.28, vib: [6, 0.02], bp: [850, 1350], q: 2.5, amp: 1 }, breath(0.3, 1600, 0.2)], vary: 0.1, variants: 3 },
  raider_pain: { layers: [{ type: 'saw', f: [235, 170], dur: 0.22, d: 0.2, bp: 900, q: 2, amp: 1 }], vary: 0.1, variants: 2 },
  raider_die: { layers: [{ type: 'saw', f: [225, 85], dur: 0.9, d: 0.85, wob: [8, 0.05], bp: [1000, 450], q: 2, amp: 1 }, ...thud(0.75, 0.6)] },
  raider_shot: { layers: [{ type: 'noise', dur: 0.2, d: 0.1, lp: [4500, 900], amp: 1 }, { type: 'sine', f: [200, 70], dur: 0.08, amp: 0.7 }, { at: 0.02, type: 'noise', dur: 0.5, d: 0.45, lp: 900, amp: 0.25 }], drive: 1.6, vary: 0.08, variants: 2 },
  boss_wake: { layers: [growl([52, 40], 2.2, [260, 420], { trem: [10, 0.6] }), { type: 'square', f: [104, 80], dur: 2, d: 1.9, lp: 450, trem: [10, 0.6], amp: 0.5 }, { type: 'noise', dur: 2, lp: 300, amp: 0.4 }], drive: 3 },
  boss_pain: { layers: [growl([75, 65], 0.5, [330, 420])], drive: 2.5 },
  boss_die: { layers: [growl([60, 25], 3, [400, 150], { trem: [8, 0.7] }), { at: 0.5, type: 'noise', dur: 2.8, d: 2.4, lp: [900, 120], amp: 0.8 }, ...thud(2.6, 1)], drive: 2.5 },
  boss_attack: { layers: [whoosh(0.35, 250, 1000, 0.9), ...thud(0.25, 1)], drive: 2 },

  // the world
  // footsteps on a stairwell: the player taking the stairs, or something following up them
  stairs: { layers: [0, 0.16, 0.32, 0.48, 0.64].flatMap((at, i) => [...thud(at, 0.35 - i * 0.04), click(at + 0.01, 900, 0.25)]) },
  // a lift: the doors clunk shut, then the motor hums and the car rattles through the ride
  elevator: { layers: [...thud(0, 0.5), click(0.02, 700, 0.4), { at: 0.3, type: 'saw', f: [55, 62], dur: 1.2, a: 0.25, h: 0.6, d: 0.35, lp: 260, amp: 0.55 }, { at: 0.3, type: 'noise', dur: 1.2, a: 0.25, h: 0.6, d: 0.35, bp: 380, q: 1.5, trem: [7, 0.4], amp: 0.3 }] },
  // the car arriving: a two-tone chime
  elevator_ding: { layers: [note(0, 84, 0.5, 'sine', 0.35), note(0.12, 79, 0.7, 'sine', 0.35)] },
  // hand over hand up a steel ladder: four rung clanks, a boot scuffing
  ladder: { layers: [0, 0.17, 0.34, 0.51].flatMap((at, i) => [click(at, 1300 - i * 60, 0.45), { at, type: 'sine', f: [420, 380], dur: 0.09, d: 0.08, amp: 0.25 }]).concat([{ at: 0.25, type: 'noise', dur: 0.15, d: 0.12, bp: 1200, amp: 0.15 }]) },
  // a wooden crate smashed open: a sharp crack, splintering, the lid landing
  crate_break: { layers: [{ type: 'noise', dur: 0.08, d: 0.06, bp: 1800, q: 0.8, amp: 0.8 }, { type: 'noise', at: 0.03, dur: 0.35, d: 0.3, bp: [900, 2600], q: 2, amp: 0.45 }, click(0.05, 2400, 0.4), click(0.11, 1600, 0.35), click(0.19, 2100, 0.3), ...thud(0.22, 0.5)], vary: 0.08 },
  door_open: { layers: [{ type: 'saw', f: [85, 115], dur: 0.7, d: 0.7, a: 0.05, h: 0.5, lp: 550, amp: 0.5 }, { type: 'noise', dur: 0.7, a: 0.05, h: 0.5, d: 0.2, bp: [450, 800], amp: 0.35 }, ...thud(0.62, 0.6)] },
  door_close: { layers: [{ type: 'saw', f: [115, 85], dur: 0.7, d: 0.7, a: 0.05, h: 0.5, lp: 550, amp: 0.5 }, { type: 'noise', dur: 0.7, a: 0.05, h: 0.5, d: 0.2, bp: [800, 450], amp: 0.35 }, ...thud(0.62, 0.8)] },
  door_locked: { layers: [{ type: 'square', f: 110, dur: 0.32, h: 0.25, d: 0.07, lp: 1200, trem: [60, 0.3], amp: 0.6 }] },
  switch: { layers: [click(0, 1800, 0.8), { type: 'sine', f: [320, 120], dur: 0.1, d: 0.08, amp: 0.7 }, click(0.08, 2500, 0.5)] },
  collapse: { layers: [{ type: 'noise', dur: 2.6, a: 0.05, d: 2.2, lp: [900, 140], amp: 1 }, { type: 'noise', dur: 2, a: 0.1, d: 1.8, bp: 2600, trem: [22, 0.95], amp: 0.35 }, { type: 'sine', f: [55, 35], dur: 1.6, d: 1.4, amp: 0.8 }], drive: 2 },
  alarm: { layers: [{ type: 'saw', f: 720, dur: 4.8, a: 0.05, h: 4.6, d: 0.1, vib: [0.62, 0.28], bp: 1300, q: 1.2, amp: 0.8 }] },
  radio: { layers: [{ type: 'noise', dur: 1.3, a: 0.02, h: 1.1, d: 0.15, bp: 2000, q: 0.7, trem: [16, 0.8], amp: 0.6 }, note(0.1, 88, 0.08, 'square', 0.25), note(0.25, 88, 0.08, 'square', 0.25), note(1, 83, 0.2, 'square', 0.2)] },
  static: { layers: [{ type: 'noise', dur: 1, a: 0.02, h: 0.8, d: 0.15, bp: 2500, q: 0.6, trem: [20, 0.7], amp: 0.6 }] },
  rumble: { layers: [{ type: 'noise', dur: 3, a: 0.5, h: 1, d: 1.5, lp: 180, amp: 1 }, { type: 'sine', f: [40, 32], dur: 3, a: 0.5, d: 2.5, amp: 0.6 }], drive: 1.5 },
  scream_distant: { layers: [{ type: 'saw', f: [620, 900], dur: 1.6, a: 0.2, h: 0.5, d: 0.9, vib: [7, 0.05], bp: [1600, 1200], q: 2, lp: 1400, amp: 0.6 }] },
  metal_bang: { layers: [{ type: 'sine', f: 220, dur: 1.2, d: 1, amp: 0.5 }, { type: 'sine', f: 557, dur: 1, d: 0.8, amp: 0.4 }, { type: 'sine', f: 1131, dur: 0.6, d: 0.5, amp: 0.3 }, { type: 'noise', dur: 0.05, d: 0.04, lp: 3000, amp: 0.8 }] },
  glass: { layers: [{ type: 'noise', dur: 0.4, d: 0.3, hp: 3200, amp: 0.8 }, { ...note(0.03, 100, 0.25, 'sine', 0.3), rep: [4, 0.07] }], vary: 0.1 },

  // menus
  ui_move: { layers: [note(0, 81, 0.03, 'square', 0.3, { crush: 8 })] },
  ui_select: { layers: [note(0, 76, 0.05, 'square', 0.35, { crush: 8 }), note(0.05, 88, 0.08, 'square', 0.35, { crush: 8 })] },
  ui_back: { layers: [note(0, 76, 0.05, 'square', 0.35, { crush: 8 }), note(0.05, 69, 0.08, 'square', 0.35, { crush: 8 })] },
};

// Names level scripts can use with the `sound` action, mapped to effects.
export const SOUND_ALIASES = { growl: 'zombie_wake', siren: 'alarm', roar: 'boss_wake', bark: 'dog_wake', explosion_distant: 'rumble' };

/** Render one variant of a sound effect. */
export function renderSound(id, variant = 0) {
  const def = SOUNDS[SOUND_ALIASES[id] || id];
  if (!def) return null;
  const rand = rng(hash(id) + variant * 7919);
  const pitch = def.vary ? 1 + (rand() * 2 - 1) * def.vary : 1;
  let end = 0;
  for (const L of def.layers) {
    const reps = L.rep ? L.rep[0] : 1;
    end = Math.max(end, (L.at || 0) + (reps - 1) * (L.rep?.[1] || 0) + L.dur);
  }
  const out = new Float32Array(Math.ceil((end + 0.02) * RATE));
  for (const L of def.layers) {
    const reps = L.rep ? L.rep[0] : 1;
    const scaled = L.f == null ? L : { ...L, f: Array.isArray(L.f) ? L.f.map((f) => f * pitch) : L.f * pitch };
    for (let r = 0; r < reps; r++) layer(out, scaled, Math.floor(((L.at || 0) + r * (L.rep?.[1] || 0)) * RATE), rand);
  }
  return finish(out, def);
}

export function soundVariants(id) {
  return SOUNDS[SOUND_ALIASES[id] || id]?.variants || 1;
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ------------------------------------------------------------------ music
const SCALES = {
  aeolian: [0, 2, 3, 5, 7, 8, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11],
};
const DRUMS = {
  rock: { kick: 'x.....x.x.......', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' },
  sparse: { kick: 'x.........x.....', snare: '............x...', hat: '....x.......x...' },
  industrial: { kick: 'x...x...x...x...', snare: '....x..x....x...', hat: 'xxxxxxxxxxxxxxxx', clang: '..............x.' },
  tribal: { kick: 'x..x..x...x..x..', tom: 'x.....x...x.....', hat: '..x.......x.....' },
  military: { kick: 'x.......x.......', snare: 'X.xx.xX.x.xxX.xx' },
  heartbeat: { kick: 'x..x............', tom: '........x.......' },
};
const RIFFS = {
  chug: 'x.x.x..X.x.x..X.',
  gallop: 'X.xxX.xxX.xxX.xx',
  slow: 'X.......X...X...',
};

/** Per-zone music. Every zone gets an ambient layer and a combat layer that fades in when enemies are near. */
export const MUSIC = {
  title: { bpm: 70, root: 45, scale: 'phrygian', prog: [0, 1, 0, 6], pad: 'saw', cutoff: 700, drums: 'heartbeat', riff: 'slow', texture: 'wind', pings: 0.12 },
  Z1: { bpm: 96, root: 40, scale: 'aeolian', prog: [0, 5, 3, 4], pad: 'saw', cutoff: 900, drums: 'rock', riff: 'chug', texture: 'wind', pings: 0.08 },
  Z2: { bpm: 104, root: 38, scale: 'dorian', prog: [0, 3, 6, 4], pad: 'saw', cutoff: 1100, drums: 'rock', riff: 'gallop', texture: 'wind', pings: 0.06 },
  Z3: { bpm: 84, root: 42, scale: 'locrian', prog: [0, 4, 0, 1], pad: 'tri', cutoff: 1500, drums: 'sparse', riff: 'slow', texture: 'hum', pings: 0.22 },
  Z4: { bpm: 78, root: 36, scale: 'phrygian', prog: [0, 1, 0, 6], pad: 'saw', cutoff: 500, drums: 'tribal', riff: 'slow', texture: 'drip', pings: 0.1 },
  Z5: { bpm: 112, root: 43, scale: 'aeolian', prog: [0, 0, 5, 6], pad: 'square', cutoff: 700, drums: 'industrial', riff: 'chug', texture: 'steam', pings: 0.05 },
  Z6: { bpm: 120, root: 40, scale: 'harmonic', prog: [0, 5, 4, 0], pad: 'saw', cutoff: 1000, drums: 'military', riff: 'gallop', texture: 'wind', pings: 0.05 },
  Z7: { bpm: 66, root: 35, scale: 'locrian', prog: [0, 1, 4, 0], pad: 'saw', cutoff: 600, drums: 'heartbeat', riff: 'slow', texture: 'organic', pings: 0.15 },
};

/**
 * Render a zone's music as two seamless loops of equal length:
 * `ambient` (pad, drone, pings, texture) and `combat` (drums, bass, guitar riff).
 */
export function renderMusic(zone, { bars = 8 } = {}) {
  const m = MUSIC[zone] || MUSIC.Z1;
  const scale = SCALES[m.scale];
  const step = 60 / m.bpm / 4;
  const stepsPerChord = (bars * 16) / m.prog.length;
  const len = Math.round(bars * 16 * step * RATE);
  const ambient = new Float32Array(len), combat = new Float32Array(len);
  const rand = rng(hash(zone));
  const deg = (d, oct = 0) => m.root + scale[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + oct);
  const at = (s) => Math.round(s * step * RATE);

  m.prog.forEach((d, c) => {
    const s0 = c * stepsPerChord;
    const dur = stepsPerChord * step;
    // Pad: the chord, two detuned oscillators per note, slow fade in and out.
    for (const k of [0, 2, 4]) {
      layer(ambient, { type: m.pad, f: mtof(deg(d + k, 1)), dur: dur + 1, a: dur * 0.35, h: dur * 0.4, d: 1.4, detune: 9, lp: [m.cutoff, m.cutoff * 0.6], q: 0.9, amp: 0.16 }, at(s0), rand, true);
    }
    layer(ambient, { type: 'sine', f: mtof(deg(d, -1)), dur: dur + 0.8, a: 0.8, h: dur - 0.8, d: 1, amp: 0.35 }, at(s0), rand, true);
    // Combat: bass on the riff's beats, power-chord guitar, from the chord root.
    const riff = RIFFS[m.riff];
    for (let s = 0; s < stepsPerChord; s++) {
      const ch = riff[s % 16];
      if (ch === '.') continue;
      const long = ch === 'X';
      const r = deg(d, 0);
      const gd = long ? step * 3 : step * 0.9;
      layer(combat, { type: 'saw', f: mtof(r - 12), dur: gd + 0.1, d: gd, lp: 420, amp: 0.5 }, at(s0 + s), rand, true);
      const g = new Float32Array(Math.ceil((gd + 0.15) * RATE));
      layer(g, { type: 'saw', f: mtof(r), dur: gd + 0.1, d: gd, amp: 0.5, detune: 6 }, 0, rand);
      layer(g, { type: 'saw', f: mtof(r + 7), dur: gd + 0.1, d: gd, amp: 0.4 }, 0, rand);
      const lp = new SVF(0.9); lp.set(long ? 2200 : 1400);
      const o = at(s0 + s);
      for (let i = 0; i < g.length; i++) combat[(o + i) % len] += lp.run(Math.tanh(g[i] * 6)).lp * 0.16;
    }
  });

  // Drums, every bar.
  const kit = DRUMS[m.drums];
  for (let b = 0; b < bars; b++) {
    for (let s = 0; s < 16; s++) {
      const o = at(b * 16 + s);
      const hit = (p) => p && p[s] !== '.' ? (p[s] === 'X' ? 1 : 0.7) : 0;
      let v;
      if ((v = hit(kit.kick))) layer(combat, { type: 'sine', f: [120, 42], dur: 0.3, d: 0.22, amp: 0.9 * v }, o, rand, true);
      if ((v = hit(kit.snare))) { layer(combat, { type: 'noise', dur: 0.2, d: 0.14, bp: 1900, q: 0.8, amp: 0.55 * v }, o, rand, true); layer(combat, { type: 'tri', f: [200, 150], dur: 0.08, amp: 0.3 * v }, o, rand, true); }
      if ((v = hit(kit.hat))) layer(combat, { type: 'noise', dur: 0.04, d: 0.03, hp: 6500, amp: 0.18 * v }, o, rand, true);
      if ((v = hit(kit.tom))) layer(combat, { type: 'sine', f: [140, 85], dur: 0.35, d: 0.3, amp: 0.6 * v }, o, rand, true);
      if ((v = hit(kit.clang))) layer(combat, { type: 'sine', f: 557, dur: 0.5, d: 0.4, amp: 0.15 }, o, rand, true);
    }
  }
  // Heartbeat zones keep their pulse in the ambient layer too, quietly.
  if (m.drums === 'heartbeat') for (let b = 0; b < bars; b++) layer(ambient, { type: 'sine', f: [70, 45], dur: 0.2, d: 0.15, amp: 0.25 }, at(b * 16), rand, true);

  // Pings: sparse plucked notes with echoes.
  for (let s = 0; s < bars * 16; s++) {
    if (rand() > m.pings) continue;
    const d = m.prog[Math.floor(s / stepsPerChord)] + [0, 2, 4, 7][Math.floor(rand() * 4)];
    const f = mtof(deg(d, 2));
    for (let e = 0; e < 3; e++) layer(ambient, { type: 'tri', f, dur: 1.2, d: 1, amp: 0.12 * 0.5 ** e, lp: 2400 }, at(s + e * 3), rand, true);
  }

  // Texture.
  const T = { type: 'noise', dur: len / RATE, a: 0.01, d: 1e9, amp: 0.08 };
  if (m.texture === 'wind') layer(ambient, { ...T, lp: 380, trem: [0.4, 0.8], amp: 0.22 }, 0, rand, true);
  if (m.texture === 'hum') layer(ambient, { type: 'square', f: 60, dur: len / RATE, d: 1e9, lp: 300, trem: [0.7, 0.5], amp: 0.06 }, 0, rand, true);
  if (m.texture === 'steam') layer(ambient, { ...T, hp: 3000, trem: [0.5, 0.95], amp: 0.12 }, 0, rand, true);
  if (m.texture === 'organic') layer(ambient, { ...T, lp: 500, trem: [3, 0.9], amp: 0.2 }, 0, rand, true);
  if (m.texture === 'drip') for (let i = 0; i < bars * 3; i++) layer(ambient, { type: 'sine', f: [1800 + rand() * 1200, 900], dur: 0.08, d: 0.06, amp: 0.15 }, Math.floor(rand() * len), rand, true);

  return { ambient: finish(ambient, { peak: 0.55 }), combat: finish(combat, { peak: 0.6 }), seconds: len / RATE, zone };
}
