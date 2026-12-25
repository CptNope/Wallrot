// Aim help for a touchscreen or a pad (Settings → Aim help). A thumb can't stop on a target the
// way a mouse can, so the view slows down as the crosshair crosses an enemy, and while you shoot
// it drifts the last few degrees onto one. It never turns to somebody you aren't nearly aiming at,
// and it never fires or picks a target for you.

import { lineOfSight } from '../engine/raycast.js';

const REACH = 14; // cells
const CONE = 0.12; // radians either side of an enemy's edge where help starts (about 7 degrees)
const SLOW = 0.5; // how much of your turning is left with the crosshair right on one
const DRIFT = 0.7; // radians a second, at most, while shooting

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** The enemy nearest the crosshair: { off (turn to its middle), half (its half width), miss (turn to its edge, 0 when on it) }, or null. */
export function aimedAt(world) {
  const p = world.player;
  let best = null;
  for (const t of world.things) {
    if (!t.def || !t.alive || t.shielded) continue;
    const dx = t.x - p.x, dy = t.y - p.y, dist = Math.hypot(dx, dy);
    if (dist > REACH || dist < 0.3) continue;
    const off = wrap(Math.atan2(dy, dx) - p.angle), half = Math.atan2(t.radius, dist), miss = Math.max(0, Math.abs(off) - half);
    if (miss > CONE || (best && miss >= best.miss)) continue;
    if (!lineOfSight(world.level, p.x, p.y, t.x, t.y)) continue;
    best = { off, half, miss };
  }
  return best;
}

/** Adjust one tick's input (Input.snapshot) for whoever the crosshair is near. */
export function helpAim(world, input, dt) {
  const p = world.player;
  if (p.dead || world.state !== 'playing' || p.def.type === 'melee') return input;
  const a = aimedAt(world);
  if (!a) return input;
  const near = 1 - a.miss / CONE, keep = 1 - (1 - SLOW) * near;
  input.mouseX *= keep;
  input.turn *= keep;
  // Only from outside the middle of the target, so holding fire doesn't lock the view to it.
  if (input.fire && Math.abs(a.off) > a.half * 0.4) input.mouseX += (Math.sign(a.off) * Math.min(Math.abs(a.off), DRIFT * near * dt)) / LOOK;
  return input;
}

/** Radians per pixel of mouseX (Player.update). */
export const LOOK = 0.0025;
