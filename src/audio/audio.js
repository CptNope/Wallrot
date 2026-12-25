// Plays sound effects and music through Web Audio.
//
// Every sound starts out synthesized (src/audio/synth.js). A recording can
// replace any of them without code changes: list it in assets/audio/sounds.json,
// e.g. { "pistol": "audio/pistol.ogg", "music_Z1": "audio/main_street.ogg" }.
// See docs/ENGINE.md#audio and ADR 0014.

import { HEAR } from '../config.js';
import { RATE, renderMusic, renderSound, SOUND_ALIASES, SOUNDS, soundVariants } from './synth.js';

const MAX_VOICES = 28;

export class AudioSystem {
  constructor({ root = './' } = {}) {
    this.root = root;
    this.ctx = null;
    this.vol = { master: 0.8, sfx: 0.9, music: 0.6 };
    this.buffers = new Map(); // id -> [AudioBuffer]
    this.overrides = new Map(); // id -> AudioBuffer from a recording
    this.music = { zone: null, nodes: null, cache: new Map() };
    this.listener = { x: 0, y: 0, angle: 0 };
    this.last = new Map(); // id -> ctx time, to stop the same sound stacking in one instant
    this.voices = []; // end times of the sounds playing now
    this.clock = null; // in a capture: the capture's time, which drives an offline context (startOffline)
    this.overrideList = null;
    this.worker = null;
    this.jobs = new Map();
  }

  /** Create or resume the audio context. Call from a click or key press (browsers require it). */
  unlock() {
    if (!this.ctx) {
      const Ctx = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Ctx) return false;
      this.build(new Ctx());
    }
    if (this.ctx.state === 'suspended' && this.clock === null) this.ctx.resume();
    return true;
  }

  /**
   * For a capture (tools/capture/): everything is scheduled on `this.clock`, which the
   * capture advances frame by frame, into an offline context `seconds` long.
   * finishOffline() then renders the whole soundtrack at once.
   */
  startOffline(seconds, rate = 48000) {
    this.clock = 0;
    this.build(new OfflineAudioContext(2, Math.ceil(seconds * rate), rate));
  }

  /** Render a capture's soundtrack: an AudioBuffer as long as startOffline asked for. */
  finishOffline() {
    return this.ctx.startRendering();
  }

  /** The time to schedule at: the context's clock, or the capture's. */
  now() {
    return this.clock ?? this.ctx.currentTime;
  }

  /** The mixing graph: master, effects and music buses, ducking and reverb. */
  build(c) {
    this.ctx = c;
    this.master = c.createGain();
    this.sfxBus = c.createGain();
    this.musicBus = c.createGain();
    this.duckGain = c.createGain();
    this.reverb = c.createConvolver();
    this.reverb.buffer = this.impulse(1.6);
    this.reverbIn = c.createGain();
    this.reverbIn.gain.value = 0.35;
    this.sfxBus.connect(this.master);
    this.musicBus.connect(this.duckGain).connect(this.master);
    this.reverbIn.connect(this.reverb).connect(this.master);
    this.master.connect(c.destination);
    this.applyVolumes();
    this.loadOverrides();
  }

  get ready() {
    return Boolean(this.ctx && (this.ctx.state === 'running' || this.clock !== null));
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.now();
    // Squared, so the sliders feel even to the ear.
    this.master.gain.setTargetAtTime(this.vol.master ** 2, t, 0.02);
    this.sfxBus.gain.setTargetAtTime(this.vol.sfx ** 2, t, 0.02);
    this.musicBus.gain.setTargetAtTime(this.vol.music ** 2, t, 0.02);
  }

  /** Quieter music while a menu is open over the game. */
  duck(on) {
    if (this.ctx) this.duckGain.gain.setTargetAtTime(on ? 0.35 : 1, this.now(), 0.15);
  }

  setListener(x, y, angle) {
    this.listener = { x, y, angle };
  }

  async loadOverrides() {
    try {
      const res = await fetch(`${this.root}assets/audio/sounds.json`);
      if (!res.ok) return;
      const list = await res.json();
      this.overrideList = list;
      await Promise.all(Object.entries(list).map(async ([id, file]) => {
        try {
          const data = await (await fetch(this.root + 'assets/' + file.replace(/^assets\//, ''))).arrayBuffer();
          this.overrides.set(id, await this.ctx.decodeAudioData(data));
        } catch (err) {
          console.warn(`Couldn't load sound "${id}" from ${file}; using the synthesized one.`, err);
        }
      }));
    } catch { /* no overrides: synthesized sounds only */ }
  }

  /** The sound to play for an id, falling back from a missing enemy voice to the zombie's. */
  resolve(id) {
    if (this.overrides.has(id) || SOUNDS[SOUND_ALIASES[id] || id]) return id;
    const kind = id.match(/_(wake|pain|die|attack)$/)?.[1];
    return kind ? `zombie_${kind}` : null;
  }

  buffer(id) {
    if (this.overrides.has(id)) return this.overrides.get(id);
    let list = this.buffers.get(id);
    if (!list) {
      list = [];
      for (let v = 0; v < soundVariants(id); v++) list.push(this.toBuffer(renderSound(id, v)));
      this.buffers.set(id, list);
    }
    return list[Math.floor(Math.random() * list.length)];
  }

  /**
   * Get every sound effect ready without stalling a frame: rendered in the audio worker
   * (the given ids first). Without workers, the given ids are rendered here and now.
   * A sound played before its turn comes is rendered on the spot, as before.
   */
  preload(ids) {
    if (!this.ctx) return;
    const w = this.getWorker();
    if (w) { w.postMessage({ type: 'effects', first: ids.map((id) => this.resolve(id)).filter(Boolean) }); return; }
    for (const id of ids) { const r = this.resolve(id); if (r) this.buffer(r); }
  }

  toBuffer(samples) {
    const b = this.ctx.createBuffer(1, samples.length, RATE);
    b.copyToChannel(samples, 0);
    return b;
  }

  /**
   * Play a sound. With `x, y` it's placed in the world: quieter with distance,
   * panned by direction from where the player faces, and wetter far away.
   */
  play(id, { x, y, volume = 1, rate = 1 } = {}) {
    if (!this.ready) return;
    const rid = this.resolve(id);
    if (!rid) { if (!this.warned?.has(id)) { (this.warned ||= new Set()).add(id); console.warn(`No sound "${id}"`); } return; }
    const c = this.ctx;
    const now = this.now();
    this.voices = this.voices.filter((end) => end > now);
    if (this.voices.length >= MAX_VOICES) return;
    if (now - (this.last.get(rid) ?? -1) < 0.03) return;
    this.last.set(rid, now);

    let gain = volume, pan = 0, wet = 0.12;
    if (x != null) {
      const L = this.listener;
      const dx = x - L.x, dy = y - L.y;
      const dist = Math.hypot(dx, dy);
      if (dist > HEAR) return;
      gain *= Math.max(0, 1 - Math.max(0, dist - 1.5) / (HEAR - 1.5)) ** 1.6;
      pan = dist < 0.3 ? 0 : Math.max(-0.85, Math.min(0.85, Math.sin(Math.atan2(dy, dx) - L.angle)));
      wet = 0.1 + Math.min(0.5, dist / 30);
    }
    if (gain < 0.01) return;
    const src = c.createBufferSource();
    src.buffer = this.buffer(rid);
    src.playbackRate.value = rate * (0.96 + Math.random() * 0.08);
    const g = c.createGain();
    g.gain.value = gain;
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    if (p) p.pan.value = pan;
    src.connect(g);
    (p ? g.connect(p) : g).connect(this.sfxBus);
    const send = c.createGain();
    send.gain.value = wet;
    g.connect(send).connect(this.reverbIn);
    this.voices.push(now + src.buffer.duration / src.playbackRate.value);
    src.onended = () => { src.disconnect(); g.disconnect(); send.disconnect(); };
    src.start(now);
  }

  // ---------------------------------------------------------------- music
  /** Start a zone's music (or 'title'). Does nothing if it's already playing. */
  async playMusic(zone) {
    if (!this.ctx || this.music.zone === zone) return;
    this.music.zone = zone;
    const stems = await this.stems(zone);
    if (this.music.zone !== zone) return; // changed while rendering
    this.stopMusicNodes(1.2);
    const c = this.ctx;
    const start = this.now() + 0.05;
    const nodes = {};
    for (const [name, buf] of Object.entries(stems)) {
      if (!buf) continue;
      const src = c.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      const g = c.createGain();
      g.gain.value = 0;
      g.gain.setTargetAtTime(name === 'combat' ? 0 : 1, start, 1.2);
      src.connect(g).connect(this.musicBus);
      src.start(start);
      nodes[name] = { src, g };
    }
    this.music.nodes = nodes;
  }

  stopMusic() {
    this.music.zone = null;
    this.stopMusicNodes(0.8);
  }

  stopMusicNodes(fade) {
    const old = this.music.nodes;
    this.music.nodes = null;
    if (!old || !this.ctx) return;
    const t = this.now();
    for (const { src, g } of Object.values(old)) {
      g.gain.setTargetAtTime(0, t, fade / 4);
      src.stop(t + fade + 0.1);
    }
  }

  /** 0 = calm (ambient only) .. 1 = fighting (drums and guitar at full). */
  setThreat(level) {
    const n = this.music.nodes?.combat;
    if (n) n.g.gain.setTargetAtTime(Math.max(0, Math.min(1, level)), this.now(), level > (this.threat || 0) ? 0.4 : 2.5);
    this.threat = level;
  }

  async stems(zone) {
    const key = `music_${zone}`;
    if (this.overrides.has(key)) return { ambient: this.overrides.get(key), combat: null };
    if (!this.music.cache.has(zone)) this.music.cache.set(zone, this.render(zone));
    return this.music.cache.get(zone);
  }

  async render(zone) {
    const m = await this.renderOffThread(zone).catch(() => null) || renderMusic(zone);
    return { ambient: this.toBuffer(m.ambient), combat: this.toBuffer(m.combat) };
  }

  /** The audio worker, started on first use; null where workers aren't available. */
  getWorker() {
    if (this.worker !== null && this.worker !== undefined) return this.worker || null;
    try {
      if (typeof Worker === 'undefined') throw new Error('no workers');
      this.worker = new Worker(new URL('./music-worker.js', import.meta.url), { type: 'module' });
    } catch {
      this.worker = false;
      return null;
    }
    this.worker.onmessage = (e) => {
      const d = e.data;
      if (d.type === 'effect') {
        // Keep a sound already rendered on the spot (or a recording); otherwise take the worker's.
        if (!this.buffers.has(d.id) && this.ctx) this.buffers.set(d.id, d.variants.map((v) => this.toBuffer(v)));
        return;
      }
      const job = this.jobs.get(d.id);
      this.jobs.delete(d.id);
      job?.resolve(d);
    };
    this.worker.onerror = (e) => { for (const j of this.jobs.values()) j.reject(e); this.jobs.clear(); };
    return this.worker;
  }

  renderOffThread(zone) {
    if (!this.getWorker()) return Promise.reject(new Error('no workers'));
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      this.jobs.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'music', id, zone });
    });
  }

  impulse(seconds) {
    const c = this.ctx;
    const n = Math.floor(seconds * c.sampleRate);
    const b = c.createBuffer(2, n, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    }
    return b;
  }
}
