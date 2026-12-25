// Things that live in the world: enemies, pickups, props, effects, projectiles
// and invisible editor markers. Each one knows how to update itself and which
// texture to show.

import { ENEMIES, PICKUPS, PROPS, hostile, rollDamage, voiceOf } from './defs.js';
import { lineOfSight } from '../engine/raycast.js';

/** Plays one animation state of an asset. */
export class Anim {
  constructor(id, state, fps = 8, loop = true) {
    this.set(id, state, fps, loop);
  }

  set(id, state, fps = 8, loop = true) {
    this.id = id;
    this.state = state;
    this.fps = fps;
    this.loop = loop;
    this.t = 0;
    return this;
  }

  frameIndex(assets) {
    const n = assets.frameCount(this.id, this.state);
    const f = Math.floor(this.t * this.fps);
    return this.loop ? f % n : Math.min(n - 1, f);
  }

  done(assets) {
    return !this.loop && this.t * this.fps >= assets.frameCount(this.id, this.state);
  }

  tex(assets) {
    return assets.frame(this.id, this.state, this.frameIndex(assets));
  }
}

/** Pickup art fills its whole canvas, so it's drawn at 3/4 size to sit at a believable scale. */
export const PICKUP_SCALE = 0.75;

export class Thing {
  constructor(spec) {
    this.id = spec.id || null;
    this.type = spec.type;
    this.x = spec.x;
    this.y = spec.y;
    this.flags = spec.flags || [];
    this.radius = 0.25;
    this.blocks = false;
    this.removed = false;
    this.visible = true;
  }

  update() {}

  sprite() {
    return null;
  }
}

// ------------------------------------------------------------------ enemies
/** How far, in cells, an enemy notices another faction's enemy it can see. */
const SIGHT = 12;
/** How long, in seconds, an enemy keeps after whoever last hurt it. */
const GRUDGE = { player: 4, enemy: 6 };

/** Whether a body of half-width r fits along the straight line from a to b: both its edges clear. */
function bodyClear(level, a, b, r) {
  const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ox = (-(b.y - a.y) / d) * r, oy = ((b.x - a.x) / d) * r;
  return lineOfSight(level, a.x + ox, a.y + oy, b.x + ox, b.y + oy) && lineOfSight(level, a.x - ox, a.y - oy, b.x - ox, b.y - oy);
}

export class Enemy extends Thing {
  constructor(spec, assets) {
    super(spec);
    this.def = ENEMIES[spec.type] || ENEMIES.enm_shambler;
    this.voice = voiceOf(spec.type);
    // Level hooks: trigger ids fired when this enemy dies, or first drops below half health.
    this.onDeath = spec.onDeath || null;
    this.onHalf = spec.onHalf || null;
    this.speedMul = 1;
    this.cooldownMul = 1;
    this.hp = this.def.hp;
    this.faction = this.def.faction || 'rot';
    this.target = null; // null = the player; otherwise another faction's enemy
    this.grudge = null; // { thing, until }: whoever last hurt it, followed for a while
    this.heard = null; // { x, y, until }: where the last noise came from
    this.radius = this.def.radius;
    this.blocks = true;
    this.mode = 'idle';
    this.awake = false;
    this.ambush = this.flags.includes('ambush');
    this.shielded = this.flags.includes('shielded'); // takes no damage until the `shield` action lifts it
    this.summonT = (this.def.summon?.every || 0) / 2;
    this.summoned = [];
    this.cooldown = 0.5 + Math.random();
    this.attackDone = false;
    this.lookTimer = Math.random() * 0.3;
    this.targetTimer = this.lookTimer * 1.6; // staggered like lookTimer, without another random draw
    this.angle = ((spec.angle || 0) * Math.PI) / 180;
    this.anim = new Anim(this.type, this.idleState(assets), 4, true);
    this.assets = assets;
  }

  idleState(assets) {
    const states = assets.states(this.type);
    if (!this.shielded && this.def.coreState && states.includes(this.def.coreState)) return this.def.coreState;
    return states.includes(this.def.idle || 'idle') ? this.def.idle || 'idle' : states[0];
  }

  /** What it plays while hunting: its walk, or its idle (core, once exposed) if it never moves. */
  moveState() {
    return this.def.still ? this.idleState(this.assets) : this.def.walk || 'walk';
  }

  /** Lift or restore the shield (the `shield` trigger action). */
  setShield(on, world) {
    this.shielded = on;
    if (this.alive && this.mode !== 'attack') this.play(this.moveState(), 8, true);
    if (!on) world.sfx(`${this.voice}_pain`, this.x, this.y);
  }

  /** A boss lying in wait: alarms and screams don't wake it, only its own trigger, seeing the player or being hurt. */
  get waitsForScene() {
    return Boolean(this.def.boss && this.ambush && !this.awake);
  }

  get alive() {
    return this.mode !== 'dead';
  }

  play(state, fps, loop) {
    const states = this.assets.states(this.type);
    if (!states.includes(state)) state = states[0];
    if (this.anim.state !== state || this.anim.id !== this.type || !loop) this.anim.set(this.type, state, fps, loop);
  }

  wake(world) {
    if (this.awake || !this.alive) return;
    this.awake = true;
    this.mode = 'chase';
    const ws = this.def.wakeState;
    if (ws && this.assets.states(this.type).includes(ws)) { this.mode = 'rise'; this.play(ws, 10, false); }
    else this.play(this.moveState(), 8 * Math.max(0.6, this.def.speed / 1.2), true);
    world.events.push({ type: 'wake', thing: this });
    world.sfx(`${this.voice}_wake`, this.x, this.y);
  }

  /** What it is after right now: its target if that is still alive, else the player. */
  victim(world) {
    const t = this.target;
    return t && t !== world.player && t.alive && !t.removed ? t : world.player;
  }

  /** The nearest other-faction enemy it can see within SIGHT, or null. */
  seenRival(world, maxDist = SIGHT) {
    let best = null, bestD = maxDist;
    for (const t of world.things) {
      if (!(t instanceof Enemy) || t === this || !t.alive || !hostile(this.faction, t.faction)) continue;
      const d = Math.hypot(t.x - this.x, t.y - this.y);
      if (d < bestD && lineOfSight(world.level, this.x, this.y, t.x, t.y)) { best = t; bestD = d; }
    }
    return best;
  }

  /**
   * Choose what to go after: whoever hurt it last (for a few seconds), else the nearest
   * thing it can see that its faction fights. The player wins close calls and is the
   * default when nothing else is in sight.
   */
  pickTarget(world) {
    const { player, level } = world;
    const g = this.grudge;
    if (g && world.time < g.until && (g.thing === player ? !player.dead : g.thing.alive && !g.thing.removed)) { this.target = g.thing; return; }
    this.grudge = null;
    const pd = Math.hypot(player.x - this.x, player.y - this.y);
    const playerSeen = !player.dead && lineOfSight(level, this.x, this.y, player.x, player.y);
    const rival = this.seenRival(world, playerSeen ? Math.min(SIGHT, pd * 0.8) : SIGHT);
    this.target = rival || player;
  }

  update(dt, world) {
    const { player, level, assets } = world;
    this.anim.t += dt;
    if (this.mode === 'dead') {
      if (this.anim.done(assets) && this.onDeathDone) { this.onDeathDone(); this.onDeathDone = null; }
      return;
    }
    this.cooldown -= dt;
    const dx = player.x - this.x, dy = player.y - this.y;
    const dist = Math.hypot(dx, dy);

    if (!this.awake) {
      this.lookTimer -= dt;
      if (this.lookTimer <= 0) {
        this.lookTimer = 0.25;
        if (dist < 20 && !player.dead && lineOfSight(level, this.x, this.y, player.x, player.y)) this.wake(world);
        else if (!this.ambush && this.seenRival(world)) this.wake(world);
      }
      return;
    }

    if (this.mode === 'rise') {
      if (this.anim.done(assets)) { this.mode = 'chase'; this.play(this.moveState(), 8, true); }
      return;
    }

    if (this.mode === 'pain') {
      if (this.anim.t > 0.18) { this.mode = 'chase'; this.play(this.moveState(), 8, true); }
      return;
    }

    if (this.mode === 'attack') {
      const atk = this.current;
      const n = assets.frameCount(this.type, atk.state);
      const hitFrame = Math.floor(n / 2);
      if (!this.attackDone && this.anim.frameIndex(assets) >= hitFrame) {
        this.attackDone = true;
        world.enemyAttack(this, atk);
      }
      if (this.anim.done(assets)) {
        this.mode = 'chase';
        this.play(this.moveState(), 8, true);
      }
      return;
    }

    // chase
    this.targetTimer -= dt;
    if (this.targetTimer <= 0) { this.targetTimer = 0.5; this.pickTarget(world); }
    // Summoners grow new enemies from their body every few seconds, up to a limit alive at once
    // (also for a player on a joined storey).
    const sm = this.def.summon;
    if (sm && (!player.dead || this.hunting)) {
      this.summonT -= dt;
      this.summoned = this.summoned.filter((t) => t.alive);
      if (this.summonT <= 0 && this.summoned.length < sm.max) {
        this.summonT = sm.every;
        this.mode = 'attack';
        this.current = { type: 'summon', ...sm };
        this.attackDone = false;
        this.play(sm.state, 8, false);
        return;
      }
    }
    const foe = this.victim(world);
    if (foe === player && player.dead) {
      // Hunting the player on another storey (ADR 0024): make for the stairs up or down to them.
      // Or following a noise, or a shot from there, that it heard.
      const h = this.heard, lure = (this.hunting && world.stairsFor(this, world.lures)) || (h && world.time < h.until ? h : null), step = lure && !this.def.still && this.def.speed > 0 ? world.flowStep(this.x, this.y, world.flowTo(lure.x, lure.y)) : null;
      if (!step && !(lure && Math.hypot(lure.x - this.x, lure.y - this.y) < 1.5)) { this.play(this.idleState(assets), 4, true); return; }
      if (this.anim.state !== this.moveState()) this.play(this.moveState(), 8, true);
      const tx = (step ? step.x : lure.x) - this.x, ty = (step ? step.y : lure.y) - this.y, len = Math.hypot(tx, ty) || 1;
      this.angle = Math.atan2(ty, tx);
      const sp = this.def.speed * this.speedMul * dt;
      world.moveThing(this, (tx / len) * sp, (ty / len) * sp);
      return;
    }
    const fx = foe.x - this.x, fy = foe.y - this.y, fdist = Math.hypot(fx, fy);
    const sees = lineOfSight(level, this.x, this.y, foe.x, foe.y);
    if (!sees && foe !== player) { this.target = null; this.targetTimer = 0; }
    for (const atk of [this.def.attack, this.def.alt].filter(Boolean)) {
      if (this.cooldown <= 0 && fdist <= atk.range && sees) {
        this.mode = 'attack';
        this.current = atk;
        this.crossShot = null; // one interrupted by pain is forgotten
        this.attackDone = false;
        this.cooldown = atk.cooldown * this.cooldownMul * world.difficulty.cooldown * (0.8 + Math.random() * 0.4);
        this.play(atk.state, 10, false);
        return;
      }
    }
    if (this.def.still || this.def.speed <= 0) return;

    // Steering: straight at what it is after when visible; otherwise toward the last noise it
    // heard (along that noise's own path), or along the flow field to the player.
    let tx = fx, ty = fy;
    // Shot from the storey above or below (World.crossHit): off to the stairs, unless something is close.
    const climb = this.heard?.near && world.time < this.heard.until && fdist > 3;
    if (!sees || climb) {
      const h = this.heard;
      const fresh = h && world.time < h.until && Math.hypot(h.x - this.x, h.y - this.y) > (h.near ?? 0.8); // stairs: right onto the step
      const step = fresh && h.flow ? world.flowStep(this.x, this.y, h.flow) : world.flowStep(this.x, this.y);
      // With heights, the path knows the stairs and a straight line doesn't.
      if (fresh && !(level.hasHeights && step) && bodyClear(level, this, h, this.radius * 0.9) && world.walkable(this.x, this.y, h.x, h.y)) { tx = h.x - this.x; ty = h.y - this.y; }
      else if (step) { tx = step.x - this.x; ty = step.y - this.y; }
    } else if (level.hasHeights && !world.walkable(this.x, this.y, foe.x, foe.y)) {
      // In sight but up a ledge it can't climb: go round by the stairs, along the flow field.
      const step = world.flowStep(this.x, this.y, foe === player ? world.flow : world.flowTo(foe.x, foe.y));
      if (step) { tx = step.x - this.x; ty = step.y - this.y; }
    } else if (!bodyClear(level, this, foe, this.radius * 0.9) || world.propAhead(this, foe.x, foe.y)) {
      // In sight but not straight through for a body this wide (a doorway seen at an angle, or a
      // crate in between): walking at it would wedge there, so follow the path to it instead.
      const step = world.flowStep(this.x, this.y, foe === player ? world.flow : world.flowTo(foe.x, foe.y));
      if (step) { tx = step.x - this.x; ty = step.y - this.y; }
    }
    if (tx || ty) this.angle = Math.atan2(ty, tx); // it faces where it's going (enemy angles, sprite()), even backing off
    if (this.def.keepAway && sees && fdist < this.def.keepAway) { tx = -tx; ty = -ty; }
    if (this.def.keepAway && sees && Math.abs(fdist - this.def.keepAway) < 0.7) return;
    const len = Math.hypot(tx, ty) || 1;
    const sp = this.def.speed * this.speedMul * dt;
    world.moveThing(this, (tx / len) * sp, (ty / len) * sp);
  }

  /**
   * @param {object} opts  explosive; source: 'player' (the default: the player's weapons),
   *                       another Enemy, or null (fire on the ground, hazards)
   */
  damage(amount, world, { explosive = false, source = 'player' } = {}) {
    if (!this.alive) return;
    // Grudges: it turns on whoever hurt it, the player or another faction's enemy.
    if (source === 'player') this.grudge = { thing: world.player, until: world.time + GRUDGE.player };
    else if (source instanceof Enemy && source !== this && source.alive && source.faction !== this.faction) {
      this.grudge = { thing: source, until: world.time + GRUDGE.enemy };
    }
    if (this.grudge && source) { this.target = this.grudge.thing; this.targetTimer = 0.5; }
    if (this.shielded) {
      this.wake(world);
      world.sfx('impact', this.x, this.y);
      if (world.time - (this.shieldNote ?? -9) > 4) { this.shieldNote = world.time; world.message('Its armour turns the shot aside.', 1.5); }
      return;
    }
    if (this.def.frontArmor && !explosive) amount *= this.def.frontArmor;
    if (this.def.boss) amount /= world.difficulty.bossHp; // a boss with less health, whenever the setting changes
    this.hp -= amount;
    world.events.push({ type: 'hit', thing: this, amount });
    world.sfx('flesh_hit', this.x, this.y);
    if (this.hp <= 0) { this.die(world, explosive || this.hp < -30); return; }
    if (!this.halved && this.hp <= this.def.hp / 2) {
      this.halved = true;
      if (this.onHalf) world.triggers.fire(this.onHalf);
    }
    const rage = this.def.enrage;
    if (rage && !this.enraged && this.hp <= this.def.hp * rage.at) {
      this.enraged = true;
      this.speedMul = rage.speed;
      this.cooldownMul = rage.cooldown;
      this.cooldown = 0;
      world.sfx(`${this.voice}_wake`, this.x, this.y);
      world.events.push({ type: 'enrage', thing: this });
    }
    this.wake(world);
    if (this.mode !== 'attack' && this.mode !== 'rise' && this.assets.states(this.type).includes('pain') && Math.random() < (this.def.boss ? 0.05 : 0.35)) {
      this.mode = 'pain';
      this.play('pain', 10, false);
      world.sfx(`${this.voice}_pain`, this.x, this.y);
    }
  }

  die(world, overkill) {
    this.mode = 'dead';
    this.blocks = false;
    world.kills++;
    const humanoid = this.type.startsWith('enm_') && !['enm_dog', 'enm_crawler', 'enm_bloater'].includes(this.type);
    world.sfx(overkill && humanoid ? 'gib' : `${this.voice}_die`, this.x, this.y);
    if (!this.def.bloodless) world.bleed(this, { gib: overkill && humanoid });
    if (overkill && humanoid) {
      this.type = 'enm_gib';
      this.anim.set('enm_gib', 'gib', 12, false);
    } else if (this.assets.states(this.type).includes(this.def.dieState || 'die')) {
      this.play(this.def.dieState || 'die', 10, false);
    } else {
      // No death frames for this type (yet): burst into gore instead of standing there.
      world.spawnEffect('fx_gibs', this.x, this.y, { z: 0.3 });
      this.removed = true;
    }
    const od = this.def.onDeath;
    if (od?.burst) world.explode(this.x, this.y, od.burst.damage, od.burst.radius, { fx: od.burst.fx, acid: true, source: this });
    if (od?.cloud) world.spawnEffect(od.cloud.fx, this.x, this.y, { loopFor: od.cloud.seconds, hurt: { damage: od.cloud.damage, radius: od.cloud.radius, toxic: true } });
    if (this.def.drop) world.spawnPickup(this.def.drop, this.x, this.y);
    if (this.onDeath) world.triggers.fire(this.onDeath);
  }

  sprite(world) {
    const { assets } = world;
    let tex = this.anim.tex(assets);
    if (tex.placeholder && this.type !== 'enm_gib') {
      const idle = assets.frame(this.type, this.idleState(assets), 0);
      if (!idle.placeholder) tex = idle;
    }
    const a = this.angled(world);
    if (a) return { x: this.x, y: this.y, tex: a.tex, flip: a.flip };
    return { x: this.x, y: this.y, tex };
  }

  /**
   * Enemy angles (ADR 0004, version 2): idle and its move (walk, run or crawl) drawn from the
   * front-quarter, side, back-quarter and back (`<id>_angles`, states `idle_a2` ... `run_a5`), picked by where the
   * player stands relative to the way it faces and mirrored for its other side, like Prop.view.
   * Attacks, pain and death stay front-on. Null when it has no angle art or is seen from the front.
   */
  angled(world) {
    const st = this.anim.state;
    if (st !== 'idle' && st !== this.moveState()) return null; // its walk, run or crawl
    const id = `${this.type}_angles`, { assets, player } = world;
    if (!assets.has(id)) return null;
    let d = Math.atan2(player.y - this.y, player.x - this.x) - this.angle;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const k = Math.round(d / (Math.PI / 4));
    if (k === 0) return null;
    const state = `${st}_a${Math.abs(k) + 1}`;
    if (!assets.states(id).includes(state)) return null;
    // Only a whole angle: with one of its frames missing it would flicker to the front view.
    const n = assets.frameCount(id, state);
    for (let f = 0; f < n; f++) if (assets.frame(id, state, f).placeholder) return null;
    const tex = assets.frame(id, state, this.anim.frameIndex(assets));
    return { tex, flip: k < 0 };
  }
}

// ------------------------------------------------------------------ pickups
export class Pickup extends Thing {
  constructor(spec) {
    super(spec);
    this.def = PICKUPS[spec.type] || {};
  }

  update(dt, world) {
    const p = world.player;
    if (!p.dead && Math.hypot(p.x - this.x, p.y - this.y) < 0.6 && world.tryPickup(this)) this.removed = true;
  }

  sprite(world) {
    return { x: this.x, y: this.y, tex: world.assets.frame(this.type), scale: PICKUP_SCALE };
  }
}

// ------------------------------------------------------------------ props
export class Prop extends Thing {
  constructor(spec, assets) {
    super(spec);
    const a = assets.asset(spec.type);
    this.blocks = Boolean(a.tags?.blocks) && !spec.type.startsWith('dcl_');
    this.radius = Math.min(0.45, (a.canvas[0] / 64) * 0.35);
    this.def = PROPS[spec.type] || null;
    this.spec = spec;
    this.hp = this.def?.hp ?? Infinity;
    this.offset = Math.random() * 10;
  }

  get shootable() {
    return this.hp !== Infinity;
  }

  damage(amount, world) {
    if (!this.shootable || this.removed) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.removed = true;
      const ex = this.def.explode;
      if (ex) world.explode(this.x, this.y, ex.damage, ex.radius, { fx: 'fx_explosion', source: this });
      const br = this.def.breaks;
      if (br) {
        // A crate bursts in a cloud of splinters and dust, and sometimes leaves something.
        world.spawnEffect(br.fx, this.x, this.y, { z: 0.15 });
        world.sfx(br.sound, this.x, this.y);
        const named = 'drops' in this.spec;
        const drop = named ? this.spec.drops
          : world.rand() < (this.def.dropChance ?? 1) ? this.def.drops[Math.floor(world.rand() * this.def.drops.length)] : null;
        if (drop) world.spawnPickup(drop, this.x, this.y);
      }
    }
  }

  sprite(world) {
    const v = this.view(world);
    if (v) return { x: this.x, y: this.y, tex: v.tex, flip: v.flip };
    return { x: this.x, y: this.y, tex: world.assets.animated(this.type, world.time + this.offset, 6) };
  }

  /**
   * Props with drawn views (`<id>_views`: front, front-quarter, side, back-quarter, back,
   * rendered from one 3D model) show the one for where the player stands, mirrored for the
   * other side, like Doom's enemy rotations. Null while there are no views to show.
   */
  view(world) {
    const id = `${this.type}_views`;
    const { assets, player } = world;
    if (!assets.has(id) || assets.frame(id, null, 0).placeholder) return null;
    if (this.facing === undefined) this.facing = this.spec.angle != null ? (this.spec.angle * Math.PI) / 180 : defaultFacing(world.level, this.x, this.y);
    let d = Math.atan2(player.y - this.y, player.x - this.x) - this.facing;
    d = Math.atan2(Math.sin(d), Math.cos(d)); // -pi..pi: 0 = the player is in front of it
    const k = Math.round(d / (Math.PI / 4)); // -4..4 in 45-degree steps
    // Straight on, an animated prop (a flickering vending machine) keeps its own drawing and
    // animation; its views' first frame is a still copy of it.
    if (k === 0 && assets.frameCount(this.type) > 1) return null;
    const n = assets.frameCount(id);
    return { tex: assets.frame(id, null, Math.min(n - 1, Math.abs(k))), flip: k < 0 };
  }
}

/**
 * Which way a prop faces when its level doesn't say: toward the most open of the four
 * directions, so a dumpster against a wall faces away from it and a car in a street lines up
 * with the street. Ties go to the side whose opposite is closed, then east, south, west, north.
 */
export function defaultFacing(level, x, y) {
  const cx = Math.floor(x), cy = Math.floor(y);
  const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const open = dirs.map(([dx, dy]) => {
    let n = 0;
    while (n < 8 && !level.blocks(cx + dx * (n + 1), cy + dy * (n + 1))) n++;
    return n;
  });
  let best = 0;
  for (let i = 1; i < 4; i++) {
    const better = open[i] > open[best] || (open[i] === open[best] && open[(i + 2) % 4] < open[(best + 2) % 4]);
    if (better) best = i;
  }
  return (best * Math.PI) / 2;
}

// ------------------------------------------------------------------ effects
export class Effect extends Thing {
  /**
   * @param {object} opts  fps, z (height), loopFor (seconds to loop before ending),
   *                       hurt ({damage, radius, toxic, every}), fullbright,
   *                       vx, vy, vz (it drifts, cells a second; stops at a wall), drag (a
   *                       second), scale [from, to] (grows or shrinks over its animation)
   */
  constructor(type, x, y, assets, opts = {}) {
    super({ type, x, y });
    this.opts = opts;
    this.z = opts.z ?? 0.35;
    this.vx = opts.vx || 0; this.vy = opts.vy || 0; this.vz = opts.vz || 0;
    this.anim = new Anim(type, null, opts.fps || 14, Boolean(opts.loopFor));
    this.life = opts.loopFor || 0;
    this.hurtTimer = 0;
    this.assets = assets;
  }

  update(dt, world) {
    this.anim.t += dt;
    if (this.vx || this.vy || this.vz) {
      const nx = this.x + this.vx * dt, ny = this.y + this.vy * dt;
      if (world.level.blocks(Math.floor(nx), Math.floor(ny))) { this.vx = this.vy = 0; } else { this.x = nx; this.y = ny; }
      this.z += this.vz * dt;
      const k = Math.exp(-(this.opts.drag || 0) * dt);
      this.vx *= k; this.vy *= k;
    }
    if (this.opts.hurt) {
      this.hurtTimer -= dt;
      if (this.hurtTimer <= 0) {
        this.hurtTimer = this.opts.hurt.every || 0.5;
        world.areaHurt(this.x, this.y, this.opts.hurt);
      }
    }
    if (this.opts.loopFor) {
      this.life -= dt;
      if (this.life <= 0) this.removed = true;
    } else if (this.anim.done(world.assets)) {
      this.removed = true;
    }
  }

  sprite(world) {
    const t = this.anim.tex(world.assets);
    let scale = 1;
    if (this.opts.scale) {
      const n = world.assets.frameCount(this.type, this.anim.state) || 1;
      const u = Math.min(1, this.anim.t * (this.opts.fps || 14) / n);
      scale = this.opts.scale[0] + (this.opts.scale[1] - this.opts.scale[0]) * u;
    }
    return { x: this.x, y: this.y, z: Math.max(0, this.z - (t.h * scale / 64) / 2), tex: t, scale, fullbright: this.opts.fullbright };
  }
}

// ------------------------------------------------------------------ projectiles
const SPLASH_GAP = 0.9;

export class Projectile extends Thing {
  /**
   * @param {object} p  fx, x, y, dx, dy (unit), speed, damage, owner ('player'|'enemy'),
   *                    hitFx, explode ({damage, radius}), fuse, friction, fire,
   *                    source (the Enemy that fired it), faction (its faction)
   */
  constructor(p, assets) {
    super({ type: p.fx, x: p.x, y: p.y });
    Object.assign(this, p);
    this.anim = new Anim(p.fx, null, 12, true);
    this.assets = assets;
    this.age = 0;
  }

  /** A wall, or (heights) a ledge higher than the shot flies, from the floor it was fired from. */
  blocked(world, x, y) {
    const l = world.level;
    if (l.blocks(Math.floor(x), Math.floor(y))) return true;
    if (!l.hasHeights) return false;
    if (this.baseZ === undefined) this.baseZ = l.floorZ(this.x, this.y);
    return l.floorZ(x, y) > this.baseZ + 0.45;
  }

  update(dt, world) {
    this.age += dt;
    this.anim.t += dt;
    if (this.friction) this.speed = Math.max(0, this.speed - this.friction * dt);
    const nx = this.x + this.dx * this.speed * dt;
    const ny = this.y + this.dy * this.speed * dt;
    if (this.aimed) { this.fly(world, nx, ny, dt); return; }
    if (this.fuse != null) {
      // Thrown bombs bounce off walls and go off when the fuse runs out.
      if (this.blocked(world, nx, this.y)) this.dx = -this.dx * 0.5;
      else this.x = nx;
      if (this.blocked(world, this.x, ny)) this.dy = -this.dy * 0.5;
      else this.y = ny;
      this.drop(dt, world);
      if (this.age >= this.fuse) this.impact(world);
      return;
    }
    if (this.blocked(world, nx, ny)) { this.impact(world); return; }
    this.x = nx;
    this.y = ny;
    if (this.owner === 'enemy') {
      const p = world.player;
      if (!p.dead && Math.hypot(p.x - this.x, p.y - this.y) < 0.4) {
        p.damage(rollDamage(this.damage), world, this.source);
        this.impact(world, true);
        return;
      }
      // Another faction's enemy in the way takes the hit, and holds the thrower to account.
      for (const t of world.things) {
        if (t instanceof Enemy && t.alive && t !== this.source && hostile(this.faction, t.faction) && Math.hypot(t.x - this.x, t.y - this.y) < t.radius + 0.1) {
          t.damage(rollDamage(this.damage), world, { source: this.source });
          this.impact(world);
          return;
        }
      }
    } else {
      for (const t of world.things) {
        if (t instanceof Enemy && t.alive && Math.hypot(t.x - this.x, t.y - this.y) < t.radius + 0.1) {
          t.damage(rollDamage(this.damage), world);
          this.impact(world);
          return;
        }
      }
    }
    if (this.age > 6) this.removed = true;
  }

  /** A thrown bomb falls to the floor under it, off a ledge or down a shaft to the storey below. */
  drop(dt, world) {
    const l = world.level;
    if (!l.hasHeights) return;
    const cx = Math.floor(this.x), cy = Math.floor(this.y), fz = l.floorZ(this.x, this.y);
    if (this.baseZ === undefined || fz > this.baseZ) this.baseZ = fz;
    if (fz >= this.baseZ) { this.fallV = 0; return; }
    this.fallV = (this.fallV || 0) + 9 * dt;
    this.baseZ = Math.max(fz, this.baseZ - this.fallV * dt);
    if (this.baseZ < -0.5 && l.down && l.downShaft?.[cy * l.w + cx]) { this.baseZ += 1; this.crossTo = l.down; }
  }

  /**
   * An enemy's shot at someone on the storey above or below (`aimed`: `z` is its height on the
   * storey it is on, `dz` its rise per unit): through a shaft it passes to that storey
   * (World.crossThings), and anywhere else a floor, ceiling or wall stops it.
   */
  fly(world, nx, ny, dt) {
    const l = world.level, cx = Math.floor(nx), cy = Math.floor(ny), z = this.z + this.dz * this.speed * dt;
    if (this.age > 6 || !l.inside(cx, cy) || l.blocks(cx, cy)) { this.impact(world); return; }
    const c = cy * l.w + cx;
    this.x = nx; this.y = ny; this.z = z;
    if (z >= 1 && l.upShaft?.[c]) { this.z -= 1; this.crossTo = l.up; return; }
    if (z < 0 && l.downShaft?.[c]) { this.z += 1; this.crossTo = l.down; return; }
    if (z <= l.floorZ(nx, ny) || (z >= 1 && l.ceilings[c])) { this.impact(world); return; }
    const near = (t, tz, r) => Math.hypot(t.x - nx, t.y - ny) < r && Math.abs(tz + 0.5 - z) < 0.55;
    const p = world.player;
    if (!p.dead && near(p, p.z || 0, 0.4)) { p.damage(rollDamage(this.damage), world, this.source); this.impact(world, true); return; }
    for (const t of world.things) {
      if (!(t instanceof Enemy) || !t.alive || t === this.source || !hostile(this.faction, t.faction) || !near(t, l.floorZ(t.x, t.y), t.radius + 0.1)) continue;
      t.damage(rollDamage(this.damage), world, { source: null });
      world.climbTo(t, this.source);
      this.impact(world);
      return;
    }
  }

  /**
   * Where the splash of a shot that hit the player goes: back along its path to SPLASH_GAP
   * from the eye. On the player it would be drawn so close that a few pixels fill the view.
   */
  splashSpot(world) {
    const p = world.player;
    let { x, y } = this;
    for (let i = 0; i < 20 && Math.hypot(x - p.x, y - p.y) < SPLASH_GAP; i++) {
      const nx = x - this.dx * 0.05, ny = y - this.dy * 0.05;
      if (this.blocked(world, nx, ny)) break;
      x = nx; y = ny;
    }
    return { x, y };
  }

  impact(world, hitPlayer = false) {
    if (this.removed) return;
    this.removed = true;
    if (this.explode) world.explode(this.x, this.y, this.explode.damage, this.explode.radius, { fx: 'fx_explosion', source: this });
    if (this.hitFx) {
      world.sfx(this.fire ? 'fire' : 'acid', this.x, this.y);
      const hurt = this.fire ? { damage: 6, radius: 0.9, every: 0.4 } : null;
      const at = hitPlayer && !this.fire ? this.splashSpot(world) : this; // fire burns where it lands
      world.spawnEffect(this.hitFx, at.x, at.y, this.fire ? { loopFor: this.fire, hurt, fullbright: true } : this.aimed ? { z: this.z - world.level.floorZ(at.x, at.y) } : {});
    }
  }

  sprite(world) {
    const t = this.anim.tex(world.assets);
    // It flies level from the floor it was fired from (heights): the floor under it may be lower.
    const l = world.level, fz = l.hasHeights ? l.floorZ(this.x, this.y) : 0;
    if (this.aimed) return { x: this.x, y: this.y, z: this.z - fz - (t.h / 64) / 2, tex: t, fullbright: true };
    const base = this.baseZ ?? fz;
    return { x: this.x, y: this.y, z: Math.max(0, 0.4 - (t.h / 64) / 2) + base - fz, tex: t, fullbright: true };
  }
}

// ------------------------------------------------------------------ markers
export class Marker extends Thing {
  constructor(spec) {
    super(spec);
    this.visible = false;
  }
}

export function createThing(spec, assets) {
  const t = spec.type;
  if (t.startsWith('enm_') || t.startsWith('bos_')) return new Enemy(spec, assets);
  if (t.startsWith('pkp_') || t.startsWith('wpk_')) return new Pickup(spec);
  if (t.startsWith('prp_')) return new Prop(spec, assets);
  if (t.startsWith('dcl_')) return new Marker(spec); // World turns decals into Decals; this is a fallback
  if (t.startsWith('fx_')) return new Effect(t, spec.x, spec.y, assets, { loopFor: 1e9 });
  return new Marker(spec);
}
