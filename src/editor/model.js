// The editor's level model: grids, things, triggers and lights, with undo.
// Pure data (no DOM), so it's unit-tested under node. Reads any grid form
// the engine reads; always writes the legend form, reusing a file's
// existing legend characters so diffs stay small.

import { decodeGrid } from '../engine/level.js';

export const GRID_LAYERS = ['walls', 'floors', 'ceilings'];
/** Number grids: floor and ceiling heights (empty = 0 and 1). Painted like the others. */
export const HEIGHT_LAYERS = ['heights', 'ceilHeights'];
export const PAINT_LAYERS = [...GRID_LAYERS, ...HEIGHT_LAYERS];
const POOL = '#ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@$%&*+=?!~^<>;:/|';
const clone = (v) => JSON.parse(JSON.stringify(v));

export class EditorLevel {
  constructor(json) {
    this.undoStack = [];
    this.redoStack = [];
    this.load(json);
  }

  /** A new level: a sealed box of walls with floors and ceilings everywhere. */
  static blank({ id = 'new_level', name = 'New level', zone = 'Z1', w = 32, h = 24 } = {}) {
    const rows = (inner, edge) => Array.from({ length: h }, (_, y) =>
      Array.from({ length: w }, (_, x) => (x === 0 || y === 0 || x === w - 1 || y === h - 1 ? edge : inner)).join(''));
    return {
      version: 1, id, name, zone, size: [w, h], sky: 'sky_dusk', ambient: 190,
      walls: { legend: { '#': 'tex_z0_conc_a' }, rows: rows('.', '#') },
      floors: { legend: { o: 'flr_conc' }, rows: rows('o', 'o') },
      ceilings: { legend: { k: 'cel_conc' }, rows: rows('k', 'k') },
      lights: [],
      things: [{ type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 }],
      triggers: [],
    };
  }

  load(json) {
    const j = clone(json);
    [this.w, this.h] = j.size;
    // Every storey unpacked (docs/LEVEL_SYSTEMS.md#storeys); the active one's grids, legends,
    // things, triggers and lights are this.grids, this.legends... (accessors below).
    const { storeys = [], ...main } = j;
    this.storeys = [this.unpack(main, { id: j.storey || 'main', name: j.storeyName || null, extra: {} })];
    for (const [i, s] of storeys.entries()) {
      const { id, name, walls, floors, ceilings, heights, ceilHeights, things, triggers, lights, ...extra } = s;
      this.storeys.push(this.unpack({ walls, floors, ceilings, heights, ceilHeights, things, triggers, lights }, { id: id || `storey_${i + 1}`, name: name || null, extra }));
    }
    this.cur = 0;
    this.keyOrder = Object.keys(j);
    this.meta = {};
    for (const [k, v] of Object.entries(main)) {
      if (![...PAINT_LAYERS, 'things', 'triggers', 'lights', 'size'].includes(k)) this.meta[k] = v;
    }
  }

  unpack(j, head) {
    const st = { ...head, grids: {}, legends: {}, things: j.things || [], triggers: j.triggers || [], lights: j.lights || [] };
    for (const layer of PAINT_LAYERS) {
      st.grids[layer] = decodeGrid(j[layer], this.w, this.h, layer);
      st.legends[layer] = j[layer]?.legend ? { ...j[layer].legend } : {};
    }
    return st;
  }

  get st() { return this.storeys[this.cur]; }
  get grids() { return this.st.grids; }
  set grids(v) { this.st.grids = v; }
  get legends() { return this.st.legends; }
  set legends(v) { this.st.legends = v; }
  get things() { return this.st.things; }
  set things(v) { this.st.things = v; }
  get triggers() { return this.st.triggers; }
  set triggers(v) { this.st.triggers = v; }
  get lights() { return this.st.lights; }
  set lights(v) { this.st.lights = v; }

  // ---------------------------------------------------------------- storeys
  /** Work on storey i: everything else in the editor now reads and edits that one. */
  setStorey(i) {
    this.cur = Math.max(0, Math.min(this.storeys.length - 1, i));
  }

  /** A new storey above or below: a sealed box with the main storey's first floor and ceiling. */
  addStorey(name = 'Upstairs') {
    const first = (layer) => this.storeys[0].grids[layer].find(Boolean) || null;
    const box = (inner, edge) => Array.from({ length: this.w * this.h }, (_, i) => {
      const x = i % this.w, y = Math.floor(i / this.w);
      return x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1 ? edge : inner;
    });
    const used = new Set(this.storeys.map((s) => s.id));
    let n = this.storeys.length;
    while (used.has(`storey_${n}`)) n++;
    const st = {
      id: `storey_${n}`, name, extra: {}, things: [], triggers: [], lights: [], legends: { walls: {}, floors: {}, ceilings: {}, heights: {}, ceilHeights: {} },
      grids: { walls: box(null, this.storeys[0].grids.walls.find(Boolean) || 'tex_z0_conc_a'), floors: box(first('floors'), first('floors')), ceilings: box(first('ceilings'), first('ceilings')),
        heights: box(null, null), ceilHeights: box(null, null) },
    };
    this.storeys.push(st);
    this.cur = this.storeys.length - 1;
    return st;
  }

  /** Remove a storey other than the main one. */
  removeStorey(i) {
    if (i <= 0 || i >= this.storeys.length) return false;
    this.storeys.splice(i, 1);
    this.cur = Math.min(this.cur, this.storeys.length - 1);
    return true;
  }

  /** Every ed_stairs on every storey, with the storey index: for pairing stairwells. */
  allStairs() {
    return this.storeys.flatMap((s, i) => s.things.filter((t) => t.type === 'ed_stairs').map((t) => ({ t, storey: i })));
  }

  // ---------------------------------------------------------------- grids
  inside(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  get(layer, x, y) {
    return this.inside(x, y) ? this.grids[layer][y * this.w + x] : null;
  }

  set(layer, x, y, id) {
    if (!this.inside(x, y)) return false;
    const i = y * this.w + x;
    if (this.grids[layer][i] === (id || null)) return false;
    this.grids[layer][i] = id || null;
    return true;
  }

  fillRect(layer, x0, y0, x1, y1, id) {
    const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)];
    const [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)];
    let changed = 0;
    for (let y = ay; y <= by; y++) for (let x = ax; x <= bx; x++) changed += this.set(layer, x, y, id);
    return changed;
  }

  /** Flood fill the area of cells matching (x, y)'s value, 4-connected. */
  floodFill(layer, x, y, id) {
    if (!this.inside(x, y)) return 0;
    const from = this.get(layer, x, y);
    if (from === (id || null)) return 0;
    const stack = [[x, y]];
    let changed = 0;
    while (stack.length) {
      const [cx, cy] = stack.pop();
      if (!this.inside(cx, cy) || this.get(layer, cx, cy) !== from) continue;
      this.set(layer, cx, cy, id);
      changed++;
      stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
    }
    return changed;
  }

  /** Resize, keeping the top-left. New cells get floors and ceilings copied from the edge, walls empty. */
  resize(w, h) {
    const old = { w: this.w, h: this.h };
    this.w = w;
    this.h = h;
    for (const st of this.storeys) {
      const grids = {};
      for (const layer of PAINT_LAYERS) {
        const g = new Array(w * h).fill(null);
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const sx = Math.min(x, old.w - 1), sy = Math.min(y, old.h - 1);
            const inside = x < old.w && y < old.h;
            g[y * w + x] = inside || GRID_LAYERS.includes(layer) && layer !== 'walls' ? st.grids[layer][sy * old.w + sx] : null;
          }
        }
        grids[layer] = g;
      }
      st.grids = grids;
      st.things = st.things.filter((t) => t.x < w && t.y < h);
    }
  }

  // ---------------------------------------------------------------- things
  /** Thing nearest (x, y) within `r`, or null. */
  thingAt(x, y, r = 0.45) {
    let best = null, bestD = r;
    for (const t of this.things) {
      const cx = isDoor(t.type) ? t.x + 0.5 : t.x, cy = isDoor(t.type) ? t.y + 0.5 : t.y;
      const d = Math.hypot(cx - x, cy - y);
      if (d < bestD) { best = t; bestD = d; }
    }
    return best;
  }

  addThing(type, x, y) {
    const t = isDoor(type) ? { type, x: Math.floor(x), y: Math.floor(y) } : { type, x: snap(x), y: snap(y) };
    if (type.startsWith('enm_') || type.startsWith('bos_') || type.startsWith('dcl_') || type === 'ed_player_start') t.angle = 0;
    if (isDoor(type) || type === 'ed_spawner') t.id = this.uniqueId(isDoor(type) ? 'door' : 'sp');
    if (type === 'ed_stairs') {
      // A stairwell gets an id, and pairs with the newest stairwell on another storey that has no partner.
      t.id = this.uniqueId('stairs');
      t.angle = 0;
      const free = this.allStairs().reverse().find((o) => o.storey !== this.cur && !o.t.to);
      if (free) { t.to = free.t.id; free.t.to = t.id; } else t.to = '';
    }
    if (type === 'ed_player_start') for (const st of this.storeys) st.things = st.things.filter((o) => o.type !== 'ed_player_start');
    this.things.push(t);
    return t;
  }

  moveThing(t, x, y) {
    if (isDoor(t.type)) { t.x = Math.floor(x); t.y = Math.floor(y); } else { t.x = snap(x); t.y = snap(y); }
  }

  removeThing(t) {
    this.things = this.things.filter((o) => o !== t);
  }

  // ---------------------------------------------------------------- triggers and lights
  addTrigger(rect, use = null) {
    const t = { id: this.uniqueId('t'), ...(use ? { use } : { rect }), actions: [{ do: 'message', text: 'Something stirs.' }] };
    this.triggers.push(t);
    return t;
  }

  removeTrigger(t) {
    this.triggers = this.triggers.filter((o) => o !== t);
  }

  triggerAt(x, y) {
    const cx = Math.floor(x), cy = Math.floor(y);
    return this.triggers.find((t) => t.use && t.use[0] === cx && t.use[1] === cy)
      || [...this.triggers].reverse().find((t) => t.rect && x >= t.rect[0] && y >= t.rect[1] && x < t.rect[0] + t.rect[2] && y < t.rect[1] + t.rect[3])
      || null;
  }

  addLight(area, level = 120) {
    const l = { area, level };
    this.lights.push(l);
    return l;
  }

  removeLight(l) {
    this.lights = this.lights.filter((o) => o !== l);
  }

  lightAt(x, y) {
    return [...this.lights].reverse().find(({ area: a }) => x >= a[0] && y >= a[1] && x < a[0] + a[2] && y < a[1] + a[3]) || null;
  }

  uniqueId(prefix) {
    const used = new Set(this.storeys.flatMap((st) => [...st.things.map((t) => t.id), ...st.triggers.map((t) => t.id)]).filter(Boolean));
    let n = 1;
    while (used.has(`${prefix}_${n}`)) n++;
    return `${prefix}_${n}`;
  }

  // ---------------------------------------------------------------- undo
  /** Call before every edit; the editor batches a whole drag into one checkpoint. */
  checkpoint() {
    this.undoStack.push(JSON.stringify(this.toJSON()));
    if (this.undoStack.length > 200) this.undoStack.shift();
    this.redoStack.length = 0;
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(JSON.stringify(this.toJSON()));
    this.restore(this.undoStack.pop());
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(JSON.stringify(this.toJSON()));
    this.restore(this.redoStack.pop());
    return true;
  }

  restore(text) {
    const { undoStack, redoStack, cur } = this;
    this.load(JSON.parse(text));
    this.setStorey(cur);
    this.undoStack = undoStack;
    this.redoStack = redoStack;
  }

  // ---------------------------------------------------------------- output
  encode(layer, st = this.st) {
    const ids = [...new Set(st.grids[layer].filter((v) => v != null))];
    const old = st.legends[layer];
    const byId = new Map(Object.entries(old).map(([ch, id]) => [id, ch]));
    const legend = {};
    const taken = new Set(['.', ' ']);
    for (const id of ids) {
      const ch = byId.get(id);
      if (ch && !taken.has(ch)) { legend[ch] = id; taken.add(ch); }
    }
    for (const id of ids) {
      if (Object.values(legend).includes(id)) continue;
      const ch = [...POOL].find((c) => !taken.has(c));
      if (!ch) throw new Error(`Too many different ${layer} IDs for one level`);
      legend[ch] = id;
      taken.add(ch);
    }
    st.legends[layer] = legend;
    const inv = new Map(Object.entries(legend).map(([ch, id]) => [id, ch]));
    const rows = [];
    for (let y = 0; y < this.h; y++) {
      let row = '';
      for (let x = 0; x < this.w; x++) row += inv.get(st.grids[layer][y * this.w + x]) ?? '.';
      rows.push(row);
    }
    return { legend, rows };
  }

  toJSON() {
    const main = this.storeys[0];
    const body = {
      ...this.meta,
      size: [this.w, this.h],
      walls: this.encode('walls', main),
      floors: this.encode('floors', main),
      ceilings: this.encode('ceilings', main),
      ...this.heightsOf(main),
      lights: main.lights,
      things: main.things,
      triggers: main.triggers,
    };
    if (this.storeys.length > 1) {
      body.storeys = this.storeys.slice(1).map((st) => {
        const o = { id: st.id, ...(st.name ? { name: st.name } : {}), ...st.extra,
          walls: this.encode('walls', st), floors: this.encode('floors', st), ceilings: this.encode('ceilings', st),
          ...this.heightsOf(st), lights: st.lights, things: st.things, triggers: st.triggers };
        if (!o.lights.length) delete o.lights;
        return o;
      });
    }
    // Keep the file's own key order where it had one.
    const order = [...this.keyOrder, 'version', 'id', 'name', 'zone', 'size', 'sky', 'ambient', 'startKit', ...PAINT_LAYERS, 'lights', 'things', 'triggers', 'storeys'];
    const out = {};
    for (const k of order) if (k in body && !(k in out)) out[k] = body[k];
    for (const k of Object.keys(body)) if (!(k in out)) out[k] = body[k];
    if (!out.lights.length) delete out.lights;
    return out;
  }
}

/** A storey's height grids, only those it uses (a flat storey has none). */
EditorLevel.prototype.heightsOf = function heightsOf(st) {
  const out = {};
  for (const layer of HEIGHT_LAYERS) if (st.grids[layer].some((v) => v != null)) out[layer] = this.encode(layer, st);
  return out;
};

export const isDoor = (type) => (type.startsWith('int_door_') && type !== 'int_door_jamb' && type !== 'int_door_exit') || type === 'int_secret_crack';
/** Things snap to a quarter cell; cell centres (x.5) are on that grid. */
export const snap = (v) => Math.round(v * 4) / 4;

/**
 * Format a level the way the hand-written files are laid out: one grid row
 * per line, one thing per line, one trigger action per line.
 */
export function formatLevel(level) {
  return `${['{', ...formatBody(level, '  '), '}'].join('\n')}\n`;
}

// Compact, spaced JSON on one line. Built structurally, so string contents are never touched.
const j = (v) => {
  if (Array.isArray(v)) return `[${v.map(j).join(', ')}]`;
  if (v && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${j(x)}`).join(', ')} }`;
  return JSON.stringify(v);
};

/** The lines of one level body (the file, or a storey inside it), indented by `ind`. */
function formatBody(level, ind) {
  const lines = [];
  const keys = Object.keys(level);
  keys.forEach((k, ki) => {
    const v = level[k];
    const comma = ki < keys.length - 1 ? ',' : '';
    if (PAINT_LAYERS.includes(k) && v?.rows) {
      lines.push(`${ind}"${k}": {`);
      lines.push(`${ind}  "legend": ${j(v.legend)},`);
      lines.push(`${ind}  "rows": [`);
      v.rows.forEach((r, i) => lines.push(`${ind}    ${JSON.stringify(r)}${i < v.rows.length - 1 ? ',' : ''}`));
      lines.push(`${ind}  ]`);
      lines.push(`${ind}}${comma}`);
    } else if ((k === 'things' || k === 'lights') && Array.isArray(v)) {
      lines.push(`${ind}"${k}": [`);
      v.forEach((t, i) => lines.push(`${ind}  ${j(t)}${i < v.length - 1 ? ',' : ''}`));
      lines.push(`${ind}]${comma}`);
    } else if (k === 'triggers' && Array.isArray(v)) {
      lines.push(`${ind}"triggers": [`);
      v.forEach((t, i) => {
        const { actions = [], ...head } = t;
        lines.push(`${ind}  ${j(head).replace(/ \}$/, '')}, "actions": [`);
        actions.forEach((a, ai) => lines.push(`${ind}    ${j(a)}${ai < actions.length - 1 ? ',' : ''}`));
        lines.push(`${ind}  ]}${i < v.length - 1 ? ',' : ''}`);
      });
      lines.push(`${ind}]${comma}`);
    } else if (k === 'storeys' && Array.isArray(v)) {
      lines.push(`${ind}"storeys": [`);
      v.forEach((st, i) => {
        lines.push(`${ind}  {`);
        lines.push(...formatBody(st, `${ind}    `));
        lines.push(`${ind}  }${i < v.length - 1 ? ',' : ''}`);
      });
      lines.push(`${ind}]${comma}`);
    } else {
      lines.push(`${ind}"${k}": ${j(v)}${comma}`);
    }
  });
  return lines;
}
