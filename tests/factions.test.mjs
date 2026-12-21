import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TICK } from '../src/config.js';
import { factionOf, hostile } from '../src/game/defs.js';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { miniLevel, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

// Two rooms: the player shut in a cell on the left, out of everyone's sight; the fight on the right.
const arena = (things, rows) => miniLevel(rows || [
  '################',
  '#..#...........#',
  '#..#...........#',
  '#..#...........#',
  '################',
], { things: [{ type: 'ed_player_start', x: 1.5, y: 2.5, angle: 0 }, ...things] });

function run(world, seconds) {
  for (let t = 0; t < seconds; t += TICK) world.update(TICK, NO_INPUT);
}
const enemies = (w) => w.things.filter((t) => t instanceof Enemy);

test('raiders and the rot are enemies; nobody fights their own side', () => {
  assert.equal(factionOf('enm_raider_gun'), 'raider');
  assert.equal(factionOf('enm_shambler'), 'rot');
  assert.equal(factionOf('bos_warden'), 'rot');
  assert.ok(hostile('raider', 'rot') && hostile('rot', 'raider'));
  assert.ok(!hostile('rot', 'rot') && !hostile('raider', 'raider'));
});

test('a raider and a shambler fight with the player out of sight, and the kill counts', () => {
  const w = new World(placeholderAssets(), arena([
    { type: 'enm_raider_gun', x: 13.5, y: 2.5 },
    { type: 'enm_shambler', x: 7.5, y: 2.5 },
  ]), { rand: seeded(7) });
  run(w, 30);
  const [raider, zombie] = enemies(w);
  assert.ok(!raider.alive || !zombie.alive, `raider ${raider.hp} hp, shambler ${zombie.hp} hp`);
  assert.ok(w.kills >= 1);
  assert.equal(w.player.health, 100, 'the player was never touched');
});

test('two shamblers leave each other alone', () => {
  const w = new World(placeholderAssets(), arena([
    { type: 'enm_shambler', x: 6.5, y: 2.5 },
    { type: 'enm_shambler', x: 8.5, y: 2.5 },
  ]), { rand: seeded(2) });
  run(w, 15);
  for (const z of enemies(w)) assert.equal(z.hp, z.def.hp);
});

test('a firebug\'s bombs hit the zombies it throws them at', () => {
  const w = new World(placeholderAssets(), arena([
    { type: 'enm_raider_fire', x: 13.5, y: 2.5 },
    { type: 'enm_runner', x: 6.5, y: 2.5 },
  ]), { rand: seeded(4) });
  const runner = enemies(w)[1];
  run(w, 20);
  assert.ok(runner.hp < runner.def.hp, `runner at ${runner.hp} hp`);
});

test('a zombie hurt by a raider turns on him, even with the player closer', () => {
  // The player stands in the open this time; the shambler is between player and raider.
  const w = new World(placeholderAssets(), miniLevel([
    '################',
    '#..............#',
    '#..............#',
    '#..............#',
    '################',
  ], { things: [{ type: 'ed_player_start', x: 1.5, y: 2.5, angle: 0 },
    { type: 'enm_shambler', x: 4.5, y: 2.5 }, { type: 'enm_raider_gun', x: 14.5, y: 1.5 }] }), { rand: seeded(9) });
  const [zombie, raider] = enemies(w);
  zombie.wake(w); raider.wake(w);
  zombie.damage(5, w, { source: raider });
  assert.equal(zombie.victim(w), raider);
  run(w, 2);
  assert.equal(zombie.victim(w), raider, 'the grudge holds for a few seconds');
});

test('gunfire draws zombies round corners to its source', () => {
  // A zombie in a side room with no line of sight to the raider walks out toward the shot.
  const w = new World(placeholderAssets(), arena([
    { type: 'enm_raider_gun', x: 13.5, y: 1.5 },
    { type: 'enm_shambler', x: 5.5, y: 6.5 },
  ], [
    '################',
    '#..#...........#',
    '#..#...........#',
    '#..#...........#',
    '#..#..##########',
    '#..#..#.........',
    '#..#..#.........',
    '################',
  ].map((r) => r.padEnd(16, '#').slice(0, 16))), { rand: seeded(3) });
  const [raider, zombie] = enemies(w);
  raider.wake(w);
  const y0 = zombie.y;
  w.noise(raider.x, raider.y, 14);
  assert.ok(zombie.awake && zombie.heard, 'the shot woke the zombie and it heard where');
  run(w, 3);
  assert.ok(zombie.y < y0 - 1, `the zombie moved toward the shot (y ${y0} -> ${zombie.y.toFixed(2)})`);
});
