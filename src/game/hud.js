// Status bar, face, messages, crosshair, automap and full-screen overlays.

import { HUD_H, SCREEN_H, SCREEN_W, VIEW_H, VIEW_W } from '../config.js';
import { P } from '../engine/color.js';
import { drawText, textWidth } from '../engine/font.js';
import { Captions } from './captions.js';
import { WEAPONS } from './defs.js';

export class Hud {
  constructor() {
    this.showMap = false;
    this.confirm = 'PRESS ENTER'; // how to continue after a level: 'PRESS A' or 'TAP' on a pad or a touchscreen
    this.lookDir = 'c';
    this.lookTimer = 0;
    this.captions = new Captions(); // sound subtitles; stays empty unless they're on
  }

  /** The prompt to go on after a level: PRESS ENTER, PRESS A, TAP TO CONTINUE. */
  next() {
    return this.confirm === 'TAP' ? 'TAP TO CONTINUE' : this.confirm;
  }

  text(buf, str, x, y, color, scale = 1, shadow = true) {
    if (shadow) drawText(buf, SCREEN_W, SCREEN_H, str, x + scale, y + scale, P('n0'), scale);
    drawText(buf, SCREEN_W, SCREEN_H, str, x, y, color, scale);
  }

  center(buf, str, y, color, scale = 1) {
    this.text(buf, str, Math.round((SCREEN_W - textWidth(str, scale)) / 2), y, color, scale);
  }

  draw(r, world, dt) {
    const { assets, player: p } = world;
    const buf = r.buf;

    if (p.power.gasmask > 0) r.blit(assets.frame('ui_overlay_gasmask'), 0, 0);
    if (this.showMap) this.drawMap(r, world);

    // Crosshair
    const ch = assets.frame('ui_crosshair', null, 1);
    if (world.state === 'playing' && !this.showMap) r.blit(ch, Math.round(VIEW_W / 2 - ch.w / 2), Math.round(VIEW_H / 2 - ch.h / 2));

    // Messages, newest at the bottom
    world.messages.slice(-4).forEach((m, i) => this.text(buf, m.text, 4, 4 + i * 8, P('n7')));

    // Boss health, bottom centre of the view, while a boss is awake
    const isBoss = (t) => t.def?.boss && t.awake && t.alive && t.def.name;
    // Or on the storey above or below, still in the fight.
    const boss = world.things.find(isBoss) || world.neighbours?.().flatMap((st) => st.things).find(isBoss);
    if (boss && !this.showMap) this.bossBar(buf, boss, world.time);

    this.captions.update(dt);
    if (world.state === 'playing' && !this.showMap) this.drawCaptions(buf, p);

    // Power-up timers, top right
    let py = 4;
    for (const [k, label] of [['gasmask', 'MASK'], ['nightVision', 'NV'], ['adrenaline', 'ADR']]) {
      if (p.power[k] > 0) {
        const s = `${label} ${Math.ceil(p.power[k])}`;
        this.text(buf, s, SCREEN_W - textWidth(s) - 4, py, P('x1'));
        py += 8;
      }
    }
    if (p.power.rage > 0) { this.text(buf, 'RAGE', SCREEN_W - textWidth('RAGE') - 4, py, P('b3')); }

    // Status bar
    const y0 = VIEW_H;
    r.blit(assets.frame('ui_statusbar'), 0, y0);
    const d = p.def;
    const label = (s, x) => this.text(buf, s, x, y0 + 22, P('n5'), 1, false);
    // ammo
    const loaded = d.ammo ? (d.mag ? p.mag[d.id] : p.ammo[d.ammo]) : null;
    this.text(buf, loaded == null ? '--' : String(loaded), 8, y0 + 7, P('r5'), 2);
    if (d.mag) this.text(buf, `/${p.ammo[d.ammo]}`, 8 + textWidth(String(loaded), 2) + 3, y0 + 13, P('n6'));
    label('AMMO', 8);
    // health
    this.text(buf, `${p.health}%`, 74, y0 + 7, p.health > 25 ? P('r5') : P('b3'), 2);
    label('HEALTH', 74);
    // face
    r.blit(this.face(world, dt), 176, y0);
    // armour
    this.text(buf, `${p.armor}%`, 250, y0 + 7, P('r5'), 2);
    label('ARMOR', 250);
    // weapons owned + keys
    WEAPONS.forEach((w, i) => {
      const owned = p.owned.has(w.id);
      this.text(buf, String(w.slot), 326 + i * 6, y0 + 6, w.id === p.weapon ? P('x1') : owned ? P('n6') : P('n3'), 1, false);
    });
    ['red', 'blue', 'yellow'].forEach((k, i) => {
      if (p.keys.has(k)) r.blit(assets.frame('ui_key_icons', null, i), 328 + i * 12, y0 + 14);
    });
    label('KEYS', 352);

    // Centre prints
    if (world.state !== 'playing') r.tint({ r: 0, g: 0, b: 0, a: 0.5 });
    if (world.state === 'dead' && !world.tallied) {
      this.center(buf, 'YOU DIED', 70, P('b3'), 3);
      this.center(buf, world.runMode ? this.next() : `${this.confirm} TO ${world.canReload ? 'LOAD YOUR SAVE' : 'TRY AGAIN'}`, 96, P('n7'));
    }
    if (world.state === 'complete' && !world.tallied) {
      // The intermission: the city map, and the tally on a panel in the middle of it.
      r.blit(assets.frame('ui_intermission_bg'), 0, 0);
      this.panel(r, assets.frame('ui_panel'), 72, 40, 240, 96);
      const s = world.stats();
      const t = Math.floor(s.time);
      this.center(buf, world.runMode ? 'FLOOR CLEARED' : 'LEVEL COMPLETE', 52, P('g3'), 3);
      this.center(buf, `KILLS  ${s.kills} / ${s.enemies}`, 82, P('n7'));
      this.center(buf, `SECRETS  ${s.secrets} / ${s.totalSecrets}`, 92, P('n7'));
      this.center(buf, `TIME  ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 102, P('n7'));
      this.center(buf, this.next(), 120, P('x1'));
    }
  }

  /**
   * Sound subtitles, up from the bottom left of the view, newest lowest, on a dark strip so
   * they read over anything. Sounds to the right line up on the right side of the view.
   */
  drawCaptions(buf, player) {
    const lines = this.captions.view(player);
    lines.forEach((l, i) => {
      const w = textWidth(l.text), y = VIEW_H - 10 - (lines.length - 1 - i) * 9;
      const x = l.from === 'right' ? SCREEN_W - w - 6 : 6;
      for (let yy = y - 2; yy < y + 7; yy++) {
        for (let xx = x - 3; xx < x + w + 3; xx++) {
          const c = buf[yy * SCREEN_W + xx];
          buf[yy * SCREEN_W + xx] = (((c >>> 2) & 0x3f3f3f) | 0xff000000) >>> 0;
        }
      }
      this.text(buf, l.text, x, y, l.threat ? P('x1') : P('n7'));
    });
  }

  /** Draw a nine-slice panel (ui_panel: 8 px border) stretched to w × h. */
  panel(r, t, x0, y0, w, h, b = 8) {
    const buf = r.buf;
    const src = (d, size, n) => (d < b ? d : d >= size - b ? n - (size - d) : b + ((d - b) % Math.max(1, n - 2 * b)));
    for (let y = 0; y < h; y++) {
      const sy = y0 + y;
      if (sy < 0 || sy >= SCREEN_H) continue;
      const ty = src(y, h, t.h);
      for (let x = 0; x < w; x++) {
        const sx = x0 + x;
        if (sx < 0 || sx >= SCREEN_W) continue;
        const c = t.data[ty * t.w + src(x, w, t.w)];
        if ((c >>> 24) >= 128) buf[sy * SCREEN_W + sx] = c | 0xff000000;
      }
    }
  }

  bossBar(buf, boss, time) {
    const W = 180, x0 = Math.round((SCREEN_W - W) / 2), y0 = VIEW_H - 12;
    const frac = Math.max(0, boss.hp / boss.def.hp);
    const fill = boss.enraged ? (Math.floor(time * 6) % 2 ? P('b3') : P('x1')) : P('b3');
    this.center(buf, boss.def.name, y0 - 10, boss.enraged ? P('x1') : P('n7'));
    for (let y = y0 - 1; y < y0 + 5; y++) {
      for (let x = x0 - 1; x < x0 + W + 1; x++) {
        const edge = y === y0 - 1 || y === y0 + 4 || x === x0 - 1 || x === x0 + W;
        buf[y * SCREEN_W + x] = edge ? P('n1') : x - x0 < W * frac ? fill : P('n2');
      }
    }
  }

  face(world, dt) {
    const { assets, player: p, time } = world;
    if (p.dead) return assets.frame('ui_face_special', null, 2);
    if (time - p.lastHurtAt < 0.4) return assets.frame('ui_face_special', null, 0);
    if (time - p.lastGrinAt < 1.2) return assets.frame('ui_face_special', null, 1);
    if (p.power.gasmask > 0) return assets.frame('ui_face_special', null, 3);
    this.lookTimer -= dt;
    if (this.lookTimer <= 0) {
      this.lookTimer = 0.8 + Math.random() * 1.5;
      this.lookDir = ['c', 'c', 'l', 'r'][Math.floor(Math.random() * 4)];
    }
    const stage = Math.min(4, Math.floor((100 - Math.min(100, p.health)) / 20));
    return assets.frame(`ui_face_hp_${this.lookDir}`, null, stage);
  }

  drawMap(r, world) {
    const buf = r.buf;
    const { level, player: p } = world;
    const S = 4; // pixels per cell
    const ox = Math.round(VIEW_W / 2 - p.x * S), oy = Math.round(VIEW_H / 2 - p.y * S);
    const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < VIEW_W && y < VIEW_H) buf[y * SCREEN_W + x] = c; };
    r.tint({ r: 0, g: 0, b: 0, a: 0.75 });
    for (let cy = 0; cy < level.h; cy++) {
      for (let cx = 0; cx < level.w; cx++) {
        const wall = level.walls[cy * level.w + cx];
        const door = level.doorAt(cx, cy);
        if (!wall && !door) continue;
        // Only walls that face open space, so rooms read as outlines.
        const open = (x, y) => level.inside(x, y) && level.walls[y * level.w + x] === null;
        if (wall && !open(cx + 1, cy) && !open(cx - 1, cy) && !open(cx, cy + 1) && !open(cx, cy - 1)) continue;
        const c = door ? (door.key ? P(door.key === 'red' ? 'b3' : door.key === 'blue' ? 'k3' : 'x1') : P('r4')) : wall.startsWith('int_') ? P('x3') : P('n5');
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) put(ox + cx * S + x, oy + cy * S + y, c);
      }
    }
    if (p.hasMap || world.god) {
      for (const t of world.things) {
        if (t.alive) put(Math.round(ox + t.x * S), Math.round(oy + t.y * S), P('b3'));
      }
    }
    const px = VIEW_W / 2, py = VIEW_H / 2;
    for (let i = 0; i < 6; i++) put(Math.round(px + Math.cos(p.angle) * i), Math.round(py + Math.sin(p.angle) * i), P('x2'));
    put(px, py, P('x3'));
    this.text(buf, world.level.name.toUpperCase(), 4, VIEW_H - 10, P('n6'));
  }
}

export { HUD_H };
