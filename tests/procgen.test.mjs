import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as levelModule from '../src/engine/level.js';
import { validateLevel } from '../src/engine/validate.js';
import { ENEMIES, PICKUPS, WEAPON_BY_ID } from '../src/game/defs.js';
import { World } from '../src/game/world.js';
import { Enemy } from '../src/game/entities.js';
import { SCORE, ScavengeRun, unlocks } from '../src/game/scavenge.js';
import { generateFloor, gunPlan, generatorContext } from '../src/procgen/generate.js';
import { ENEMY_COST, ITEMS, KITS, START_KIT, AMMO_FOR, GUN_FINDS, ZONES } from '../src/procgen/kits.js';
import { Rng, cleanSeed, newSeed } from '../src/procgen/rng.js';
import { manifest, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

const context = generatorContext(manifest);
const role = new Map(manifest.assets.map((a) => [a.id, a.tags?.role]));
const ids = (v) => (typeof v === 'string' ? [v] : v ? Object.keys(v) : []);

test('every zone has a kit, and every ID in it exists with the right role', () => {
  assert.deepEqual(Object.keys(KITS), ZONES);
  const expect = (id, roles, where) => assert.ok(roles.includes(role.get(id)), `${where}: ${id} is ${role.get(id) || 'not in the manifest'}`);
  for (const [zone, kit] of Object.entries(KITS)) {
    assert.equal(role.get(kit.sky), 'sky', `${zone} sky`);
    ids(kit.corridor.walls).forEach((id) => expect(id, ['wall'], `${zone} corridor`));
    ids(kit.corridor.floor).forEach((id) => expect(id, ['floor'], `${zone} corridor`));
    ids(kit.corridor.ceiling).forEach((id) => expect(id, ['ceiling'], `${zone} corridor`));
    ids(kit.doors).forEach((id) => expect(id, ['door'], `${zone} doors`));
    ids(kit.gallery.floor).forEach((id) => expect(id, ['floor'], `${zone} gallery`));
    ids(kit.gallery.under).forEach((id) => expect(id, ['ceiling'], `${zone} gallery`));
    ids(kit.gallery.props).forEach((id) => expect(id, ['prop'], `${zone} gallery`));
    for (const r of kit.rooms) {
      const at = `${zone} ${r.type}`;
      [...ids(r.walls), ...ids(r.accent)].forEach((id) => expect(id, ['wall'], at));
      ids(r.floor).forEach((id) => expect(id, ['floor'], at));
      ids(r.ceiling).forEach((id) => expect(id, ['ceiling'], at));
      ids(r.props).forEach((id) => expect(id, ['prop'], at));
      if (r.hazard) expect(r.hazard.id, ['floor'], at);
      assert.ok(r.light[0] <= r.light[1], `${at} light`);
    }
    for (const e of kit.enemies) {
      assert.ok(ENEMIES[e.id], `${zone}: ${e.id} has no enemy definition`);
      assert.ok(ENEMY_COST[e.id], `${zone}: ${e.id} has no cost`);
    }
    assert.ok(kit.enemies.some((e) => !e.minDepth || e.minDepth <= 1), `${zone} has enemies on floor 1`);
  }
  for (const group of Object.values(ITEMS)) for (const id of Object.keys(group)) assert.ok(PICKUPS[id], `${id} is not a pickup`);
  for (const id of [...Object.keys(GUN_FINDS), ...Object.values(AMMO_FOR).flat()]) assert.ok(PICKUPS[id]?.weapon, `${id} is not a weapon pickup`);
  for (const w of START_KIT.weapons) assert.ok(WEAPON_BY_ID[w], w);
});

test('the same seed, zone and depth always give the same floor; another seed gives another', () => {
  const a = generateFloor({ seed: 'K7Q2M9', zone: 'Z3', depth: 2, context });
  const b = generateFloor({ seed: 'K7Q2M9', zone: 'Z3', depth: 2, context });
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.walls, generateFloor({ seed: 'K7Q2MA', zone: 'Z3', depth: 2, context }).walls);
  assert.notDeepEqual(a.walls, generateFloor({ seed: 'K7Q2M9', zone: 'Z3', depth: 3, context }).walls);
});

test('generated floors pass the level checks and can be finished, in every zone and at every depth', () => {
  for (const zone of ZONES) for (let depth = 1; depth <= 6; depth++) for (let i = 0; i < 8; i++) {
    const where = `${zone} floor ${depth} seed T${i}`;
    const l = generateFloor({ seed: `T${i}`, zone, depth, context });
    assert.deepEqual(validateLevel(l, context.ids), [], where);
    assert.equal(l.things.filter((t) => t.type === 'ed_player_start').length, 1, where);
    assert.ok(l.triggers.some((t) => t.use && t.actions.some((a) => a.do === 'end')), `${where}: no exit`);
    // Every keycard door has its key on the floor.
    const doors = new Set(l.things.filter((t) => /^int_door_(red|blue|yellow)$/.test(t.type)).map((t) => t.type.slice(9)));
    const keys = new Set(l.things.filter((t) => t.type.startsWith('pkp_key_')).map((t) => t.type.slice(8)));
    for (const c of doors) assert.ok(keys.has(c), `${where}: ${c} door without its key`);
    assert.ok(l.things.some((t) => t.type.startsWith('enm_')), `${where}: no enemies`);
  }
});

test('generated walls have no seams: no corner-only gaps, fences stand on floor, the exit switch is backed by wall', () => {
  const { Level } = levelModule;
  for (const zone of ZONES) for (let depth = 1; depth <= 6; depth += 1) for (let i = 0; i < 6; i++) {
    const where = `${zone} floor ${depth} seed W${i}`;
    const l = new Level(generateFloor({ seed: `W${i}`, zone, depth, context }));
    const wall = (x, y) => l.isWall(x, y);
    for (let y = 0; y < l.h - 1; y++) for (let x = 0; x < l.w - 1; x++) {
      const a = wall(x, y), b = wall(x + 1, y), c = wall(x, y + 1), d = wall(x + 1, y + 1);
      assert.ok(!((a && d && !b && !c) || (b && c && !a && !d)), `${where}: walls touch only at a corner by ${x},${y}`);
    }
    for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
      const id = l.walls[y * l.w + x];
      if (id === 'int_door_exit') {
        const open = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => !wall(x + dx, y + dy));
        assert.equal(open.length, 1, `${where}: the exit switch can be pressed from ${open.length} sides`);
      }
      if (!context.seeThrough.has(id)) continue;
      assert.ok(l.floors[y * l.w + x], `${where}: fence at ${x},${y} has no floor to show through it`);
      assert.ok([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !wall(x + dx, y + dy)), `${where}: fence at ${x},${y} can't be seen`);
    }
  }
  assert.ok(context.seeThrough.has('tex_z2_fence'));
});

test('deeper floors are bigger and have more enemies', () => {
  const avg = (depth, f) => {
    let s = 0;
    for (let i = 0; i < 12; i++) s += f(generateFloor({ seed: `D${i}`, zone: 'Z1', depth, context }));
    return s / 12;
  };
  const enemies = (l) => l.things.filter((t) => t.type.startsWith('enm_')).length;
  const cells = (l) => l.size[0] * l.size[1];
  assert.ok(avg(4, enemies) > avg(1, enemies) * 1.4);
  assert.ok(avg(4, cells) > avg(1, cells) * 1.3);
});

test('a generated floor runs in the game', () => {
  const json = generateFloor({ seed: 'RUN1', zone: 'Z4', depth: 3, context });
  const w = new World(placeholderAssets(), json, { god: true });
  for (let i = 0; i < 120; i++) w.update(1 / 60, { forward: 1, strafe: 0, turn: 0.2, mouseX: 0 });
  assert.equal(w.state, 'playing');
  assert.ok(w.totalEnemies > 0);
});

test('galleries: about two floors in three have one, and the player and whoever chases them can climb it', () => {
  const random = Math.random;
  Math.random = seeded(1);
  try {
    let floors = 0, have = 0;
    for (const zone of ZONES) for (let i = 0; i < 12; i++) {
      const json = generateFloor({ seed: `G${i}`, zone, depth: 2, context });
      floors++;
      if (!json.storeys) continue;
      have++;
      if (i > 3) continue;
      const w = new World(placeholderAssets(), json, { god: true });
      for (const st of w.storeys) { st.things = st.things.filter((t) => !(t instanceof Enemy)); st.triggers.fire = () => {}; }
      w.things = w.storey.things;
      // The steps: a, b, c in a row; the gallery beside c.
      const rows = json.heights.rows, up = json.storeys[0].floors.rows, dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      const y = rows.findIndex((r) => r.includes('c')), x = rows[y].indexOf('c');
      const [dx, dy] = dirs.find(([a, b]) => rows[y + b]?.[x + a] === 'b' && rows[y + 2 * b]?.[x + 2 * a] === 'a');
      const [sx, sy] = [[dy, dx], [-dy, -dx]].find(([a, b]) => up[y + b][x + a] !== '.');
      const p = w.player, go = (a, b, n) => { p.angle = Math.atan2(b, a); for (let k = 0; k < n; k++) w.update(1 / 60, { ...NO_INPUT, forward: 1 }); };
      Object.assign(p, { x: x + 3 * dx + 0.5, y: y + 3 * dy + 0.5, z: 0, viewZ: 0 });
      go(-dx, -dy, 110);
      go(sx, sy, 40);
      const where = `${zone} seed G${i}`;
      assert.equal(w.storey.id, 'upstairs', where);
      assert.equal(w.level.floorZ(p.x, p.y), 0, `${where}: on the gallery`);
      const main = w.storeys.find((s) => s.id === 'main'), e = new Enemy({ type: 'enm_shambler', x: x + 3 * dx + 0.5, y: y + 3 * dy + 0.5 }, placeholderAssets());
      main.things.push(e);
      w.withStorey(main, () => e.wake(w));
      e.hunting = true;
      for (let k = 0; k < 900 && !w.things.includes(e); k++) w.update(1 / 60, NO_INPUT);
      assert.ok(w.things.includes(e), `${where}: a chaser comes up`);
    }
    assert.ok(have > floors * 0.45 && have < floors * 0.9, `${have} of ${floors}`);
  } finally { Math.random = random; }
});

test('an enemy on a gallery comes down to a player beside its steps, even with a nearer gallery that leads nowhere', () => {
  const random = Math.random;
  Math.random = seeded(1);
  try {
    // Two galleries on this floor; the player stands by one while the enemy is on the other, and close to its own steps.
    const assets = placeholderAssets();
    let two = 0;
    for (let i = 0; i < 30 && two < 3; i++) {
      const json = generateFloor({ seed: `B${i}`, zone: 'Z5', depth: 3, context });
      const tops = json.storeys ? json.heights.rows.flatMap((r, y) => [...r].flatMap((c, x) => (c === 'c' ? [[x, y]] : []))) : [];
      if (tops.length < 2) continue;
      two++;
      for (const [x, y] of tops) {
        const w = new World(assets, json, { god: true });
        for (const st of w.storeys) { st.things = st.things.filter((t) => !(t instanceof Enemy)); st.triggers.fire = () => {}; }
        w.things = w.storey.things;
        const up = w.storeys.find((s) => s.id === 'upstairs'), l = up.level;
        const [sx, sy] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => !l.walls[(y + dy) * l.w + x + dx] && l.heights[(y + dy) * l.w + x + dx] === 0);
        // Beside the steps, on the side away from the gallery.
        Object.assign(w.player, { x: x - sx * 1.4 + 0.5, y: y - sy * 1.4 + 0.5, z: 0, viewZ: 0 });
        const e = new Enemy({ type: 'enm_dog', x: x + sx + 0.5, y: y + sy + 0.5 }, assets);
        up.things.push(e);
        w.withStorey(up, () => e.wake(w));
        e.hunting = true;
        let near = false;
        for (let k = 0; k < 60 * 20 && !near; k++) { w.update(1 / 60, NO_INPUT); near = w.things.includes(e) && Math.hypot(e.x - w.player.x, e.y - w.player.y) < 1; }
        assert.ok(near, `seed B${i}: from ${x},${y} it got to ${e.x.toFixed(1)},${e.y.toFixed(1)}`);
      }
    }
    assert.equal(two, 3);
  } finally { Math.random = random; }
});

test('seeds: new ones are six readable characters, typed ones are tidied', () => {
  const s = newSeed(new Rng(5).next.bind(new Rng(5)));
  assert.match(s, /^[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(cleanSeed(' k7q2-m9! '), 'K7Q2M9');
  assert.equal(cleanSeed('---'), '');
  assert.equal(new Rng('abc').next(), new Rng('abc').next());
});

test('a run scores floors deeper for more, carries the gear and banks nothing until it extracts', () => {
  const run = new ScavengeRun({ zone: 'Z2', seed: 'ABC234' });
  assert.equal(run.floor(context).scavenge.depth, 1);
  const s1 = run.clearFloor({ kills: 10, secrets: 1 }, { weapons: ['wpn_axe'] });
  assert.deepEqual(s1, { clear: SCORE.floor, kills: SCORE.kill * 10, secrets: SCORE.secret, total: SCORE.floor + SCORE.kill * 10 + SCORE.secret });
  assert.equal(run.depth, 2);
  assert.deepEqual(run.kit, { weapons: ['wpn_axe'] });
  assert.equal(run.liveScore({ kills: 4, secrets: 0 }), s1.total + SCORE.kill * 4 * 2, 'kills on floor 2 are worth double');
  const s2 = run.clearFloor({ kills: 4, secrets: 0 }, null);
  assert.equal(s2.clear, SCORE.floor * 2);
  assert.deepEqual(run.record().floors, 2);
  assert.equal(run.floor(context).scavenge.depth, 3);
  assert.throws(() => new ScavengeRun({ zone: 'Z9' }));
});

test('zones open as the campaign reaches them', () => {
  const levels = [{ id: 'z1_main_street' }, { id: 'z2_overpass' }, { id: 'z3_st_agnes' }];
  assert.deepEqual([...unlocks.zones(levels, true)], ZONES, '?unlock=all opens them all');
  assert.equal(unlocks.levelFor('Z2', levels).id, 'z2_overpass');
});

test('a run offers new guns until it has them all, never two floors in a row without one, and no ammo for a gun it hasn\'t offered', () => {
  for (let i = 0; i < 6; i++) for (const zone of ZONES) {
    const plan = gunPlan(`G${i}`, zone, 14);
    assert.equal(plan[0], 'wpk_shotgun');
    assert.deepEqual(gunPlan(`G${i}`, zone, 3), plan.slice(0, 3), 'a floor\'s gun doesn\'t depend on how deep you look');
    assert.ok(plan.every((g, d) => g || plan[d - 1]), plan.join());
    const found = plan.filter(Boolean), kinds = Object.keys(GUN_FINDS).length;
    assert.equal(new Set(found.slice(0, kinds)).size, Math.min(found.length, kinds), plan.join());
    for (const depth of [1, 2, 4]) {
      const json = generateFloor({ seed: `G${i}`, zone, depth, context });
      const types = [json, ...(json.storeys || [])].flatMap((s) => s.things).map((t) => t.type);
      assert.deepEqual(types.filter((t) => t.startsWith('wpk_')), plan.slice(depth - 1, depth).filter(Boolean));
      for (const t of types) if (AMMO_FOR[t]) assert.ok(AMMO_FOR[t].some((g) => plan.slice(0, depth).includes(g)), `${t} on ${zone} floor ${depth}: ${plan}`);
    }
  }
});
