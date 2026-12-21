import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineOfSight } from '../src/engine/raycast.js';
import { Renderer } from '../src/engine/renderer.js';
import { validateLevel } from '../src/engine/validate.js';
import { World } from '../src/game/world.js';
import { manifest, miniLevel, NO_INPUT, placeholderAssets, readJson, seeded } from './helpers.mjs';

const IDS = new Set(manifest.assets.map((a) => a.id));
const ROOM = [
  '############',
  '#..........#',
  '#..........#',
  '#..........#',
  '############',
];
/** A room whose columns from x = 6 rise to `h`, with ceilings `c` (default 1 + h). */
const ledge = (h, { c = null, things = [] } = {}) => miniLevel(ROOM, {
  heights: { legend: { u: h }, rows: ROOM.map((r) => r.replace(/^(.{6})\.\.\.\.\./, '$1uuuuu')) },
  ceilHeights: { legend: { u: c ?? 1 + h, k: c ?? 1 + h }, rows: ROOM.map((r) => r.replace(/^(.{6})\.\.\.\.\./, '$1uuuuu')) },
  things: [{ type: 'ed_player_start', x: 2.5, y: 2.5, angle: 0 }, ...things],
});
const walkEast = (w, seconds = 3) => { for (let i = 0; i < seconds * 60; i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 }); };

test('a level reads floor and ceiling heights; one without them is flat', () => {
  const w = new World(placeholderAssets(), ledge(0.25));
  assert.ok(w.level.hasHeights);
  assert.equal(w.level.floorZ(7.5, 2.5), 0.25);
  assert.equal(w.level.ceilZ(7.5, 2.5), 1.25);
  assert.equal(w.level.floorZ(2.5, 2.5), 0);
  assert.ok(!new World(placeholderAssets(), miniLevel(ROOM, { things: [{ type: 'ed_player_start', x: 2.5, y: 2.5 }] })).level.hasHeights);
});

test('the player climbs a quarter step, but a waist-high ledge is a wall', () => {
  const low = new World(placeholderAssets(), ledge(0.25));
  walkEast(low);
  assert.ok(low.player.x > 7, `climbed the step (x = ${low.player.x.toFixed(2)})`);
  assert.equal(low.player.z, 0.25);
  assert.ok(Math.abs(low.player.viewZ - 0.25) < 1e-6, 'and the view eased up to it');
  const high = new World(placeholderAssets(), ledge(0.5));
  walkEast(high);
  assert.ok(high.player.x < 6, `stopped at the ledge (x = ${high.player.x.toFixed(2)})`);
});

test('a ceiling too low to stand under blocks the way, and the checks say so', () => {
  const w = new World(placeholderAssets(), ledge(0, { c: 0.6 }));
  walkEast(w);
  assert.ok(w.player.x < 6);
  const errors = validateLevel(ledge(0, { c: 0.6 }), IDS).filter((p) => p.severity === 'error').map((p) => p.message);
  assert.ok(errors.some((m) => /too low to stand under/.test(m)), errors.join('\n'));
});

test('enemies path up steps they can climb, never up a ledge', () => {
  const up = new World(placeholderAssets(), ledge(0.25));
  up.player.x = 9.5; up.updateFlow();
  assert.ok(up.flow[2 * 12 + 2] > 0, 'from the low floor to a player on a step');
  // High ceilings everywhere, so stepping off the ledge has room overhead.
  const tall = ledge(0.75);
  tall.ceilHeights = { legend: { k: 2 }, rows: ROOM.map((r) => r.replace(/\./g, 'k')) };
  const cliff = new World(placeholderAssets(), tall);
  cliff.player.x = 9.5; cliff.player.z = 0.75; cliff.updateFlow();
  assert.equal(cliff.flow[2 * 12 + 2], -1, 'no path up a ledge');
  cliff.player.x = 2.5; cliff.updateFlow();
  assert.ok(cliff.flow[2 * 12 + 9] > 0, 'but they can drop down off it');
});

test('a ledge blocks sight and shots that pass under its top', () => {
  const w = new World(placeholderAssets(), ledge(1, { c: 2 }));
  const l = w.level;
  assert.ok(!lineOfSight(l, 2.5, 2.5, 9.5, 2.5), 'from the floor, the top of a wall-high ledge is out of sight');
  assert.ok(lineOfSight(l, 2.5, 2.5, 4.5, 2.5));
  const shot = w.traceShot(2.5, 2.5, 0, { slope: 0 });
  assert.ok(shot.wallHit?.ledge && shot.dist < 4.1, `the shot stops at the ledge (${shot.dist})`);
});

test('things stand on the floor of their cell', () => {
  const w = new World(placeholderAssets(), ledge(0.25, { things: [{ type: 'prp_crate', x: 8.5, y: 2.5 }] }));
  const s = w.sprites().find((sp) => sp.tex && Math.abs(sp.x - 8.5) < 1e-6);
  assert.equal(s.z, 0.25);
});

test('the height renderer draws a flat level almost exactly like the flat renderer', () => {
  // Same level, same views: once as it is, once forced through renderHeights. Pixel rounding
  // at edges differs a little; the walls, floors and ceilings must not.
  const json = readJson('tests/fixtures/render_level.json');
  const realRandom = Math.random;
  Math.random = seeded(7);
  try {
    const w = new World(placeholderAssets(), json, { god: true, rand: seeded(1) });
    w.things = [];
    const a = new Renderer(1), b = new Renderer(1);
    const open = [];
    for (let y = 1; y < w.level.h - 1; y++) for (let x = 1; x < w.level.w - 1; x++) if (!w.level.blocks(x, y)) open.push([x + 0.5, y + 0.5]);
    let diff = 0, total = 0;
    for (let i = 0; i < 6; i++) {
      const [x, y] = open[Math.floor(((i + 0.5) / 6) * open.length)];
      Object.assign(w.player, { x, y, angle: i * 1.1, pitch: 0 });
      w.level.hasHeights = false;
      a.render(w);
      w.level.hasHeights = true;
      b.render(w);
      for (let k = 0; k < a.view.length; k++) { total++; if (a.view[k] !== b.view[k]) diff++; }
    }
    assert.ok(diff / total < 0.01, `${((diff / total) * 100).toFixed(2)}% of pixels differ`);
  } finally {
    Math.random = realRandom;
  }
});

test('a step in front of a sprite hides its feet', () => {
  // Player on the low floor, a crate behind a waist-high ledge: the ledge's face covers its bottom.
  const w = new World(placeholderAssets(), ledge(0.5, { things: [{ type: 'prp_crate', x: 9.5, y: 2.5 }] }));
  const r = new Renderer(1);
  w.player.angle = 0;
  r.render(w);
  const x = r.vw / 2;
  assert.ok(r.cpN[x] >= 1, 'the column remembered the step');
  assert.ok(r.cpBot[x * 32] < r.vh, 'its free rows end above the bottom of the view');
});

test('the height renderer draws see-through walls and wall decals like the flat renderer', async () => {
  const { Texture } = await import('../src/engine/texture.js');
  const json = miniLevel([
    '##########',
    '#...F....#',
    '#........#',
    '##########',
  ], { things: [{ type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 },
    { type: 'dcl_blood_wall_a', x: 8.6, y: 2.5, angle: 0, z: 0.5, size: 0.8 }] });
  json.walls.legend.F = 'tex_z2_fence';
  json.floors.legend.F = 'flr_conc';
  json.ceilings.legend.F = 'cel_conc';
  const a = placeholderAssets();
  const tex = (w, h, f) => { const t = new Texture(w, h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t.data[y * w + x] = f(x, y); return t.finalize(); };
  a.textures.set(a.job('tex_z2_fence').files[0], tex(64, 64, (x) => ((x >> 3) % 2 ? 0xff0000ff : 0)));
  a.textures.set(a.job('dcl_blood_wall_a').files[0], tex(64, 64, () => 0xff00ffff));
  const w = new World(a, json, { god: true });
  w.things = [];
  const r1 = new Renderer(1), r2 = new Renderer(1);
  const yellow = (buf) => buf.filter((c) => (c & 255) > 90 && ((c >>> 8) & 255) > 90 && ((c >>> 16) & 255) < 40).length;
  for (const [x, y, ang] of [[1.5, 1.5, 0], [1.5, 2.5, 0.2], [2.5, 2.5, 0]]) {
    Object.assign(w.player, { x, y, angle: ang });
    w.level.hasHeights = false; r1.render(w);
    w.level.hasHeights = true; r2.render(w);
    let diff = 0;
    for (let k = 0; k < r1.view.length; k++) if (r1.view[k] !== r2.view[k]) diff++;
    assert.ok(diff / r1.view.length < 0.01, `view from ${x}, ${y}: ${((diff / r1.view.length) * 100).toFixed(2)}% differ`);
    assert.ok(r2.maskN.some((n) => n > 0) === r1.maskN.some((n) => n > 0), 'the fence is masked in both');
  }
  Object.assign(w.player, { x: 2.5, y: 2.5, angle: 0 });
  w.level.hasHeights = false; r1.render(w);
  w.level.hasHeights = true; r2.render(w);
  assert.ok(yellow(r1.view) > 50, `the decal shows on a flat level (${yellow(r1.view)} pixels)`);
  assert.ok(Math.abs(yellow(r2.view) - yellow(r1.view)) <= yellow(r1.view) * 0.05, `and the same on a level with heights (${yellow(r2.view)} pixels)`);
});
