import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { miniLevel, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

const assets = placeholderAssets();

/** Whether an enemy gets to a player standing still, in 20 seconds. */
function reaches(rows, enemy, props, player) {
  const real = Math.random;
  Math.random = seeded(4);
  try {
    const w = new World(assets, miniLevel(rows, {
      things: [{ type: 'ed_player_start', x: player[0], y: player[1], angle: 0 }, { type: 'enm_crawler', x: enemy[0], y: enemy[1] },
        ...props.map(([x, y]) => ({ type: 'prp_hive_pod', x, y }))],
    }), { god: true, rand: seeded(4) });
    const e = w.things.find((t) => t instanceof Enemy);
    e.wake(w);
    for (let i = 0; i < 60 * 20; i++) {
      w.update(1 / 60, NO_INPUT);
      if (Math.hypot(e.x - w.player.x, e.y - w.player.y) < 1.1) return true;
    }
    return false;
  } finally { Math.random = real; }
}

test('an enemy goes round a prop against a wall instead of shuffling behind it', () => {
  // As found on a Scavenge floor: the prop straight between them, seen past now and then.
  const rows = ['##########', '#...#....#', '#...#....#', '#........#', '#...#....#', '#...#....#', '##########'];
  assert.ok(reaches(rows, [5.5, 5.5], [[5.5, 4.5]], [3.5, 3.5]));
});

test('an enemy in the open walks round a row of props', () => {
  const rows = ['##########', '#........#', '#........#', '#........#', '#........#', '#........#', '##########'];
  assert.ok(reaches(rows, [4.5, 5.5], [[3.5, 3.5], [4.5, 3.5], [5.5, 3.5]], [4.5, 1.5]));
});

test('the path takes the free side of a prop, and still goes past one that fills the only way', () => {
  const w = new World(assets, miniLevel(['#######', '#.....#', '###.###', '#.....#', '#######'], {
    things: [{ type: 'ed_player_start', x: 3.5, y: 1.5, angle: 0 }, { type: 'prp_hive_pod', x: 3.5, y: 2.5 }],
  }), {});
  w.updateFlow();
  assert.ok(w.flow[3 * 7 + 3] > 2, 'the gap costs more, but is not a wall');
});
