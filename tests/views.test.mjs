import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from '../src/engine/texture.js';
import { AssetStore } from '../src/engine/assets.js';
import { Prop, defaultFacing } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { manifest, miniLevel } from './helpers.mjs';

// Five solid views, each a different colour, so a test can tell which one is shown.
const views = Array.from({ length: 5 }, (_, i) => `assets/sprites/props/prp_car_burnt_views_f${i + 1}.png`);
const assetsWithViews = async () => {
  const store = new AssetStore({
    manifest,
    loadImage: async (f) => {
      const i = views.indexOf(f);
      if (i < 0) return null;
      return new Texture(4, 4, new Uint32Array(16).fill(0xff000000 | (i + 1))).finalize();
    },
  });
  await store.load(['prp_car_burnt', 'prp_car_burnt_views']);
  return store;
};
const viewIndex = (sp) => sp.tex.data[0] & 0xff;

const street = (thing) => miniLevel([
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
], { things: [{ type: 'ed_player_start', x: 1.5, y: 2.5, angle: 0 }, thing] });

test('a prop shows the view for where the player stands, mirrored on its left', async () => {
  const w = new World(await assetsWithViews(), street({ type: 'prp_car_burnt', x: 6.5, y: 2.5, angle: 0 }));
  const car = w.things.find((t) => t instanceof Prop);
  const look = (x, y) => { w.player.x = x; w.player.y = y; const sp = car.sprite(w); return [viewIndex(sp), Boolean(sp.flip)]; };
  assert.deepEqual(look(9.5, 2.5), [1, false], 'in front (east of a car facing east)');
  assert.deepEqual(look(8.5, 3.5), [2, false], 'front-right (south-east)');
  assert.deepEqual(look(6.5, 3.5), [3, false], 'right side (south)');
  assert.deepEqual(look(6.5, 1.5), [3, true], 'left side (north): the right side, mirrored');
  assert.deepEqual(look(3.5, 2.5), [5, false], 'behind');
});

test('without views a prop is drawn as before', async () => {
  const store = new AssetStore({ manifest });
  const w = new World(store, street({ type: 'prp_car_burnt', x: 6.5, y: 2.5 }));
  const car = w.things.find((t) => t instanceof Prop);
  assert.equal(car.view(w), null);
  assert.ok(!car.sprite(w).flip);
});

test('a prop without an angle faces the most open way', () => {
  const lvl = new World(new AssetStore({ manifest }), miniLevel([
    '#######',
    '#.....#',
    '#.#####',
    '#.#####',
    '#######',
  ], { things: [{ type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 }] })).level;
  assert.equal(defaultFacing(lvl, 1.5, 1.5), 0, 'a corner with the corridor running east faces east');
  assert.equal(defaultFacing(lvl, 1.5, 3.5), -Math.PI / 2 + 2 * Math.PI, 'the end of a dead end faces back up it (north)');
});

test('a level loads the views of its props', async () => {
  const { World } = await import('../src/game/world.js');
  const fs = await import('node:fs');
  const ids = World.assetIds(JSON.parse(fs.readFileSync(new URL('../levels/z1_main_street.json', import.meta.url))));
  assert.ok(ids.includes('prp_car_burnt_views'));
  assert.ok(ids.includes('prp_dumpster_views'));
});

test('an animated prop keeps its own drawing straight on, and turns to its views', async () => {
  const files = Array.from({ length: 5 }, (_, i) => `assets/sprites/props/prp_vending_views_f${i + 1}.png`);
  const store = new AssetStore({
    manifest,
    loadImage: async (f) => {
      const i = files.indexOf(f);
      return i < 0 ? null : new Texture(4, 4, new Uint32Array(16).fill(0xff000000 | (i + 1))).finalize();
    },
  });
  await store.load(['prp_vending', 'prp_vending_views']);
  const w = new World(store, street({ type: 'prp_vending', x: 6.5, y: 2.5, angle: 0 }));
  const vm = w.things.find((t) => t instanceof Prop);
  w.player.x = 9.5; w.player.y = 2.5;
  assert.equal(vm.view(w), null, 'straight on: the flickering original');
  w.player.x = 8.5; w.player.y = 3.5;
  assert.equal(vm.view(w).tex.data[0] & 0xff, 2, 'front-right: the second view');
});
