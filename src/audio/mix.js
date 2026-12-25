// The mix: how loud each effect should be, and tidying recordings so they fit it. Recordings
// arrive at any level, with a pause before the sound and a fade at the end; these functions
// measure and fix that when a file is loaded, so a new recording needs no editing.
// Everything here works on plain Float32Arrays (tests/mix.test.mjs).

/**
 * How loud each effect should be, recorded or synthesized: the level of its loudest fifth of a second, in dB
 * below full scale. Guns sit on top (less for the fast ones, whose shots pile up), then threats,
 * then the world, then the player's own clicks and rustles.
 */
export const LEVELS = {
  explosion: -9, sawnoff: -10, shotgun: -11, pistol: -14, rifle: -16, nailgun: -17, flamer: -17, raider_shot: -13,
  axe_hit: -15, axe_swing: -19, throw: -20,
  reload: -20, reload_shells: -20, shotgun_pump: -18, dryfire: -21, weapon_up: -23,
  boss_wake: -11, boss_attack: -12, boss_die: -11, boss_pain: -14, scream: -12,
  player_death: -12, player_pain: -14, heartbeat: -15,
  gib: -14, flesh_hit: -18, impact: -21, spit: -16, acid: -18, fire: -15, collapse: -12, glass: -15, splash: -20,
  door_open: -18, door_close: -17, door_locked: -18, switch: -17, metal_bang: -15,
  alarm: -18, radio: -18, static: -20, rumble: -14, scream_distant: -17,
  crate_break: -15, stairs: -20, ladder: -20, elevator: -17, elevator_ding: -18, use_fail: -22, pipebomb_light: -20,
  pickup_item: -19, pickup_health: -19, pickup_weapon: -16, pickup_key: -15, pickup_power: -16, secret: -14, level_complete: -13,
  ui_move: -24, ui_select: -20, ui_back: -20,
};
/** Enemy voices, by the end of their name: an attack or a wake-up is a warning, so it's louder. */
const VOICES = { wake: -14, attack: -14, die: -15, pain: -17 };

export function targetLevel(id) {
  return LEVELS[id] ?? VOICES[id.match(/_(wake|attack|die|pain)$/)?.[1]] ?? -16;
}

const db = (x) => 10 * Math.log10(x + 1e-12);
const mono = (channels, i) => { let s = 0; for (const c of channels) s += c[i]; return s / channels.length; };

/** The level of the loudest `seconds` of a sound, in dB (a shorter sound counts as if silence followed). */
export function loudest(channels, rate, seconds = 0.2) {
  const n = channels[0].length, w = Math.max(1, Math.round(seconds * rate));
  let sum = 0, best = 0;
  for (let i = 0; i < n; i++) {
    sum += mono(channels, i) ** 2;
    if (i >= w) sum -= mono(channels, i - w) ** 2;
    if (sum > best) best = sum;
  }
  return db(best / w);
}

/** The level of a whole piece of music, in dB, leaving out its near-silent stretches. */
export function average(channels, rate) {
  const n = channels[0].length, w = Math.round(0.4 * rate), blocks = [];
  for (let s = 0; s + w <= n; s += w) { let e = 0; for (let i = s; i < s + w; i += 4) e += mono(channels, i) ** 2; blocks.push((e * 4) / w); }
  const loud = blocks.filter((e) => db(e) > -45);
  return loud.length ? db(loud.reduce((a, b) => a + b, 0) / loud.length) : -100;
}

/** The gain that brings a level to a target; a quiet recording is raised by at most `most` dB. */
export const gainTo = (level, target, most = 12) => 10 ** (Math.max(-24, Math.min(most, target - level)) / 20);

/** Seconds of near-silence before a sound really starts (a tenth of its peak), less a breath. */
export function leadIn(channels, rate) {
  const n = channels[0].length;
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(mono(channels, i)));
  for (let i = 0; i < n; i++) if (Math.abs(mono(channels, i)) > peak * 0.1) return Math.max(0, i / rate - 0.008);
  return 0;
}

/**
 * Make a piece of music loop without a gap or a click, in place: silence and fades at either end
 * are left out, and its last `fade` seconds are mixed into its first ones. Returns { from, to },
 * the seconds to loop between; it can start playing at `begin`.
 */
export function joinLoop(channels, rate, fade = 2.5) {
  const n = channels[0].length, w = Math.round(0.1 * rate), floor = average(channels, rate) - 14;
  const at = (s) => { let e = 0; for (let i = s; i < s + w; i++) e += mono(channels, i) ** 2; return db(e / w); };
  // Only within the first and last few seconds: a quiet passage in the middle is the music.
  const reach = Math.min(8 * rate, Math.floor(n / 6));
  let a = 0, b = n;
  while (a < reach && at(a) < floor) a += w;
  while (n - b < reach && at(b - w) < floor) b -= w;
  if (a >= reach) a = 0;
  if (n - b >= reach) b = n;
  const f = Math.min(Math.round(fade * rate), Math.floor((b - a) / 4));
  for (const c of channels) {
    for (let i = 0; i < f; i++) {
      const t = ((i + 0.5) / f) * (Math.PI / 2);
      c[b - f + i] = c[b - f + i] * Math.cos(t) + c[a + i] * Math.sin(t);
    }
  }
  return { begin: a / rate, from: (a + f) / rate, to: b / rate };
}
