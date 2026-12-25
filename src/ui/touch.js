// On-screen controls for phones and tablets: a floating move stick on the left half,
// drag anywhere on the right half to look, and buttons for fire, use, reload, the next
// weapon (hold it to pick one), the map and pause. Fire is also a look pad: hold it and slide to aim while
// shooting. Writes into Input.touch; shown only while playing on a touchscreen.

const STICK_RADIUS = 56; // CSS pixels from the centre to full speed
const HOLD = 260; // ms on the weapon button before it offers the guns

const CSS = `
#touch { position: fixed; inset: 0; z-index: 2; display: none; touch-action: none; user-select: none; -webkit-user-select: none;
  -webkit-touch-callout: none; font: 12px/1 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .08em; }
#touch.on { display: block; }
#touch .zone { position: absolute; top: 0; bottom: 0; }
#touch .move { left: 0; width: 45%; }
#touch .look { right: 0; width: 55%; }
#touch .stick { position: absolute; width: ${STICK_RADIUS * 2}px; height: ${STICK_RADIUS * 2}px; margin: -${STICK_RADIUS}px 0 0 -${STICK_RADIUS}px;
  border-radius: 50%; border: 2px solid rgba(207, 203, 208, .35); background: rgba(11, 10, 12, .25); display: none; pointer-events: none; }
#touch .stick.on { display: block; }
#touch .knob { position: absolute; left: 50%; top: 50%; width: 48px; height: 48px; margin: -24px 0 0 -24px; border-radius: 50%;
  background: rgba(255, 210, 90, .45); border: 2px solid rgba(255, 210, 90, .8); }
#touch .hint { position: absolute; left: 7%; bottom: 22%; width: 92px; height: 92px; border-radius: 50%; border: 2px dashed rgba(207, 203, 208, .22); pointer-events: none; }
#touch.active .hint { display: none; }
#touch button { position: absolute; border-radius: 50%; border: 2px solid rgba(207, 203, 208, .45); background: rgba(11, 10, 12, .35);
  color: rgba(242, 236, 224, .85); font: inherit; letter-spacing: inherit; padding: 0; text-align: center; touch-action: none; }
#touch button.down { background-color: rgba(255, 210, 90, .35); border-color: rgba(255, 210, 90, .9); }
#touch.icons button { font-size: 0; background-image: var(--icon); background-repeat: no-repeat; background-position: center; background-size: 48px 48px; image-rendering: pixelated; }
#touch.icons .map, #touch.icons .pause, #touch.icons .reload { background-size: 24px 24px; }
#touch .fire { right: max(4%, env(safe-area-inset-right)); bottom: 20%; width: 96px; height: 96px; border-color: rgba(224, 83, 63, .7); }
#touch .use { right: calc(max(4%, env(safe-area-inset-right)) + 106px); bottom: 19%; width: 64px; height: 64px; }
#touch .reload { right: calc(max(4%, env(safe-area-inset-right)) + 84px); bottom: calc(20% + 94px); width: 52px; height: 52px; }
#touch .next { right: max(4%, env(safe-area-inset-right)); bottom: calc(20% + 108px); width: 56px; height: 56px; }
#touch .map, #touch .pause { top: max(10px, env(safe-area-inset-top)); width: 44px; height: 44px; border-radius: 8px; }
#touch .pause { right: max(12px, env(safe-area-inset-right)); }
#touch .map { right: calc(max(12px, env(safe-area-inset-right)) + 54px); }
@media (max-height: 420px) {
  #touch .fire { width: 80px; height: 80px; bottom: 19%; }
  #touch .use { right: calc(max(4%, env(safe-area-inset-right)) + 88px); width: 56px; height: 56px; bottom: 18%; }
  #touch .reload { bottom: calc(19% + 80px); right: calc(max(4%, env(safe-area-inset-right)) + 70px); width: 46px; height: 46px; }
  #touch .next { bottom: calc(19% + 90px); width: 50px; height: 50px; }
}
#touch .guns { position: absolute; left: 50%; top: max(62px, 17%); transform: translateX(-50%); display: none; gap: 6px; padding: 8px; border-radius: 10px;
  background: rgba(11, 10, 12, .82); border: 2px solid rgba(207, 203, 208, .45); z-index: 1; }
#touch .guns.on { display: flex; }
#touch .guns button, #touch.icons .guns button { position: static; width: 60px; height: 58px; border-radius: 8px; display: flex; flex-direction: column; justify-content: flex-end; align-items: center;
  font-size: 12px; padding: 0 0 4px; background-size: 48px 48px; background-position: center -8px; }
#touch .guns button.now { border-color: #FFD25A; }
#touch .guns button.empty { opacity: .45; }
@media (max-width: 700px) { #touch .guns button, #touch.icons .guns button { width: 52px; height: 54px; } }
#rotate { position: fixed; inset: 0; z-index: 3; display: none; place-items: center; background: #0B0A0C; color: #FFD25A;
  font: 14px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .14em; text-align: center; padding: 24px; }
@media (orientation: portrait) { #touch.on ~ #rotate { display: grid; } }
`;

export class TouchControls {
  /**
   * @param input  the Input whose `touch` state these controls drive
   * @param onPause  called by the pause button
   */
  constructor(input, onPause) {
    this.input = input;
    this.onPause = onPause;
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);

    const root = this.root = document.createElement('div');
    root.id = 'touch';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = `
      <div class="zone move"></div><div class="zone look"></div>
      <div class="hint"></div><div class="stick"><div class="knob"></div></div>
      <button class="fire">FIRE</button><button class="use">USE</button><button class="reload">RLD</button>
      <button class="next">GUN</button><button class="map">MAP</button><button class="pause">II</button>
      <div class="guns"></div>`;
    const rotate = document.createElement('div');
    rotate.id = 'rotate';
    rotate.textContent = 'TURN YOUR DEVICE SIDEWAYS. THE GAME WAITS.';
    document.body.append(root, rotate);

    this.stick = root.querySelector('.stick');
    this.knob = root.querySelector('.knob');
    this.moveId = null;
    this.lookIds = new Map(); // pointerId -> last position, for every finger that's looking

    const zone = (sel) => root.querySelector(sel);
    this.bindMove(zone('.move'));
    this.bindLook(zone('.look'));
    this.bindLook(zone('.fire'), { onDown: () => this.fire(true), onUp: () => this.fire(false) });
    for (const [sel, name] of [['.use', 'use'], ['.reload', 'reload'], ['.map', 'map']]) this.bindTap(zone(sel), () => input.touch.pressed.add(name));
    this.bindTap(zone('.pause'), () => this.onPause());
    this.bindGuns(zone('.next'), this.picker = zone('.guns'));
    // Nothing on the overlay should scroll, zoom or open a context menu.
    root.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  /**
   * Draw the buttons with ui_icons_touch (frames: fire, use, reload, next weapon, map,
   * pause) instead of their words. `frameURL(i)` gives a data URL for frame i.
   */
  icons(frameURL) {
    ['fire', 'use', 'reload', 'next', 'map', 'pause'].forEach((k, i) => {
      this.root.querySelector(`.${k}`).style.setProperty('--icon', `url("${frameURL(i)}")`);
    });
    this.root.classList.add('icons');
  }

  show(on) {
    if (this.root.classList.contains('on') === on) return;
    this.root.classList.toggle('on', on);
    if (!on) this.release();
  }

  /** `owned()` lists the guns to pick from: [{ slot, name, ammo (null: none needed), on, icon }]. */
  guns(owned) { this.owned = owned; }

  /**
   * The weapon button: a tap takes the next gun. Held, it opens a row of them; slide to one and
   * let go, or let go and tap one. The game goes on meanwhile.
   */
  bindGuns(el, picker) {
    let timer = 0;
    const close = () => picker.classList.remove('on');
    this.closeGuns = () => { clearTimeout(timer); timer = 0; close(); };
    const pick = (b) => { this.input.touch.slot = Number(b.dataset.slot); close(); };
    const open = () => {
      timer = 0;
      picker.replaceChildren(...(this.owned?.() || []).map((g) => {
        const b = document.createElement('button');
        b.dataset.slot = g.slot;
        b.title = g.name;
        b.style.setProperty('--icon', `url("${g.icon}")`);
        b.style.backgroundImage = 'var(--icon)';
        b.style.backgroundRepeat = 'no-repeat';
        b.classList.toggle('now', g.on);
        b.classList.toggle('empty', g.ammo === 0);
        b.textContent = g.ammo ?? '';
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); pick(b); });
        return b;
      }));
      picker.classList.add('on');
    };
    const under = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest?.('.guns button');
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      if (picker.classList.contains('on')) { close(); return; }
      timer = setTimeout(open, HOLD);
    });
    el.addEventListener('pointermove', (e) => {
      if (!picker.classList.contains('on')) return;
      const b = under(e);
      for (const x of picker.children) x.classList.toggle('down', x === b);
    });
    el.addEventListener('pointerup', (e) => {
      el.classList.remove('down');
      if (timer) { clearTimeout(timer); timer = 0; this.input.touch.pressed.add('next'); return; }
      const b = picker.classList.contains('on') && under(e);
      if (b) pick(b);
    });
    el.addEventListener('pointercancel', () => { el.classList.remove('down'); clearTimeout(timer); timer = 0; });
  }

  /** Let go of everything, so nothing stays held when the controls hide. */
  release() {
    const t = this.input.touch;
    t.moveX = t.moveY = 0;
    t.fire = false;
    this.moveId = null;
    this.lookIds.clear();
    this.stick.classList.remove('on');
    this.closeGuns();
    this.root.classList.remove('active');
    for (const b of this.root.querySelectorAll('button.down')) b.classList.remove('down');
  }

  fire(on) {
    this.input.touch.fire = on;
    if (on) this.input.touch.pressed.add('fire');
  }

  /** The floating stick: it appears where the thumb lands. */
  bindMove(el) {
    let ox = 0, oy = 0;
    el.addEventListener('pointerdown', (e) => {
      if (this.moveId !== null) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.moveId = e.pointerId;
      this.input.touch.pressed.add('enter'); // a tap continues after a level ends
      ox = e.clientX; oy = e.clientY;
      Object.assign(this.stick.style, { left: `${ox}px`, top: `${oy}px` });
      this.knob.style.transform = '';
      this.stick.classList.add('on');
      this.root.classList.add('active');
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.moveId) return;
      const v = stickVector(e.clientX - ox, e.clientY - oy, STICK_RADIUS);
      this.input.touch.moveX = v.x;
      this.input.touch.moveY = v.y;
      this.knob.style.transform = `translate(${v.x * STICK_RADIUS}px, ${v.y * STICK_RADIUS}px)`;
    });
    const end = (e) => {
      if (e.pointerId !== this.moveId) return;
      this.moveId = null;
      this.input.touch.moveX = this.input.touch.moveY = 0;
      this.stick.classList.remove('on');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  /** Drag to look; several fingers can look at once and their movement adds up. */
  bindLook(el, { onDown = null, onUp = null } = {}) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      this.lookIds.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.input.touch.pressed.add('enter');
      if (onDown) { el.classList.add('down'); onDown(); }
      this.root.classList.add('active');
    });
    el.addEventListener('pointermove', (e) => {
      const last = this.lookIds.get(e.pointerId);
      if (!last) return;
      this.input.touch.lookX += e.clientX - last.x;
      this.input.touch.lookY += e.clientY - last.y;
      last.x = e.clientX; last.y = e.clientY;
    });
    const end = (e) => {
      if (!this.lookIds.delete(e.pointerId)) return;
      if (onUp) { el.classList.remove('down'); onUp(); }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  bindTap(el, action) {
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.classList.add('down');
      action();
    });
    const up = () => el.classList.remove('down');
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('pointerleave', up);
  }
}

/** Thumb offset to a move vector: up to 1 at the rim, with a small dead zone in the middle. */
export function stickVector(dx, dy, radius) {
  const len = Math.hypot(dx, dy);
  if (len < radius * 0.12) return { x: 0, y: 0 };
  const k = Math.min(1, len / radius) / len;
  return { x: dx * k, y: dy * k };
}
