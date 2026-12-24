import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WEAPONS } from '../src/game/defs.js';
import { Effect } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { miniLevel, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

const ROOM = ['############', '#..........#', '#..........#', '#..........#', '############'];

test('the flamethrower throws a stream of puffs that fly out, swell and stop at walls', () => {
  const w = new World(placeholderAssets(), miniLevel(ROOM, { things: [{ type: 'ed_player_start', x: 1.5, y: 2.5, angle: 0 }] }), { rand: seeded(4) });
  w.playerFlame(WEAPONS.find((d) => d.id === 'wpn_flamer'));
  const puffs = w.things.filter((t) => t instanceof Effect && t.type === 'fx_flame_stream');
  assert.equal(puffs.length, 2);
  assert.ok(puffs.every((p) => p.x < 2.4), 'they start at the nozzle, not a cell out');
  const s0 = puffs[0].sprite(w).scale;
  for (let i = 0; i < 12; i++) w.update(1 / 35, NO_INPUT);
  assert.ok(puffs[0].x > 3, `flown downrange (${puffs[0].x.toFixed(2)})`);
  assert.ok(puffs[0].sprite(w).scale > s0, 'and swollen');
  for (let i = 0; i < 40; i++) for (const p of puffs) p.update(1 / 35, w);
  assert.ok(puffs.every((p) => p.x < 11), 'never through the far wall');
});
