import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { levelPrint, packWorld, saves, unpackWorld } from '../src/game/save.js';
import { ScavengeRun } from '../src/game/scavenge.js';
import { generatorContext } from '../src/procgen/generate.js';
import { Renderer } from '../src/engine/renderer.js';
import { Enemy, Projectile } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { manifest, NO_INPUT, placeholderAssets, readJson, seeded } from './helpers.mjs';

const assets = placeholderAssets();
const LEVELS = readJson('levels/index.json').map((l) => l.file);
const wire = (o) => JSON.parse(JSON.stringify(o)); // through text, as localStorage does

/** Run fn with Math.random seeded, so two runs can be compared tick by tick. */
const withRandom = (seed, fn) => { const real = Math.random; Math.random = seeded(seed); try { return fn(Math.random); } finally { Math.random = real; } };

/** Play for a while: turning, walking, shooting, using things, with everyone awake. */
const input = (i) => ({ ...NO_INPUT, forward: i % 90 < 60 ? 1 : -0.4, strafe: Math.sin(i / 40), turn: Math.sin(i / 70) * 0.8, fire: i % 50 < 25, firePressed: i % 50 === 0, use: i % 30 === 0, reload: i % 400 === 399, weaponSlot: i % 200 === 0 ? 1 + ((i / 200) % 8) : 0 });
const KIT = { weapons: ['wpn_axe', 'wpn_pistol', 'wpn_shotgun', 'wpn_dbl', 'wpn_rifle', 'wpn_nailgun', 'wpn_flamer', 'wpn_pipebomb'], ammo: { '9mm': 200, shells: 50, rifle: 240, nails: 300, fuel: 200, bombs: 20 }, health: 100, armor: 100 };
const start = (json, rand, difficulty = 'hard') => {
  const w = new World(assets, json, { kit: KIT, difficulty, rand, god: true });
  for (const st of w.storeys) w.withStorey(st, () => { for (const t of w.things) if (t instanceof Enemy && !t.def.boss) t.wake(w); });
  return w;
};

for (const file of LEVELS) {
  test(`${file}: a loaded save plays on exactly like the game it was made from`, () => {
    const json = readJson(file);
    const saved = withRandom(5, (r) => {
      const w = start(json, r);
      for (let i = 0; i < 900; i++) w.update(1 / 60, input(i));
      return wire(packWorld(w, json));
    });
    const play = (w, r, file) => { w.rand = r; for (let i = 0; i < 600; i++) w.update(1 / 60, input(i)); w.events = []; return packWorld(w, file); };
    const fresh = readJson(file); // as after a reload: other objects, same level
    const a = withRandom(9, (r) => play(unpackWorld(saved, assets, fresh, { difficulty: 'hard' }), r, fresh));
    const original = withRandom(5, (r) => { const w = start(json, r); for (let i = 0; i < 900; i++) w.update(1 / 60, input(i)); return w; });
    const b = withRandom(9, (r) => play(original, r, json));
    assert.equal(JSON.stringify(a), JSON.stringify(b));
  });
}

test('saves stay small enough for browser storage, and saving is quick', () => {
  for (const file of LEVELS) {
    const json = readJson(file);
    withRandom(3, (r) => {
      const w = start(json, r);
      for (let i = 0; i < 1800; i++) w.update(1 / 60, input(i));
      const t = performance.now(), size = JSON.stringify(packWorld(w, json)).length;
      assert.ok(size < 1_000_000, `${file}: ${Math.round(size / 1000)} KB`);
      assert.ok(performance.now() - t < 400, `${file}: ${Math.round(performance.now() - t)} ms`);
    });
  }
});

test('drawing the world leaves nothing in it that can\'t be saved, and a loaded world draws the same', () => {
  const json = readJson('levels/z2_overpass.json');
  withRandom(4, (r) => {
    const w = start(json, r);
    for (let i = 0; i < 300; i++) w.update(1 / 60, input(i));
    const shot = (world) => { const re = new Renderer(1); re.render(world); return re.buf.slice(); };
    const before = shot(w);
    const back = unpackWorld(wire(packWorld(w, json)), assets, readJson('levels/z2_overpass.json'), { difficulty: 'hard' });
    assert.deepEqual(shot(back), before);
  });
});

test('shots in flight, targets and doors survive with their references', () => {
  const json = readJson('levels/z1_main_street.json');
  const w = new World(assets, json, {});
  const [a, b] = w.things.filter((t) => t instanceof Enemy);
  a.target = b;
  w.things.push(new Projectile({ fx: 'fx_acid_spit', x: 5, y: 5, dx: 1, dy: 0, speed: 4, damage: [1, 2], owner: 'enemy', source: a }, assets));
  w.player.keys.add('red');
  const back = unpackWorld(wire(packWorld(w, json)), assets, readJson('levels/z1_main_street.json'));
  const [a2, b2] = back.things.filter((t) => t instanceof Enemy), shot = back.things.find((t) => t instanceof Projectile);
  assert.ok(a2 !== a && a2.target === b2 && shot.source === a2);
  assert.equal(a2.def, a.def, 'the enemy tables are shared, not copied');
  assert.ok(back.player.keys.has('red') && back.level === back.storeys[0].level && back.level.up === back.storeys[1].level);
  assert.equal(back.absent.damage(), undefined);
});

test('a damaged save, or one from a changed level, is refused', () => {
  const json = readJson('levels/z1_main_street.json');
  const data = wire(packWorld(new World(assets, json, {}), json));
  assert.throws(() => unpackWorld({ ...data, table: data.table.slice(0, 5) }, assets, json));
  assert.throws(() => unpackWorld({ root: [0], table: [{ c: 'Gone', f: {} }] }, assets, json));
  const changed = structuredClone(json);
  changed.things[3].x += 1;
  assert.notEqual(levelPrint(changed), levelPrint(json));
  assert.equal(levelPrint(readJson('levels/z1_main_street.json')), levelPrint(json));
});

test('the fields that go into a save haven\'t changed without anyone noticing', () => {
  const json = readJson('levels/z7_bloom.json');
  const w = withRandom(1, (r) => new World(assets, json, { rand: r }));
  w.things.push(new Projectile({ fx: 'fx_acid_spit', x: 5, y: 5, dx: 1, dy: 0, speed: 4, damage: [1, 2], owner: 'enemy' }, assets));
  w.spawnEffect('fx_puff', 5, 5);
  const shape = {};
  for (const { c, f } of packWorld(w, json).table) if (c) shape[c] = [...new Set([...(shape[c] || []), ...Object.keys(f)])].sort();
  const file = new URL('./golden/save-shape.json', import.meta.url);
  if (process.env.UPDATE_GOLDEN) writeFileSync(file, `${JSON.stringify(shape, null, 1)}\n`);
  assert.deepEqual(shape, JSON.parse(readFileSync(file)),
    'Fields changed. If a save from before would load wrongly (say, a new field that can\'t be undefined), raise SAVE_VERSION in src/game/save.js. Then run UPDATE_GOLDEN=1 npm test.');
});

test('a Scavenge run put aside comes back the same, on the same floor', () => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  try {
    const context = generatorContext(manifest);
    const run = new ScavengeRun({ zone: 'Z2', seed: 'K7Q2M9', difficulty: 'hard' });
    const w = new World(assets, run.floor(context), { difficulty: 'hard' });
    run.clearFloor({ kills: 6, secrets: 1 }, w.player.snapshot());
    const floor = run.floor(context), w2 = new World(assets, floor, { kit: run.kit, difficulty: 'hard' });
    withRandom(2, () => { for (let i = 0; i < 300; i++) w2.update(1 / 60, input(i)); });
    assert.ok(saves.putRun(run, { world: w2, json: floor }));
    const s = saves.get('run'), back = ScavengeRun.from(s.run);
    assert.deepEqual({ ...back }, { ...run });
    assert.equal(back.zoneName, run.zoneName);
    const again = back.floor(context);
    assert.equal(s.print, levelPrint(again), 'the seed gives the same floor');
    assert.equal(unpackWorld(s.data, assets, again, { difficulty: 'hard' }).player.x, w2.player.x);
    // At the exit there's no floor to keep, only the choice.
    assert.ok(saves.putRun(run, { result: { clear: 1, kills: 2, secrets: 3, total: 6 } }));
    assert.deepEqual([saves.get('run').data, saves.get('run').result.total], [null, 6]);
    // From a build with other saves, the run still counts; its floor starts over.
    kept.set('wallrot.save.run', JSON.stringify({ ...s, v: 0 }));
    assert.deepEqual([saves.get('run').data, saves.get('run').run.score], [null, run.score]);
    kept.set('wallrot.save.run', '{"v":1,"run":{"zone":"Z99"}}');
    assert.equal(saves.get('run'), null);
    saves.clear('run');
    assert.equal(saves.get('run'), null);
  } finally { delete globalThis.localStorage; }
});
