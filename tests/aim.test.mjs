import assert from 'node:assert/strict';
import { test } from 'node:test';
import { helpAim } from '../src/game/aim.js';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { miniLevel, NO_INPUT, placeholderAssets } from './helpers.mjs';

const assets = placeholderAssets();
const rows = ['##########', '#........#', '#........#', '#........#', '##########'];

/** A player looking east with a zombie 4 cells ahead, `off` radians to the right of the crosshair. */
function world(off, { wall = false } = {}) {
  const map = wall ? rows.map((r, y) => (y > 0 && y < 4 ? `${r.slice(0, 4)}#${r.slice(5)}` : r)) : rows;
  const w = new World(assets, miniLevel(map, { things: [{ type: 'ed_player_start', x: 2.5, y: 2.5, angle: 0 }, { type: 'enm_shambler', x: 6.5, y: 2.5 }] }), { kit: { weapons: ['wpn_pistol'], ammo: { '9mm': 50 } } });
  w.things.find((t) => t instanceof Enemy).wake(w);
  w.player.weapon = 'wpn_pistol';
  w.player.angle = -off;
  return w;
}
const help = (w, input) => helpAim(w, { ...NO_INPUT, mouseX: 0, ...input }, 1 / 60);

test('turning slows as the crosshair crosses an enemy, and only then', () => {
  assert.equal(help(world(0), { mouseX: 10 }).mouseX, 5);
  assert.equal(help(world(0.6), { mouseX: 10 }).mouseX, 10);
  const edge = help(world(0.13), { mouseX: 10 }).mouseX;
  assert.ok(edge > 5 && edge < 10, `eases in: ${edge}`);
});

test('shooting drifts onto an enemy the crosshair is near, from either side', () => {
  assert.ok(help(world(0.12), { fire: true }).mouseX > 0);
  assert.ok(help(world(-0.12), { fire: true }).mouseX < 0);
  assert.equal(help(world(0.12), {}).mouseX, 0, 'not without firing');
  assert.equal(help(world(0.5), { fire: true }).mouseX, 0, 'not to someone off to the side');
  assert.equal(help(world(0), { fire: true }).mouseX, 0, 'and it lets go once on target');
});

test('no help through walls', () => {
  assert.equal(help(world(0, { wall: true }), { mouseX: 10 }).mouseX, 10);
});
