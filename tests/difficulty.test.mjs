import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIFFICULTIES, difficultyKey } from '../src/game/difficulty.js';
import { ScavengeRun } from '../src/game/scavenge.js';
import { World } from '../src/game/world.js';
import { Enemy } from '../src/game/entities.js';
import { DEFAULT_SETTINGS } from '../src/engine/storage.js';
import { placeholderAssets } from './helpers.mjs';

const assets = placeholderAssets();
const load = (id) => JSON.parse(readFileSync(new URL(`../levels/${id}.json`, import.meta.url)));
const world = (difficulty, id = 'z1_main_street') => new World(assets, load(id), { difficulty });

test('Normal changes nothing, and is what old saves and unknown values get', () => {
  const { name, about, ...numbers } = DIFFICULTIES.normal;
  assert.ok(Object.values(numbers).every((n) => n === 1));
  assert.equal(DEFAULT_SETTINGS.difficulty, 'normal');
  for (const v of [undefined, null, 'nightmare', 'toString']) assert.equal(difficultyKey(v), 'normal');
});

test('hits hurt less on Easy and more on Hard, and never round down to nothing', () => {
  const lost = (d, n) => { const w = world(d); w.player.armor = 0; w.player.damage(n, w); return 100 - w.player.health; };
  assert.deepEqual([lost('easy', 20), lost('normal', 20), lost('hard', 20)], [10, 20, 28]);
  assert.equal(lost('easy', 1), 1);
  assert.equal(lost('hard', 0), 0);
});

test('a boss falls sooner on Easy; other enemies take the same', () => {
  const left = (d, boss) => {
    const w = world(d, 'z6_wall');
    const e = w.storeys.flatMap((s) => s.things).find((t) => t instanceof Enemy && Boolean(t.def.boss) === boss && !t.def.frontArmor);
    e.damage(30, w);
    return e.def.hp - e.hp;
  };
  assert.equal(left('normal', true), 30);
  assert.ok(Math.abs(left('easy', true) - 30 / 0.7) < 1e-9);
  assert.equal(left('easy', false), left('hard', false));
});

test('ammo goes further on Easy, up to the same limit', () => {
  const got = (d, have) => { const w = world(d); w.player.ammo['9mm'] = have; w.tryPickup({ type: 'pkp_ammo_9mm_mag', def: { ammo: { '9mm': 12 } } }); return w.player.ammo['9mm']; };
  assert.deepEqual([got('easy', 0), got('normal', 0), got('hard', 0)], [18, 12, 12]);
  assert.equal(got('easy', 195), 200);
});

test('a Scavenge run keeps its difficulty, and the score shown live is the score banked', () => {
  const stats = { kills: 7, secrets: 1 };
  const total = (difficulty) => {
    const run = new ScavengeRun({ zone: 'Z1', seed: 'TEST', difficulty });
    const live = run.liveScore(stats), s = run.clearFloor(stats, null);
    assert.equal(live, s.kills + s.secrets);
    assert.equal(run.score, s.clear + s.kills + s.secrets);
    assert.equal(run.record().difficulty, difficulty);
    return run.score;
  };
  const n = total('normal');
  assert.ok(Math.abs(total('easy') - n / 2) <= 2 && Math.abs(total('hard') - n * 1.5) <= 2);
});
