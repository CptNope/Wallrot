import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DIFFICULTIES, difficultyKey } from '../src/game/difficulty.js';
import { ScavengeRun } from '../src/game/scavenge.js';
import { World } from '../src/game/world.js';
import { Enemy } from '../src/game/entities.js';
import { DEFAULT_SETTINGS } from '../src/engine/storage.js';
import { ENEMIES } from '../src/game/defs.js';
import { placeholderAssets, seeded } from './helpers.mjs';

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

test('things flagged "hard" are only there on Hard, and nothing else changes', () => {
  for (const id of ['z1_main_street', 'z2_overpass', 'z3_st_agnes']) {
    const json = load(id);
    const specs = [json, ...(json.storeys || [])].flatMap((s) => s.things);
    const extra = specs.filter((t) => t.flags?.includes('hard'));
    assert.ok(extra.length >= 5, id);
    assert.ok(extra.every((t) => t.type.startsWith('enm_') && !t.id), `${id}: only plain enemies are Hard-only`);
    const count = (d) => world(d, id).totalEnemies;
    assert.equal(count('normal'), count('easy'));
    assert.equal(count('hard'), count('normal') + extra.length);
  }
});

test('Hard-only enemies stand on open floor, clear of walls, props and each other', () => {
  for (const id of ['z1_main_street', 'z2_overpass', 'z3_st_agnes']) {
    const w = world('hard', id);
    for (const st of w.storeys) {
      const solid = st.things.filter((t) => t.blocks);
      for (const e of solid.filter((t) => t instanceof Enemy && t.flags.includes('hard'))) {
        const at = `${id} ${st.id} ${e.type} ${e.x},${e.y}`;
        for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          const x = Math.floor(e.x + dx * e.radius), y = Math.floor(e.y + dy * e.radius);
          assert.ok(!st.level.isWall(x, y) && st.level.floors[y * st.level.w + x] !== null, `${at}: in a wall or over a drop`);
        }
        for (const o of solid) if (o !== e) assert.ok(Math.hypot(o.x - e.x, o.y - e.y) >= o.radius + e.radius, `${at}: overlaps ${o.type}`);
        if (st === w.storey) assert.ok(Math.hypot(e.x - w.player.x, e.y - w.player.y) > 6, `${at}: too close to the start`);
      }
    }
  }
});

test('Normal doesn\'t load art for enemies that are only there on Hard', () => {
  const json = load('z1_main_street');
  const ids = (d) => new Set(World.assetIds(json, d));
  assert.ok(ids('hard').has('enm_spitter') && !ids('normal').has('enm_spitter'));
  assert.ok(ids('normal').has('enm_runner'), 'Main Street has a runner on every difficulty');
  assert.deepEqual(ids(), ids('hard'), 'with no difficulty, everything');
});

test('running across the Warden\'s aim makes him miss more; standing or running at him doesn\'t', () => {
  const w = world('normal', 'z6_wall'), p = w.player;
  const e = w.things.find((t) => t.type === 'bos_warden');
  p.x = e.x + 6; p.y = e.y;
  const at = (vx, vy) => { p.vx = vx; p.vy = vy; return w.sidestep(e, e.def.attack); };
  assert.equal(at(0, 0), 0);
  assert.equal(at(4.2, 0), 0);
  assert.equal(at(0, 4.2), e.def.attack.sidestep);
  assert.ok(Math.abs(at(0, -2.1) - e.def.attack.sidestep / 2) < 1e-9);
  assert.equal(w.sidestep(e, { type: 'hitscan' }), 0, 'raiders are as they were');
});

test('ammo flagged "easy" is only there on Easy, and never the only thing of its kind left', () => {
  for (const id of ['z4_underline', 'z5_foundry', 'z6_wall']) {
    const ammo = (d) => world(d, id).storeys.flatMap((s) => s.things).filter((t) => t.type.startsWith('pkp_ammo')).map((t) => t.type);
    assert.equal(ammo('easy').length, ammo('normal').length + 2, id);
    assert.deepEqual(ammo('normal'), ammo('hard'));
    assert.ok(ammo('normal').filter((t) => t.includes('shells')).length >= 2, `${id}: shells on Normal`);
  }
});

test('the Warden\'s bullets do a quarter less on Normal, and are as written on Hard', () => {
  const atk = ENEMIES.bos_warden.attack;
  const mean = (d) => { const w = world(d, 'z6_wall'); let n = 0; w.rand = seeded(3); for (let i = 0; i < 4000; i++) n += w.gunDamage(atk); return n / 4000; };
  assert.ok(Math.abs(mean('normal') / mean('hard') - 0.75) < 0.01);
  assert.equal(world('normal').gunDamage({ damage: [6, 6] }), 6, 'other guns are untouched');
});
