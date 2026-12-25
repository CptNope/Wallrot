// Entry point: loads the manifest, shows the title menu, and runs a fixed-step loop.
//
// URL options (everything here is also in the Settings and Levels menus):
//   ?level=z1_main_street   start straight on a level from levels/index.json
//   ?level=@editor          play the level the editor just handed over (its Playtest button)
//   ?level=@custom:<id>     play a level kept in this browser (imported, or sent from the editor)
//   ?placeholders=1         skip PNG loading and draw every asset as a placeholder
//   ?god=1                  the player takes no damage (same as Settings → Invincible)
//   ?video=arcade|clean|off  screen filter preset for this visit
//   ?scale=1..4|auto        render resolution for this visit
//   ?intro=1                play the story intro straight away (it plays before the first New game anyway)
//   ?capture=1              no frame loop: tools/capture/ steps the game frame by frame and records it

import { AudioSystem } from './audio/audio.js';
import { ASSET_ROOT, TICK } from './config.js';
import { AssetStore, browserImageLoader, setCalm } from './engine/assets.js';
import { detailSource } from './engine/detail-source.js';
import { detailBytes } from './engine/detail.js';
import { P } from './engine/color.js';
import { textWidth } from './engine/font.js';
import { Input } from './engine/input.js';
import { PRESETS, Presenter } from './engine/present.js';
import { Renderer } from './engine/renderer.js';
import { customLevels, loadSettings, progress, saveSettings, store, renamedLevel } from './engine/storage.js';
import { Enemy } from './game/entities.js';
import { levelPrint, saves, unpackWorld } from './game/save.js';
import { difficultyKey, difficultyOf } from './game/difficulty.js';
import { ScavengeRun, scavengeRecords, unlocks } from './game/scavenge.js';
import { generatorContext } from './procgen/generate.js';
import { Hud } from './game/hud.js';
import { World } from './game/world.js';
import { Menu } from './ui/menu.js';
import { TouchControls } from './ui/touch.js';
import { PAD } from './engine/input.js';
import { INTRO_CARDS, Intro } from './ui/intro.js';
import { TITLE_IDS, TitleScene } from './ui/title-scene.js';
import { helpAim } from './game/aim.js';
import { WEAPONS } from './game/defs.js';
import { MENU_IDS, url as textureURL } from './ui/skin.js';
import { FAVICON_IDS, setFavicon } from './ui/favicon.js';

const params = new URLSearchParams(location.search);
const canvas = document.getElementById('screen');

const fetchJson = async (path) => {
  const res = await fetch(ASSET_ROOT + path);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return res.json();
};

// Sounds worth rendering before they're first needed.
const PRELOAD_SOUNDS = ['pistol', 'shotgun', 'shotgun_pump', 'axe_swing', 'axe_hit', 'reload', 'reload_shells', 'flesh_hit', 'impact',
  'player_pain', 'pickup_item', 'pickup_health', 'pickup_weapon', 'door_open', 'door_close', 'zombie_wake', 'zombie_pain', 'zombie_die',
  'zombie_attack', 'runner_wake', 'ui_move', 'ui_select', 'ui_back'];

class Game {
  constructor(assets, levels, hd = null) {
    this.assets = assets;
    this.levels = levels;
    this.hd = hd; // the high-res art set (assets-hd/), or null if this copy has none
    this.artDetail = 'classic'; // what's in use: 'classic' or 'high'
    this.run = null; // the Scavenge run in progress (src/game/scavenge.js)
    this.runResult = null; // how the last run ended, for the menu
    this.floorResult = null; // the last cleared floor's score, for the menu
    this.unlockAll = params.get('unlock') === 'all';
    this.artLoading = null;
    this.assetIds = new Set(assets.manifest.assets.map((a) => a.id));
    this.settings = loadSettings();
    if (params.get('video') && PRESETS[params.get('video')]) this.settings.video = params.get('video');
    this.capture = params.has('capture'); // driven frame by frame by tools/capture/, not by the browser
    this.presenter = new Presenter(canvas, PRESETS[this.settings.video] ? this.settings.video : 'arcade', { readable: this.capture });
    this.audio = new AudioSystem({ root: ASSET_ROOT });
    if (['auto', 'classic', 'high'].includes(params.get('art'))) this.settings.artDetail = params.get('art');
    if (params.get('scale')) this.settings.renderScale = params.get('scale') === 'auto' ? 'auto' : Number(params.get('scale'));
    this.renderer = new Renderer(this.settings.renderScale === 'auto' ? 2 : this.settings.renderScale);
    this.auto = { ms: 0, n: 0, t: 0, ceiling: 4 };
    this.hud = new Hud();
    this.input = new Input(canvas);
    this.menu = new Menu(this, document.getElementById('menu'));
    this.world = null;
    this.mode = 'title'; // title | intro | loading | ready (waiting for the mouse) | playing | paused
    this.intro = null; // the story intro while it plays (src/ui/intro.js)
    this.titleScene = new TitleScene(assets);
    this.titleT = 0;
    this.acc = 0;
    this.last = performance.now();
    this.fps = { frames: 0, t: 0, value: 0 };
    this.beat = 0;
    this.threatT = 0;
    // The stand-in title art already shows the name; real title art leaves it to ui_logo or the menu heading.
    this.hasLogo = !assets.frame('ui_logo').placeholder || assets.frame('ui_title_bg').placeholder;
    this.artCount = { done: 0, total: 0 };
    this.applySettings(false);

    // Browsers only allow sound after a click or key press.
    const unlock = () => {
      if (!this.audio.unlock()) return;
      this.audio.preload(PRELOAD_SOUNDS);
      this.audio.playMusic(this.mode === 'title' ? 'title' : this.world?.level.zone || 'Z1');
      this.audio.duck(this.mode !== 'playing');
    };
    addEventListener('pointerdown', unlock, true);
    addEventListener('keydown', unlock, true);

    // Esc while waiting for a click opens the pause menu (while playing, the browser's Esc releases the mouse, which pauses).
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.mode === 'ready' && !this.menu.isOpen) this.pause(); });
    // During the intro: Esc skips it, any other key or a click skips a card.
    addEventListener('keydown', (e) => {
      if (this.mode !== 'intro' || e.repeat) return;
      e.preventDefault();
      if (e.key === 'Escape') this.intro.finish(); else this.intro.next();
    });
    canvas.addEventListener('pointerdown', () => { if (this.mode === 'intro') this.intro.next(); });
    canvas.addEventListener('click', () => {
      if (this.mode === 'ready' || (this.mode === 'paused' && !this.menu.isOpen)) {
        this.input.lock();
        if (this.input.direct) this.play(); // a tap: no mouse to capture
      }
    });
    document.addEventListener('pointerlockchange', () => {
      if (this.input.locked) {
        if (this.world && (this.mode === 'ready' || this.mode === 'paused')) this.play();
      } else if (this.mode === 'playing' && !this.input.direct) this.pause();
    });
    // Switching apps or tabs pauses (on a phone there's no Esc).
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'playing') this.pause(); });
    // The tab is closing or reloading: keep the place.
    addEventListener('pagehide', () => { if (this.mode !== 'title') this.keepPlace(); });
    this.touch = new TouchControls(this.input, () => { if (this.mode === 'playing') this.pause(); });
    this.touch.icons((i) => textureURL(assets.frame('ui_icons_touch', null, i)));
    if (this.input.touchscreen) assets.load(WEAPONS.map((w) => w.id.replace('wpn_', 'wpk_'))); // for the row of guns to pick from
    this.touch.guns(() => WEAPONS.filter((w) => this.world?.player.owned.has(w.id)).map((w) => {
      const p = this.world.player, ammo = w.ammo ? (w.mag ? p.mag[w.id] : 0) + p.ammo[w.ammo] : null;
      return { slot: w.slot, name: w.name, ammo, on: w.id === p.weapon, icon: textureURL(assets.frame(w.id.replace('wpn_', 'wpk_'))) };
    }));
    window.wallrot = this; // handy from the dev console
  }

  /** A phone buzzes when you're hit, longer for a harder hit. */
  buzz(damage) {
    if (this.settings.vibrate && this.input.device === 'touch') navigator.vibrate?.(Math.min(120, 20 + damage * 4));
  }

  // ---------------------------------------------------------------- settings
  applySettings(save = true) {
    const s = this.settings;
    if (this.presenter.preset !== s.video) this.presenter.setPreset(s.video);
    if (!this.presenter.webgl) this.renderer.setScale(1); // the 2D fallback shows 384 x 216 only
    else if (s.renderScale !== 'auto') this.renderer.setScale(s.renderScale);
    else { this.auto.ceiling = 4; this.renderer.setScale(Math.min(this.renderer.scale, this.maxUsefulScale())); }
    this.audio.setVolumes({ master: s.master, sfx: s.sfx, music: s.music });
    this.input.sensitivity = s.sensitivity;
    this.input.setBinds(s.binds);
    setCalm(s.calm);
    if (!s.captions) this.hud.captions.clear();
    this.setArtDetail(this.resolveArtDetail());
    if (this.world) this.applyToWorld();
    if (save) saveSettings(s);
  }

  /** Art detail to use for the setting: Auto picks High unless there's no WebGL or the device says it's short on memory. */
  resolveArtDetail() {
    const s = this.settings.artDetail;
    if (!this.hd || s === 'classic') return 'classic';
    if (s === 'high') return 'high';
    const mem = navigator.deviceMemory; // GB, Chrome and Edge only
    return this.presenter.webgl && (mem === undefined || mem >= 4) ? 'high' : 'classic';
  }

  /** Switch art detail. Textures already loaded get (or drop) their high-res levels in place. */
  setArtDetail(mode) {
    if (mode === this.artDetail) return;
    this.artDetail = mode;
    const job = (this.artLoading = this.assets.setDetail(mode === 'high' ? this.hd : null).then(() => {
      if (this.artLoading !== job) return;
      this.artLoading = null;
      if (this.menu.isOpen) this.menu.render();
    }));
  }

  /** Megabytes the high-res art in memory takes. */
  artMegabytes() {
    return detailBytes(this.assets.textures.values()) / 1048576;
  }

  applyToWorld() {
    const s = this.settings;
    this.world.god = s.god || params.has('god');
    this.world.player.calm = s.calm;
    this.world.difficulty = difficultyOf(this.run ? this.run.difficulty : s.difficulty);
    this.world.player.invertY = s.invertY;
    this.world.player.bobScale = s.viewBob ? 1 : 0;
  }

  // ---------------------------------------------------------------- levels
  /**
   * Load a level. `kit` is the gear carried in from the last level (null = the level's startKit).
   * `save` (src/game/save.js) picks it up in the middle instead.
   */
  async loadLevel(id, kit = null, save = null) {
    let entry, json;
    if (id === '@editor') {
      json = store.json('wallrot.editor.playtest');
      if (!json) throw new Error('No playtest level from the editor');
      entry = { id, name: `Playtest: ${json.name || json.id}` };
    } else if (id === '@scavenge') {
      this.genContext ||= generatorContext(this.assets.manifest);
      json = this.run.floor(this.genContext);
      entry = { id, name: json.name };
    } else if (id.startsWith('@custom:')) {
      json = customLevels.get(id.slice(8));
      if (!json) throw new Error(`No level "${id.slice(8)}" in this browser`);
      entry = { id, name: json.name || json.id };
    } else {
      entry = this.levels.find((l) => l.id === renamedLevel(id)) || this.levels[0];
      json = await fetchJson(entry.file);
      unlocks.reach(this.levels.indexOf(entry));
    }
    this.audio.expectMusic(json.zone);
    if (id !== '@scavenge') this.run = null; // playing anything else gives up a Scavenge run
    const difficulty = this.run ? this.run.difficulty : this.settings.difficulty;
    // A save made on Hard holds enemies that are only there on Hard, whatever the setting is now.
    await this.assets.load(World.assetIds(json, save?.difficulty === 'hard' ? 'hard' : difficulty));
    this.levelId = entry.id;
    this.levelName = entry.name || json.name;
    this.levelKit = kit; // dying restarts the level with the gear you entered it with
    this.levelJson = json;
    this.hud.captions.clear();
    this.hud.hits = [];
    this.levelDifficulty = difficulty; // which enemies are here: decided when the level starts
    this.world = null;
    if (save) {
      try {
        if (!save.data || save.print !== levelPrint(json)) throw new Error('The level has changed since it was saved');
        this.world = unpackWorld(save.data, this.assets, json, { difficulty: save.difficulty });
        this.levelDifficulty = save.difficulty;
      } catch (err) { console.warn('Starting the level over:', err.message); }
    }
    const loaded = Boolean(this.world);
    this.world ||= new World(this.assets, json, { kit, difficulty });
    this.world.canReload = saves.get('manual')?.levelId === entry.id;
    this.world.runMode = id === '@scavenge'; // dying ends the run instead of restarting the level
    this.applyToWorld();
    this.world.message(loaded || !save ? this.levelName : 'This level has changed since you saved. Starting it over.', loaded || !save ? 3 : 5);
    if (!entry.id.startsWith('@')) {
      progress.set(entry.id, kit);
      if (!loaded) saves.clear('auto'); // a fresh start: nothing to pick up yet
    }
    this.audio.playMusic(this.world.level.zone);
  }

  /** Start a level from a menu: grab the mouse now (while the click still counts), then load. */
  async startLevel(id, kit = null, save = null) {
    this.menu.close();
    this.input.lock();
    this.mode = 'loading';
    try {
      await this.loadLevel(id, kit, save);
    } catch (err) {
      console.error(err);
      this.mode = 'title';
      this.menu.open('title');
      alert(`Couldn't load the level: ${err.message}`);
      return;
    }
    if (this.input.locked || this.input.direct) this.play(); else this.mode = 'ready';
  }

  newGame(difficulty = this.settings.difficulty) {
    this.settings.difficulty = difficultyKey(difficulty);
    saveSettings(this.settings);
    progress.clear();
    saves.clear('auto');
    // The first New game in this browser opens with the story.
    if (!store.get('wallrot.introSeen')) {
      this.playIntro(() => this.startLevel(this.levels[0].id));
      return;
    }
    this.startLevel(this.levels[0].id);
  }

  /**
   * Play the story intro, then `then()`; with no `then`, back to the title.
   * Cards without art yet are left out, and with none at all it goes straight on.
   */
  async playIntro(then = null) {
    const done = then || (() => { this.mode = 'title'; this.menu.open('title'); });
    this.menu.close();
    this.mode = 'loading';
    await this.assets.load(INTRO_CARDS.map((c) => c.id));
    const cards = INTRO_CARDS.filter((c) => this.assets.has(c.id) && !this.assets.frame(c.id).placeholder)
      .map((c) => ({ ...c, frame: this.assets.frame(c.id) }));
    store.set('wallrot.introSeen', '1');
    if (!cards.length) { done(); return; }
    this.intro = new Intro(cards, () => {
      this.intro = null;
      this.titleT = 0;
      done();
    });
    this.mode = 'intro';
  }

  continueGame() {
    const p = progress.get();
    const save = saves.get('auto');
    if (p && save?.levelId === p.levelId) this.startLevel(p.levelId, p.kit, save); // where you stopped
    else if (p) this.startLevel(p.levelId, p.kit);
    else this.newGame();
  }

  // ---------------------------------------------------------------- saving (src/game/save.js)
  /** Whether there's something to save: alive, in the middle of a campaign level. */
  get canSave() {
    return Boolean(this.world && this.world.state === 'playing' && !this.world.player.dead && this.levelId && !this.levelId.startsWith('@') && !this.capture);
  }

  /** Save to a slot: 'auto' (where you stopped) or 'manual' (Save game). */
  saveGame(slot) {
    if (!this.canSave) return false;
    const ok = saves.put(slot, this.world, this.levelJson, { levelId: this.levelId, levelName: this.levelName, kit: this.levelKit, difficulty: this.levelDifficulty });
    if (ok && slot === 'manual') this.world.canReload = true;
    return ok;
  }

  /** Remember where the player stopped: the campaign level, or the Scavenge run. */
  keepPlace() {
    if (this.run) this.saveRun(); else this.saveGame('auto');
  }

  /** Put the Scavenge run aside. Nothing to keep once the player is dead. */
  saveRun() {
    const w = this.world;
    if (this.capture) return false;
    if (this.betweenFloors) return saves.putRun(this.run, { result: this.floorResult });
    if (!w || this.levelId !== '@scavenge' || w.player.dead) return false;
    if (w.state === 'complete') { // at the exit, before the choice: come back to the choice
      const run = ScavengeRun.from(this.run.toJSON());
      return saves.putRun(run, { result: run.clearFloor(w.stats(), w.player.snapshot()) });
    }
    return w.state === 'playing' && saves.putRun(this.run, { world: w, json: this.levelJson });
  }

  /** Take up the Scavenge run put aside. */
  resumeRun() {
    const save = saves.get('run');
    if (!save) return;
    this.run = ScavengeRun.from(save.run);
    this.runResult = null;
    if (save.result) {
      this.floorResult = save.result;
      this.betweenFloors = true;
      this.showScreen('floor');
    } else this.startLevel('@scavenge', this.run.kit, save); // no floor data: the floor from its start
  }

  /** Load the player's own save, from the title, the pause menu or after dying. */
  loadSave() {
    const save = saves.get('manual');
    if (save) this.startLevel(save.levelId, save.kit, save);
  }

  restart() {
    this.startLevel(this.levelId, this.levelKit);
  }

  // ---------------------------------------------------------------- scavenge
  /** Zones open to Scavenge in this browser. */
  scavengeZones() {
    return unlocks.zones(this.levels, this.unlockAll);
  }

  startScavenge(zone, seed) {
    this.run = new ScavengeRun({ zone, seed, difficulty: this.settings.difficulty });
    this.runResult = this.floorResult = null;
    this.betweenFloors = false;
    saves.clear('run');
    store.set('wallrot.scavenge.last', zone);
    this.startLevel('@scavenge', null);
  }

  /** Leave play for a menu screen over the frozen floor (mode first, so releasing the mouse doesn't open the pause menu). */
  showScreen(screen) {
    this.mode = 'paused';
    if (this.world) this.world.tallied = true; // the menu shows the result now, not the HUD
    if (this.input.locked) document.exitPointerLock?.();
    this.audio.duck(true);
    this.menu.open(screen);
  }

  /** The floor's exit was used, or the player died: Enter was pressed on the tally. */
  endFloor() {
    const w = this.world;
    if (w.state === 'dead') return this.loseRun();
    this.floorResult = this.run.clearFloor(w.stats(), w.player.snapshot());
    this.betweenFloors = true;
    this.saveRun();
    this.showScreen('floor');
    return null;
  }

  goDeeper() {
    this.betweenFloors = false;
    this.startLevel('@scavenge', this.run.kit);
  }

  extract() {
    const run = this.run;
    this.run = null;
    this.betweenFloors = false;
    saves.clear('run');
    this.runResult = { extracted: true, run, place: scavengeRecords.add(run.record()) };
    this.showScreen('runEnd');
  }

  /** Died, or gave up: the run's score is lost. */
  loseRun() {
    const run = this.run;
    if (!run) return;
    const lost = this.world && this.levelId === '@scavenge' ? run.liveScore(this.world.stats()) : run.score;
    this.run = null;
    this.betweenFloors = false;
    saves.clear('run');
    this.runResult = { extracted: false, run, lost };
    this.showScreen('runEnd');
  }

  play() {
    this.menu.close();
    this.mode = 'playing';
    if (this.run) saves.clear('run'); // being played again: dying now is for good
    this.input.snapshot();
    this.audio.duck(false);
  }

  pause() {
    if (this.input.locked) document.exitPointerLock?.();
    this.mode = 'paused';
    this.keepPlace();
    this.menu.open('pause');
    this.audio.duck(true);
  }

  resume() {
    this.menu.close();
    this.input.lock();
    if (this.input.direct) { this.play(); return; } // a pad or a touchscreen needs nothing grabbed
    // If the browser refuses the mouse (it does for a moment after Esc), wait for a click.
    this.mode = 'ready';
  }

  /** Gamepad buttons outside the game's own controls: the menus, pausing, starting, skipping. */
  handlePad() {
    for (const b of this.input.takePadEvents()) {
      if (this.menu.isOpen) { this.menu.pad(b); continue; }
      if (this.mode === 'intro') {
        if (b === PAD.start || b === PAD.b) this.intro?.finish(); else if (b === PAD.a) this.intro?.next();
      } else if (this.mode === 'ready' && (b === PAD.a || b === PAD.start)) this.play();
      else if (this.mode === 'playing' && b === PAD.start) this.pause();
    }
  }

  quitToTitle() {
    this.keepPlace(); // the campaign level, or a Scavenge run, to come back to
    this.run = null;
    this.betweenFloors = false;
    document.exitPointerLock?.();
    this.world = null;
    this.mode = 'title';
    this.menu.open('title');
    this.audio.playMusic('title');
    this.audio.duck(true);
  }

  openEditor(query = '') {
    if (this.mode === 'playing') document.exitPointerLock?.();
    window.open(`editor/${query}`, 'wallrot-editor');
  }

  async advance() {
    const w = this.world;
    if (this.levelId === '@scavenge') return this.endFloor();
    const save = w.state === 'dead' && w.canReload ? saves.get('manual') : null;
    if (save?.levelId === this.levelId) return this.loadLevel(save.levelId, save.kit, save);
    if (w.state === 'dead' || this.levelId === '@editor') return this.loadLevel(this.levelId, this.levelKit);
    if (this.levelId.startsWith('@custom:')) {
      const next = w.next && (this.levels.find((l) => l.id === w.next) ? w.next : customLevels.get(w.next) ? `@custom:${w.next}` : null);
      if (next) return this.loadLevel(next, w.player.snapshot());
      this.quitToTitle();
      this.menu.push('levels');
      return null;
    }
    const i = this.levels.findIndex((l) => l.id === this.levelId);
    const next = w.next || this.levels[i + 1]?.id;
    if (!next) { unlocks.reach(this.levels.length - 1); progress.clear(); this.quitToTitle(); this.menu.open('ending'); return null; } // finished the campaign
    return this.loadLevel(next, w.player.snapshot());
  }

  // ---------------------------------------------------------------- loop
  start() {
    if (!this.capture) requestAnimationFrame((t) => this.frame(t));
  }

  frame(now) {
    // Schedule the next frame first, so an error in this one can't stop the game loop.
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.input.poll();
    this.handlePad();
    this.touch.show(this.mode === 'playing' && this.input.device === 'touch');
    this.hud.confirm = { touch: 'TAP', pad: 'PRESS A' }[this.input.device] || 'PRESS ENTER';
    if (this.input.was('video') && !this.menu.isOpen) {
      this.settings.video = this.presenter.cycle();
      this.applySettings();
      this.world?.message(`Video: ${this.presenter.label}`, 1.5);
      this.input.consume('video');
    }
    // Held upright, a phone shows "turn your device sideways" and the game waits underneath.
    const upright = this.input.device === 'touch' && innerHeight > innerWidth;
    if (this.mode === 'playing' && upright) { this.acc = 0; this.input.snapshot(); }
    else if (this.mode === 'playing') {
      this.acc += dt;
      let steps = 0;
      while (this.acc >= TICK && steps < 6) {
        const input = this.input.snapshot();
        if (input.map) this.hud.showMap = !this.hud.showMap;
        if (input.enter && this.world.state !== 'playing') { this.advance(); break; }
        if (this.settings.aimHelp && this.input.direct) helpAim(this.world, input, TICK);
        const health = this.world.player.health;
        this.world.update(TICK, input);
        if (this.world.player.health < health) this.buzz(health - this.world.player.health);
        this.hear();
        this.acc -= TICK;
        steps++;
      }
      // advance() may have left the level (the campaign's end, a custom level's end).
      if (this.mode === 'playing' && this.world) {
        this.updateMusic(dt);
        this.drawWorld(dt);
      }
    } else if (this.mode === 'intro') {
      this.input.snapshot();
      this.intro.update(dt);
      this.intro?.draw(this.renderer.buf);
    } else if (this.world && this.mode !== 'title') {
      this.input.snapshot();
      this.drawWorld(0);
      this.renderer.tint({ r: 11, g: 10, b: 12, a: this.mode === 'paused' ? 0.6 : 0.45 });
      if (this.mode === 'ready') this.hud.center(this.renderer.buf, { touch: 'TAP TO PLAY', pad: 'PRESS A TO PLAY' }[this.input.device] || 'CLICK TO PLAY', 84, P('x1'), 2);
      if (this.mode === 'loading') this.hud.center(this.renderer.buf, 'LOADING', 84, P('n6'), 2);
    } else {
      this.input.snapshot();
      this.titleT += dt;
      this.drawTitle();
    }
    this.countFps(dt);
    this.presenter.present(this.renderer, { bloom: this.mode !== 'title' && this.mode !== 'intro' });
    if (!this.capture) requestAnimationFrame((t) => this.frame(t));
  }

  /** Play the tick's sound events, placed relative to the player. */
  hear() {
    const w = this.world, p = w.player;
    this.audio.setListener(p.x, p.y, p.angle);
    for (const e of w.events) {
      if (e.type !== 'sound') continue;
      this.audio.play(e.id, e.x == null ? {} : { x: e.x, y: e.y });
      if (this.settings.captions) this.hud.captions.hear(e.id, e.x, e.y, p);
    }
  }

  /** Bring in the drums and guitar when enemies close in; a heartbeat when you're nearly dead. */
  updateMusic(dt) {
    const w = this.world, p = w.player;
    this.threatT -= dt;
    if (this.threatT <= 0) {
      this.threatT = 0.25;
      let n = 0;
      for (const t of w.things) if (t instanceof Enemy && t.alive && t.awake && Math.hypot(t.x - p.x, t.y - p.y) < 16) n += t.def.boss ? 3 : 1;
      this.audio.setThreat(w.state === 'playing' ? Math.min(1, n / 3) : 0);
    }
    this.beat -= dt;
    if (!p.dead && p.health > 0 && p.health <= 25 && this.beat <= 0) {
      this.beat = 0.6 + p.health / 30;
      this.audio.play('heartbeat', { volume: 0.8 });
      if (this.settings.captions) this.hud.captions.hear('heartbeat', null, null, p);
    }
  }

  countFps(dt) {
    const f = this.fps;
    f.frames++;
    f.t += dt;
    if (f.t >= 0.5) { f.value = Math.round(f.frames / f.t); f.frames = 0; f.t = 0; }
    if (this.settings.showFps) {
      const s = `${f.value} FPS  ${this.renderer.scale}X`;
      this.hud.text(this.renderer.buf, s, 384 - textWidth(s) - 4, 184 - 10, P('n6')); // bottom right of the view
    }
  }

  drawWorld(dt) {
    const t0 = performance.now();
    this.renderer.render(this.world);
    // Taking the stairs: the view comes up out of black over a moment (World.takeStairs).
    if (this.world.fade > 0) this.renderer.tint({ r: 11, g: 10, b: 12, a: Math.min(1, this.world.fade * 1.2) });
    this.hud.draw(this.renderer, this.world, dt);
    if (this.run && this.levelId === '@scavenge' && this.world.state === 'playing') {
      const s = `FLOOR ${this.run.depth}   ${this.run.liveScore(this.world.stats()).toLocaleString('en-US')}`;
      this.hud.text(this.renderer.buf, s, 384 - textWidth(s) - 4, 4, P('x1')); // top right of the view
    }
    if (this.mode === 'playing') this.autoScale(performance.now() - t0, dt);
  }

  /** Past this, the view has more pixels than the screen shows: no sharper, just slower. */
  maxUsefulScale() {
    const h = (this.presenter.rect?.h || innerHeight * (devicePixelRatio || 1));
    return Math.max(1, Math.min(4, Math.ceil(h / 216 - 0.25)));
  }

  /**
   * Render resolution "Auto": every 1.5 s, step down if drawing a frame takes
   * over 10 ms, or up if the next scale should still fit in 8 ms. Once it has had
   * to step down, it doesn't climb back past that point, so it can't flicker.
   */
  autoScale(ms, dt) {
    if (this.settings.renderScale !== 'auto' || !this.presenter.webgl) return;
    const a = this.auto;
    a.ms += ms; a.n++; a.t += dt;
    if (a.t < 1.5) return;
    const avg = a.ms / a.n, s = this.renderer.scale;
    a.ms = a.n = a.t = 0;
    const cap = Math.min(a.ceiling, this.maxUsefulScale());
    if (avg > 10 && s > 1) { a.ceiling = s - 1; this.renderer.setScale(s - 1); }
    else if (s > cap) this.renderer.setScale(cap);
    else if (s < cap && avg * ((s + 1) / s) ** 2 < 8) this.renderer.setScale(s + 1);
  }

  drawTitle() {
    const r = this.renderer;
    // The ending has its own dawn scene once that art exists.
    const ending = this.assets.frame('ui_ending_bg');
    if (this.menu.screen === 'ending' && !ending.placeholder) { r.blit(ending, 0, 0); return; }
    // The layered, moving title once all its art exists; the single picture until then.
    if (this.titleScene.ready()) this.titleScene.draw(r.buf, this.titleT);
    else r.blit(this.assets.frame('ui_title_bg'), 0, 0);
    const logo = this.assets.frame('ui_logo');
    if (!logo.placeholder) {
      r.blit(logo, Math.floor((384 - logo.w) / 2), 18);
    }
  }
}

async function boot() {
  const manifest = await fetchJson('assets/manifest.json');
  // assets/present.json (written by `npm run check:assets`) lists the PNGs that exist.
  // Without it, every manifest file is tried and missing ones fall back to placeholders.
  const present = await fetchJson('assets/present.json').then((l) => new Set(l)).catch(() => null);
  const load = browserImageLoader(ASSET_ROOT);
  const loadImage = params.has('placeholders') ? null
    : present ? (file) => (present.has(file) ? load(file) : Promise.resolve(null)) : load;
  const assets = new AssetStore({ manifest, loadImage });
  await assets.load(['ui_title_bg', 'ui_logo', 'ui_ending_bg', ...TITLE_IDS, ...MENU_IDS, ...FAVICON_IDS]);
  setFavicon(assets);
  const levels = await fetchJson('levels/index.json');
  // assets-hd/index.json (written by `npm run build:hd`) lists the high-res frames.
  const hdIndex = params.has('placeholders') ? null : await fetchJson('assets-hd/index.json').catch(() => null);
  const hd = hdIndex && detailSource(ASSET_ROOT, hdIndex, load);
  const game = new Game(assets, levels, hd);
  // Campaign progress from before Scavenge existed still opens zones.
  const saved = progress.get();
  if (saved) unlocks.reach(levels.findIndex((l) => l.id === saved.levelId));
  const files = manifest.assets.flatMap((a) => (a.jobs || []).flatMap((j) => j.files || []));
  game.artCount = { done: present ? files.filter((f) => present.has(f)).length : 0, total: files.length };
  document.getElementById('loading')?.remove();
  const direct = params.get('level');
  if (direct) {
    await game.loadLevel(direct);
    game.mode = 'ready';
  } else if (params.has('intro')) {
    game.playIntro();
  } else {
    game.menu.open('title');
  }
  game.start();
}

boot().catch((err) => {
  console.error(err);
  const el = document.getElementById('loading');
  if (el) el.textContent = `Failed to start: ${err.message}`;
});
