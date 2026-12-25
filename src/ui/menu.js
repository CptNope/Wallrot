// The game's menus: title, pause, settings, levels (with import and export),
// and controls. Plain HTML over the game canvas, so they work with a keyboard,
// a mouse or a screen reader, and can open files.

import { formatLevel } from '../editor/model.js';
import { ACTIONS, keyName, rebind, refuse, resolveBinds } from '../engine/binds.js';
import { PRESET_ORDER, PRESETS } from '../engine/present.js';
import { customLevels, DEFAULT_SETTINGS, progress, store } from '../engine/storage.js';
import { DIFFICULTIES, difficultyKey, difficultyOf } from '../game/difficulty.js';
import { saves } from '../game/save.js';
import { scavengeRecords, unlocks } from '../game/scavenge.js';
import { KITS, ZONES } from '../procgen/kits.js';
import { cleanSeed, newSeed } from '../procgen/rng.js';
import { validateLevel } from '../engine/validate.js';
import { Skin } from './skin.js';

// Keyboard and mouse, besides the keys that can be changed (src/engine/binds.js).
const FIXED_CONTROLS = [
  ['Mouse', 'Look around, up and down (click the game to capture the mouse)'],
  ['Left click', 'Fire'],
  ['1–8, mouse wheel', 'Choose a weapon'],
  ['Esc', 'Pause menu'],
  ['Enter', 'Continue after dying or finishing a level'],
];

const PAD_CONTROLS = [
  ['Left stick', 'Move and strafe (click it: walk)'],
  ['Right stick', 'Turn and look up and down (click it: look straight ahead)'],
  ['Right trigger', 'Fire'],
  ['A', 'Use; continue after a level'],
  ['X', 'Reload'],
  ['Y, LB / RB', 'Next weapon / previous and next'],
  ['Back / View', 'Automap'],
  ['Start / Menu', 'Pause menu'],
  ['D-pad, A, B', 'Move through the menus, choose, go back'],
];

const TOUCH_CONTROLS = [
  ['Left side', 'Put a thumb down anywhere: a stick appears. Push to move'],
  ['Right side', 'Drag to look'],
  ['FIRE', 'Hold to shoot; slide your thumb on it to aim while firing'],
  ['USE, RELOAD', 'The hand opens doors and works switches; the magazine reloads'],
  ['GUN', 'Tap for the next gun. Hold to choose: slide to one and let go, or tap it'],
  ['MAP, II', 'Automap, pause'],
];

const PAD_NAV = { 12: 'up', 13: 'down', 14: 'left', 15: 'right', 0: 'a', 1: 'b', 9: 'start' };

function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e[k] = v;
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k);
  return e;
}

/** How long ago a time was, roughly: "5 minutes ago". */
export function ago(at, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  const say = (n, unit) => `${n} ${unit}${n === 1 ? '' : 's'} ago`;
  return m < 1 ? 'just now' : m < 60 ? say(m, 'minute') : m < 1440 ? say(Math.round(m / 60), 'hour') : say(Math.round(m / 1440), 'day');
}

export class Menu {
  /**
   * @param game  the running game: settings, levels, assetIds, audio, and the actions
   *              newGame, continueGame, startLevel, resume, restart, quitToTitle,
   *              applySettings, openEditor
   */
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.stack = [];
    this.note = null; // { text, kind } shown on the levels screen after an import
    // The menus wear the game's UI art and pixel font (?plainmenus for the unstyled HTML).
    this.skin = game.assets && !new URLSearchParams(location.search).has('plainmenus') ? new Skin(game.assets, root) : null;
    addEventListener('keydown', (e) => this.onKey(e), true);
    this.binding = null; // the action waiting for a key, on the Controls screen
    this.bindNote = '';
    navigator.keyboard?.getLayoutMap?.().then((m) => { this.layout = m; }, () => {});
    root.addEventListener('focusin', (e) => {
      if (e.target.matches('button, input, select') && this.pointerFocus !== e.target) this.sound('ui_move');
      this.pointerFocus = null;
    });
    root.addEventListener('pointerdown', (e) => { this.pointerFocus = e.target.closest('button, input, select'); });
  }

  get isOpen() {
    return this.stack.length > 0;
  }

  get screen() {
    return this.stack[this.stack.length - 1] || null;
  }

  open(screen) {
    this.stack = [screen];
    this.saved = null; // what the pause menu says about Save game
    this.render();
  }

  push(screen) {
    this.sound('ui_select');
    this.stack.push(screen);
    this.render();
  }

  back() {
    if (this.stack.length > 1) {
      this.sound('ui_back');
      this.stack.pop();
      this.render();
    } else if (this.screen === 'pause') {
      this.game.resume();
    } else if (this.screen === 'ending') {
      this.open('title');
    } else if (this.screen === 'runEnd') {
      this.game.quitToTitle();
      this.push('scavenge');
    }
    // The floor screen has no way back: extract or go deeper.
  }

  close() {
    this.stack = [];
    this.root.classList.remove('open');
    this.root.replaceChildren();
  }

  sound(id) {
    this.game.audio.play(id, { volume: 0.6 });
  }

  onKey(e) {
    if (!this.isOpen) return;
    if (this.binding && this.screen === 'controls') { this.takeKey(e); return; }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.back();
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.moveFocus(e.key === 'ArrowDown' ? 1 : -1);
    }
  }

  /** Move focus to the next or previous control. */
  moveFocus(step) {
    const items = [...this.root.querySelectorAll('button:not([disabled]), input, select')];
    if (!items.length) return;
    const i = items.indexOf(document.activeElement);
    items[(i + step + items.length) % items.length].focus();
  }

  /** A gamepad button (PAD index) while a menu is open: the d-pad moves, A chooses, B goes back. */
  pad(button) {
    if (!this.isOpen) return;
    const what = PAD_NAV[button];
    const f = document.activeElement;
    if (what === 'up' || what === 'down') this.moveFocus(what === 'down' ? 1 : -1);
    else if (what === 'left' || what === 'right') {
      const step = what === 'right' ? 1 : -1;
      if (f?.type === 'range') {
        f.value = Number(f.value) + step * Number(f.step || 1);
        f.dispatchEvent(new Event('input'));
        f.dispatchEvent(new Event('change'));
      } else if (f?.parentElement?.classList.contains('segmented')) {
        const sib = step > 0 ? f.nextElementSibling : f.previousElementSibling;
        if (sib) { sib.focus(); sib.click(); }
      } else this.moveFocus(step);
    } else if (what === 'a') {
      if (f && this.root.contains(f) && f.type !== 'range' && f.type !== 'text') f.click();
    } else if (what === 'b' || (what === 'start' && this.screen === 'pause')) this.back();
  }

  render() {
    const build = {
      title: () => this.title(), ending: () => this.ending(), pause: () => this.pause(), settings: () => this.settings(), levels: () => this.levelsScreen(), controls: () => this.controls(),
      difficulty: () => this.difficultyScreen(), scavenge: () => this.scavengeScreen(), floor: () => this.floorScreen(), runEnd: () => this.runEndScreen(),
    }[this.screen];
    if (this.screen !== 'controls') { this.binding = null; this.bindNote = ''; }
    // Drawn again after a choice on the same screen: stay where the player was.
    const old = this.root.firstElementChild, same = old && this.root.dataset.screen === this.screen;
    const controls = (p) => [...p.querySelectorAll('button, input, select')];
    const at = same ? { i: controls(old).indexOf(document.activeElement), top: old.scrollTop, root: this.root.scrollTop } : null;
    const panel = build();
    this.root.replaceChildren(panel);
    this.root.classList.add('open');
    this.root.dataset.screen = this.screen;
    this.skin?.dress(panel);
    // Focus the first control, so the keyboard works straight away.
    const kept = at && controls(panel)[at.i];
    (kept || panel.querySelector('[autofocus]') || panel.querySelector('button, input, select'))?.focus({ preventScroll: true });
    if (at) { panel.scrollTop = at.top; this.root.scrollTop = at.root; }
  }

  // ---------------------------------------------------------------- screens
  button(label, onclick, { quiet = false, ...attrs } = {}) {
    return el('button', { type: 'button', ...attrs, onclick: (e) => { if (!quiet) this.sound('ui_select'); onclick(e); } }, label);
  }

  title() {
    const g = this.game;
    const saved = progress.get();
    const savedLevel = saved && g.levels.find((l) => l.id === saved.levelId);
    return el('div', { class: 'panel title' },
      g.hasLogo ? null : el('h1', {}, 'WALLROT'),
      el('p', { class: 'tag' }, 'Cross the dead city. Reach the wall.'),
      el('nav', {},
        savedLevel ? this.button(`Continue: ${savedLevel.name}`, () => g.continueGame(), { autofocus: true, quiet: true }) : null,
        this.loadButton(),
        this.button('New game', () => this.push('difficulty'), { autofocus: !savedLevel, quiet: true }),
        this.button(saves.get('run') ? 'Scavenge: run waiting' : 'Scavenge', () => this.push('scavenge'), { quiet: true }),
        this.button('Levels', () => this.push('levels'), { quiet: true }),
        g.input.touchscreen ? null : this.button('Level editor', () => g.openEditor()), // it needs a mouse
        this.button('Settings', () => this.push('settings'), { quiet: true }),
        this.button('Controls', () => this.push('controls'), { quiet: true }),
        this.button('Intro', () => g.playIntro())),
      g.artCount.done < g.artCount.total ? el('p', { class: 'foot' }, `Art: ${g.artCount.done} of ${g.artCount.total} images finished`) : null);
  }

  /** Load save, with the level and how long ago; nothing if there's no save. */
  loadButton() {
    const s = saves.get('manual');
    return s ? this.button(`Load save: ${s.levelName}`, () => this.game.loadSave(), { quiet: true, title: `Saved ${ago(s.at)}` }) : null;
  }

  /** New game asks how hard. The last choice has the focus, so Enter twice still starts a game. */
  difficultyScreen() {
    const g = this.game, now = difficultyKey(g.settings.difficulty);
    return el('div', { class: 'panel' },
      el('h2', {}, 'New game'),
      progress.get() ? el('p', { class: 'hint' }, 'This replaces your saved campaign.') : null,
      el('nav', {}, Object.entries(DIFFICULTIES).flatMap(([key, d]) => [
        this.button(d.name, () => g.newGame(key), { quiet: true, autofocus: key === now, 'aria-describedby': `about-${key}` }),
        el('p', { class: 'hint', id: `about-${key}` }, d.about),
      ])),
      el('p', { class: 'hint' }, 'You can change this at any time in Settings.'),
      el('nav', { class: 'row' }, this.button('Back', () => this.back(), { quiet: true })));
  }

  /** The Easy / Normal / Hard row, on the settings and Scavenge screens. */
  difficultyRow() {
    const g = this.game, now = difficultyKey(g.settings.difficulty);
    return el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Difficulty' },
      Object.entries(DIFFICULTIES).map(([key, d]) => this.button(d.name, () => { g.settings.difficulty = key; g.applySettings(); this.render(); },
        { role: 'radio', 'aria-checked': String(key === now), class: key === now ? 'on' : '' })));
  }

  ending() {
    const g = this.game;
    return el('div', { class: 'panel wide ending' },
      el('h2', {}, 'Beyond the wall'),
      el('p', { class: 'story' }, 'The Hive Heart is dead, and the Bloom goes still around it. On the old helipad the evac rotors flatten the dead grass.'),
      el('p', { class: 'story' }, 'Eleven years after the Rot, you are the last one out of the city.'),
      el('p', { class: 'tag' }, 'Thanks for playing Wallrot.'),
      el('nav', {},
        this.button('Back to title', () => this.open('title'), { autofocus: true }),
        this.button('Play again', () => this.push('difficulty'), { quiet: true }),
        this.button('Levels', () => this.push('levels'), { quiet: true })));
  }

  pause() {
    const g = this.game;
    const run = g.run;
    return el('div', { class: 'panel' },
      el('h2', {}, 'Paused'),
      el('p', { class: 'tag' }, g.levelName || ''),
      run ? el('p', { class: 'hint' }, `Scavenge run, seed ${run.seed}. ${run.score.toLocaleString('en-US')} points from cleared floors, not banked yet. Quit or close the tab and the run waits for you under Scavenge. Abandoning loses it.`) : null,
      el('nav', {},
        this.button('Resume', () => g.resume(), { autofocus: true, quiet: true }),
        g.canSave ? this.button('Save game', () => {
          this.saved = g.saveGame('manual') ? 'Saved.' : 'Couldn\'t save: this browser is blocking storage, or it\'s full.';
          this.render();
        }) : null,
        this.saved ? el('p', { class: 'hint', role: 'status' }, this.saved) : null,
        run ? null : this.loadButton(),
        run ? this.button('Abandon run', () => g.loseRun()) : this.button('Restart level', () => g.restart()),
        this.button('Levels', () => this.push('levels'), { quiet: true }),
        this.button('Settings', () => this.push('settings'), { quiet: true }),
        this.button('Controls', () => this.push('controls'), { quiet: true }),
        g.input.touchscreen ? null : this.button('Level editor', () => g.openEditor()), // it needs a mouse
        this.button('Quit to title', () => g.quitToTitle())),
      g.canSave ? el('p', { class: 'hint' }, 'Your place is kept when you pause, quit or close the tab. Continue picks it up.') : null);
  }

  settings() {
    const g = this.game;
    const s = g.settings;
    const set = (k, v) => { s[k] = v; g.applySettings(); };
    const slider = (label, key, min, max, step, fmt) => {
      const out = el('output', {}, fmt(s[key]));
      const input = el('input', { type: 'range', min, max, step, 'aria-label': label });
      input.value = s[key];
      input.oninput = () => {
        set(key, Number(input.value));
        if (this.skin) this.skin.set(out, fmt(s[key])); else out.textContent = fmt(s[key]);
      };
      input.onchange = () => { if (key === 'sfx' || key === 'master') g.audio.play('pickup_item'); };
      return el('label', { class: 'setting' }, el('span', {}, label), input, out);
    };
    const toggle = (label, key, hint) => {
      const input = el('input', { type: 'checkbox' });
      input.checked = Boolean(s[key]);
      input.onchange = () => set(key, input.checked);
      return el('label', { class: 'setting toggle' }, el('span', {}, label, hint ? el('small', {}, hint) : null), input);
    };
    const pct = (v) => `${Math.round(v * 100)}%`;
    const video = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Video preset' },
      PRESET_ORDER.map((p) => {
        const b = this.button(PRESETS[p].label || p, () => { set('video', p); this.render(); }, { role: 'radio', 'aria-checked': String(s.video === p), class: s.video === p ? 'on' : '' });
        return b;
      }));
    const help = { arcade: 'Sharp pixels that fill the screen, glow on lights and fire, scanlines.', clean: 'Sharp pixels that fill the screen, nothing else.', off: 'Whole-number scaling with black borders, the original look.' };
    const scales = ['auto', 1, 2, 3, 4];
    const res = (n) => `${384 * n}×${216 * n}`;
    const scaleRow = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Render resolution' },
      scales.map((v) => this.button(v === 'auto' ? 'Auto' : `${v}×`, () => { set('renderScale', v); this.render(); },
        { role: 'radio', 'aria-checked': String(s.renderScale === v), class: s.renderScale === v ? 'on' : '', title: v === 'auto' ? 'Pick the highest that runs smoothly' : res(v) })));
    const arts = [['auto', 'Auto'], ['classic', 'Classic'], ['high', 'High']];
    const artRow = el('div', { class: 'segmented', role: 'radiogroup', 'aria-label': 'Art detail' },
      arts.map(([v, label]) => this.button(label, () => { set('artDetail', v); this.render(); },
        { role: 'radio', 'aria-checked': String(s.artDetail === v), class: s.artDetail === v ? 'on' : '', disabled: !g.hd && v !== 'classic' ? '' : null })));
    const inUse = g.artDetail === 'high'
      ? (g.artLoading || g.assets.detailPending.size ? 'High-res art is loading…' : g.world ? `High-res art in use (${Math.round(g.artMegabytes())} MB of memory for this level).` : 'High-res art in use.')
      : 'Classic art in use.';
    const artHint = !g.hd ? 'This copy of the game has no high-res art (assets-hd/).'
      : `${{ auto: 'Auto uses the high-res art unless this device is short on memory.', classic: 'The original 64 × 64 pixel art.', high: 'The art at up to 4× the detail, cut from the original generations, and calm instead of shimmering in the distance. Sharpest at render resolution 3× or 4×.' }[s.artDetail]} ${inUse}`;
    const now = g.renderer.scale;
    const scaleHint = s.renderScale === 'auto'
      ? `Auto picks the sharpest the computer can draw at full speed, up to your screen's resolution. Right now: ${now}× (${res(now)}).`
      : `${res(s.renderScale)}. ${{ 1: 'The original look: chunky, and distant walls and sprites lose detail.', 2: 'Clearer at a distance; light on any computer.', 3: 'Sharp; wants a reasonably fast computer.', 4: 'Sharpest; can drop below 60 fps on slower computers.' }[s.renderScale]}`;
    return el('div', { class: 'panel wide' },
      el('h2', {}, 'Settings'),
      el('h3', {}, 'Video'),
      el('p', { class: 'label' }, 'Look'),
      video,
      el('p', { class: 'hint' }, help[s.video] || ''),
      el('p', { class: 'label' }, 'Render resolution'),
      scaleRow,
      el('p', { class: 'hint' }, scaleHint, ' The status bar and weapon keep their pixel-art size.', g.presenter.webgl ? '' : ' (This browser has no WebGL, so the picture is shown at 1×.)'),
      el('p', { class: 'label' }, 'Art detail'),
      artRow,
      el('p', { class: 'hint' }, artHint),
      el('h3', {}, 'Sound'),
      g.audio.ctx ? null : el('p', { class: 'hint' }, 'Sound starts after your first click or key press.'),
      slider('Master volume', 'master', 0, 1, 0.05, pct),
      slider('Effects', 'sfx', 0, 1, 0.05, pct),
      slider('Music', 'music', 0, 1, 0.05, pct),
      toggle('Sound subtitles', 'captions', 'Growls, gunfire, doors and other sounds as text, with where they come from'),
      el('h3', {}, 'Controls'),
      slider(g.input.touchscreen ? 'Look sensitivity' : 'Mouse sensitivity', 'sensitivity', 0.2, 3, 0.1, (v) => `${v.toFixed(1)}×`),
      toggle(g.input.touchscreen ? 'Invert up/down' : 'Invert mouse up/down', 'invertY'),
      toggle('Aim help', 'aimHelp', 'On a touchscreen or gamepad: the view slows as you cross an enemy, and eases onto one while you shoot'),
      g.input.touchscreen && navigator.vibrate ? toggle('Vibration', 'vibrate', 'A buzz when you\'re hit') : null,
      g.input.touchscreen ? null : el('nav', {}, this.button('Change keys', () => this.push('controls'), { quiet: true })),
      toggle('View bob', 'viewBob', 'The view and weapon sway as you walk'),
      toggle('Reduce flashing', 'calm', 'No muzzle flash or flickering lights, and a fainter red when you\'re hit'),
      el('h3', {}, 'Game'),
      el('p', { class: 'label' }, 'Difficulty'),
      this.difficultyRow(),
      el('p', { class: 'hint' }, difficultyOf(s.difficulty).about, g.run ? ` This Scavenge run stays on ${difficultyOf(g.run.difficulty).name}.` : ''),
      toggle('Invincible', 'god', 'Take no damage. For exploring and testing levels'),
      toggle('Show FPS', 'showFps'),
      el('nav', { class: 'row' },
        this.button('Reset to defaults', () => { Object.assign(s, DEFAULT_SETTINGS); g.applySettings(); this.render(); }),
        this.button('Back', () => this.back(), { quiet: true })));
  }

  /** A key pressed while an action waits for one: use it, say why not, or Esc to leave it as it was. */
  takeKey(e) {
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const s = this.game.settings, action = this.binding, no = e.key === 'Escape' ? null : refuse(e.code);
    if (no) { this.bindNote = no; this.render(); return; }
    this.binding = null;
    this.bindNote = '';
    if (e.key !== 'Escape') {
      const before = resolveBinds(s.binds);
      s.binds = rebind(s.binds, action, e.code);
      this.game.applySettings();
      const now = resolveBinds(s.binds), lost = Object.keys(ACTIONS).filter((a) => before[a].length && !now[a].length);
      if (lost.length) this.bindNote = `${lost.map((a) => ACTIONS[a]).join(', ')}: no key now.`;
      this.sound('ui_select');
    }
    this.render();
  }

  /** The keys that can be changed: press the button, then the new key. */
  keyRows() {
    const binds = resolveBinds(this.game.settings.binds);
    return Object.entries(ACTIONS).map(([action, label]) => {
      const waiting = this.binding === action, keys = binds[action].map((c) => keyName(c, this.layout)).join(' or ') || 'Not set';
      const note = this.bindAt === action ? this.bindNote || (waiting ? 'Press the new key, or Esc to keep the old one.' : '') : '';
      return el('div', { class: 'setting bind' }, el('span', {}, label, note ? el('small', { role: 'status' }, note) : null),
        this.button(waiting ? 'Press key' : keys, () => { this.binding = waiting ? null : action; this.bindAt = action; this.bindNote = ''; this.render(); },
          { quiet: true, class: waiting ? 'on' : '', 'aria-label': waiting ? `${label}: press a key, or Escape to cancel` : `${label}: ${keys}. Change` }));
    });
  }

  controls() {
    const s = this.game.settings;
    const table = (head, rows) => el('section', {}, el('h3', {}, head),
      el('table', {}, el('tbody', {}, rows.map(([k, v]) => el('tr', {}, el('th', {}, k), el('td', {}, v))))));
    const touch = table('Touchscreen', TOUCH_CONTROLS), pad = table('Gamepad', PAD_CONTROLS);
    const keys = () => [
      el('h3', {}, 'Keys'),
      el('p', { class: 'hint' }, 'Choose a key to change it.'),
      ...this.keyRows(),
      el('nav', { class: 'row' }, this.button('Reset keys', () => { s.binds = null; this.binding = null; this.bindNote = ''; this.game.applySettings(); this.render(); }, { disabled: s.binds ? null : '' })),
      table('Mouse and other keys', FIXED_CONTROLS),
    ];
    // What's in your hands comes first; on a phone there are no keys to change.
    return el('div', { class: 'panel wide' },
      el('h2', {}, 'Controls'),
      this.game.input.touchscreen ? [touch, pad] : [...keys(), pad, touch],
      el('nav', {}, this.button('Back', () => this.back(), { autofocus: true, quiet: true })));
  }

  levelsScreen() {
    const g = this.game;
    const custom = customLevels.list();
    const row = (name, id, actions) => el('li', {}, el('span', { class: 'name' }, name, el('small', {}, id)), el('span', { class: 'actions' }, actions));
    const file = el('input', { type: 'file', accept: '.json,application/json', multiple: true, hidden: true });
    file.onchange = () => this.importFiles([...file.files]);
    return el('div', { class: 'panel wide' },
      el('h2', {}, 'Levels'),
      this.note ? el('p', { class: `note ${this.note.kind}`, role: 'status' }, this.note.text) : null,
      el('h3', {}, 'Campaign'),
      el('ul', { class: 'levels' }, g.levels.map((l, i) => row(`${i + 1}. ${l.name}`, l.id, [
        this.button('Play', () => g.startLevel(l.id), { quiet: true }),
        this.button('Edit', () => g.openEditor(`?level=${encodeURIComponent(l.id)}`)),
        this.button('Export', () => this.exportLevel(l.id)),
      ]))),
      el('h3', {}, 'Your levels'),
      el('p', { class: 'hint' }, 'Kept in this browser. Import a level file, or use “Add to game” in the editor. Export to share one or to add it to the campaign.'),
      custom.length
        ? el('ul', { class: 'levels' }, custom.map(({ json, source }) => row(json.name || json.id, `${json.id} · ${source === 'editor' ? 'from the editor' : 'imported'}`, [
          this.button('Play', () => g.startLevel(`@custom:${json.id}`), { quiet: true }),
          this.button('Edit', () => g.openEditor(`?custom=${encodeURIComponent(json.id)}`)),
          this.button('Export', () => this.download(json)),
          this.button('Delete', () => {
            if (!confirm(`Delete "${json.name || json.id}" from this browser?`)) return;
            customLevels.remove(json.id);
            this.note = { text: `Deleted ${json.id}.`, kind: 'ok' };
            this.render();
          }),
        ])))
        : el('p', { class: 'empty' }, 'None yet.'),
      file,
      el('nav', { class: 'row' },
        this.button('Import level file…', () => file.click()),
        this.button('Open the editor', () => g.openEditor()),
        this.button('Back', () => { this.note = null; this.back(); }, { quiet: true })));
  }

  // ---------------------------------------------------------------- scavenge
  scavengeScreen() {
    const g = this.game;
    const open = g.scavengeZones();
    this.seed ??= newSeed();
    const seedInput = el('input', { type: 'text', value: this.seed, maxlength: 12, spellcheck: 'false', autocomplete: 'off', 'aria-label': 'Seed' });
    seedInput.oninput = () => { this.seed = cleanSeed(seedInput.value); };
    seedInput.onchange = () => { seedInput.value = this.seed; };
    const last = store.get('wallrot.scavenge.last');
    const firstOpen = ZONES.find((z) => z === last && open.has(z)) || ZONES.find((z) => open.has(z));
    const fmt = (n) => n.toLocaleString('en-US');
    const best = scavengeRecords.list();
    const waiting = saves.get('run');
    return el('div', { class: 'panel wide' },
      el('h2', {}, 'Scavenge'),
      el('p', { class: 'hint' }, 'Generated floors in a zone you have reached in the campaign. At each floor\'s exit, extract to bank your score, or go deeper with your gear for more points and worse odds. Die, and the run\'s score is lost.'),
      waiting ? [
        el('h3', {}, 'Your run'),
        el('ul', { class: 'levels' }, el('li', {},
          el('span', { class: 'name' }, `${KITS[waiting.run.zone].name}, ${waiting.result ? `floor ${waiting.run.depth - 1} cleared` : `floor ${waiting.run.depth}`}`,
            el('small', {}, `${fmt(waiting.run.score)} points not banked · ${difficultyOf(waiting.run.difficulty).name} · seed ${waiting.run.seed} · left ${ago(waiting.at)}`)),
          el('span', { class: 'actions' }, this.button('Continue run', () => g.resumeRun(), { quiet: true, autofocus: true })))),
        el('p', { class: 'hint' }, 'Starting a new run gives this one up.'),
        el('h3', {}, 'New run'),
      ] : null,
      el('div', { class: 'seed' }, el('span', { class: 'label' }, 'Seed'), seedInput,
        this.button('New seed', () => { this.seed = newSeed(); this.render(); })),
      el('p', { class: 'hint' }, 'The same seed and zone always give the same floors: share one to race a friend.'),
      el('p', { class: 'label' }, 'Difficulty'),
      this.difficultyRow(),
      el('p', { class: 'hint' }, `${difficultyOf(g.settings.difficulty).about} Points ×${difficultyOf(g.settings.difficulty).score}.`),
      el('h3', {}, 'Zones'),
      el('ul', { class: 'levels' }, ZONES.map((z) => {
        const level = unlocks.levelFor(z, g.levels);
        const ok = open.has(z);
        return el('li', {}, el('span', { class: 'name' }, KITS[z].name, el('small', {}, ok ? z : `Reach ${level?.name || z} in the campaign`)),
          el('span', { class: 'actions' }, this.button(ok ? 'Start run' : 'Locked', () => g.startScavenge(z, this.seed || newSeed()),
            { quiet: true, disabled: ok ? null : '', autofocus: !waiting && z === firstOpen ? '' : null })));
      })),
      el('h3', {}, 'Best runs'),
      best.length
        ? el('table', {}, el('tbody', {}, best.map((r, i) => el('tr', {},
          el('th', {}, `${i + 1}. ${fmt(r.score)}`),
          el('td', {}, `${KITS[r.zone]?.name || r.zone} · ${r.floors} floor${r.floors === 1 ? '' : 's'} · ${difficultyOf(r.difficulty).name} · seed ${r.seed} · ${new Date(r.at).toLocaleDateString()}`)))))
        : el('p', { class: 'empty' }, 'No extracted runs yet.'),
      el('nav', { class: 'row' }, this.button('Back', () => this.back(), { quiet: true })));
  }

  floorScreen() {
    const g = this.game, run = g.run, s = g.floorResult;
    const fmt = (n) => n.toLocaleString('en-US');
    const cleared = run.depth - 1;
    const line = (k, v) => el('tr', {}, el('th', {}, k), el('td', {}, v));
    return el('div', { class: 'panel' },
      el('h2', {}, `Floor ${cleared} cleared`),
      el('p', { class: 'tag' }, `${run.zoneName} · seed ${run.seed}`),
      el('table', {}, el('tbody', {},
        line(`Floor ${cleared}`, `+${fmt(s.clear)}`),
        line('Kills', `+${fmt(s.kills)}`),
        s.secrets ? line('Secrets', `+${fmt(s.secrets)}`) : null,
        line('Run total', fmt(run.score)))),
      el('p', { class: 'hint' }, `Extract now to bank ${fmt(run.score)} points. Floor ${run.depth} is bigger and meaner, and dying there loses everything.`),
      el('nav', {},
        this.button(`Go deeper: floor ${run.depth}`, () => g.goDeeper(), { autofocus: true, quiet: true }),
        this.button(`Extract with ${fmt(run.score)}`, () => g.extract())));
  }

  runEndScreen() {
    const g = this.game, r = g.runResult;
    const fmt = (n) => n.toLocaleString('en-US');
    const run = r.run;
    const again = () => { g.quitToTitle(); g.startScavenge(run.zone, run.seed); };
    return el('div', { class: 'panel' },
      el('h2', {}, r.extracted ? 'Extracted' : 'Run lost'),
      el('p', { class: 'tag' }, `${run.zoneName} · seed ${run.seed}`),
      r.extracted
        ? el('p', { class: 'story' }, `You got out with ${fmt(run.score)} points after ${run.depth - 1} floor${run.depth === 2 ? '' : 's'} and ${run.kills} kills.`)
        : el('p', { class: 'story' }, `You died on floor ${run.depth}.${r.lost ? ` ${fmt(r.lost)} points lost.` : ''}`),
      r.extracted ? el('p', { class: 'hint' }, r.place ? `Number ${r.place} of your best runs.` : 'Not in your ten best runs.') : null,
      el('nav', {},
        this.button('New run', () => { g.quitToTitle(); this.push('scavenge'); }, { autofocus: true, quiet: true }),
        this.button('Same seed again', () => again(), { quiet: true }),
        this.button('Title', () => g.quitToTitle(), { quiet: true })));
  }

  // ---------------------------------------------------------------- import and export
  async importFiles(files) {
    const g = this.game;
    const done = [], failed = [];
    for (const f of files) {
      try {
        const json = JSON.parse(await f.text());
        if (!json || typeof json !== 'object' || !Array.isArray(json.size) || !json.id) throw new Error("it isn't a Wallrot level (no id or size)");
        const problems = validateLevel(json, g.assetIds);
        const errors = problems.filter((p) => p.severity === 'error');
        const kinds = [...new Set(errors.map((p) => p.message))];
        if (errors.length) throw new Error(`${errors.length} problem${errors.length === 1 ? '' : 's'}, such as: ${kinds.slice(0, 2).join('; ')}. Open it in the editor to see and fix them`);
        const replacing = customLevels.get(json.id);
        if (replacing && !confirm(`Replace your level "${json.id}" with the one in ${f.name}?`)) continue;
        if (!customLevels.put(json, 'import')) throw new Error('browser storage is full or turned off');
        done.push(json.name || json.id);
      } catch (err) {
        failed.push(`${f.name}: ${err.message}`);
      }
    }
    this.note = failed.length
      ? { text: `${done.length ? `Imported ${done.join(', ')}. ` : ''}Couldn't import ${failed.join(' | ')}`, kind: 'error' }
      : { text: `Imported ${done.join(', ')}.`, kind: 'ok' };
    this.sound(failed.length ? 'door_locked' : 'pickup_key');
    this.render();
  }

  async exportLevel(id) {
    const entry = this.game.levels.find((l) => l.id === id);
    const json = await (await fetch(entry.file)).json();
    this.download(json);
  }

  download(json) {
    const url = URL.createObjectURL(new Blob([formatLevel(json)], { type: 'application/json' }));
    const a = el('a', { href: url, download: `${json.id}.json` });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
