// Keyboard and mouse, gamepads and touch. Produces one snapshot per simulation tick.
//
// `device` is whichever was used last: 'keyboard' (keyboard and mouse), 'pad' or 'touch'.
// Only the mouse needs pointer lock to play; a pad or a touchscreen plays straight away.

import { resolveBinds } from './binds.js';

// The standard gamepad layout (https://w3c.github.io/gamepad/#remapping).
export const PAD = {
  a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, ls: 10, rs: 11, up: 12, down: 13, left: 14, right: 15,
};
const DEADZONE = 0.18;
const PAD_TURN = 1.25; // full right stick turns this many times faster than the arrow keys
const PAD_LOOK = 1.2;
// Touch look: one CSS pixel of drag counts as this many mouse pixels (at sensitivity 1).
const TOUCH_LOOK = 2.2;

/** A stick axis with a dead zone, rescaled so it still reaches 1, and curved for fine aim near the centre. */
export function stickAxis(v, curve = 1) {
  const a = Math.abs(v);
  if (a < DEADZONE) return 0;
  const t = Math.min(1, (a - DEADZONE) / (1 - DEADZONE));
  return Math.sign(v) * t ** curve;
}

export class Input {
  constructor(target) {
    this.down = new Set();
    this.pressed = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseDown = false;
    this.mousePressed = false;
    this.wheel = 0;
    this.locked = false;
    this.target = target;
    this.sensitivity = 1; // look multiplier (Settings), for the mouse, touch and the right stick
    this.device = 'keyboard';
    this.setBinds(null);
    // The pad: analog state read by poll(), and buttons pressed since the last snapshot.
    this.pad = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, fire: 0, held: new Set() };
    this.padPressed = new Set(); // for the game, cleared by snapshot()
    this.padEvents = []; // for the menus and screens, cleared by takePadEvents()
    // Touch: written by the on-screen controls (src/ui/touch.js).
    this.touch = { moveX: 0, moveY: 0, lookX: 0, lookY: 0, fire: false, slot: 0, pressed: new Set() };

    addEventListener('keydown', (e) => {
      // Only while playing: in the menus these keys move focus, press buttons and move sliders.
      if (this.locked && !e.ctrlKey && !e.metaKey && !e.altKey && (this.bound.has(e.code) || e.code === 'Tab' || e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
      if (!this.down.has(e.code)) this.pressed.add(e.code);
      this.down.add(e.code);
      this.device = 'keyboard';
      this.typed = true;
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => { this.down.clear(); this.mouseDown = false; });
    // Pointer events say what made them, so a tap doesn't count as the mouse.
    addEventListener('pointerdown', (e) => { this.device = e.pointerType === 'touch' || e.pointerType === 'pen' ? 'touch' : 'keyboard'; }, true);
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' && (e.movementX || e.movementY)) this.device = 'keyboard'; }, true);
    target.addEventListener('mousedown', (e) => {
      if (e.button === 0 && this.device === 'keyboard') { this.mouseDown = true; this.mousePressed = true; }
    });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; });
    addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      this.mouseX += e.movementX;
      this.mouseY += e.movementY;
    });
    target.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === target; });
  }

  /** True when the game can take input without grabbing the mouse first. */
  get direct() {
    return this.device !== 'keyboard';
  }

  /** On a phone or a tablet: a finger used last, or no mouse to speak of. The menus talk about touch then. */
  get touchscreen() {
    return this.device === 'touch' || (this.device === 'keyboard' && !this.typed && Boolean(globalThis.matchMedia?.('(pointer: coarse) and (hover: none)').matches));
  }

  /**
   * Get ready to play, from a click or a tap: grab the mouse, or on a touchscreen go
   * full screen in landscape where the browser allows it.
   */
  lock() {
    if (this.device === 'touch') {
      const root = document.documentElement;
      if (!document.fullscreenElement && root.requestFullscreen) {
        root.requestFullscreen({ navigationUI: 'hide' })
          .then(() => screen.orientation?.lock?.('landscape'))
          .catch(() => {});
      }
      return;
    }
    if (this.device === 'pad') return;
    if (!this.locked) this.target.requestPointerLock?.();
  }

  /** Use the player's keys (settings.binds: only what they changed), or the defaults. */
  setBinds(changes) {
    this.binds = { ...resolveBinds(changes), enter: ['Enter', 'NumpadEnter'] };
    this.bound = new Set(Object.values(this.binds).flat());
  }

  /** Forget a press, once something outside the game has acted on it. */
  consume(name) {
    for (const c of this.binds[name]) this.pressed.delete(c);
  }

  is(name) {
    return this.binds[name].some((c) => this.down.has(c));
  }

  was(name) {
    return this.binds[name].some((c) => this.pressed.has(c));
  }

  /** Read the first connected gamepad. Call once a frame. */
  poll() {
    const pads = navigator.getGamepads?.() || [];
    const gp = [...pads].find((p) => p && p.connected && p.mapping === 'standard') || [...pads].find((p) => p && p.connected);
    const pad = this.pad;
    if (!gp) {
      pad.moveX = pad.moveY = pad.lookX = pad.lookY = pad.fire = 0;
      pad.held.clear();
      return;
    }
    const ax = (i) => gp.axes[i] || 0;
    const btn = (i) => gp.buttons[i]?.value ?? 0;
    pad.moveX = stickAxis(ax(0));
    pad.moveY = stickAxis(ax(1));
    pad.lookX = stickAxis(ax(2), 2);
    pad.lookY = stickAxis(ax(3), 2);
    pad.fire = btn(PAD.rt);
    let any = pad.moveX || pad.moveY || pad.lookX || pad.lookY;
    for (let i = 0; i < gp.buttons.length; i++) {
      const on = gp.buttons[i].pressed || btn(i) > 0.5;
      if (on && !pad.held.has(i)) { this.padPressed.add(i); this.padEvents.push(i); }
      if (on) { pad.held.add(i); any = true; } else pad.held.delete(i);
    }
    // Left stick as a d-pad for the menus: one step per push.
    const dir = Math.abs(ax(1)) > 0.6 ? (ax(1) > 0 ? PAD.down : PAD.up) : Math.abs(ax(0)) > 0.6 ? (ax(0) > 0 ? PAD.right : PAD.left) : null;
    if (dir !== null && dir !== pad.stickDir) this.padEvents.push(dir);
    pad.stickDir = dir;
    if (any) this.device = 'pad';
  }

  /** Gamepad buttons pressed since the last call (PAD indices), for menus and screens. */
  takePadEvents() {
    const e = this.padEvents;
    this.padEvents = [];
    return e;
  }

  /** Read and clear one tick's worth of input. */
  snapshot() {
    const pad = this.pad, touch = this.touch, pp = this.padPressed, tp = touch.pressed;
    let slot = 0;
    for (let i = 1; i <= 8; i++) if (this.pressed.has(`Digit${i}`)) slot = i;
    const clamp = (v) => Math.max(-1, Math.min(1, v));
    const s = {
      forward: clamp((this.is('forward') ? 1 : 0) - (this.is('back') ? 1 : 0) - pad.moveY - touch.moveY),
      strafe: clamp((this.is('right') ? 1 : 0) - (this.is('left') ? 1 : 0) + pad.moveX + touch.moveX),
      turn: clamp((this.is('turnRight') ? 1 : 0) - (this.is('turnLeft') ? 1 : 0)) + pad.lookX * PAD_TURN * this.sensitivity,
      mouseX: (this.mouseX + touch.lookX * TOUCH_LOOK) * this.sensitivity,
      mouseY: (this.mouseY + touch.lookY * TOUCH_LOOK) * this.sensitivity,
      look: clamp((this.is('lookUp') ? 1 : 0) - (this.is('lookDown') ? 1 : 0) - pad.lookY * PAD_LOOK * this.sensitivity),
      lookCenter: this.was('lookCenter') || pp.has(PAD.rs),
      fire: this.is('fire') || this.mouseDown || pad.fire > 0.3 || touch.fire,
      firePressed: this.was('fire') || this.mousePressed || pp.has(PAD.rt) || tp.has('fire'),
      use: this.was('use') || pp.has(PAD.a) || tp.has('use'),
      reload: this.was('reload') || pp.has(PAD.x) || tp.has('reload'),
      walk: this.is('walk') || pad.held.has(PAD.ls),
      map: this.was('map') || pp.has(PAD.back) || tp.has('map'),
      enter: this.was('enter') || pp.has(PAD.a) || tp.has('enter'),
      weaponSlot: slot || touch.slot,
      nextWeapon: this.wheel + (pp.has(PAD.rb) || pp.has(PAD.y) || tp.has('next') ? 1 : 0) - (pp.has(PAD.lb) ? 1 : 0),
    };
    this.pressed.clear();
    pp.clear();
    tp.clear();
    this.mouseX = 0;
    this.mouseY = 0;
    touch.slot = 0;
    touch.lookX = 0;
    touch.lookY = 0;
    this.mousePressed = false;
    this.wheel = 0;
    return s;
  }
}
