// Level: the in-memory form of a level file (docs/LEVEL_SYSTEMS.md).
//
// Grids can be written three ways:
//   - a flat array of w*h IDs (null = empty), row by row
//   - an array of h rows, each an array of w IDs
//   - { "legend": { "#": "tex_z1_brick_a", ... }, "rows": ["####", "#..#", ...] }
//     Characters not in the legend are empty. The editor writes this form.

/** Invisible editor marker types. In the editor they show as the matching ed_icons frame. */
export const MARKERS = ['ed_player_start', 'ed_spawner', 'ed_item_spawn', 'ed_trigger', 'ed_script', 'ed_light', 'ed_sound', 'ed_secret', 'ed_exit', 'ed_waypoint', 'ed_stairs'];

/**
 * The storeys of a level file: the file's own grids, things and triggers are the main storey;
 * `storeys` adds more (upstairs, a basement, a roof), each a level of the same size with its own
 * grids, things and triggers, joined by `ed_stairs` markers (docs/LEVEL_SYSTEMS.md#storeys).
 * Returns [{ id, name, json }], main first; each json can be read by `new Level()`.
 */
export function storeysOf(json) {
  const { storeys = [], ...main } = json;
  const shared = { version: json.version, id: json.id, zone: json.zone, size: json.size, sky: json.sky, ambient: json.ambient };
  return [
    { id: json.storey || 'main', name: json.storeyName || null, json: main },
    ...storeys.map((s, i) => ({ id: s.id || `storey_${i + 1}`, name: s.name || null, json: { ...shared, ...s, id: json.id, name: json.name, size: json.size } })),
  ];
}

/**
 * Join stacked storeys you can see between (docs/LEVEL_SYSTEMS.md#open-storeys). A storey's `z`
 * is its floor's height in wall heights, the main storey's 0; two storeys are joined when one is
 * exactly one higher. A shaft is a cell open in both: the lower storey has no ceiling there, the
 * upper no floor, and neither a wall. Through a shaft each storey borrows the other's height: the
 * lower storey's ceiling is the upper's plus one, the upper storey's floor the lower's minus one,
 * so walking, sight and pathing need nothing new. Sets `up` / `down` (the joined level) and
 * `upShaft` / `downShaft` (1 per shaft cell) on the levels; returns the number of shaft cells.
 */
export function joinStoreys(levels) {
  if (!levels.some((l, i) => i > 0 && typeof l.z === 'number')) return 0;
  const zOf = (l, i) => (typeof l.z === 'number' ? l.z : i === 0 ? 0 : null);
  let n = 0;
  levels.forEach((lo, i) => {
    const z = zOf(lo, i);
    if (z === null) return;
    const hi = levels.find((l, j) => zOf(l, j) === z + 1);
    if (!hi || hi.w !== lo.w || hi.h !== lo.h) return;
    lo.z = z; hi.z = z + 1;
    lo.up = hi; hi.down = lo;
    lo.upShaft = new Uint8Array(lo.w * lo.h); hi.downShaft = new Uint8Array(lo.w * lo.h);
    for (let c = 0; c < lo.w * lo.h; c++) {
      if (lo.walls[c] !== null || hi.walls[c] !== null || lo.ceilings[c] || hi.floors[c]) continue;
      lo.upShaft[c] = hi.downShaft[c] = 1; n++;
      lo.ceilz[c] = 1 + hi.ceilz[c];
      hi.heights[c] = lo.heights[c] - 1;
    }
  });
  for (const l of levels) if (l.up || l.down) { l.hasHeights = true; l.version = (l.version || 0) + 1; }
  return n;
}

const KEY_DOORS = { int_door_red: 'red', int_door_blue: 'blue', int_door_yellow: 'yellow' };

export function decodeGrid(grid, w, h, name = 'grid') {
  const out = new Array(w * h).fill(null);
  if (!grid) return out;
  if (Array.isArray(grid) && grid.length === w * h && !Array.isArray(grid[0])) {
    grid.forEach((v, i) => { out[i] = v || null; });
    return out;
  }
  if (Array.isArray(grid) && Array.isArray(grid[0])) {
    grid.forEach((row, y) => row.forEach((v, x) => { if (x < w && y < h) out[y * w + x] = v || null; }));
    return out;
  }
  if (grid.legend && grid.rows) {
    grid.rows.forEach((row, y) => {
      if (row.length !== w) throw new Error(`${name} row ${y} has ${row.length} cells, expected ${w}`);
      [...row].forEach((ch, x) => { out[y * w + x] = grid.legend[ch] || null; });
    });
    if (grid.rows.length !== h) throw new Error(`${name} has ${grid.rows.length} rows, expected ${h}`);
    return out;
  }
  throw new Error(`Can't read ${name}: expected an array or {legend, rows}`);
}

export class Door {
  constructor({ id, type, x, y, orient, locked, secret, texture }) {
    this.id = id || null;
    this.type = type;
    // What the door looks like. A secret door usually borrows the wall texture around it.
    this.tex = texture || type;
    this.x = x;
    this.y = y;
    this.orient = orient; // 'ns': plane at x+0.5 (blocks east-west travel); 'ew': plane at y+0.5
    this.open = 0; // 0 closed .. 1 fully open
    this.target = 0;
    this.key = KEY_DOORS[type] || null;
    this.locked = locked || false; // locked by script, separate from needing a key
    this.secret = type === 'int_secret_crack' || Boolean(secret);
    this.found = false;
    this.speed = 1.6; // fraction per second
  }

  get passable() {
    return this.open > 0.85;
  }
}

export class Level {
  constructor(json) {
    this.json = json;
    this.id = json.id;
    this.name = json.name || json.id;
    this.zone = json.zone || 'Z0';
    [this.w, this.h] = json.size;
    this.sky = json.sky || 'sky_dusk';
    this.ambient = json.ambient ?? 200;
    const { w, h } = this;
    this.walls = decodeGrid(json.walls, w, h, 'walls');
    this.floors = decodeGrid(json.floors, w, h, 'floors');
    this.ceilings = decodeGrid(json.ceilings, w, h, 'ceilings');
    // Heights (docs/LEVEL_SYSTEMS.md#heights): each open cell's floor and ceiling, in wall heights.
    // Floors default to 0 and ceilings to 1; a level that changes neither is drawn and played
    // exactly as a flat level.
    this.heights = new Float32Array(w * h);
    this.ceilz = new Float32Array(w * h).fill(1);
    if (json.heights) decodeGrid(json.heights, w, h, 'heights').forEach((v, i) => { if (v != null) this.heights[i] = Number(v); });
    if (json.ceilHeights) decodeGrid(json.ceilHeights, w, h, 'ceilHeights').forEach((v, i) => { if (v != null) this.ceilz[i] = Number(v); });
    this.hasHeights = this.heights.some((v) => v !== 0) || this.ceilz.some((v) => v !== 1);
    // Open storeys: this storey's height over the main storey's floor; joinStoreys links them.
    this.z = typeof json.z === 'number' ? json.z : null;
    this.up = this.down = this.upShaft = this.downShaft = null;
    this.light = new Uint8Array(w * h).fill(this.ambient);
    if (json.light) decodeGrid(json.light, w, h, 'light').forEach((v, i) => { if (v != null) this.light[i] = Number(v); });
    for (const { area, level } of json.lights || []) this.setLight(area, level);
    this.wallFrame = new Int8Array(w * h).fill(-1); // -1 = animate normally; otherwise a fixed frame
    this.doors = new Map(); // cell index -> Door
    this.things = [];
    this.start = { x: 1.5, y: 1.5, angle: 0 };

    for (const t of json.things || []) {
      if (t.type === 'ed_player_start') {
        this.start = { x: t.x, y: t.y, angle: ((t.angle || 0) * Math.PI) / 180 };
      } else if (t.type.startsWith('int_door_') && t.type !== 'int_door_jamb' && t.type !== 'int_door_exit' || t.type === 'int_secret_crack') {
        const x = Math.floor(t.x), y = Math.floor(t.y);
        const orient = this.isWall(x - 1, y) && this.isWall(x + 1, y) ? 'ew' : 'ns';
        const flags = t.flags || [];
        this.doors.set(y * w + x, new Door({
          id: t.id, type: t.type, x, y, orient, texture: t.texture,
          locked: flags.includes('locked'), secret: flags.includes('secret'),
        }));
      } else {
        this.things.push(t);
      }
    }
    this.triggers = json.triggers || [];
    this.secrets = [...this.doors.values()].filter((d) => d.secret).length;
  }

  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  idx(x, y) {
    return y * this.w + x;
  }

  wallAt(x, y) {
    return this.inside(x, y) ? this.walls[y * this.w + x] : 'tex_z0_conc_a';
  }

  isWall(x, y) {
    return this.wallAt(x, y) !== null;
  }

  doorAt(x, y) {
    return this.inside(x, y) ? this.doors.get(y * this.w + x) || null : null;
  }

  doorById(id) {
    for (const d of this.doors.values()) if (d.id === id) return d;
    return null;
  }

  /** True if a body can't stand in this cell (wall, or a door that isn't open). */
  blocks(x, y) {
    if (!this.inside(x, y)) return true;
    if (this.walls[y * this.w + x] !== null) return true;
    const d = this.doors.get(y * this.w + x);
    return d ? !d.passable : false;
  }

  /** The floor ID under a world position (null outside the map). */
  floorAt(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    return this.inside(cx, cy) ? this.floors[cy * this.w + cx] : null;
  }

  /** Change the floor in an area (the `floor` trigger action: flooding, draining). */
  setFloor([x, y, w, h], id) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      if (this.inside(xx, yy) && this.floors[yy * this.w + xx] !== null) this.floors[yy * this.w + xx] = id;
    }
    this.version = (this.version || 0) + 1; // the renderer re-indexes its flats
  }

  /** Floor height under a world position (0 outside the map). */
  floorZ(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    return this.inside(cx, cy) ? this.heights[cy * this.w + cx] : 0;
  }

  /** Ceiling height over a world position (1 outside the map). */
  ceilZ(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    return this.inside(cx, cy) ? this.ceilz[cy * this.w + cx] : 1;
  }

  lightAt(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    return this.inside(cx, cy) ? this.light[cy * this.w + cx] : 0;
  }

  setLight([x, y, w, h], level) {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
      if (this.inside(xx, yy)) this.light[yy * this.w + xx] = level;
    }
  }

  update(dt) {
    for (const d of this.doors.values()) {
      if (d.open < d.target) d.open = Math.min(d.target, d.open + d.speed * dt);
      else if (d.open > d.target) d.open = Math.max(d.target, d.open - d.speed * dt);
    }
  }

  /** Every asset ID the level refers to, for preloading. */
  assetIds() {
    const ids = new Set([this.sky]);
    for (const g of [this.walls, this.floors, this.ceilings]) for (const v of g) if (v) ids.add(v);
    for (const d of this.doors.values()) { ids.add(d.type); ids.add(d.tex); }
    for (const t of this.things) if (!t.type.startsWith('ed_')) ids.add(t.type);
    for (const trig of this.triggers) for (const a of trig.actions || []) if (a.what) ids.add(a.what);
    return [...ids];
  }
}
