import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateLevel } from '../src/engine/validate.js';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { manifest, miniLevel, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

const IDS = new Set(manifest.assets.map((a) => a.id));
const ROOM = [
  '##########',
  '#........#',
  '#........#',
  '#........#',
  '##########',
];

/** A ground floor and an upstairs joined by stairwells at the east end (x 8). */
const building = ({ ground = [], upstairs = [], groundTriggers = [], upTriggers = [] } = {}) => {
  const up = miniLevel(ROOM);
  return miniLevel(ROOM, {
    things: [
      { type: 'ed_player_start', x: 2.5, y: 2.5, angle: 0 },
      { type: 'ed_stairs', id: 'st_g', to: 'st_u', x: 8.5, y: 2.5, angle: 180 },
      ...ground,
    ],
    triggers: [{ id: 't_end', use: [9, 2], actions: [{ do: 'end' }] }, ...groundTriggers],
    storeys: [{
      id: 'upstairs', name: 'Second floor',
      walls: up.walls, floors: up.floors, ceilings: up.ceilings,
      things: [{ type: 'ed_stairs', id: 'st_u', to: 'st_g', x: 8.5, y: 2.5, angle: 180 }, ...upstairs],
      triggers: upTriggers,
    }],
  });
};

const stepTo = (w, x, y) => { w.player.x = x; w.player.y = y; w.update(1 / 35, NO_INPUT); };

test('a stairwell takes the player to its partner on the other storey, and back only after stepping off', () => {
  const w = new World(placeholderAssets(), building());
  assert.equal(w.storey.id, 'main');
  stepTo(w, 8.5, 2.5);
  assert.equal(w.storey.id, 'upstairs');
  assert.equal(w.level, w.storey.level);
  assert.deepEqual([w.player.x, w.player.y], [8.5, 2.5]);
  assert.ok(Math.abs(w.player.angle - Math.PI) < 1e-9, 'faces the arrival marker\'s angle');
  assert.ok(w.events.some((e) => e.id === 'stairs'));
  assert.ok(w.messages.some((m) => m.text === 'Second floor'));
  stepTo(w, 8.5, 2.5);
  assert.equal(w.storey.id, 'upstairs', 'standing on the arrival stairwell does not send you back');
  stepTo(w, 6.5, 2.5);
  stepTo(w, 8.5, 2.5);
  assert.equal(w.storey.id, 'main', 'stepping off and on again does');
});

test('each storey keeps its own things, and the one you are not on stands still', () => {
  const w = new World(placeholderAssets(), building({ upstairs: [{ type: 'enm_shambler', id: 'z_up', x: 2.5, y: 2.5 }] }), { rand: seeded(2) });
  assert.equal(w.things.filter((t) => t instanceof Enemy).length, 0, 'nothing on the ground floor');
  assert.equal(w.totalEnemies, 1, 'the kill total counts every storey');
  const z = w.storeys[1].things.find((t) => t.id === 'z_up');
  z.wake(w);
  for (let i = 0; i < 70; i++) w.update(1 / 35, NO_INPUT);
  assert.deepEqual([z.x, z.y], [2.5, 2.5], 'frozen while the player is downstairs');
  stepTo(w, 8.5, 2.5);
  for (let i = 0; i < 70; i++) w.update(1 / 35, NO_INPUT);
  assert.ok(z.x > 3, 'moves once the player is up there');
});

test('a trigger acts on its own storey, even when fired from another', () => {
  const up = { id: 'door_up', type: 'int_door_metal', x: 5.5, y: 2.5 };
  const lvl = building({
    groundTriggers: [{ id: 't_lever', rect: [3, 1, 1, 3], actions: [{ do: 'trigger', target: 't_upstairs' }] }],
    upTriggers: [{ id: 't_upstairs', actions: [{ do: 'open', target: 'door_up' }, { do: 'spawn', what: 'enm_shambler', at: 'sp_up', count: 1 }] }],
    upstairs: [up, { type: 'ed_spawner', id: 'sp_up', x: 2.5, y: 1.5 }],
  });
  // A door needs walls either side: give the upstairs room a north-south partition with a doorway.
  lvl.storeys[0].walls.rows = ['##########', '#....#...#', '#........#', '#....#...#', '##########'];
  const w = new World(placeholderAssets(), lvl);
  stepTo(w, 3.5, 2.5);
  const st = w.storeys[1];
  assert.equal(st.level.doorById('door_up').target, 1, 'the upstairs door opens');
  assert.equal(st.things.filter((t) => t instanceof Enemy).length, 1, 'the shambler appears upstairs');
  assert.equal(w.things.filter((t) => t instanceof Enemy).length, 0, 'not down here');
});

test('awake zombies close behind the player follow up the stairs a moment later', () => {
  const w = new World(placeholderAssets(), building({ ground: [{ type: 'enm_shambler', id: 'z', x: 6.5, y: 2.5 }] }), { rand: seeded(4) });
  const z = w.things.find((t) => t.id === 'z');
  z.wake(w);
  w.god = true;
  stepTo(w, 8.5, 2.5);
  assert.equal(w.storey.id, 'upstairs');
  assert.ok(w.arrivals.length === 1, 'it is on its way');
  for (let i = 0; i < 35 * 6 && !w.things.includes(z); i++) w.update(1 / 35, NO_INPUT);
  assert.ok(w.things.includes(z), 'it came up');
  assert.ok(!w.storeys[0].things.includes(z), 'and left the ground floor');
  assert.ok(Math.hypot(z.x - 8.5, z.y - 2.5) < 1.2, 'out of the stairwell');
});

test('level checks follow stairwells: a good building passes, broken links and lost storeys fail', () => {
  const errors = (lvl) => validateLevel(lvl, IDS).filter((p) => p.severity === 'error').map((p) => p.message);
  const good = building({ upstairs: [{ type: 'pkp_medkit', x: 2.5, y: 2.5 }] });
  assert.deepEqual(errors(good), []);

  const nowhere = building();
  nowhere.things[1].to = 'st_missing';
  assert.ok(errors(nowhere).some((m) => /leads nowhere/.test(m)));

  const cut = building({ upstairs: [{ type: 'pkp_medkit', x: 2.5, y: 2.5 }] });
  cut.things.splice(1, 1); // no way up
  const e = errors(cut);
  assert.ok(e.some((m) => /Second floor: No stairwell leads to this storey/.test(m)), e.join('\n'));

  const twoStarts = building({ upstairs: [{ type: 'ed_player_start', x: 2.5, y: 2.5 }] });
  assert.ok(errors(twoStarts).some((m) => /More than one storey has a player start/.test(m)));
});

test('a level preloads the art of every storey', () => {
  const lvl = building({ upstairs: [{ type: 'prp_crate', x: 2.5, y: 2.5 }] });
  lvl.storeys[0].floors = { legend: { '.': 'flr_lino', '#': 'flr_lino' }, rows: ROOM };
  const ids = World.assetIds(lvl);
  assert.ok(ids.includes('prp_crate') && ids.includes('flr_lino'));
});
