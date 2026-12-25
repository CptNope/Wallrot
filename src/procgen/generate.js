// The Scavenge floor generator: a seed, a zone and a depth in, a level file out.
// The same arguments always give the same floor ([ADR 0019](../../docs/adr/0019-scavenge-runs.md)).
//
//   1. Split the map with BSP; one room per leaf, joined by corridors along the tree, plus
//      a few extra corridors so there are loops.
//   2. Pick a start room and, far from it, the exit room: its every entrance becomes a
//      keycard door (the exit wing), and the exit is a switch on its wall.
//   3. Give each room a type from the zone's kit (src/procgen/kits.js) and paint its walls,
//      floor, ceiling (or open sky) and light; corridors get the kit's corridor look.
//   4. Maybe a vault (a dead-end room behind a second keycard, with better loot) and a
//      secret room (behind a cracked wall), then ordinary doors on some doorways.
//   5. Keys where they can be reached first, props along walls, an enemy budget and an item
//      budget that grow with depth, and maybe an ambush.
//   Then tidy the walls: no two walls may touch only at a corner (a ray slips through the
//   gap), and a see-through wall (a fence) stands on the floor beside it, so the ground shows
//   through its gaps.
//      Some rooms get a gallery along one wall, a storey up, with steps to it (open storeys,
//      ADR 0024). It draws from its own random stream, so a floor without one is the same floor
//      its seed always gave.
//   6. Check it: every key, the exit and everything placed must be reachable (walking
//      round props, opening doors only with their keys, never relying on a secret), and the
//      level must pass the same checks as hand-built levels. Otherwise try the next attempt.

import { validateLevel } from '../engine/validate.js';
import { AMMO_FOR, ENEMY_COST, GUN_CHANCE, GUN_FINDS, ITEMS, KITS, START_KIT, ZONES } from './kits.js';
import { Rng } from './rng.js';

const MIN_LEAF = 8; // smallest BSP leaf, walls included
const KEYS = ['red', 'blue', 'yellow'];
const AMBUSH_LINES = ['Something is moving in the walls.', 'Scratching, close.', 'They heard you.', 'Footsteps. Lots of them.'];
const STANDOFF_LINES = ['Raiders behind the sandbags, and the rot coming through the wall.', 'Shouting. Gunfire. Then the moaning.', 'They were holding this room. Not for long.'];

/** What the generator needs from the manifest: every asset ID, which props block, which walls are see-through. */
export function generatorContext(manifest) {
  return {
    ids: new Set(manifest.assets.map((a) => a.id)),
    blocking: new Set(manifest.assets.filter((a) => a.tags?.blocks).map((a) => a.id)),
    seeThrough: new Set(manifest.assets.filter((a) => a.tags?.seeThrough).map((a) => a.id)),
  };
}

/**
 * The gun each floor of a run offers, floor 1 first, up to `depth` (null: none on that floor).
 * Worked out from the seed alone, so a floor knows what the ones above it held without building
 * them, and a seed gives everyone the same floors whatever they picked up.
 */
export function gunPlan(seed, zone, depth) {
  const rng = new Rng(`${seed}:${zone}:guns`);
  const plan = [];
  for (let d = 1; d <= depth; d++) {
    const has = d === 1 || rng.chance(GUN_CHANCE) || !plan[d - 2];
    const ready = Object.entries(GUN_FINDS).filter(([, g]) => g.depth <= d);
    const fresh = ready.filter(([id]) => !plan.includes(id));
    plan.push(has ? rng.weighted(Object.fromEntries((fresh.length ? fresh : ready).map(([id, g]) => [id, g.weight]))) : null);
  }
  return plan;
}

/** A Scavenge floor's ammo pickups: those some gun offered so far can fire. */
const usableAmmo = (guns) => Object.keys(ITEMS.ammo).filter((id) => !AMMO_FOR[id] || AMMO_FOR[id].some((g) => guns.includes(g)));

/**
 * A Scavenge floor. Throws if no attempt passes its checks (it hasn't happened in testing).
 * @param {object} o
 * @param {string} o.seed     the run's seed
 * @param {string} o.zone     'Z1'..'Z7'
 * @param {number} o.depth    floor number, from 1
 * @param {object} [o.context]  generatorContext(manifest): enables the level checks and props that block
 */
export function generateFloor({ seed, zone, depth = 1, context = null, attempts = 60 }) {
  const kit = KITS[zone];
  if (!kit) throw new Error(`No Scavenge kit for zone ${zone}`);
  const guns = gunPlan(seed, zone, depth);
  let last = null;
  for (let a = 0; a < attempts; a++) {
    const rng = new Rng(`${seed}:${zone}:${depth}:${a}`);
    try {
      const level = buildFloor(rng, kit, zone, depth, guns, context, new Rng(`${seed}:${zone}:${depth}:${a}:gallery`));
      if (context) {
        const errors = validateLevel(level, context.ids).filter((p) => p.severity === 'error');
        if (errors.length) throw new GenFail(`level check: ${errors[0].message}`);
      }
      level.scavenge = { seed, zone, depth, attempt: a };
      return level;
    } catch (e) {
      if (!(e instanceof GenFail)) throw e;
      last = e;
    }
  }
  throw new Error(`Couldn't generate a floor for ${seed} ${zone} ${depth}: ${last?.message}`);
}

/** Enemies that make the most of a gallery. */
const RANGED = new Set(['enm_spitter', 'enm_raider_gun', 'enm_raider_fire']);

class GenFail extends Error {}

// ------------------------------------------------------------------ building

function buildFloor(rng, kit, zone, depth, guns, context, upRng) {
  const d = Math.min(depth - 1, 5);
  const W = Math.min(60, 34 + 4 * d + rng.int(0, 4)), H = Math.min(46, 26 + 3 * d + rng.int(0, 3));
  const open = new Uint8Array(W * H); // 1 = floor
  const region = new Int16Array(W * H).fill(-1); // room index, or -1 for corridors and walls
  const corrLook = new Int16Array(W * H).fill(-1); // which corridor look a corridor cell has
  const at = (x, y) => y * W + x;
  const inside = (x, y) => x > 0 && y > 0 && x < W - 1 && y < H - 1;

  // ---- 1. BSP rooms
  const rooms = [];
  const split = (n, lvl) => {
    const canX = n.w >= 2 * MIN_LEAF, canY = n.h >= 2 * MIN_LEAF;
    if ((!canX && !canY) || (lvl >= 2 && n.w * n.h <= 220 && rng.chance(0.3))) {
      const rw = rng.int(Math.max(4, Math.floor((n.w - 2) * 0.55)), n.w - 2);
      const rh = rng.int(Math.max(4, Math.floor((n.h - 2) * 0.55)), n.h - 2);
      const room = { i: rooms.length, x: n.x + 1 + rng.int(0, n.w - 2 - rw), y: n.y + 1 + rng.int(0, n.h - 2 - rh), w: rw, h: rh };
      room.area = rw * rh;
      rooms.push(room);
      n.rooms = [room];
      return n;
    }
    const byX = canX && (!canY || n.w > n.h * 1.2 || (n.h <= n.w * 1.2 && rng.chance(0.5)));
    const cut = byX ? rng.int(MIN_LEAF, n.w - MIN_LEAF) : rng.int(MIN_LEAF, n.h - MIN_LEAF);
    const a = split(byX ? { x: n.x, y: n.y, w: cut, h: n.h } : { x: n.x, y: n.y, w: n.w, h: cut }, lvl + 1);
    const b = split(byX ? { x: n.x + cut, y: n.y, w: n.w - cut, h: n.h } : { x: n.x, y: n.y + cut, w: n.w, h: n.h - cut }, lvl + 1);
    n.a = a; n.b = b; n.rooms = [...a.rooms, ...b.rooms];
    return n;
  };
  const root = split({ x: 1, y: 1, w: W - 2, h: H - 2 }, 0);
  if (rooms.length < 4) throw new GenFail('too few rooms');
  for (const r of rooms) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { open[at(x, y)] = 1; region[at(x, y)] = r.i; }

  // ---- corridors
  const corridorLooks = [];
  const lookOf = () => {
    const c = kit.corridor;
    const look = { floor: pickId(rng, c.floor) };
    corridorLooks.push(look);
    return corridorLooks.length - 1;
  };
  const center = (r) => [r.x + (r.w >> 1), r.y + (r.h >> 1)];
  const dist = (a, b) => Math.abs(center(a)[0] - center(b)[0]) + Math.abs(center(a)[1] - center(b)[1]);
  const links = new Set();
  const carve = (ra, rb) => {
    const look = lookOf();
    const [x0, y0] = [rng.int(ra.x, ra.x + ra.w - 1), rng.int(ra.y, ra.y + ra.h - 1)];
    const [x1, y1] = [rng.int(rb.x, rb.x + rb.w - 1), rng.int(rb.y, rb.y + rb.h - 1)];
    const cells = [];
    const hor = (y, xa, xb) => { for (let x = Math.min(xa, xb); x <= Math.max(xa, xb); x++) cells.push([x, y]); };
    const ver = (x, ya, yb) => { for (let y = Math.min(ya, yb); y <= Math.max(ya, yb); y++) cells.push([x, y]); };
    if (rng.chance(0.5)) { hor(y0, x0, x1); ver(x1, y0, y1); } else { ver(x0, y0, y1); hor(y1, x0, x1); }
    for (const [x, y] of cells) {
      if (!inside(x, y)) continue;
      const k = at(x, y);
      if (!open[k]) { open[k] = 1; corrLook[k] = look; }
    }
    links.add(`${Math.min(ra.i, rb.i)}-${Math.max(ra.i, rb.i)}`);
  };
  const join = (n) => {
    if (!n.a) return;
    join(n.a); join(n.b);
    let best = null;
    for (const a of n.a.rooms) for (const b of n.b.rooms) { const dd = dist(a, b); if (!best || dd < best[0]) best = [dd, a, b]; }
    carve(best[1], best[2]);
  };
  join(root);
  for (let k = Math.floor(rooms.length / 4); k > 0; k--) {
    const a = rng.pick(rooms);
    const near = rooms.filter((b) => b !== a && dist(a, b) < 22 && !links.has(`${Math.min(a.i, b.i)}-${Math.max(a.i, b.i)}`));
    if (near.length) carve(a, rng.pick(near));
  }
  // No pinches: where two walls touch only at a corner with floor on the other two sides, a
  // ray can slip between them and show a sliver of whatever is beyond. Open one of the two.
  for (let changed = true, guard = 0; changed && guard < 50; guard++) {
    changed = false;
    for (let y = 1; y < H - 2; y++) for (let x = 1; x < W - 2; x++) {
      const a = open[at(x, y)], b = open[at(x + 1, y)], c = open[at(x, y + 1)], d = open[at(x + 1, y + 1)];
      const k = !a && !d && b && c ? at(x, y) : !b && !c && a && d ? at(x + 1, y) : -1;
      if (k < 0) continue;
      open[k] = 1;
      const kx = k % W, ky = (k / W) | 0;
      const by = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => at(kx + dx, ky + dy)).find((n) => open[n] && region[n] < 0 && corrLook[n] >= 0);
      corrLook[k] = by !== undefined ? corrLook[by] : lookOf();
      changed = true;
    }
  }

  // ---- openings: open cells outside a room, next to its floor. A doorway is one with walls
  // on both sides across it, so a door (or a keycard door) can go there.
  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const isWall = (x, y) => !inside(x, y) || !open[at(x, y)];
  for (const r of rooms) {
    const seen = new Map();
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
      if ((x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) || !inside(x, y) || !open[at(x, y)] || region[at(x, y)] === r.i) continue;
      const nextToRoom = DIRS.some(([dx, dy]) => region[at(x + dx, y + dy)] === r.i);
      if (!nextToRoom) continue;
      const doorway = region[at(x, y)] === -1
        && ((isWall(x - 1, y) && isWall(x + 1, y) && !isWall(x, y - 1) && !isWall(x, y + 1))
          || (isWall(x, y - 1) && isWall(x, y + 1) && !isWall(x - 1, y) && !isWall(x + 1, y)));
      seen.set(at(x, y), { x, y, doorway });
    }
    r.openings = [...seen.values()];
  }

  // ---- 2. start and exit
  const start = rng.pick(rooms.filter((r) => r.area <= 80).length ? rooms.filter((r) => r.area <= 80) : rooms);
  const sp = freeCellNear(center(start), start);
  const far = bfs(W, H, (k) => open[k], at(sp[0], sp[1]));
  const lockable = (r) => r !== start && r.openings.length > 0 && r.openings.every((o) => o.doorway);
  const byDistance = rooms.filter(lockable).sort((a, b) => far[at(...center(b))] - far[at(...center(a))]);
  if (!byDistance.length) throw new GenFail('no room can be the exit wing');
  const exit = rng.pick(byDistance.slice(0, Math.min(3, byDistance.length)));

  // ---- 3. room types and looks
  const types = kit.rooms;
  for (const r of rooms) {
    const fits = types.filter((t) => (!t.minArea || r.area >= t.minArea) && (!t.maxArea || r.area <= t.maxArea));
    const pool = fits.length ? fits : types;
    // Outdoor types want the big rooms: weight them by size.
    r.type = rng.weighted(pool.map((t) => ({ t, weight: (t.weight ?? 1) * (t.outdoor ? Math.min(2, r.area / 60) : 1) }))).t;
    r.wall = pickId(rng, r.type.walls);
    r.floor = pickId(rng, r.type.floor);
    r.ceiling = r.type.ceiling ? pickId(rng, r.type.ceiling) : null;
    r.light = rng.int(...r.type.light);
  }

  // ---- 4. vault and secret: dead-end rooms with a single doorway
  const deadEnds = rng.shuffle(rooms.filter((r) => r !== start && r !== exit && r.openings.length === 1 && r.openings[0].doorway && r.area <= 60));
  const vault = depth >= 2 && rng.chance(0.55) ? deadEnds.shift() || null : null;
  const secret = rng.chance(0.6) ? deadEnds.shift() || null : null;

  // ---- doors
  const things = [];
  const doorAt = new Map(); // cell -> door thing
  let nDoor = 0;
  const addDoor = (o, type, extra = {}) => {
    const t = { id: `door_${++nDoor}`, type, x: o.x, y: o.y, ...extra };
    things.push(t);
    doorAt.set(at(o.x, o.y), t);
    return t;
  };
  const exitKey = KEYS[rng.int(0, KEYS.length - 1)];
  const vaultKey = KEYS.filter((k) => k !== exitKey)[rng.int(0, 1)];
  for (const o of exit.openings) addDoor(o, `int_door_${exitKey}`);
  if (vault) addDoor(vault.openings[0], `int_door_${vaultKey}`);
  for (const r of rooms) for (const o of r.openings) {
    if (!o.doorway || doorAt.has(at(o.x, o.y)) || r === secret) continue;
    if (rng.chance(0.4)) addDoor(o, pickId(rng, kit.doors));
  }

  // ---- paint the grids
  const walls = new Array(W * H).fill(null), floors = new Array(W * H).fill(null), ceilings = new Array(W * H).fill(null);
  const cKit = kit.corridor;
  const filler = pickId(rng, cKit.walls);
  // A see-through wall (the chain-link fence) shows what's behind it: the wall a cell back, or
  // the room beyond. It needs a side you can see it from; a cell touching floor only at a
  // corner can't be seen, so it stays solid.
  const seeThrough = context?.seeThrough || new Set();
  const facesFloor = (x, y) => DIRS.some(([dx, dy]) => !isWall(x + dx, y + dy));
  const solidUnless = (id, x, y, instead) => (seeThrough.has(id) && !facesFloor(x, y) ? instead : id);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const k = at(x, y);
    if (open[k]) {
      const r = region[k] >= 0 ? rooms[region[k]] : null;
      floors[k] = r ? r.floor : corridorLooks[corrLook[k]]?.floor || pickId(rng, cKit.floor);
      ceilings[k] = r ? r.ceiling : cKit.ceiling ? pickId(rng, cKit.ceiling) : null;
      continue;
    }
    // A wall takes the look of the room it faces most, else the corridor's.
    const count = new Map();
    let corridor = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx, yy = y + dy;
      if ((!dx && !dy) || xx < 0 || yy < 0 || xx >= W || yy >= H || !open[at(xx, yy)]) continue;
      const g = region[at(xx, yy)];
      if (g >= 0) count.set(g, (count.get(g) || 0) + 1); else corridor++;
    }
    let best = -1, n = corridor;
    for (const [g, c] of count) if (c >= n) { best = g; n = c; }
    if (best >= 0) {
      const r = rooms[best];
      walls[k] = solidUnless(r.type.accent && rng.chance(0.18) ? pickId(rng, r.type.accent) : r.wall, x, y, r.wall);
    } else walls[k] = solidUnless(corridor ? pickId(rng, cKit.walls) : filler, x, y, filler);
  }
  // You see the ground through a fence: it stands on the floor (and under the sky or ceiling)
  // of the room beside it, else the corridor's.
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = at(x, y);
    if (!seeThrough.has(walls[k])) continue;
    const beside = DIRS.map(([dx, dy]) => at(x + dx, y + dy)).filter((n) => open[n]);
    const side = beside.find((n) => region[n] >= 0) ?? beside[0];
    floors[k] = floors[side];
    ceilings[k] = ceilings[side];
  }
  // A secret room hides behind a cracked wall that looks like the wall beside it.
  if (secret) {
    const o = secret.openings[0];
    const side = isWall(o.x - 1, o.y) ? walls[at(o.x - 1, o.y)] : walls[at(o.x, o.y - 1)];
    addDoor(o, 'int_secret_crack', { texture: seeThrough.has(side) ? secret.wall : side });
  }
  // Hazard patches (water, acid) in rooms that have them, never the start or exit.
  for (const r of rooms) {
    const hz = r.type.hazard;
    if (!hz || r === start || r === exit || !rng.chance(hz.chance)) continue;
    const pw = rng.int(2, Math.max(2, r.w - 2)), ph = rng.int(2, Math.max(2, r.h - 2));
    const px = rng.int(r.x, r.x + r.w - pw), py = rng.int(r.y, r.y + r.h - ph);
    for (let y = py; y < py + ph; y++) for (let x = px; x < px + pw; x++) floors[at(x, y)] = hz.id;
  }

  // ---- the exit: a switch on the exit room's wall, away from its doors
  const exitWalls = [];
  for (let y = exit.y - 1; y <= exit.y + exit.h; y++) for (let x = exit.x - 1; x <= exit.x + exit.w; x++) {
    if (x < 0 || y < 0 || x >= W || y >= H || open[at(x, y)]) continue;
    const facing = DIRS.filter(([dx, dy]) => region[at(x + dx, y + dy)] === exit.i);
    if (facing.length !== 1) continue; // corners face two ways
    const [dx, dy] = facing[0];
    // Flat wall: the cells either side along the wall are walls too. And solid behind, so the
    // switch can't be pressed from outside the locked wing.
    if (!isWall(x + dy, y + dx) || !isWall(x - dy, y - dx) || !isWall(x - dx, y - dy)) continue;
    const near = exit.openings.some((o) => Math.abs(o.x - x) + Math.abs(o.y - y) <= 2);
    if (!near) exitWalls.push([x, y]);
  }
  if (!exitWalls.length) throw new GenFail('no wall for the exit');
  const doorCenter = exit.openings[0];
  exitWalls.sort((a, b) => (Math.abs(b[0] - doorCenter.x) + Math.abs(b[1] - doorCenter.y)) - (Math.abs(a[0] - doorCenter.x) + Math.abs(a[1] - doorCenter.y)));
  const [ex, ey] = rng.pick(exitWalls.slice(0, 3));
  walls[at(ex, ey)] = 'int_door_exit';
  const triggers = [{ id: 't_exit', use: [ex, ey], actions: [{ do: 'end' }] }];

  // ---- 5. placing things
  const taken = new Set([...doorAt.keys()]);
  const nearOpening = new Set();
  for (const r of rooms) for (const o of r.openings) for (const [dx, dy] of [[0, 0], ...DIRS]) nearOpening.add(at(o.x + dx, o.y + dy));
  nearOpening.add(at(ex + 1, ey)); nearOpening.add(at(ex - 1, ey)); nearOpening.add(at(ex, ey + 1)); nearOpening.add(at(ex, ey - 1));
  const startK = at(sp[0], sp[1]);
  const cellsOf = (r) => { const out = []; for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) out.push([x, y]); return out; };
  const free = (x, y) => !taken.has(at(x, y)) && !nearOpening.has(at(x, y)) && at(x, y) !== startK;
  const place = (r, filter = () => true) => {
    const c = rng.shuffle(cellsOf(r)).find(([x, y]) => free(x, y) && filter(x, y));
    if (c) taken.add(at(c[0], c[1]));
    return c;
  };
  const wallSide = (x, y) => DIRS.some(([dx, dy]) => isWall(x + dx, y + dy));

  // Galleries: decided before anything is placed, so their steps stay clear.
  const galleries = pickGalleries(upRng, rooms.filter((r) => r !== start && r !== exit && r !== vault && r !== secret), depth);
  const upstairs = galleries.length ? buildGalleries(upRng, galleries, { W, H, at, kit, depth, guns, walls, floors, ceilings, seeThrough, filler }) : null;
  for (const g of galleries) for (const [x, y] of [...g.steps, g.foot]) taken.add(at(x, y));

  // Player start, facing the most open way out of the cell.
  const facing = DIRS.map(([dx, dy], i) => { let n = 0; while (!isWall(sp[0] + dx * (n + 1), sp[1] + dy * (n + 1)) && n < 20) n++; return [n, [0, 180, 90, 270][i]]; }).sort((a, b) => b[0] - a[0])[0][1];
  things.push({ type: 'ed_player_start', x: sp[0] + 0.5, y: sp[1] + 0.5, angle: facing });
  taken.add(startK);

  // Keys: reachable before the doors they open, far from the start, not in the vault or secret room.
  const lockedOut = new Set([exit.i, vault?.i, secret?.i].filter((v) => v !== undefined));
  const blockedByLocks = (k) => open[k] && !(doorAt.get(k) && (doorAt.get(k).type.startsWith('int_door_red') || doorAt.get(k).type.startsWith('int_door_blue') || doorAt.get(k).type.startsWith('int_door_yellow') || doorAt.get(k).type === 'int_secret_crack'));
  const reach = bfs(W, H, blockedByLocks, startK);
  const keyRooms = rooms.filter((r) => !lockedOut.has(r.i) && r !== start && reach[at(...center(r))] >= 0);
  if (!keyRooms.length) throw new GenFail('nowhere to put the keys');
  keyRooms.sort((a, b) => reach[at(...center(b))] - reach[at(...center(a))]);
  const putKey = (colour) => {
    const r = rng.pick(keyRooms.slice(0, Math.max(1, Math.ceil(keyRooms.length / 2))));
    const c = place(r) || place(r, () => true);
    if (!c) throw new GenFail('no cell for a key');
    things.push({ type: `pkp_key_${colour}`, x: c[0] + 0.5, y: c[1] + 0.5 });
  };
  putKey(exitKey);
  if (vault) putKey(vaultKey);

  // Props along the walls (and a couple in the open in outdoor rooms).
  const blocking = context?.blocking;
  for (const r of rooms) {
    if (!r.type.props) continue;
    const n = Math.max(1, Math.round(r.area / 14 + rng.next() * 2 - 1));
    for (let i = 0; i < n; i++) {
      const middle = r.type.outdoor && i < 2 && r.w >= 7 && r.h >= 7;
      const c = place(r, (x, y) => (middle ? !wallSide(x, y) && x > r.x + 1 && x < r.x + r.w - 2 && y > r.y + 1 && y < r.y + r.h - 2 : wallSide(x, y)));
      if (c) things.push({ type: pickId(rng, r.type.props), x: c[0] + 0.5, y: c[1] + 0.5 });
    }
  }

  // Enemies: a difficulty budget, spent room by room in proportion to size.
  const zi = ZONES.indexOf(zone);
  const totalArea = rooms.reduce((s, r) => s + r.area, 0);
  // From floor 3 it climbs faster: by then a run has the guns for it, and going deeper should be a gamble.
  let budget = (4 + depth * 4 + Math.max(0, depth - 2) * 4 + totalArea / 50) * (1 + 0.08 * zi);
  const pool = kit.enemies.filter((e) => (e.minDepth || 1) <= depth);
  const fightRooms = rooms.filter((r) => r !== start && r !== secret);
  const roomWeights = fightRooms.map((r) => ({ r, weight: r.area * (r === exit || r === vault ? 1.5 : 1) }));
  const startPos = sp;
  let guard = 400;
  while (budget > 0.5 && guard-- > 0) {
    const e = rng.weighted(pool);
    const cost = ENEMY_COST[e.id] || 1;
    if (cost > budget + 0.5) { budget -= 0.5; continue; }
    const r = rng.weighted(roomWeights).r;
    const c = place(r, (x, y) => Math.abs(x - startPos[0]) + Math.abs(y - startPos[1]) > 6);
    if (!c) continue;
    const t = { type: e.id, x: c[0] + 0.5, y: c[1] + 0.5, angle: rng.int(0, 7) * 45 };
    if (rng.chance(0.25)) t.flags = ['ambush'];
    things.push(t);
    budget -= cost;
  }

  // Items: health, armour and ammo from a budget, a weapon now and then, extras in the vault and secret.
  let items = 9 + totalArea / 45 + depth * 2;
  const ammoPool = Object.fromEntries(usableAmmo(guns).map((id) => [id, 4 / ITEMS.ammo[id]]));
  const healthPool = Object.fromEntries(Object.entries(ITEMS.health).map(([id, c]) => [id, 6 / c]));
  const armorPool = Object.fromEntries(Object.entries(ITEMS.armor).filter(([id]) => id !== 'pkp_riot' || depth >= 3).map(([id, c]) => [id, 6 / c]));
  const itemRooms = rooms.filter((r) => r !== secret && r !== vault).map((r) => ({ r, weight: r.area }));
  const drop = (r, id) => {
    const c = place(r) || null;
    if (c) things.push({ type: id, x: c[0] + 0.5, y: c[1] + 0.5 });
    return c;
  };
  guard = 400;
  while (items > 0 && guard-- > 0) {
    const kind = rng.weighted({ health: 3.5, armor: 1.5, ammo: 5 });
    const id = pickId(rng, kind === 'health' ? healthPool : kind === 'armor' ? armorPool : ammoPool);
    const cost = ITEMS[kind][id];
    if (drop(rng.weighted(itemRooms).r, id)) items -= cost;
  }
  drop(start, pickId(rng, ammoPool));
  const gun = guns[depth - 1];
  if (gun) {
    // Never behind a secret or a locked door: the ammo from here on counts on it.
    const rs = rooms.filter((r) => r !== start && r !== exit && !lockedOut.has(r.i));
    if (!rs.length || !drop(rng.pick(rs), gun)) throw new GenFail('nowhere to put the gun');
  }
  for (const r of [vault, secret].filter(Boolean)) {
    drop(r, pickId(rng, ITEMS.rare));
    drop(r, pickId(rng, healthPool));
    drop(r, pickId(rng, ammoPool));
    if (r === vault) { drop(r, pickId(rng, armorPool)); drop(r, pickId(rng, ITEMS.rare)); }
  }

  // An ambush on deeper floors: walking into a room calls more out of a corner of it.
  if (depth >= 2 && rng.chance(0.5)) {
    const r = rng.pick(rooms.filter((x) => x !== start && x !== exit && x !== vault && x !== secret && x.area >= 20) || []);
    const c = r && place(r, (x, y) => wallSide(x, y));
    if (c) {
      things.push({ id: 'sp_ambush', type: 'ed_spawner', x: c[0] + 0.5, y: c[1] + 0.5 });
      triggers.push({ id: 't_ambush', rect: [r.x, r.y, r.w, r.h], actions: [
        { do: 'message', text: rng.pick(AMBUSH_LINES) },
        { do: 'spawn', what: rng.weighted(pool).id, at: 'sp_ambush', count: rng.int(2, 2 + Math.min(depth, 3)) },
      ] });
    }
  }

  // A standoff, where the kit has raiders: a few dug in behind sandbags at one end of a room.
  // Walking in, the rot breaks in at the other end and the two sides fight it out in front of you
  // (raiders and zombies fight each other: docs/DESIGN.md#factions).
  const raiders = pool.filter((e) => e.id.startsWith('enm_raider_'));
  const rot = pool.filter((e) => !e.id.startsWith('enm_raider_') && (ENEMY_COST[e.id] || 1) < 4);
  if (raiders.length && rot.length && rng.chance(0.4)) {
    const ambushed = triggers.find((t) => t.id === 't_ambush')?.rect;
    const rs = rooms.filter((x) => x !== start && x !== exit && x !== vault && x !== secret && Math.max(x.w, x.h) >= 7 && Math.min(x.w, x.h) >= 5
      && !(ambushed && ambushed[0] === x.x && ambushed[1] === x.y));
    const r = rs.length ? rng.pick(rs.sort((a, b) => b.area - a.area).slice(0, Math.max(1, Math.ceil(rs.length / 2)))) : null;
    if (r) {
      const along = r.w >= r.h; // the two sides face each other along the room's long axis
      const near = (x, y) => (along ? x <= r.x + 1 : y <= r.y + 1);
      const far = (x, y) => (along ? x >= r.x + r.w - 2 : y >= r.y + r.h - 2);
      const facingFar = along ? 0 : 90;
      let n = 0;
      for (let i = 0; i < 2 + (depth >= 3 ? 1 : 0); i++) {
        const c = place(r, (x, y) => near(x, y) && (along ? free(x + 1, y) : free(x, y + 1)));
        if (!c) continue;
        things.push({ type: rng.weighted(raiders).id, x: c[0] + 0.5, y: c[1] + 0.5, angle: facingFar });
        const [bx, by] = along ? [c[0] + 1, c[1]] : [c[0], c[1] + 1];
        taken.add(at(bx, by));
        things.push({ type: 'prp_sandbags', x: bx + 0.5, y: by + 0.5 });
        n++;
      }
      const sp2 = n && (place(r, (x, y) => far(x, y) && wallSide(x, y)) || place(r, far));
      if (sp2) {
        things.push({ id: 'sp_standoff', type: 'ed_spawner', x: sp2[0] + 0.5, y: sp2[1] + 0.5 });
        triggers.push({ id: 't_standoff', rect: [r.x, r.y, r.w, r.h], actions: [
          { do: 'message', text: rng.pick(STANDOFF_LINES) },
          { do: 'spawn', what: rng.weighted(rot).id, at: 'sp_standoff', count: rng.int(3, 3 + Math.min(depth, 3)) },
          { do: 'wait', seconds: 2.5 },
          { do: 'spawn', what: rng.weighted(rot).id, at: 'sp_standoff', count: rng.int(1, 3) },
        ] });
      }
    }
  }

  // ---- lights
  const lights = rooms.map((r) => ({ area: [r.x, r.y, r.w, r.h], level: r.light }));
  for (const g of galleries) lights.push({ area: g.area, level: Math.round(g.r.light * 0.75) }); // the shade under it
  const ambient = Math.round((cKit.light[0] + cKit.light[1]) / 2);

  // ---- 6. check: can the floor be finished?
  solvable(W, H, open, at, walls, things, blocking, [ex, ey], galleries);

  return {
    version: 1,
    id: '@scavenge',
    name: `${kit.name}, floor ${depth}`,
    zone,
    size: [W, H],
    sky: kit.sky,
    ambient,
    walls: legendGrid(walls, W, H, '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
    floors: legendGrid(floors, W, H, 'abcdefghijklmnopqrstuvwxyz'),
    ceilings: legendGrid(ceilings, W, H, '0123456789@$%&*+=~^'),
    lights,
    things,
    triggers,
    startKit: START_KIT,
    ...upstairs,
  };

  function freeCellNear([cx, cy], r) {
    for (let d = 0; d < 12; d++) for (let y = cy - d; y <= cy + d; y++) for (let x = cx - d; x <= cx + d; x++) {
      if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) return [x, y];
    }
    return [r.x, r.y];
  }
}

/**
 * Which rooms get a gallery, and where: a strip two cells deep along one wall, with three steps
 * beside it against a side wall. In the gallery's own terms `u` runs along the wall from the
 * steps' end and `v` away from it: the strip is v 0-1, the steps v 2 at u 0 (top) to 2 (bottom).
 */
function pickGalleries(rng, rooms, depth) {
  const out = [];
  for (const chance of [0.65, depth >= 3 ? 0.5 : 0]) {
    if (!rng.chance(chance)) break;
    const spots = [];
    for (const r of rooms) {
      if (out.some((g) => g.r === r)) continue;
      for (const wide of [true, false]) for (const far of [false, true]) for (const back of [false, true]) {
        const len = wide ? r.w : r.h, deep = wide ? r.h : r.w;
        if (len < 7 || deep < 5) continue;
        const cell = (u, v) => {
          const a = back ? len - 1 - u : u, b = far ? deep - 1 - v : v;
          return wide ? [r.x + a, r.y + b] : [r.x + b, r.y + a];
        };
        const steps = [0, 1, 2].map((u) => cell(u, 2)), foot = cell(3, 2);
        // A way into the room must not open onto the side of the steps.
        if (r.openings.some((o) => steps.some(([x, y]) => Math.abs(o.x - x) + Math.abs(o.y - y) === 1))) continue;
        spots.push({ r, len, cell, steps, foot });
      }
    }
    if (!spots.length) break;
    // A room first, then a side of it: long rooms would otherwise win by having more sides that fit.
    const r = rng.pick([...new Set(spots.map((s) => s.r))]);
    const g = rng.pick(spots.filter((s) => s.r === r));
    const [[ax, ay], [bx, by]] = [g.cell(0, 0), g.cell(g.len - 1, 1)];
    g.area = [Math.min(ax, bx), Math.min(ay, by), Math.abs(ax - bx) + 1, Math.abs(ay - by) + 1];
    out.push(g);
  }
  return out;
}

/** Open the gallery rooms up a storey and build that storey: returns the level's `heights` and `storeys`. */
function buildGalleries(rng, galleries, { W, H, at, kit, depth, guns, walls, floors, ceilings, seeThrough, filler }) {
  const blank = () => new Array(W * H).fill(null);
  const heights = new Array(H).fill(null).map(() => new Array(W).fill('.'));
  const solid = seeThrough.has(filler) ? 'tex_z0_conc_a' : filler;
  const up = { walls: blank().fill(solid), floors: blank(), ceilings: blank() }, things = [], lights = [];
  const look = kit.gallery;
  const pool = kit.enemies.filter((e) => (e.minDepth || 1) <= depth && (ENEMY_COST[e.id] || 1) < 4)
    .map((e) => ({ ...e, weight: e.weight * (RANGED.has(e.id) ? 3 : 1) })); // a good spot to shoot from
  for (const g of galleries) {
    const { r } = g;
    const strip = new Set();
    for (let u = 0; u < g.len; u++) for (let v = 0; v < 2; v++) strip.add(at(...g.cell(u, v)));
    for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) {
      const k = at(x, y);
      const inRoom = x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
      if (!inRoom) { up.walls[k] = seeThrough.has(r.wall) ? solid : r.wall; continue; }
      up.walls[k] = null;
      up.ceilings[k] = r.ceiling;
      if (strip.has(k)) { up.floors[k] = pickId(rng, look.floor); ceilings[k] ||= look.under; } else ceilings[k] = null;
    }
    g.steps.forEach(([x, y], i) => { heights[y][x] = 'cba'[i]; floors[at(x, y)] = pickId(rng, look.floor); });
    lights.push({ area: [r.x, r.y, r.w, r.h], level: r.light }, { area: g.area, level: Math.min(255, r.light + 35) }); // lit, so it's noticed
    // Things: props against the wall, clear of the top of the steps; the front stays walkable.
    const back = rng.shuffle(Array.from({ length: g.len - 2 }, (_, i) => g.cell(i + 2, 0)));
    const front = rng.shuffle(Array.from({ length: g.len - 2 }, (_, i) => g.cell(i + 2, 1)));
    const put = (cells, type, extra) => { const c = cells.pop(); if (c) things.push({ type, x: c[0] + 0.5, y: c[1] + 0.5, ...extra }); };
    const [fx, fy] = g.cell(0, 1), [gx, gy] = g.cell(0, 2);
    const angle = (Math.round((Math.atan2(gy - fy, gx - fx) * 180) / Math.PI) + 360) % 360; // out over the room
    for (let i = 0; i < 1 + (depth >= 3 ? 1 : 0); i++) put(front, rng.weighted(pool).id, { angle });
    const ammo = Object.fromEntries(usableAmmo(guns).map((id) => [id, ITEMS.ammo[id]]));
    put(back, pickId(rng, ammo)); // the bigger boxes, more often
    put(back, rng.chance(0.35) ? pickId(rng, ITEMS.rare) : pickId(rng, { pkp_bandage: 2, pkp_medkit: 2, pkp_vest: 1 }));
    for (let i = rng.int(1, 2); i > 0; i--) put(back, pickId(rng, look.props));
  }
  return {
    heights: { legend: { a: 0.25, b: 0.5, c: 0.75 }, rows: heights.map((row) => row.join('')) },
    storeys: [{
      id: 'upstairs', name: null, z: 1, ambient: 60,
      walls: legendGrid(up.walls, W, H, '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'),
      floors: legendGrid(up.floors, W, H, 'abcdefghijklmnopqrstuvwxyz'),
      ceilings: legendGrid(up.ceilings, W, H, '0123456789@$%&*+=~^'),
      lights, things, triggers: [],
    }],
  };
}

/** One ID from a { id: weight } table, or the ID itself. */
function pickId(rng, v) {
  return typeof v === 'string' ? v : rng.weighted(v);
}

/** Breadth-first distances from `from` over cells where pass(k) is true (-1: unreachable). */
function bfs(W, H, pass, from) {
  const d = new Int32Array(W * H).fill(-1);
  const q = [from];
  d[from] = 0;
  for (let i = 0; i < q.length; i++) {
    const k = q[i], x = k % W, y = (k / W) | 0;
    for (const n of [x > 0 ? k - 1 : -1, x < W - 1 ? k + 1 : -1, y > 0 ? k - W : -1, y < H - 1 ? k + W : -1]) {
      if (n >= 0 && d[n] < 0 && pass(n)) { d[n] = d[k] + 1; q.push(n); }
    }
  }
  return d;
}

/**
 * Walk the floor like a player who never finds secrets: around blocking props, through
 * doors, through keycard doors only once that key is picked up. The exit and every key
 * must be reached, and so must everything else once secrets are opened too.
 */
function solvable(W, H, open, at, walls, things, blocking, exitCell, galleries = []) {
  const solid = new Set(galleries.flatMap((g) => g.steps.map(([x, y]) => at(x, y)))); // steps lead up, not across
  for (const t of things) if (blocking?.has(t.type)) solid.add(at(Math.floor(t.x), Math.floor(t.y)));
  const doors = new Map(things.filter((t) => t.type.startsWith('int_door_') || t.type === 'int_secret_crack').map((t) => [at(t.x, t.y), t]));
  const startT = things.find((t) => t.type === 'ed_player_start');
  const start = at(Math.floor(startT.x), Math.floor(startT.y));
  const keyCells = new Map(things.filter((t) => t.type.startsWith('pkp_key_')).map((t) => [at(Math.floor(t.x), Math.floor(t.y)), t.type.slice(8)]));
  const walk = (keys, secrets) => bfs(W, H, (k) => {
    if (!open[k] || solid.has(k)) return false;
    const d = doors.get(k);
    if (!d) return true;
    if (d.type === 'int_secret_crack') return secrets;
    const colour = d.type.slice(10);
    return !['red', 'blue', 'yellow'].includes(colour) || keys.has(colour);
  }, start);
  const keys = new Set();
  let reach;
  for (let pass = 0; pass < 4; pass++) {
    reach = walk(keys, false);
    for (const [k, colour] of keyCells) if (reach[k] >= 0) keys.add(colour);
  }
  if (keys.size < new Set(keyCells.values()).size) throw new GenFail('a key can\'t be reached');
  const [ex, ey] = exitCell;
  if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => reach[at(ex + dx, ey + dy)] >= 0)) throw new GenFail('the exit can\'t be reached');
  const all = walk(keys, true);
  for (const t of things) {
    if (t.type.startsWith('int_door') || t.type === 'int_secret_crack') continue;
    const k = at(Math.floor(t.x), Math.floor(t.y));
    if (blocking?.has(t.type)) continue;
    if (all[k] < 0) throw new GenFail(`${t.type} can't be reached`);
  }
  for (const g of galleries) if (all[at(...g.foot)] < 0) throw new GenFail('a gallery\'s steps can\'t be reached');
}

/** A grid in the level file's legend form. */
function legendGrid(cells, W, H, chars) {
  const legend = {}, charOf = new Map();
  for (const id of cells) {
    if (id === null || charOf.has(id)) continue;
    if (charOf.size >= chars.length) throw new Error('Too many different IDs for one grid');
    const c = chars[charOf.size];
    charOf.set(id, c);
    legend[c] = id;
  }
  const rows = [];
  for (let y = 0; y < H; y++) {
    let s = '';
    for (let x = 0; x < W; x++) { const id = cells[y * W + x]; s += id === null ? '.' : charOf.get(id); }
    rows.push(s);
  }
  return { legend, rows };
}
