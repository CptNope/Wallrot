// The player: movement, collision, health and armour, weapons and power-ups.

import { LOOK } from './aim.js';
import { MAX_PITCH, PLAYER_RADIUS } from '../config.js';
import { AMMO_MAX, FLOORS, WEAPONS, WEAPON_BY_ID } from './defs.js';

export const MOVE_SPEED = 4.2; // cells per second
const TURN_SPEED = 2.6; // radians per second, keyboard
const SWITCH_TIME = 0.18; // lower or raise
const WEAPON_DROP = 22; // default pixels to lower weapon art below the bottom-aligned position

export class Player {
  constructor(start) {
    this.x = start.x;
    this.y = start.y;
    this.angle = start.angle;
    this.pitch = 0; // + looks up, - looks down; screen pixels the horizon moves
    this.invertY = false;
    this.radius = PLAYER_RADIUS;
    this.health = 100;
    this.armor = 0;
    this.dead = false;
    this.ammo = { '9mm': 24, shells: 0, rifle: 0, nails: 0, fuel: 0, bombs: 0 };
    this.ammoMax = { ...AMMO_MAX };
    this.mag = Object.fromEntries(WEAPONS.filter((w) => w.mag).map((w) => [w.id, 0]));
    this.mag.wpn_pistol = 12;
    this.owned = new Set(['wpn_axe', 'wpn_pistol']);
    this.weapon = 'wpn_pistol';
    this.pending = null; // weapon being switched to
    this.ws = { state: 'idle', t: 0, len: 0, fired: false };
    this.switchT = 0; // 0 = raised, 1 = lowered
    this.keys = new Set();
    this.power = { gasmask: 0, rage: 0, nightVision: 0, adrenaline: 0 };
    this.bob = 0;
    this.moving = 0;
    this.viewBob = 0;
    this.z = 0; // height of the floor under the player (levels with heights)
    this.viewZ = 0; // the same, eased: stepping up or dropping down moves the view smoothly
    this.bobScale = 1; // 0 turns off view and weapon bob (Settings → View bob)
    this.floorT = 0; // timer for floor steps and floor damage
    this.floorTint = 0;
    this.vx = this.vy = 0;
    this.calm = false; // "Reduce flashing" (Settings)
    this.hurt = 0; // red flash
    this.flash = 0; // pickup flash
    this.lastHurtAt = -10;
    this.lastGrinAt = -10;
    this.hasMap = false;
  }

  /** What carries over to the next level: health, armour, weapons and ammo (not keys or power-ups). */
  snapshot() {
    return {
      health: this.health, armor: this.armor, weapon: this.weapon, backpack: Boolean(this.backpack),
      weapons: [...this.owned], ammo: { ...this.ammo }, ammoMax: { ...this.ammoMax }, mag: { ...this.mag },
    };
  }

  /**
   * Start from a kit: a snapshot from the last level, or a level's `startKit`
   * ({ weapons, ammo, health, armor }) when you start on that level directly.
   */
  applyKit(kit) {
    if (!kit) return;
    if (kit.health != null) this.health = Math.max(1, kit.health);
    if (kit.armor != null) this.armor = kit.armor;
    if (kit.backpack) this.backpack = true;
    if (kit.ammoMax) Object.assign(this.ammoMax, kit.ammoMax);
    if (kit.ammo) for (const [k, n] of Object.entries(kit.ammo)) this.ammo[k] = Math.min(this.ammoMax[k] ?? n, n);
    if (kit.weapons) for (const id of kit.weapons) if (WEAPON_BY_ID[id]) this.owned.add(id);
    if (kit.mag) {
      Object.assign(this.mag, kit.mag);
    } else {
      // Fresh kit: load every magazine from the reserve.
      for (const id of this.owned) {
        const d = WEAPON_BY_ID[id];
        if (!d.mag) continue;
        const n = Math.min(d.mag - this.mag[id], this.ammo[d.ammo]);
        this.mag[id] += n;
        this.ammo[d.ammo] -= n;
      }
    }
    const best = WEAPONS.filter((w) => this.owned.has(w.id) && w.type !== 'thrown').sort((a, b) => b.slot - a.slot)[0];
    this.weapon = kit.weapon && this.owned.has(kit.weapon) ? kit.weapon : best?.id || this.weapon;
  }

  get nightVision() {
    return this.power.nightVision;
  }

  get def() {
    return WEAPON_BY_ID[this.weapon];
  }

  // ---------------------------------------------------------------- per tick
  update(dt, input, world) {
    for (const k of Object.keys(this.power)) this.power[k] = Math.max(0, this.power[k] - dt);
    this.hurt = Math.max(0, this.hurt - dt * 1.5);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    if (this.dead) {
      this.viewBob = Math.min(60, this.viewBob + dt * 120); // sink to the floor
      return;
    }

    // Look
    this.angle += input.turn * TURN_SPEED * dt + input.mouseX * LOOK;
    this.pitch += (input.look || 0) * 90 * dt - (input.mouseY || 0) * 0.45 * (this.invertY ? -1 : 1);
    if (input.lookCenter) this.pitch = 0;
    this.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, this.pitch));
    // Move (some floors slow you, splash or burn: FLOORS in defs.js)
    const floor = FLOORS[world.level.floorAt?.(this.x, this.y)] || null;
    const speed = MOVE_SPEED * (this.power.adrenaline > 0 ? 1.35 : 1) * (input.walk ? 0.5 : 1) * (floor?.speed ?? 1);
    const fx = Math.cos(this.angle), fy = Math.sin(this.angle);
    let mx = fx * input.forward - fy * input.strafe;
    let my = fy * input.forward + fx * input.strafe;
    const len = Math.hypot(mx, my);
    if (len > 1) { mx /= len; my /= len; }
    const ox = this.x, oy = this.y;
    world.moveThing(this, mx * speed * dt, my * speed * dt);
    this.vx = (this.x - ox) / dt; // how it really moved, for World.sidestep
    this.vy = (this.y - oy) / dt;
    this.z = world.level.floorZ(this.x, this.y);
    if (this.viewZ < this.z) this.viewZ = Math.min(this.z, this.viewZ + dt * 3); // climb a step
    else if (this.viewZ > this.z) this.viewZ = Math.max(this.z, this.viewZ - dt * 4); // drop off a ledge
    this.moving = Math.min(1, len);
    this.bob += dt * 9 * this.moving;
    this.floorTint = Math.max(0, this.floorTint - dt * 2);
    if (floor) {
      this.floorT += dt;
      if (floor.step && this.moving > 0.2 && this.floorT >= floor.stepEvery) { this.floorT = 0; world.sfx(floor.step); }
      if (floor.damage && this.floorT >= floor.every) {
        this.floorT = 0;
        this.damage(floor.damage, world);
        if (floor.sound) world.sfx(floor.sound);
        this.floorTint = 1;
      }
    } else this.floorT = 0;
    this.floorFx = floor?.tint || null;
    this.viewBob = Math.sin(this.bob * 2) * 1.5 * this.moving * this.bobScale;

    // Weapons
    if (input.weaponSlot) this.select(input.weaponSlot);
    if (input.nextWeapon) this.cycle(input.nextWeapon);
    if (input.reload && this.startReload() && this.def.reloadSound) world.sfx(this.def.reloadSound);
    this.updateWeapon(dt, input, world);
    if (input.use) world.use();
  }

  // ---------------------------------------------------------------- damage
  damage(amount, world, source = null, { toxic = false } = {}) {
    if (this.dead || world.god) return;
    if (toxic && this.power.gasmask > 0) return;
    let dmg = amount > 0 ? Math.max(1, Math.round(amount * world.difficulty.hurt)) : 0;
    if (this.armor > 0) {
      const absorbed = Math.min(this.armor, Math.floor(dmg / 3));
      this.armor -= absorbed;
      dmg -= absorbed;
    }
    this.health -= dmg;
    if (dmg > 0 && this.health > 0) world.sfx('player_pain');
    this.hurt = Math.min(0.8, this.hurt + dmg / 40);
    this.lastHurtAt = world.time;
    // Which way it came from, for the HUD's mark. Nothing for a toxic floor, or a blast you stood in.
    this.hurtFrom = source && Math.hypot(source.x - this.x, source.y - this.y) > 0.1 ? Math.atan2(source.y - this.y, source.x - this.x) : null;
    if (this.health <= 0) {
      this.health = 0;
      this.dead = true;
      world.onPlayerDied();
    }
  }

  // ---------------------------------------------------------------- weapons
  select(slot) {
    const w = WEAPONS.find((d) => d.slot === slot);
    if (!w || !this.owned.has(w.id) || w.id === this.weapon) return;
    this.pending = w.id;
  }

  cycle(dir) {
    const owned = WEAPONS.filter((w) => this.owned.has(w.id));
    const i = owned.findIndex((w) => w.id === (this.pending || this.weapon));
    const next = owned[(i + dir + owned.length) % owned.length];
    if (next && next.id !== this.weapon) this.pending = next.id;
  }

  give(id) {
    const fresh = !this.owned.has(id);
    this.owned.add(id);
    const d = WEAPON_BY_ID[id];
    if (fresh && d.mag && this.ammo[d.ammo] > 0) {
      const n = Math.min(d.mag, this.ammo[d.ammo]);
      this.mag[id] += n;
      this.ammo[d.ammo] -= n;
    }
    if (fresh && d.slot > WEAPON_BY_ID[this.weapon].slot) this.pending = id;
    return fresh;
  }

  /** Rounds that can be fired right now without reloading. */
  loaded(d = this.def) {
    if (!d.ammo) return Infinity;
    return d.mag ? this.mag[d.id] : this.ammo[d.ammo];
  }

  startReload() {
    const d = this.def;
    if (!d.mag || this.ws.state !== 'idle' || this.mag[d.id] >= d.mag || this.ammo[d.ammo] <= 0) return false;
    this.setWs('reload', d.reload);
    return true;
  }

  setWs(state, len) {
    this.ws = { state, t: 0, len, fired: false };
  }

  updateWeapon(dt, input, world) {
    const ws = this.ws;
    ws.t += dt;

    // Switching: lower, swap, raise.
    if (this.pending && ws.state === 'idle') {
      this.switchT = Math.min(1, this.switchT + dt / SWITCH_TIME);
      if (this.switchT >= 1) { this.weapon = this.pending; this.pending = null; world.sfx('weapon_up'); }
      return;
    }
    if (!this.pending && this.switchT > 0) {
      this.switchT = Math.max(0, this.switchT - dt / SWITCH_TIME);
      return;
    }
    const d = this.def;

    if (ws.state === 'idle') {
      if (input.fire && (d.auto || input.firePressed || d.type === 'melee')) {
        if (this.loaded() > 0 && (!d.perShot || this.loaded() >= d.perShot || d.mag === undefined)) {
          this.setWs('fire', d.time / (this.power.rage > 0 && d.type === 'melee' ? 1.4 : 1));
          if (d.sound) world.sfx(d.sound);
          if (d.type === 'hitscan' || d.type === 'cone') this.shoot(world);
        } else if (this.startReload()) {
          if (d.reloadSound) world.sfx(d.reloadSound);
        } else if (input.firePressed) {
          world.message('Out of ammo', 1);
          world.sfx('dryfire');
          this.autoSwitch();
        }
      }
      return;
    }
    if (ws.state === 'fire') {
      if (d.type === 'melee' && !ws.fired && ws.t >= ws.len * 0.45) { ws.fired = true; world.playerMelee(d); }
      if (ws.t >= ws.len) {
        if (d.type === 'thrown') { this.ammo[d.ammo]--; world.playerThrow(d); }
        if (d.after) { this.setWs('after', d.afterTime); if (d.afterSound) world.sfx(d.afterSound); }
        else this.endFire(world);
      }
      return;
    }
    if (ws.state === 'after' && ws.t >= ws.len) { this.endFire(world); return; }
    if (ws.state === 'reload' && ws.t >= ws.len) {
      const need = d.mag - this.mag[d.id];
      const n = Math.min(need, this.ammo[d.ammo]);
      this.mag[d.id] += n;
      this.ammo[d.ammo] -= n;
      this.setWs('idle', 0);
    }
  }

  endFire(world) {
    this.setWs('idle', 0);
    const d = this.def;
    if (d.mag && this.mag[d.id] === 0) { if (this.startReload() && d.reloadSound) world?.sfx(d.reloadSound); }
    else if (d.type === 'thrown' && this.ammo[d.ammo] <= 0) this.autoSwitch();
  }

  autoSwitch() {
    const best = WEAPONS.filter((w) => this.owned.has(w.id) && w.id !== this.weapon && (this.loaded(w) > 0 || (w.mag && this.ammo[w.ammo] > 0)))
      .sort((a, b) => b.slot - a.slot)[0];
    if (best) this.pending = best.id;
  }

  shoot(world) {
    const d = this.def;
    const use = d.perShot || 1;
    if (d.mag) this.mag[d.id] -= use;
    else if (d.ammo) this.ammo[d.ammo] = Math.max(0, this.ammo[d.ammo] - use);
    if (d.type === 'cone') world.playerFlame(d);
    else world.playerHitscan(d);
  }

  // ---------------------------------------------------------------- view
  /** Layers for the renderer: the weapon, then its muzzle flash. */
  weaponLayers(world) {
    const { assets } = world;
    const d = this.def;
    const ws = this.ws;
    const bx = Math.sin(this.bob) * 7 * this.moving * this.bobScale;
    // `drop` lowers the art so its sights sit just under the crosshair instead of on it.
    const by = (d.drop ?? WEAPON_DROP) + Math.abs(Math.cos(this.bob)) * 5 * this.moving * this.bobScale + this.switchT * 130 + (this.dead ? 200 : 0);
    const states = assets.states(d.id);
    let state = 'idle', frame = 0;
    const progress = ws.len ? Math.min(0.999, ws.t / ws.len) : 0;
    if (ws.state === 'fire') state = d.fireState || (d.type === 'melee' ? 'swing' : 'fire');
    if (ws.state === 'after') state = d.after;
    if (ws.state === 'reload') state = d.reloadState || 'reload';
    if (!states.includes(state)) state = 'idle';
    const n = assets.frameCount(d.id, state);
    if (ws.state === 'reload' && state === 'load') frame = Math.floor(progress * n * 3) % n; // loop shells in
    else if (ws.state !== 'idle') frame = Math.floor(progress * n);
    else if (n > 1) frame = Math.floor(world.time * 4) % n;
    let tex = assets.frame(d.id, state, frame);
    let fx = 0, fy = 0;
    // A state with no art yet (say, the pistol reload) falls back to the real idle frame,
    // moved to suggest the action, rather than flashing a placeholder over finished art.
    const idle = assets.frame(d.id, 'idle', 0);
    if (tex.placeholder && !idle.placeholder) {
      tex = idle;
      const arc = Math.sin(progress * Math.PI);
      if (ws.state === 'reload') { fy = arc * 48; fx = arc * 14; }
      else if (ws.state === 'after') fy = arc * 8;
      else if (ws.state === 'fire') fy = d.type === 'melee' ? arc * 30 : -(1 - progress) * 8;
    }
    const layers = [{ tex, dx: bx + fx, dy: by + fy }];
    if (ws.state === 'fire' && states.includes('flash') && !this.calm && progress < 0.5 && d.type === 'hitscan') {
      const fn = assets.frameCount(d.id, 'flash');
      layers.push({ tex: assets.frame(d.id, 'flash', Math.min(fn - 1, Math.floor(progress * 2 * fn))), dx: bx + fx, dy: by + fy, fullbright: true });
    }
    return layers;
  }

  tints() {
    const out = [];
    if (this.power.nightVision > 0) out.push({ r: 59, g: 255, b: 106, a: 0.18 });
    if (this.hurt > 0) out.push({ r: 192, g: 48, b: 40, a: this.hurt * (this.calm ? 0.15 : 0.6) });
    if (this.flash > 0 && !this.calm) out.push({ r: 255, g: 210, b: 90, a: this.flash * 0.3 });
    if (this.dead) out.push({ r: 90, g: 16, b: 20, a: 0.45 });
    if (this.floorFx && this.floorTint > 0) out.push({ ...this.floorFx, a: this.floorFx.a * this.floorTint });
    return out;
  }
}
