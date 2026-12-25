// Runs inside the game page (?capture=1) and drives the real game for screenshots and
// gameplay clips: it loads a level, places the player, steers and shoots through the same
// input the controls use, and steps the game one video frame at a time. Every frame is the
// game's own picture; the director only plays it, like a player with a script.
//
// Loaded by tools/capture.mjs, which receives the frames and the soundtrack.

import { lineOfSight } from '../../src/engine/raycast.js';
import { EYE, MAX_PITCH, PROJ } from '../../src/config.js';

const FPS = 30;

export class Director {
  /**
   * @param game  window.wallrot in a page opened with ?capture=1
   * @param out   { frame(dataUrl), still(name, dataUrl) } from the runner
   */
  constructor(game, out) {
    this.game = game;
    this.out = out;
    this.t = 0; // seconds since the clip started
    this.recording = false;
    this.recordedFrom = null; // game time of the first recorded frame: where the clip's sound starts
    this.move = { forward: 0, strafe: 0 };
    this.firing = false;
    this.turnRate = 2.2; // radians per second when aiming
    this.quiet = true; // keep on-screen messages (level names, hints) off a press shot
  }

  get world() { return this.game.world; }
  get player() { return this.game.world.player; }

  /** Start the soundtrack: the clip's sound renders offline, in step with the frames. */
  sound(seconds) {
    this.game.audio.startOffline(seconds + 1);
    this.game.audio.setVolumes({ master: 0.9, sfx: 0.9, music: 0.55 });
  }

  /** Render the soundtrack from game time `from` to now, as a 16-bit stereo WAV, base64. */
  async soundtrack(from = this.recordedFrom ?? 0) {
    const buf = await this.game.audio.finishOffline();
    const r = buf.sampleRate;
    return wavBase64(buf, Math.round(from * r), Math.ceil((this.t - from) * r));
  }

  /** Wait for the zone's music to start (it renders in a worker), so a clip doesn't open silent. */
  async musicReady() {
    const a = this.game.audio;
    for (let i = 0; i < 400 && a.music.zone && !a.music.nodes; i++) await new Promise((r) => setTimeout(r, 50));
    this.game.last = this.t * 1000;
  }

  /** Load a level and stand in it, ready to play. Invincible unless told otherwise. */
  async level(id, { god = true, kit = null, at = null } = {}) {
    const g = this.game;
    g.menu.close();
    await g.loadLevel(id, kit);
    // High-res art streams in after a level loads: wait for all of it.
    if (g.artLoading) await g.artLoading;
    await g.assets.detailReady();
    await this.musicReady();
    g.world.god = god;
    if (this.quiet) g.world.message = () => {}; // triggers' hints and the level banner stay off a press shot
    g.mode = 'playing';
    g.audio.duck(false);
    if (at) this.place(...at);
    this.game.last = this.t * 1000;
    return g.world;
  }

  /** Put the player at x, y facing `deg` degrees (0 = east, 90 = south), looking `pitch` up. */
  place(x, y, deg = null, pitch = 0) {
    const p = this.player;
    p.x = x; p.y = y;
    if (deg !== null) p.angle = (deg * Math.PI) / 180;
    p.pitch = pitch;
  }

  /** Give a weapon with ammo and switch to it at once. */
  arm(id, ammo = {}) {
    const p = this.player;
    p.give(id);
    Object.assign(p.ammo, ammo);
    p.weapon = id;
    p.pending = null;
    p.switchT = 0; // raised
    if (p.def.mag) p.mag[id] = p.def.mag;
  }

  /** Live enemies within `maxDist`, nearest first; only ones in sight unless `all`. */
  enemies(maxDist = 99, { all = false } = {}) {
    const p = this.player, lvl = this.world.level;
    return this.world.things
      .filter((t) => t.def && t.hp > 0 && t.alive && (all || lineOfSight(lvl, p.x, p.y, t.x, t.y)))
      .map((t) => ({ t, d: Math.hypot(t.x - p.x, t.y - p.y) }))
      .filter((e) => e.d <= maxDist)
      .sort((a, b) => a.d - b.d)
      .map((e) => e.t);
  }

  /**
   * Stand `dist` cells from a thing, on open floor with a clear view of it, facing it.
   * For generated floors, where nothing is known in advance. False if there's no such spot.
   */
  approach(t, dist = 4) {
    const lvl = this.world.level;
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = t.x + Math.cos(a) * dist, y = t.y + Math.sin(a) * dist;
      const cx = Math.floor(x), cy = Math.floor(y);
      if (!lvl.inside(cx, cy) || lvl.walls[cy * lvl.w + cx] !== null || lvl.doorAt(cx, cy)) continue;
      if (!lineOfSight(lvl, x, y, t.x, t.y)) continue;
      this.place(x, y, (Math.atan2(t.y - y, t.x - x) * 180) / Math.PI);
      return true;
    }
    return false;
  }

  /** Angle from the player to a point, and how far off the current heading it is. */
  bearing(x, y) {
    const p = this.player;
    const a = Math.atan2(y - p.y, x - p.x);
    let off = a - p.angle;
    off = Math.atan2(Math.sin(off), Math.cos(off));
    return { a, off };
  }

  /** Turn toward a point at the aiming rate; true once facing it. */
  turnTo(x, y, dt = 1 / FPS, rate = this.turnRate) {
    const { off } = this.bearing(x, y);
    const step = Math.max(-rate * dt, Math.min(rate * dt, off));
    this.player.angle += step;
    return Math.abs(off - step) < 0.04;
  }

  /** Look up or down at an enemy that stands higher or lower. True when lined up. */
  tiltTo(e, dt = 1 / FPS) {
    const w = this.world, p = this.player;
    const st = w.storeys.find((s) => s !== w.storey && s.things.includes(e)) || w.storey;
    if (st === w.storey && !w.level.hasHeights) return true;
    const rise = (st.level.z || 0) - (w.level.z || 0) + st.level.floorZ(e.x, e.y) + 0.5 - (p.viewZ || 0) - EYE;
    const off = (rise / Math.max(0.5, Math.hypot(e.x - p.x, e.y - p.y))) * PROJ - p.pitch;
    const step = Math.max(-240 * dt, Math.min(240 * dt, off));
    p.pitch = Math.max(-MAX_PITCH, Math.min(MAX_PITCH, p.pitch + step));
    return Math.abs(off - step) < 8;
  }

  /** Enemies on the other joined storeys that the player can see, nearest first. */
  enemiesAcross(maxDist = 99) {
    const w = this.world, p = this.player;
    return w.storeys.filter((s) => s !== w.storey).flatMap((s) => s.things
      .filter((t) => t.def && t.hp > 0 && t.alive && Math.hypot(t.x - p.x, t.y - p.y) <= maxDist
        && w.crossSight(s.level, t.x, t.y, 0.6, w.level, p.x, p.y, (p.viewZ || 0) + EYE)));
  }

  /** Every frame from now: what to do. `fn(d)` runs before each frame. */
  async play(seconds, fn = null) {
    const frames = Math.round(seconds * FPS);
    for (let i = 0; i < frames; i++) {
      if (fn && (await fn(this, i)) === false) break;
      await this.frame();
    }
  }

  /** Hold still (or keep doing what's set) for a while. */
  wait(seconds) { return this.play(seconds); }

  /** Walk to a point, turning toward it as you go. */
  async walkTo(x, y, { speed = 1, timeout = 8, aim = true } = {}) {
    await this.play(timeout, (d) => {
      const dist = Math.hypot(x - d.player.x, y - d.player.y);
      if (dist < 0.35) { d.move.forward = 0; return false; }
      if (aim) d.turnTo(x, y);
      d.move.forward = Math.abs(d.bearing(x, y).off) < 0.6 ? speed : 0.2;
    });
    this.move.forward = 0;
  }

  /** Fight: turn to the nearest enemy in range and fire when lined up, until none are left or time runs out. */
  async fight(seconds, { range = 12, hold = false, strafe = 0, across = false } = {}) {
    const near = (a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y);
    await this.play(seconds, (d) => {
      const e = (across ? [...d.enemies(range), ...d.enemiesAcross(range)].sort(near) : d.enemies(range))[0];
      d.move.strafe = strafe;
      if (!e) { d.firing = false; return; }
      const level = d.tiltTo(e), lined = d.turnTo(e.x, e.y) && level;
      d.firing = lined || (hold && Math.abs(d.bearing(e.x, e.y).off) < 0.15);
    });
    this.firing = false;
    this.move.strafe = 0;
  }

  /** Step the game one video frame, with the director's input, and record it if recording. */
  async frame() {
    const g = this.game, inp = g.input;
    inp.touch.moveY = -this.move.forward;
    inp.touch.moveX = this.move.strafe;
    // Pull the trigger again every frame: one-shot weapons fire whenever they're ready.
    if (this.firing) inp.touch.pressed.add('fire');
    inp.touch.fire = this.firing;
    this.t += 1 / FPS;
    g.audio.clock = g.audio.clock === null ? null : this.t;
    if (this.quiet && g.world) g.world.messages.length = 0;
    g.frame(this.t * 1000);
    if (this.recording) {
      if (this.recordedFrom === null) this.recordedFrom = this.t;
      await this.out.frame(this.grab());
    }
  }

  /** Tap a control for one tick: 'use', 'reload', 'next', 'map'. */
  press(name) { this.game.input.touch.pressed.add(name); }

  grab(type = 'image/png') { return this.game.presenter.canvas.toDataURL(type); }

  /** Save the current frame as a screenshot. */
  async still(name) { await this.out.still(name, this.grab()); }

  /** Save the whole page, menus included, as a screenshot (the menus are HTML over the game). */
  async page(name) { await this.out.page(name); }

  /**
   * Take `n` frames, `every` frames apart, for an action shot. With `pick`, save frame `pick`
   * (counting from 1) as `name`; without, save them all as name_1 … name_n to choose from.
   */
  async burst(name, n, every = 2, fn = null, pick = null) {
    for (let i = 1; i <= n; i++) {
      if (pick === null) await this.still(`${name}_${i}`);
      else if (i === pick) { await this.still(name); return; }
      await this.play(every / FPS, fn);
    }
  }

  /** Start a Scavenge run on a zone and seed, and stand on its first floor. */
  async scavenge(zone, seed, { god = true, depth = 1 } = {}) {
    const g = this.game;
    if (depth === 1) g.startScavenge(zone, seed);
    else {
      // Deeper floors straight away: the same run, as if earlier floors were cleared.
      const { ScavengeRun } = await import('../../src/game/scavenge.js');
      g.run = new ScavengeRun({ zone, seed });
      g.run.depth = depth;
      g.startLevel('@scavenge', null);
    }
    await new Promise((r) => setTimeout(r, 0));
    while (g.mode === 'loading' || !g.world) await new Promise((r) => setTimeout(r, 50));
    if (g.artLoading) await g.artLoading;
    await g.assets.detailReady();
    await this.musicReady();
    g.world.god = god;
    if (this.quiet) g.world.message = () => {};
    g.menu.close();
    g.mode = 'playing';
    g.last = this.t * 1000;
    return g.world;
  }

  /** Switch Art detail ('classic' or 'high') and wait for the art. */
  async art(mode) {
    const g = this.game;
    g.settings.artDetail = mode;
    g.setArtDetail(mode);
    if (g.artLoading) await g.artLoading;
    await g.assets.detailReady();
  }

  /** Run the game unrecorded for a while: let enemies wake and move, music start. */
  async settle(seconds) {
    const was = this.recording;
    this.recording = false;
    await this.play(seconds);
    this.recording = was;
  }
}

/** Part of an AudioBuffer as a 16-bit PCM WAV, base64: `length` samples per channel from `start`. */
function wavBase64(buf, start, length) {
  const ch = buf.numberOfChannels, rate = buf.sampleRate;
  const n = Math.max(0, Math.min(length, buf.length - start));
  const bytes = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => [...s].forEach((c, i) => bytes.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); bytes.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE');
  str(12, 'fmt '); bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, ch, true);
  bytes.setUint32(24, rate, true); bytes.setUint32(28, rate * ch * 2, true); bytes.setUint16(32, ch * 2, true); bytes.setUint16(34, 16, true);
  str(36, 'data'); bytes.setUint32(40, n * ch * 2, true);
  const data = [...Array(ch)].map((_, c) => buf.getChannelData(c));
  let o = 44;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { bytes.setInt16(o, Math.max(-1, Math.min(1, data[c][start + i])) * 32767, true); o += 2; }
  let bin = '';
  const u8 = new Uint8Array(bytes.buffer);
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}
