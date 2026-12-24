import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Texture } from '../src/engine/texture.js';
import { AssetStore } from '../src/engine/assets.js';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { manifest, miniLevel, NO_INPUT } from './helpers.mjs';

// Enemy angles (ADR 0004, version 2): idle and walk from the front-quarter (a2), side (a3),
// back-quarter (a4) and back (a5). Each angle's frames are a solid colour k, so a test can tell.
const angleOf = (f) => Number((f.match(/enm_shambler_angles_\w+_a(\d)_f\d\.png$/) || [])[1] || 0);
const store = async () => {
  const s = new AssetStore({
    manifest,
    loadImage: async (f) => {
      const k = angleOf(f) || (f.includes('enm_shambler_') && f.includes('_a1_') ? 1 : 0);
      if (!k) return null;
      return new Texture(4, 4, new Uint32Array(16).fill(0xff000000 | k)).finalize();
    },
  });
  await s.load(['enm_shambler', 'enm_shambler_angles']);
  return s;
};
const shown = (sp) => [sp.tex.data[0] & 0xff, Boolean(sp.flip)];

const room = (thing) => miniLevel([
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
], { things: [{ type: 'ed_player_start', x: 1.5, y: 2.5, angle: 0 }, thing] });

test('the manifest has the shambler angles: idle and walk at a2-a5, named without _a1', () => {
  const a = manifest.assets.find((x) => x.id === 'enm_shambler_angles');
  assert.ok(a, 'enm_shambler_angles is listed');
  assert.deepEqual(a.jobs.map((j) => j.state).sort(), ['idle_a2', 'idle_a3', 'idle_a4', 'idle_a5', 'walk_a2', 'walk_a3', 'walk_a4', 'walk_a5']);
  assert.equal(a.jobs.find((j) => j.state === 'walk_a3').files[0], 'assets/sprites/enemies/enm_shambler_angles_walk_a3_f1.png');
});

test('an enemy shows the angle for where the player stands, mirrored on its left', async () => {
  const w = new World(await store(), room({ type: 'enm_shambler', x: 6.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  const look = (x, y) => { w.player.x = x; w.player.y = y; return shown(z.sprite(w)); };
  assert.deepEqual(look(9.5, 2.5), [1, false], 'in front (east of a shambler facing east)');
  assert.deepEqual(look(8.5, 3.5), [2, false], 'front-right quarter (south-east)');
  assert.deepEqual(look(6.5, 3.5), [3, false], 'right side (south)');
  assert.deepEqual(look(6.5, 1.5), [3, true], 'left side (north): the right side, mirrored');
  assert.deepEqual(look(4.5, 3.5), [4, false], 'back-right quarter (south-west)');
  assert.deepEqual(look(3.5, 2.5), [5, false], 'behind');
});

test('attacks, pain and death stay front-on', async () => {
  const w = new World(await store(), room({ type: 'enm_shambler', x: 6.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  w.player.x = 6.5; w.player.y = 3.5; // its right side
  z.anim.set(z.type, 'atk', 8, false);
  assert.equal(z.angled(w), null);
  assert.ok(!z.sprite(w).flip);
});

test('an enemy without angle art is drawn straight on from every side', async () => {
  const w = new World(new AssetStore({ manifest }), room({ type: 'enm_runner', x: 6.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  w.player.x = 3.5; w.player.y = 2.5;
  assert.equal(z.angled(w), null);
});

test('a walking enemy turns to face where it goes', async () => {
  const w = new World(await store(), room({ type: 'enm_shambler', x: 8.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  w.player.x = 2.5; w.player.y = 2.5;
  for (let i = 0; i < 60 && z.anim.state !== 'walk'; i++) w.update(1 / 30, NO_INPUT);
  for (let i = 0; i < 10; i++) w.update(1 / 30, NO_INPUT);
  assert.ok(Math.cos(z.angle) < -0.9, `faces west toward the player (angle ${z.angle.toFixed(2)})`);
  assert.deepEqual(shown(z.sprite(w)), [1, false], 'so the player sees its front');
});

test('an angle with a frame missing is not used at all, so the walk does not flicker', async () => {
  const s = new AssetStore({
    manifest,
    loadImage: async (f) => (/angles_walk_a3_f2/.test(f) ? null : new Texture(4, 4, new Uint32Array(16).fill(0xff000000 | (angleOf(f) || 1))).finalize()),
  });
  await s.load(['enm_shambler', 'enm_shambler_angles']);
  const w = new World(s, room({ type: 'enm_shambler', x: 6.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  w.player.x = 6.5; w.player.y = 3.5; // its right side: a3
  z.anim.set(z.type, 'walk', 8, true);
  assert.equal(z.angled(w), null, 'walk a3 has a hole: front view throughout');
  w.player.x = 8.5; // front-right quarter: a2 is whole
  assert.equal(z.angled(w).tex.data[0] & 0xff, 2);
});

test('an enemy that runs or crawls uses angles of its own move state', async () => {
  const s = new AssetStore({
    manifest,
    loadImage: async (f) => {
      const m = f.match(/enm_runner_angles_(\w+)_a(\d)_f\d\.png$/);
      const k = m ? Number(m[2]) : f.includes('enm_runner_') ? 1 : 0;
      return k ? new Texture(4, 4, new Uint32Array(16).fill(0xff000000 | k)).finalize() : null;
    },
  });
  await s.load(['enm_runner', 'enm_runner_angles']);
  assert.deepEqual(manifest.assets.find((a) => a.id === 'enm_runner_angles').jobs.map((j) => j.state).filter((x) => x.endsWith('a3')).sort(), ['idle_a3', 'run_a3']);
  const w = new World(s, room({ type: 'enm_runner', x: 6.5, y: 2.5, angle: 0 }));
  const z = w.things.find((t) => t instanceof Enemy);
  w.player.x = 6.5; w.player.y = 3.5;
  z.anim.set(z.type, 'run', 8, true);
  assert.equal(z.angled(w).tex.data[0] & 0xff, 3, 'its run, seen from the side');
});
