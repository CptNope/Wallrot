import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinStoreys, Level } from '../src/engine/level.js';
import { Renderer } from '../src/engine/renderer.js';
import { Texture } from '../src/engine/texture.js';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { validateLevel } from '../src/engine/validate.js';
import { manifest, miniLevel, NO_INPUT, placeholderAssets, readJson, seeded } from './helpers.mjs';

// A ground floor whose three steps (x 8 to 10) rise east under an open ceiling, and an upstairs
// whose floor is open over the stairwell (x 7 to 10) with a landing at the top (x 11).
const GROUND = [
  '##############',
  '#..........###',
  '#..........###',
  '#..........###',
  '##############',
];
const UP = [
  '##############',
  '#######.....##',
  '#######.....##',
  '#######.....##',
  '##############',
];
const SHAFT = (r) => r.replace(/^(.{7})..../, '$1oooo'); // x 7 to 10 open
const STEPS = (r) => r.replace(/^(.{8}).../, '$1abc');

const house = ({ z = 1, ground = [], upstairs = [] } = {}) => {
  const up = miniLevel(UP);
  return miniLevel(GROUND, {
    ceilings: { legend: { '.': 'cel_conc', '#': 'cel_conc' }, rows: GROUND.map((r, y) => (y >= 1 && y <= 3 ? SHAFT(r) : r)) },
    heights: { legend: { a: 0.25, b: 0.5, c: 0.75 }, rows: GROUND.map((r, y) => (y >= 1 && y <= 3 ? STEPS(r) : r)) },
    things: [{ type: 'ed_player_start', x: 2.5, y: 2.5, angle: 0 }, ...ground],
    storeys: [{
      id: 'upstairs', name: 'Landing', z,
      walls: { ...up.walls, legend: { ...up.walls.legend, '#': 'tex_z3_tile' } },
      floors: { legend: { '.': 'flr_lino', '#': 'flr_lino' }, rows: UP.map((r, y) => (y >= 1 && y <= 3 ? SHAFT(r) : r)) },
      ceilings: up.ceilings,
      things: upstairs,
    }],
  });
};
const walk = (w, seconds, input = { forward: 1 }) => { for (let i = 0; i < seconds * 60; i++) w.update(1 / 60, { ...NO_INPUT, ...input }); };

test('storeys one wall height apart are joined through cells open in both', () => {
  const w = new World(placeholderAssets(), house());
  const [g, u] = w.storeys.map((st) => st.level);
  assert.equal(g.up, u);
  assert.equal(u.down, g);
  assert.equal(g.upShaft.reduce((a, b) => a + b, 0), 12);
  // Each borrows the other's height in the shaft: the stairs' ceiling is upstairs' plus one,
  // upstairs' floor there is the step under it less one.
  assert.equal(g.ceilZ(9.5, 2.5), 2);
  assert.equal(u.floorZ(9.5, 2.5), -0.5);
  assert.equal(u.floorZ(11.5, 2.5), 0);
  assert.equal(g.ceilZ(3.5, 2.5), 1, 'outside the shaft nothing changes');
  // Without a z (or two apart) nothing is joined.
  assert.equal(new World(placeholderAssets(), house({ z: null })).level.up, null);
  const apart = [new Level(house()), new Level({ ...house().storeys[0], size: house().size, z: 2 })];
  assert.equal(joinStoreys(apart), 0);
});

test('the player walks up the stairs onto the storey above with no fade, and back down', () => {
  const w = new World(placeholderAssets(), house());
  walk(w, 3);
  assert.equal(w.storey.id, 'upstairs', `on the landing (x = ${w.player.x.toFixed(2)}, z = ${w.player.z})`);
  assert.ok(w.player.x > 11, 'climbed to the top');
  assert.equal(w.player.z, 0);
  assert.equal(w.fade, 0, 'no fade');
  w.player.angle = Math.PI;
  walk(w, 3);
  assert.equal(w.storey.id, 'main', 'and back down the same stairs');
  assert.ok(w.player.x < 7);
  assert.equal(w.player.z, 0);
});

test('enemies chasing close behind follow up the stairs', () => {
  const w = new World(placeholderAssets(), house({ ground: [{ type: 'enm_shambler', x: 4.5, y: 2.5, angle: 0 }] }));
  const e = w.things.find((t) => t instanceof Enemy);
  e.awake = true; e.target = w.player;
  w.player.x = 9.5; w.player.z = w.player.viewZ = 0.5;
  w.update(1 / 60, NO_INPUT);
  assert.equal(w.storey.id, 'upstairs');
  for (let i = 0; i < 400 && !w.things.includes(e); i++) w.update(1 / 60, NO_INPUT);
  assert.ok(w.things.includes(e), 'the shambler came up after the player');
});

test('looking up the stairwell shows upstairs, and looking down it shows the stairs', () => {
  const draw = (json, x, y, angle, pitch = 0) => {
    const w = new World(placeholderAssets(), json);
    const st = w.storeys.find((o) => o.level.floorZ(x, y) <= 0.5 && !o.level.blocks(Math.floor(x), Math.floor(y)) && (o.id === 'main' ? x < 11 : x >= 7));
    if (st !== w.storey) w.enterStorey(st);
    Object.assign(w.player, { x, y, angle, pitch, z: w.level.floorZ(x, y), viewZ: w.level.floorZ(x, y) });
    const r = new Renderer(1);
    r.render(w);
    return { r, px: r.view };
  };
  const dark = (px, y0, y1, r) => {
    let n = 0, all = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < r.vw; x++) { all++; if ((px[y * r.vw + x] & 0xffffff) === 0x0b0a0c) n++; }
    return n / all;
  };
  // From the foot of the stairs, looking up at them: with the storeys joined, upstairs' walls
  // fill the shaft; without, it's open sky.
  const joined = draw(house(), 5.5, 2.5, 0, 40), apart = draw(house({ z: null }), 5.5, 2.5, 0, 40);
  let diff = 0;
  for (let i = 0; i < joined.px.length; i++) if (joined.px[i] !== apart.px[i]) diff++;
  assert.ok(diff > joined.px.length * 0.05, `upstairs shows through the shaft (${diff} pixels differ)`);
  // From the landing, looking down the stairs: no void below the horizon.
  const down = draw(house(), 11.5, 2.5, Math.PI, -40);
  const h = Math.floor(down.r.vh / 2 - 40 * down.r.scale);
  assert.ok(dark(down.px, h + 4, down.r.vh, down.r) < 0.02, 'the stairs below are drawn, not the void');
  const noJoin = draw(house({ z: null }), 11.5, 2.5, Math.PI, -40);
  let below = 0;
  for (let i = (h + 4) * down.r.vw; i < down.px.length; i++) if (down.px[i] !== noJoin.px[i]) below++;
  assert.ok(below > (down.r.vh - h - 4) * down.r.vw * 0.3, `unjoined, the open floor shows something else (${below} pixels differ)`);
});

test('the level checks follow stairs you can see, and catch holes into nothing', () => {
  const IDS = new Set(manifest.assets.map((a) => a.id));
  const errors = (json) => validateLevel(json, IDS).filter((p) => p.severity === 'error').map((p) => p.message);
  assert.deepEqual(errors(house()), [], 'the house is fine: upstairs is reached by its stairs');
  // A hole upstairs over a ground-floor wall.
  const holey = house();
  holey.storeys[0].floors.rows[1] = holey.storeys[0].floors.rows[1].replace(/^(.{11})./, '$1o');
  holey.walls.rows[1] = holey.walls.rows[1].replace(/^(.{11})./, '$1#');
  assert.ok(errors(holey).some((m) => /Landing: 1 cell\(s\) with no floor over main's walls or ceilings/.test(m)), errors(holey).join('\n'));
  // A shaft with no floor at the bottom.
  const bottomless = house();
  bottomless.floors = { legend: { '.': 'flr_conc', '#': 'flr_conc' }, rows: GROUND.map((r, y) => (y === 2 ? r.replace(/^(.{7})./, '$1o') : r)) };
  assert.ok(errors(bottomless).some((m) => /1 cell\(s\) open to Landing have no floor at the bottom/.test(m)), errors(bottomless).join('\n'));
});

test("things on the other storey show through the shaft, and only there", () => {
  const draw = (json, sid, x, y, angle, pitch) => {
    const w = new World(placeholderAssets(), json);
    const st = w.storeys.find((o) => o.id === sid);
    if (st !== w.storey) w.enterStorey(st);
    Object.assign(w.player, { x, y, angle, pitch, z: w.level.floorZ(x, y), viewZ: w.level.floorZ(x, y) });
    const r = new Renderer(1);
    r.render(w);
    return r.view.slice();
  };
  const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) n++; return n; };
  // Upstairs, on the landing: seen from the foot of the stairs, looking up them.
  const landing = [{ type: 'enm_shambler', x: 11.5, y: 2.5, angle: 180 }];
  const up = differ(draw(house({ upstairs: landing }), 'main', 5.5, 2.5, 0, 30), draw(house(), 'main', 5.5, 2.5, 0, 30));
  assert.ok(up > 40, `the shambler on the landing shows (${up} pixels)`);
  // Downstairs, on the bottom step: seen from the landing, looking down.
  const step = [{ type: 'enm_shambler', x: 8.5, y: 2.5, angle: 0 }];
  const down = differ(draw(house({ ground: step }), 'upstairs', 11.5, 2.5, Math.PI, -30), draw(house(), 'upstairs', 11.5, 2.5, Math.PI, -30));
  assert.ok(down > 40, `the shambler on the stairs shows (${down} pixels)`);
  // Downstairs, in the room under upstairs' floor (x 3): seen down the stairwell, so only below
  // the horizon, where the opening is, never through the floor or walls around it.
  const far = [{ type: 'enm_shambler', x: 3.5, y: 2.5, angle: 0 }];
  const a = draw(house({ ground: far }), 'upstairs', 11.5, 2.5, Math.PI, 0), b = draw(house(), 'upstairs', 11.5, 2.5, Math.PI, 0);
  const vw = new Renderer(1).vw, horizon = Math.floor(new Renderer(1).vh / 2);
  let above = 0, total = 0;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) { total++; if (Math.floor(i / vw) < horizon) above++; }
  assert.ok(total > 0, 'the shambler in the room below shows down the stairwell');
  assert.equal(above, 0, 'and only through the opening, below the horizon');
});

test('an enemy downstairs that sees the player up the stairwell comes up the stairs after them', () => {
  const w = new World(placeholderAssets(), house({ ground: [{ type: 'enm_shambler', x: 3.5, y: 2.5, angle: 0 }] }));
  const e = w.things.find((t) => t instanceof Enemy);
  w.enterStorey(w.storeys.find((s) => s.id === 'upstairs'));
  Object.assign(w.player, { x: 11.5, y: 2.5, angle: Math.PI, z: 0, viewZ: 0 });
  for (let i = 0; i < 60 * 20 && !w.things.includes(e); i++) w.update(1 / 60, NO_INPUT);
  assert.ok(e.awake, 'it saw the player through the shaft');
  assert.ok(w.things.includes(e), `and climbed up to their storey (at ${e.x.toFixed(2)}, ${e.y.toFixed(2)})`);
});

test('the player can shoot down the stairwell at what they see on the storey below', () => {
  const w = new World(placeholderAssets(), house({ ground: [{ type: 'enm_shambler', x: 8.5, y: 2.5, angle: 0 }] }));
  const e = w.things.find((t) => t instanceof Enemy);
  w.enterStorey(w.storeys.find((s) => s.id === 'upstairs'));
  Object.assign(w.player, { x: 11.5, y: 2.5, angle: Math.PI, z: 0, viewZ: 0, pitch: -40 });
  const hp = e.hp;
  w.rand = () => 0.5;
  w.playerHitscan({ pellets: 1, spread: 0, damage: [10, 10] });
  assert.ok(e.hp < hp, `hit through the shaft (${hp} to ${e.hp})`);
  assert.ok(e.hunting, 'and it comes for the player');
  // Level aim from the far end of a storey with no shaft in the way misses: past the landing's
  // floor there is nothing to see.
  const solid = new World(placeholderAssets(), house({ z: null, ground: [{ type: 'enm_shambler', x: 8.5, y: 2.5, angle: 0 }] }));
  const e2 = solid.storeys[0].things.find((t) => t instanceof Enemy);
  solid.enterStorey(solid.storeys.find((s) => s.id === 'upstairs'));
  Object.assign(solid.player, { x: 11.5, y: 2.5, angle: Math.PI, z: 0, viewZ: 0, pitch: -40 });
  solid.rand = () => 0.5;
  solid.playerHitscan({ pellets: 1, spread: 0, damage: [10, 10] });
  assert.equal(e2.hp, hp, 'unjoined storeys: no shot between them');
});

test('a raider downstairs that sees the player up the stairwell shoots up it', () => {
  const w = new World(placeholderAssets(), house({ ground: [{ type: 'enm_raider_gun', x: 5.5, y: 2.5, angle: 0 }] }));
  const e = w.things.find((t) => t instanceof Enemy);
  w.enterStorey(w.storeys.find((s) => s.id === 'upstairs'));
  Object.assign(w.player, { x: 11.5, y: 2.5, angle: Math.PI, z: 0, viewZ: 0 });
  w.rand = () => 0.99; // every shot that's taken lands
  const hp = w.player.health;
  for (let i = 0; i < 60 * 4 && w.player.health === hp; i++) w.update(1 / 60, NO_INPUT);
  assert.ok(w.player.health < hp, `shot from below (${hp} to ${w.player.health}); the raider is at ${e.x.toFixed(1)}, ${e.y.toFixed(1)}`);
});

test('a fence on the storey below shows what is behind it through its gaps', () => {
  const json = house();
  json.walls.rows = json.walls.rows.map((r, y) => (y >= 1 && y <= 3 ? r.replace(/^(.{3})./, '$1F') : r));
  json.walls.legend.F = 'tex_z2_fence';
  const a = placeholderAssets();
  const t = new Texture(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) t.data[y * 64 + x] = (x >> 3) % 2 ? 0xff0000ff : 0;
  a.textures.set(a.job('tex_z2_fence').files[0], t.finalize());
  const w = new World(a, json);
  w.enterStorey(w.storeys.find((s) => s.id === 'upstairs'));
  Object.assign(w.player, { x: 11.5, y: 2.5, angle: Math.PI, pitch: -30, z: 0, viewZ: 0 });
  const r = new Renderer(1);
  r.render(w);
  let bars = 0, holes = 0;
  for (let y = 0; y < r.vh; y++) {
    const row = r.view.subarray(y * r.vw, (y + 1) * r.vw);
    if (!row.some((c) => c === 0xff0000ff || (c & 0xff) > 3 * ((c >>> 8) & 0xff) && (c & 0xff) > 60)) continue;
    for (const c of row) { if ((c & 0xff) > 3 * ((c >>> 8) & 0xff) && (c & 0xff) > 60) bars++; if ((c & 0xffffff) === 0x0b0a0c) holes++; }
  }
  assert.ok(bars > 0, 'the fence is seen down the stairwell');
  assert.equal(holes, 0, 'with no dark holes between its bars');
});

test("the Foundry's catwalk raider shoots down into the boiler house, then takes the stairs, never the drop", () => {
  const json = readJson('levels/z5_foundry.json');
  const w = new World(placeholderAssets(), json);
  w.things = w.things.filter((t) => !(t instanceof Enemy));
  w.player.health = 1000;
  w.rand = seeded(3);
  Object.assign(w.player, { x: 52.5, y: 22.5, angle: 0, z: 0, viewZ: 0 });
  const cat = w.storeys.find((s) => s.id === 'catwalk');
  const r = cat.things.find((t) => t instanceof Enemy);
  let came = null;
  for (let i = 0; i < 60 * 30 && !came; i++) {
    w.update(1 / 60, NO_INPUT);
    if (w.things.includes(r)) came = { x: r.x, y: r.y };
  }
  assert.ok(w.player.health < 1000, 'it shot down from the catwalk');
  assert.ok(came, 'it came down to the player');
  assert.ok(came.x > 49 && came.x < 53 && came.y > 27 && came.y < 31, `by the stairs (${came.x.toFixed(1)}, ${came.y.toFixed(1)})`);
});

/** The Wall with only the enemies `keep` lets through. */
const wall = (keep) => {
  const w = new World(placeholderAssets(), readJson('levels/z6_wall.json'));
  w.rand = seeded(2);
  for (const st of w.storeys) st.things = st.things.filter((t) => !(t instanceof Enemy) || keep(t, st));
  w.things = w.storey.things;
  return w;
};

test('raiders on the container stacks shoot the rot below, and what they hit climbs up after them', () => {
  const random = Math.random;
  // 248 and 372: a shot aimed while it was below lands once it's up, which used to stop it dead.
  try { for (const seed of [1, 248, 372]) { Math.random = seeded(seed); climb(); } } finally { Math.random = random; }
  function climb() {
    const w = wall((t, st) => st.id === 'stacks');
    const stacks = w.storeys.find((s) => s.id === 'stacks');
    const brute = new Enemy({ type: 'enm_brute', x: 52.5, y: 38.5, angle: 180 }, w.assets);
    w.things.push(brute);
    brute.wake(w);
    const hp = brute.hp;
    for (let i = 0; i < 60 * 30 && !stacks.things.includes(brute); i++) w.update(1 / 60, NO_INPUT);
    assert.ok(brute.hp < hp, 'shot from the stacks');
    assert.ok(stacks.things.includes(brute), `and up the stairs (at ${brute.x.toFixed(1)}, ${brute.y.toFixed(1)})`);
    for (let i = 0; i < 60 * 12; i++) w.update(1 / 60, NO_INPUT);
    assert.ok(stacks.things.includes(brute) && brute.x > 52, `across the planks at them, not back down (at ${brute.x.toFixed(1)}, ${brute.y.toFixed(1)})`);
  }
});

test('stepping off a container top never leaves the player stuck in its side', () => {
  for (const [x, y, deg] of [[55, 42.5, 0], [54.2, 42.5, 180], [48.5, 40.5, 270], [48.5, 41.5, 90], [61, 41.2, 70], [59.3, 40.3, 200]]) {
    const w = wall(() => false);
    w.enterStorey(w.storeys.find((s) => s.id === 'stacks'));
    Object.assign(w.player, { x, y, z: 0, viewZ: 0, angle: (deg * Math.PI) / 180 });
    for (let i = 0; i < 240 && w.storey.id === 'stacks'; i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 });
    assert.equal(w.storey.id, 'main', `off the edge from ${x}, ${y}`);
    const from = [w.player.x, w.player.y];
    for (let i = 0; i < 30; i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 });
    assert.ok(Math.hypot(w.player.x - from[0], w.player.y - from[1]) > 0.5, `walks on from ${from.map((v) => v.toFixed(2))}`);
  }
});

test('a room that sees no heights is drawn by the fast flat renderer, one that does by the other', () => {
  const w = wall(() => false), r = new Renderer(1);
  let used = 0;
  const heights = r.renderHeights;
  r.renderHeights = function (...a) { used++; return heights.apply(this, a); };
  Object.assign(w.player, { x: 6.5, y: 45.5, angle: -Math.PI / 2, z: 0, viewZ: 0 }); // the lane
  r.render(w);
  assert.equal(used, 0);
  Object.assign(w.player, { x: 45.5, y: 37.8, angle: 0 }); // the yard
  r.render(w);
  assert.equal(used, 1);
});

test("open sky doesn't stop a shot aimed over head height", () => {
  const json = miniLevel(['##########', '#........#', '##########'], { things: [{ type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 }] });
  json.heights = { legend: { a: 0.25 }, rows: ['..........', '.a........', '..........'] };
  const shot = (sky) => {
    const w = new World(placeholderAssets(), sky ? { ...json, ceilings: { legend: {}, rows: json.walls.rows } } : json);
    return w.traceShot(1.5, 1.5, 0, { slope: 0.2 }).dist;
  };
  assert.ok(shot(false) < 5, 'a ceiling stops it');
  assert.ok(shot(true) > 7, 'the sky does not');
});

test('the horde gets out of the container instead of jamming in its door', () => {
  const w = wall(() => false);
  w.player.health = 1e9;
  Object.assign(w.player, { x: 44.4, y: 38.5, z: 0, viewZ: 0, angle: 0 });
  const random = Math.random;
  Math.random = seeded(4);
  try { for (let i = 0; i < 60 * 45; i++) w.update(1 / 60, NO_INPUT); } finally { Math.random = random; }
  const stuck = w.things.filter((t) => t instanceof Enemy && t.alive && t.x > 64 && t.y > 40);
  assert.equal(stuck.length, 0, `${stuck.length} still in the container`);
});

test("crossing the Underline's footbridge brings a pack up the tracks, up the stairs and to the player", () => {
  const random = Math.random;
  Math.random = seeded(1);
  try {
    const w = new World(placeholderAssets(), readJson('levels/z4_underline.json'), { god: true });
    w.rand = seeded(1);
    for (const st of w.storeys) st.things = st.things.filter((t) => !(t instanceof Enemy));
    w.things = w.storey.things;
    const p = w.player, mezz = w.storeys.find((s) => s.id === 'mezzanine');
    const walk = (deg, there) => { p.angle = (deg * Math.PI) / 180; for (let i = 0; i < 400 && !there(); i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 }); };
    Object.assign(p, { x: 12.5, y: 16.4, z: 0, viewZ: 0 });
    walk(0, () => p.x > 28);
    assert.equal(w.storey, mezz, `up the steps and along the deck (x = ${p.x.toFixed(1)})`);
    walk(90, () => p.y > 19.4);
    const below = () => w.storeys[0].things.filter((t) => t instanceof Enemy);
    for (let i = 0; i < 60 * 5; i++) w.update(1 / 60, NO_INPUT);
    assert.equal(below().length, 6, 'the pack is on the tracks');
    for (let i = 0; i < 60 * 40; i++) w.update(1 / 60, NO_INPUT);
    assert.equal(below().length, 0, 'and none stay there');
    const near = w.things.filter((t) => t instanceof Enemy && Math.hypot(t.x - p.x, t.y - p.y) < 3);
    assert.ok(near.length >= 3, `${near.length} of them have reached the player`);
  } finally { Math.random = random; }
});

test('the fallen deck on the Overpass: down one slab, up the other, and the hounds run it too', () => {
  const random = Math.random;
  Math.random = seeded(1);
  try {
    const w = new World(placeholderAssets(), readJson('levels/z2_overpass.json'), { god: true });
    w.rand = seeded(1);
    for (const st of w.storeys) st.things = st.things.filter((t) => !(t instanceof Enemy));
    w.things = w.storey.things;
    const p = w.player;
    // The hounds the east deck sends come from the far side of the gap.
    Object.assign(p, { x: 35.4, y: 15.5, z: 0, viewZ: 0 });
    const below = new Set();
    for (let i = 0; i < 60 * 8; i++) {
      w.update(1 / 60, NO_INPUT);
      for (const t of w.storeys.find((s) => s.id === 'street').things) if (t.type === 'enm_dog') below.add(t);
    }
    const dogs = w.things.filter((t) => t.type === 'enm_dog' && Math.hypot(t.x - p.x, t.y - p.y) < 2.5);
    assert.equal(dogs.length, 3, 'all three reach the player');
    assert.ok(dogs.every((t) => below.has(t)), 'through the street, not over the gap');
    // And the player's way on to the exit.
    w.things = w.things.filter((t) => !(t instanceof Enemy));
    const walk = (deg, there) => { p.angle = (deg * Math.PI) / 180; for (let i = 0; i < 300 && !there(); i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 }); };
    Object.assign(p, { x: 38, y: 17.5 });
    walk(0, () => p.x > 41.4);
    assert.equal(w.storey.id, 'street');
    walk(270, () => p.y < 13);
    walk(0, () => p.x > 45);
    assert.equal(w.storey.id, 'main', `up the far slab (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
    assert.ok(p.x > 44.5);
  } finally { Math.random = random; }
});

test('Main Street: up the flight in the yard, over the barricade, and the breach comes up after the player', () => {
  const random = Math.random;
  Math.random = seeded(1);
  try {
    const w = new World(placeholderAssets(), readJson('levels/z1_main_street.json'), { god: true });
    w.rand = seeded(1);
    for (const st of w.storeys) st.things = st.things.filter((t) => !(t instanceof Enemy));
    w.things = w.storey.things;
    const p = w.player;
    const walk = (deg, there) => { p.angle = (deg * Math.PI) / 180; for (let i = 0; i < 300 && !there(); i++) w.update(1 / 60, { ...NO_INPUT, forward: 1 }); };
    Object.assign(p, { x: 32, y: 15.5, z: 0, viewZ: 0 });
    walk(0, () => p.x > 35.5);
    walk(90, () => p.y > 17);
    assert.equal(w.storey.id, 'roofs');
    walk(180, () => p.x < 29.8);
    walk(270, () => p.y < 8);
    assert.equal(w.storey.id, 'roofs');
    assert.ok(p.y < 8, `across the walkway (${p.x.toFixed(1)}, ${p.y.toFixed(1)})`);
    // Entering the yard set the breach off: two runners and three shamblers.
    for (let i = 0; i < 60 * 40; i++) w.update(1 / 60, NO_INPUT);
    assert.equal(w.things.filter((t) => t instanceof Enemy).length, 5, 'all of them find the way up');
  } finally { Math.random = random; }
});

/** The Bloom with only the enemies that match `keep` near the Hive Heart, the player on a storey. */
function heartRoom(keep, storey, x, y) {
  const w = new World(placeholderAssets(), readJson('levels/z7_bloom.json'), { god: true });
  w.rand = seeded(1);
  for (const st of w.storeys) st.things = st.things.filter((t) => !(t instanceof Enemy) || (keep.test(t.type) && Math.hypot(t.x - 30, t.y - 13) < 15));
  w.things = w.storey.things;
  Object.assign(w.player, { x: 29.5, y: 22.8, z: 0, viewZ: 0 });
  for (let i = 0; i < 30; i++) w.update(1 / 60, NO_INPUT); // into the chamber: it wakes
  if (w.storey.id !== storey) w.enterStorey(w.storeys.find((s) => s.id === storey));
  Object.assign(w.player, { x, y, z: 0, viewZ: 0 });
  return w;
}
const fixed = (fn) => () => { const r = Math.random; Math.random = seeded(1); try { fn(); } finally { Math.random = r; } };

test('the ledge round the Hive Heart is no safe spot: its spores reach it and its crawlers climb', fixed(() => {
  const w = heartRoom(/bos_hiveheart/, 'ledge', 20, 13);
  let hits = 0;
  w.player.damage = () => { hits++; };
  for (let i = 0; i < 60 * 30; i++) w.update(1 / 60, NO_INPUT);
  assert.ok(hits > 15, `${hits} hits in 30 s`);
  assert.ok(w.things.some((t) => t.type === 'enm_crawler'), 'a crawler it grew came up');
}));

test('spitters on the ledge spit down at the player, and nothing passes through a slab', fixed(() => {
  const count = (x, y) => {
    const w = heartRoom(/enm_spitter/, 'main', x, y);
    let hits = 0;
    w.player.damage = () => { hits++; };
    for (let i = 0; i < 60 * 4; i++) w.update(1 / 60, NO_INPUT); // before they take the steps down
    return hits;
  };
  assert.ok(count(24.5, 12.5) > 1, 'in the open');
  assert.equal(count(18.5, 12), 0, 'under the ledge');
}));

test('the Hive Heart killed from the ledge still opens the way out', fixed(() => {
  const w = heartRoom(/bos_/, 'ledge', 20, 13);
  const main = w.storeys.find((s) => s.id === 'main');
  const cut = (t) => w.withStorey(main, () => t.damage(t.hp + 1, w));
  for (const t of main.things.filter((o) => o.type === 'bos_tendril')) cut(t);
  for (let i = 0; i < 30; i++) w.update(1 / 60, NO_INPUT);
  const heart = main.things.find((t) => t.type === 'bos_hiveheart');
  assert.equal(heart.shielded, false);
  cut(heart);
  for (let i = 0; i < 180; i++) w.update(1 / 60, NO_INPUT);
  assert.equal(main.level.blocks(29, 5), false, 'the evac gate');
}));

test('a pipe bomb thrown off a ledge falls to the storey below and goes off there', fixed(() => {
  const w = heartRoom(/bos_tendril/, 'ledge', 20, 13);
  const main = w.storeys.find((s) => s.id === 'main');
  const near = main.things.find((t) => t.type === 'bos_tendril' && t.x < 27);
  w.player.angle = 0;
  w.playerThrow({ fuse: 1.6, damage: [90, 110], radius: 3 });
  const bomb = w.things.at(-1);
  for (let i = 0; i < 60; i++) w.update(1 / 60, NO_INPUT);
  assert.ok(main.things.includes(bomb));
  assert.equal(bomb.baseZ, main.level.floorZ(bomb.x, bomb.y), 'on the floor');
  for (let i = 0; i < 60; i++) w.update(1 / 60, NO_INPUT);
  assert.ok(near.hp < near.def.hp);
}));

test('stepping off the side of a stair never leaves the player stuck, on any level', fixed(() => {
  for (const { file } of readJson('levels/index.json')) {
    const w = new World(placeholderAssets(), readJson(file), { god: true });
    for (const st of w.storeys) { st.things = []; st.triggers.fire = () => {}; }
    w.things = w.storey.things;
    const p = w.player, ahead = { ...NO_INPUT, forward: 1 };
    for (const st of w.storeys) for (let c = 0; c < (st.level.hasHeights ? st.level.heights.length : 0); c++) {
      const h = st.level.heights[c], x = (c % st.level.w) + 0.5, y = Math.floor(c / st.level.w) + 0.5;
      if (h % 1 === 0 || st.level.walls[c] !== null) continue;
      for (let dir = 0; dir < 4; dir++) for (const ticks of [12, 16, 20]) {
        if (w.storey !== st) w.enterStorey(st);
        Object.assign(p, { x, y, z: h, viewZ: h, angle: (dir * Math.PI) / 2 });
        for (let k = 0; k < ticks; k++) w.update(1 / 60, ahead);
        const at = [p.x, p.y, w.storey];
        let moved = false;
        for (let e = 0; e < 4 && !moved; e++) {
          p.angle = (e * Math.PI) / 2 + 0.1;
          for (let k = 0; k < 15; k++) w.update(1 / 60, ahead);
          moved = Math.hypot(p.x - at[0], p.y - at[1]) > 0.3 || w.storey !== at[2];
        }
        assert.ok(moved, `${file} ${st.id}: stuck at ${at[0].toFixed(2)}, ${at[1].toFixed(2)}`);
      }
    }
  }
}));

test('an alarm wakes the level but not a boss waiting for its own fight', fixed(() => {
  const w = new World(placeholderAssets(), readJson('levels/z6_wall.json'), { god: true });
  const warden = w.things.find((t) => t.type === 'bos_warden');
  Object.assign(w.player, { x: 21.6, y: 32.5 });
  w.update(1 / 60, NO_INPUT);
  w.player.y = 30.5; // over the tripwire
  for (let i = 0; i < 60; i++) w.update(1 / 60, NO_INPUT);
  assert.ok(w.alarm);
  assert.equal(warden.awake, false);
  assert.ok(w.things.some((t) => t instanceof Enemy && t.awake));
  w.triggers.fire('t_court');
  for (let i = 0; i < 60 * 5; i++) w.update(1 / 60, NO_INPUT);
  assert.equal(warden.awake, true, 'its own trigger does');
}));
