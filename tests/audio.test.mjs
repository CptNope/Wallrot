import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { AudioSystem } from '../src/audio/audio.js';
import { MUSIC, RATE, renderMusic, renderSound, SOUND_ALIASES, SOUNDS, soundVariants } from '../src/audio/synth.js';
import { TICK } from '../src/config.js';
import { ENEMIES, voiceOf, WEAPONS } from '../src/game/defs.js';
import { World } from '../src/game/world.js';
import { miniLevel, NO_INPUT, placeholderAssets, ROOT, seeded } from './helpers.mjs';

const exists = (id) => Boolean(SOUNDS[SOUND_ALIASES[id] || id]);
// Same fallback as AudioSystem.resolve: a missing enemy voice uses the zombie's.
const resolves = (id) => exists(id) || exists(`zombie_${id.match(/_(wake|pain|die|attack)$/)?.[1]}`);

test('every sound effect renders: finite, audible, within range', () => {
  for (const id of Object.keys(SOUNDS)) {
    for (let v = 0; v < soundVariants(id); v++) {
      const s = renderSound(id, v);
      let peak = 0, energy = 0;
      for (const x of s) {
        assert.ok(Number.isFinite(x), `${id} has a non-finite sample`);
        peak = Math.max(peak, Math.abs(x));
        energy += x * x;
      }
      assert.ok(peak <= 1 && peak > 0.1, `${id} peak ${peak}`);
      assert.ok(Math.sqrt(energy / s.length) > 0.005, `${id} is nearly silent`);
      assert.ok(s.length / RATE < 6, `${id} is too long`);
    }
  }
});

test('sounds render the same every time (seeded), and variants differ', () => {
  assert.deepEqual(renderSound('pistol'), renderSound('pistol'));
  assert.notDeepEqual(renderSound('zombie_wake', 0), renderSound('zombie_wake', 1));
});

test('every zone has music, and both layers are equal-length seamless loops', () => {
  for (const zone of ['Z1', 'Z3', 'title']) {
    const m = renderMusic(zone, { bars: 2 });
    assert.equal(m.ambient.length, m.combat.length);
    assert.ok(m.ambient.every(Number.isFinite) && m.combat.every(Number.isFinite));
    // The loop point shouldn't click: the jump from the last sample to the first is small.
    for (const s of [m.ambient, m.combat]) assert.ok(Math.abs(s[s.length - 1] - s[0]) < 0.25, `${zone} loop seam`);
  }
  for (const z of ['Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7']) assert.ok(MUSIC[z], z);
});

test('every sound the game code names exists', () => {
  const names = new Set();
  for (const dir of ['src/game', 'src/main.js', 'src/ui']) {
    const p = join(ROOT, dir);
    const files = dir.endsWith('.js') ? [p] : readdirSync(p).filter((f) => f.endsWith('.js')).map((f) => join(p, f));
    for (const f of files) for (const m of readFileSync(f, 'utf8').matchAll(/(?:sfx|audio\.play|sound)\('([a-z_]+)'/g)) names.add(m[1]);
  }
  for (const w of WEAPONS) for (const k of ['sound', 'afterSound', 'reloadSound']) if (w[k]) names.add(w[k]);
  for (const type of Object.keys(ENEMIES)) for (const k of ['wake', 'pain', 'die', 'attack']) names.add(`${voiceOf(type)}_${k}`);
  assert.ok(names.size > 30);
  for (const n of names) assert.ok(resolves(n), `no sound for "${n}"`);
});

test('gameplay emits sound events: firing, doors, pickups, enemies', () => {
  const rows = ['#######', '#.....#', '#######'];
  const json = miniLevel(rows, {
    things: [
      { type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 },
      { type: 'enm_shambler', x: 4.5, y: 1.5 },
      { type: 'pkp_medkit', x: 1.5, y: 1.5 },
    ],
    startKit: { weapons: ['wpn_axe', 'wpn_pistol'], ammo: { '9mm': 20 }, health: 50 },
  });
  const w = new World(placeholderAssets(), json, { rand: seeded(3) });
  const heard = [];
  const tick = (input = NO_INPUT) => { w.update(TICK, input); heard.push(...w.events.filter((e) => e.type === 'sound').map((e) => e.id)); };
  tick();
  assert.ok(heard.includes('pickup_health'), heard.join());
  w.player.weapon = 'wpn_pistol';
  tick({ ...NO_INPUT, fire: true, firePressed: true });
  assert.ok(heard.includes('pistol'));
  for (let i = 0; i < 30; i++) tick();
  assert.ok(heard.includes('zombie_wake'), 'gunfire wakes the zombie, which growls');
  assert.ok(heard.includes('flesh_hit'));
});

test('a level\'s "roar" is the boss recording when there is one', () => {
  const a = new AudioSystem();
  assert.equal(a.resolve('roar'), 'boss_wake');
  assert.equal(a.resolve('siren'), 'alarm');
  assert.equal(a.resolve('hazmat_wake'), 'zombie_wake', 'no voice of its own');
  assert.equal(a.resolve('nonsense'), null);
});

test('a fight opens up recorded music, and it settles again after', () => {
  const a = new AudioSystem(), set = {};
  const param = (name) => ({ setTargetAtTime: (v, t, slow) => { set[name] = { v, slow }; } });
  a.ctx = { currentTime: 0 };
  a.music.nodes = { ambient: {}, mood: { gain: param('gain'), hz: param('hz') } };
  a.setThreat(0);
  const calm = { ...set };
  a.setThreat(1);
  assert.ok(set.gain.v > calm.gain.v && set.hz.v > calm.hz.v * 5, 'louder and clearer');
  const { slow } = set.hz;
  a.setThreat(0);
  assert.equal(set.hz.v, calm.hz.v);
  assert.ok(set.hz.slow > slow, 'in quickly, out slowly');
});
