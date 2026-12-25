// Wallrot level editor. Runs from editor/index.html with the same assets and
// level format as the game. See docs/LEVEL_SYSTEMS.md#the-editor.

import { AssetStore, browserImageLoader } from '../engine/assets.js';
import { FAVICON_IDS, setFavicon } from '../ui/favicon.js';
import { MARKERS } from '../engine/level.js';
import { SOUND_ALIASES, SOUNDS } from '../audio/synth.js';
import { customLevels, store } from '../engine/storage.js';
import { validateLevel } from '../engine/validate.js';
import { ACTIONS } from '../game/triggers.js';
import { PROPS } from '../game/defs.js';
import { EditorLevel, formatLevel, GRID_LAYERS, HEIGHT_LAYERS, isDoor, PAINT_LAYERS } from './model.js';

const ROOT = '../';
const $ = (s) => document.querySelector(s);
const fetchJson = async (p) => { const r = await fetch(ROOT + p); if (!r.ok) throw new Error(`${p}: ${r.status}`); return r.json(); };

const LAYERS = [
  { id: 'walls', label: 'Walls' }, { id: 'floors', label: 'Floors' }, { id: 'ceilings', label: 'Ceilings' },
  { id: 'things', label: 'Things' }, { id: 'triggers', label: 'Triggers' }, { id: 'lights', label: 'Lights' },
  { id: 'heights', label: 'Heights' }, { id: 'ceilHeights', label: 'Ceil. heights' },
];
// Height values offered on the Heights layers, in wall heights (empty cells: floor 0, ceiling 1).
const FLOOR_HEIGHTS = [-1, -0.75, -0.5, -0.25, 0, 0.125, 0.25, 0.375, 0.5, 0.75, 1, 1.25, 1.5];
const CEIL_HEIGHTS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
const heightDefault = (layer) => (layer === 'heights' ? 0 : 1);
const TOOLS = [{ id: 'brush', label: 'Brush', key: 'b' }, { id: 'rect', label: 'Rect', key: 'r' }, { id: 'fill', label: 'Fill', key: 'f' }, { id: 'pick', label: 'Pick', key: 'i' }];
const WALL_INTERACTIVE = ['int_switch_lever', 'int_switch_button', 'int_switch_breaker', 'int_keypad', 'int_alarm', 'int_terminal', 'int_door_exit'];
const SKY = '(open sky)';
const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

// ---------------------------------------------------------------- state
const S = {
  assets: null, manifest: null, ids: null, levels: [],
  level: null, fileName: null, fileHandle: null, dirty: false,
  layer: 'walls', tool: 'brush',
  pick: { walls: 'tex_z1_brick_a', floors: 'flr_conc', ceilings: 'cel_conc', things: 'enm_shambler', heights: 0.25, ceilHeights: 2 },
  sel: null, // { kind: 'thing' | 'trigger' | 'light', ref }
  zoom: 20, panX: 40, panY: 40, hover: null, drag: null, space: false,
  problems: [], redraw: true,
};

// ---------------------------------------------------------------- thumbnails
const thumbs = new Map();
function texFor(id) {
  const a = S.assets;
  if (id.startsWith('ed_')) return a.frame('ed_icons', id.slice(3), 0);
  if (/^(enm|bos)_/.test(id)) return a.frame(id, a.states(id).includes('idle') ? 'idle' : a.states(id)[0], 0);
  return a.frame(id);
}
function thumb(id) {
  if (thumbs.has(id)) return thumbs.get(id);
  if (id === 'ed_stairs') { thumbs.set(id, stairsIcon()); return thumbs.get(id); }
  const t = texFor(id);
  const c = document.createElement('canvas');
  c.width = t.w;
  c.height = t.h;
  const img = new ImageData(new Uint8ClampedArray(t.data.buffer.slice(0)), t.w, t.h);
  c.getContext('2d').putImageData(img, 0, 0);
  thumbs.set(id, c);
  return c;
}

/** The stairwell marker has no frame in ed_icons: draw steps going up to the right. */
function stairsIcon() {
  const c = document.createElement('canvas');
  c.width = c.height = 16;
  const g = c.getContext('2d');
  g.fillStyle = '#16151A'; g.fillRect(0, 0, 16, 16);
  g.fillStyle = '#5F86A6';
  for (let i = 0; i < 4; i++) g.fillRect(1 + i * 3.5, 13 - i * 3.5, 15 - i * 3.5, 2.5);
  g.strokeStyle = '#FFD25A'; g.lineWidth = 1; g.strokeRect(0.5, 0.5, 15, 15);
  return c;
}

// ---------------------------------------------------------------- storeys
function renderStoreys() {
  const box = $('#storeys');
  box.replaceChildren();
  const lvl = S.level;
  lvl.storeys.forEach((st, i) => {
    const b = el('button', { class: i === lvl.cur ? 'on' : '', title: i ? `Storey "${st.id}"` : 'The main storey (the file\'s own grids)' }, st.name || (i ? st.id : 'Main'));
    b.onclick = () => setStorey(i);
    box.append(b);
  });
  const add = el('button', { title: 'Add a storey: an upstairs, a basement or a roof, the same size as this one' }, '+ Storey');
  add.onclick = () => edit(() => { lvl.addStorey(`Storey ${lvl.storeys.length}`); S.sel = null; });
  box.append(add);
}

function setStorey(i) {
  S.level.setStorey(i);
  S.sel = null;
  S.redraw = true;
  renderStoreys();
  renderInspector();
  updateStatus();
}

// ---------------------------------------------------------------- palette
function paletteGroups() {
  const all = S.manifest.assets.map((a) => a.id);
  const zone = $('#zone-filter').value;
  const q = $('#search').value.trim().toLowerCase();
  const keep = (id) => (!q || id.includes(q)) && (!zone || id.includes(`_${zone.toLowerCase()}_`) || !/_z\d_/.test(id));
  if (S.layer === 'walls') return [['Walls', all.filter((id) => id.startsWith('tex_') && keep(id))], ['Switches and exits', WALL_INTERACTIVE.filter(keep)]];
  if (S.layer === 'floors') return [['Floors', all.filter((id) => id.startsWith('flr_') && keep(id))]];
  if (S.layer === 'ceilings') return [['Ceilings', [SKY, ...all.filter((id) => id.startsWith('cel_') && keep(id))]]];
  if (S.layer === 'things') {
    return [
      ['Markers', MARKERS.filter(keep)],
      ['Doors', all.filter((id) => isDoor(id) && keep(id))],
      ['Enemies', all.filter((id) => id.startsWith('enm_') && id !== 'enm_gib' && !id.endsWith('_angles') && keep(id))],
      ['Bosses', all.filter((id) => id.startsWith('bos_') && keep(id))],
      ['Weapons', all.filter((id) => id.startsWith('wpk_') && keep(id))],
      ['Pickups', all.filter((id) => id.startsWith('pkp_') && keep(id))],
      ['Props', all.filter((id) => id.startsWith('prp_') && !id.endsWith('_views') && keep(id))],
      ['Decals', all.filter((id) => id.startsWith('dcl_') && keep(id))],
    ];
  }
  return [];
}

function renderPalette() {
  const box = $('#palette');
  box.replaceChildren();
  if (S.layer === 'triggers') {
    box.append(el('p', { class: 'hint' }, 'Drag on open floor to make an area trigger. Click a wall (a switch or the exit) to make a use trigger. Edit its actions on the right.'));
    return;
  }
  if (HEIGHT_LAYERS.includes(S.layer)) {
    const floor = S.layer === 'heights';
    box.append(el('p', { class: 'hint' }, floor
      ? 'Floor height of each cell, in wall heights. Up to a quarter is a step anyone climbs; higher is a ledge to climb by steps. Below 0 is a pit. Paint the ceilings over raised floors higher too.'
      : 'Ceiling height of each cell. Leave at least 0.75 over the floor to stand. A ceiling that drops shows a lintel; raise it over raised floors.'));
    box.append(el('div', { class: 'group' }, floor ? 'Floor heights' : 'Ceiling heights'));
    for (const v of floor ? FLOOR_HEIGHTS : CEIL_HEIGHTS) {
      const tile = el('div', { class: `tile${S.pick[S.layer] === v ? ' on' : ''}`, title: String(v) });
      const c = document.createElement('canvas');
      c.width = c.height = 16;
      const g = c.getContext('2d');
      g.fillStyle = heightColour(S.layer, v, 1); g.fillRect(0, 0, 16, 16);
      tile.append(c, el('span', {}, `${v > 0 && floor ? '+' : ''}${v}`));
      tile.onclick = () => { S.pick[S.layer] = v; if (S.tool === 'pick') setTool('brush'); renderPalette(); };
      box.append(tile);
    }
    return;
  }
  if (S.layer === 'lights') {
    box.append(el('p', { class: 'hint' }, 'Drag to make a light area. Areas override the level\'s ambient light (0 = black, 255 = full). Scripts can change them with the "light" action.'));
    return;
  }
  for (const [name, ids] of paletteGroups()) {
    if (!ids.length) continue;
    box.append(el('div', { class: 'group' }, name));
    for (const id of ids) {
      const tile = el('div', { class: `tile${S.pick[S.layer] === (id === SKY ? null : id) ? ' on' : ''}`, title: id });
      if (id === SKY) {
        const c = document.createElement('canvas');
        c.width = 8; c.height = 8;
        const g = c.getContext('2d'); g.fillStyle = '#10182A'; g.fillRect(0, 0, 8, 8); g.fillStyle = '#FF9A2E'; g.fillRect(2, 5, 1, 1);
        tile.append(c);
      } else {
        const src = thumb(id);
        const c = document.createElement('canvas');
        c.width = src.width; c.height = src.height;
        c.getContext('2d').drawImage(src, 0, 0);
        tile.append(c);
      }
      tile.append(el('span', {}, id.replace(/^(tex|flr|cel|enm|bos|pkp|wpk|prp|int|ed)_/, '')));
      tile.onclick = () => { S.pick[S.layer] = id === SKY ? null : id; if (S.tool === 'pick') setTool('brush'); renderPalette(); };
      box.append(tile);
    }
  }
}

/** Overlay colour for a height: warm for raised floors, blue for pits; purple for ceilings, deeper when higher. */
function heightColour(layer, v, a = 0.55) {
  if (layer === 'heights') {
    if (v === 0) return `rgba(207,203,208,${a * 0.15})`;
    const k = Math.min(1, Math.abs(v) / 1.5);
    return v > 0 ? `rgba(255,${Math.round(210 - 110 * k)},${Math.round(90 - 60 * k)},${a * (0.35 + 0.65 * k)})` : `rgba(95,134,166,${a * (0.4 + 0.6 * k)})`;
  }
  const k = Math.min(1, Math.abs(v - 1) / 2);
  return v < 1 ? `rgba(192,48,40,${a})` : `rgba(160,120,220,${a * (v === 1 ? 0.15 : 0.35 + 0.65 * k)})`;
}

// ---------------------------------------------------------------- dom helpers
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e[k] = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k);
  return e;
}
const field = (label, ...inputs) => el('div', { class: 'field' }, el('label', {}, label), inputs.length > 1 ? el('div', {}, ...inputs) : inputs[0]);
function input(value, onChange, opts = {}) {
  const i = el('input', { type: opts.type || 'text', step: opts.step, min: opts.min, max: opts.max, list: opts.list, placeholder: opts.placeholder });
  i.value = value ?? '';
  i.onchange = () => edit(() => onChange(opts.type === 'number' ? Number(i.value) : i.value));
  return i;
}
function select(options, value, onChange) {
  const s = el('select', {}, options.map(([v, l]) => el('option', { value: v }, l ?? v)));
  s.value = value ?? '';
  s.onchange = () => edit(() => onChange(s.value));
  return s;
}
function check(checked, onChange, label) {
  const c = el('input', { type: 'checkbox' });
  c.checked = Boolean(checked);
  c.onchange = () => edit(() => onChange(c.checked));
  return el('label', { class: 'row' }, c, label);
}
function datalist(id, values) {
  let d = document.getElementById(id);
  if (!d) { d = el('datalist', { id }); document.body.append(d); }
  d.replaceChildren(...values.map((v) => el('option', { value: v })));
  return id;
}

// ---------------------------------------------------------------- editing
/** Run a change as one undoable edit. */
function edit(fn) {
  S.level.checkpoint();
  fn();
  changed();
}

function changed() {
  S.dirty = true;
  S.redraw = true;
  updateTitle();
  clearTimeout(changed.t);
  changed.t = setTimeout(() => {
    const json = S.level.toJSON();
    S.problems = validateLevel(json, S.ids);
    renderProblems();
    store.set('wallrot.editor.autosave', JSON.stringify({ fileName: S.fileName, json }));
  }, 250);
  renderInspector();
  renderStoreys();
}

function updateTitle() {
  $('#file-name').textContent = `${S.fileName || 'unsaved'}${S.dirty ? ' *' : ''}`;
  document.title = `${S.dirty ? '* ' : ''}${S.level.meta.name || 'Level'} — Wallrot editor`;
}

function setLayer(id) {
  S.layer = id;
  S.sel = null;
  if (!PAINT_LAYERS.includes(id)) S.tool = 'brush';
  document.querySelectorAll('#layers button').forEach((b) => b.classList.toggle('on', b.dataset.id === id));
  renderTools();
  renderPalette();
  renderInspector();
  S.redraw = true;
}

function setTool(id) {
  S.tool = id;
  renderTools();
}

function renderTools() {
  const box = $('#tools');
  box.replaceChildren();
  if (!PAINT_LAYERS.includes(S.layer)) { box.append(el('span', { class: 'hint' }, 'Click to place or select, drag to move.')); return; }
  for (const t of TOOLS) {
    const b = el('button', { class: S.tool === t.id ? 'on' : '', title: `${t.label} (${t.key.toUpperCase()})` }, t.label);
    b.onclick = () => setTool(t.id);
    box.append(b);
  }
}

// ---------------------------------------------------------------- inspector
function renderInspector() {
  const box = $('#inspector');
  box.replaceChildren();
  const lvl = S.level;
  const sel = S.sel;
  if (sel?.kind === 'thing' && lvl.things.includes(sel.ref)) return inspectThing(box, sel.ref);
  if (sel?.kind === 'trigger' && lvl.triggers.includes(sel.ref)) return inspectTrigger(box, sel.ref);
  if (sel?.kind === 'light' && lvl.lights.includes(sel.ref)) return inspectLight(box, sel.ref);
  S.sel = null;

  if (lvl.cur > 0) {
    // A storey other than the main one: its name (shown when the player arrives), id and lighting.
    const st = lvl.st;
    box.append(el('h2', {}, 'Storey'));
    box.append(field('name', input(st.name || '', (v) => { st.name = v || null; }, { placeholder: 'shown on arrival, e.g. Second floor' })));
    box.append(field('id', input(st.id, (v) => { if (v && !lvl.storeys.some((o) => o !== st && o.id === v)) st.id = v; })));
    box.append(field('ambient', input(st.extra.ambient ?? lvl.meta.ambient ?? 200, (v) => { st.extra.ambient = Math.max(0, Math.min(255, v)); }, { type: 'number', min: 0, max: 255 })));
    box.append(field('height', input(st.extra.z ?? '', (v) => { if (String(v).trim() === '' || Number.isNaN(Number(v))) delete st.extra.z; else st.extra.z = Number(v); }, { placeholder: 'blank, or 1 upstairs, -1 a basement' })));
    box.append(el('p', { class: 'hint' }, 'Same size as the main storey. Join storeys with stairwell markers (ed_stairs): stepping onto one takes the player to the one it leads to. Triggers here act on this storey. Give it a height (wall heights over the main storey) to see between storeys: where the storey below has no ceiling and the one above no floor, you look through, and stairs built with Heights carry you up.'));
    const del = el('button', {}, 'Delete storey');
    del.onclick = () => { if (confirm(`Delete the storey "${st.name || st.id}" and everything on it?`)) edit(() => lvl.removeStorey(lvl.cur)); };
    box.append(el('div', { class: 'row' }, del));
    return;
  }
  const m = lvl.meta;
  box.append(el('h2', {}, 'Level'));
  box.append(field('id', input(m.id, (v) => { m.id = v; })));
  box.append(field('name', input(m.name, (v) => { m.name = v; })));
  box.append(field('zone', select(['Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7'].map((z) => [z]), m.zone, (v) => { m.zone = v; })));
  const skies = S.manifest.assets.filter((a) => a.id.startsWith('sky_')).map((a) => [a.id]);
  box.append(field('sky', select(skies, m.sky, (v) => { m.sky = v; })));
  box.append(field('ambient', input(m.ambient ?? 200, (v) => { m.ambient = Math.max(0, Math.min(255, v)); }, { type: 'number', min: 0, max: 255 })));
  const w = el('input', { type: 'number', min: 8, max: 128 }); w.value = lvl.w;
  const h = el('input', { type: 'number', min: 8, max: 128 }); h.value = lvl.h;
  const rs = el('button', {}, 'Resize');
  rs.onclick = () => edit(() => lvl.resize(Number(w.value), Number(h.value)));
  box.append(field('size', el('div', { class: 'row' }, w, '×', h, rs)));
  const kit = el('textarea', { placeholder: '{ "weapons": ["wpn_axe", "wpn_pistol"], "ammo": { "9mm": 24 } }' });
  kit.value = m.startKit ? JSON.stringify(m.startKit) : '';
  kit.onchange = () => {
    try {
      const v = kit.value.trim() ? JSON.parse(kit.value) : undefined;
      edit(() => { if (v) m.startKit = v; else delete m.startKit; });
    } catch { kit.style.borderColor = 'var(--bad)'; }
  };
  box.append(el('h2', {}, 'Start kit (direct starts)'), kit);
  const counts = lvl.things.reduce((c, t) => { const k = t.type.split('_')[0]; c[k] = (c[k] || 0) + 1; return c; }, {});
  box.append(el('p', { class: 'hint' }, `${lvl.w}×${lvl.h} · ${counts.enm || 0} enemies · ${(counts.pkp || 0) + (counts.wpk || 0)} pickups · ${counts.prp || 0} props · ${lvl.triggers.length} triggers`));
}

function inspectThing(box, t) {
  box.append(el('h2', {}, isDoor(t.type) ? 'Door' : t.type.startsWith('ed_') ? 'Marker' : 'Thing'));
  const types = S.manifest.assets.map((a) => a.id).filter((id) => /^(enm|bos|pkp|wpk|prp|dcl)_/.test(id) || isDoor(id)).concat(MARKERS);
  box.append(field('type', input(t.type, (v) => { t.type = v; }, { list: datalist('dl-things', types) })));
  box.append(field('id', input(t.id, (v) => { if (v) t.id = v; else delete t.id; }, { placeholder: 'only needed if a trigger refers to it' })));
  box.append(field('x, y', el('div', { class: 'row' },
    input(t.x, (v) => { t.x = v; }, { type: 'number', step: isDoor(t.type) ? 1 : 0.25 }),
    input(t.y, (v) => { t.y = v; }, { type: 'number', step: isDoor(t.type) ? 1 : 0.25 }))));
  if (t.type.startsWith('dcl_')) {
    // Decals turn to any angle; a wall decal sticks to the wall its facing points at.
    const wallDecal = S.manifest.assets.find((a) => a.id === t.type)?.tags?.surface === 'wall';
    box.append(field(wallDecal ? 'faces wall at' : 'turned', input(t.angle || 0, (v) => { t.angle = ((v % 360) + 360) % 360; }, { type: 'number', step: 15 })));
    box.append(field('size', input(t.size ?? '', (v) => { if (v > 0) t.size = v; else delete t.size; }, { type: 'number', step: 0.1, min: 0, placeholder: wallDecal ? 'wall heights' : 'cells' })));
    if (wallDecal) {
      box.append(field('height', input(t.z ?? 0.5, (v) => { t.z = Math.max(0, Math.min(1, v)); }, { type: 'number', step: 0.05, min: 0, max: 1 })));
      box.append(el('p', { class: 'hint' }, 'Sticks to the first wall within 1.5 cells in the direction it faces (Q/E turns it). Height 0 is the floor, 1 the ceiling.'));
    }
  } else if ('angle' in t || /^(enm|bos)_/.test(t.type) || t.type === 'ed_player_start') {
    box.append(field('facing', select(ANGLES.map((a) => [String(a), `${a}° ${['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'][a / 45]}`]), String(t.angle || 0), (v) => { t.angle = Number(v); })));
  }
  const flag = (name, label) => check((t.flags || []).includes(name), (on) => {
    t.flags = (t.flags || []).filter((f) => f !== name);
    if (on) t.flags.push(name);
    if (!t.flags.length) delete t.flags;
  }, label);
  if (/^(pkp|wpk)_/.test(t.type)) box.append(field('flags', flag('easy', 'only on Easy'), flag('hard', 'only on Hard')));
  if (/^(enm|bos)_/.test(t.type)) {
    box.append(field('flags', flag('ambush', 'ambush (wakes on sight only)'), flag('hard', 'only on Hard')));
    const trig = [['', '(none)'], ...S.level.triggers.map((x) => x.id).filter(Boolean).map((x) => [x])];
    box.append(field('on death', select(trig, t.onDeath || '', (v) => { if (v) t.onDeath = v; else delete t.onDeath; })));
    box.append(field('at half health', select(trig, t.onHalf || '', (v) => { if (v) t.onHalf = v; else delete t.onHalf; })));
  }
  if (PROPS[t.type]?.breaks) {
    // What a breakable prop leaves: a pickup of your choice, nothing, or the usual chance of ammo.
    const pickups = S.manifest.assets.map((a) => a.id).filter((id) => /^(pkp|wpk)_/.test(id));
    const v = !('drops' in t) ? '@random' : t.drops === null ? '@none' : t.drops;
    box.append(field('holds', select([['@random', '(a chance of ammo)'], ['@none', '(nothing)'], ...pickups.map((id) => [id])], v, (nv) => {
      if (nv === '@random') delete t.drops; else t.drops = nv === '@none' ? null : nv;
    })));
  }
  if (t.type === 'ed_stairs') {
    // Pairing: choosing the stairwell this one leads to points that one back here too.
    const others = S.level.allStairs().filter((o) => o.t !== t && o.storey !== S.level.cur);
    const opts = [['', '(nowhere yet)'], ...others.map((o) => [o.t.id, `${o.t.id} (${S.level.storeys[o.storey].name || S.level.storeys[o.storey].id})`])];
    box.append(field('leads to', select(opts, t.to || '', (v) => {
      const old = others.find((o) => o.t.id === t.to);
      if (old && old.t.to === t.id) old.t.to = '';
      t.to = v;
      const now = others.find((o) => o.t.id === v);
      if (now) now.t.to = t.id;
    })));
    // Kind: stairs, a lift or a ladder, set on both ends at once.
    box.append(field('kind', select([['stairs'], ['elevator', 'elevator (a ride in the dark)'], ['ladder', 'ladder (a short climb)']], t.kind || 'stairs', (v) => {
      const pair = others.find((o) => o.t.id === t.to);
      for (const m of [t, pair?.t].filter(Boolean)) { if (v === 'stairs') delete m.kind; else m.kind = v; }
      if (v !== 'ladder') { delete t.dir; if (pair) delete pair.t.dir; }
      else if (pair && !t.dir && !pair.t.dir) { t.dir = 'up'; pair.t.dir = 'down'; }
    })));
    if (t.kind === 'ladder') box.append(field('climb', select([['up'], ['down']], t.dir || 'up', (v) => { t.dir = v; })));
    box.append(el('p', { class: 'hint' }, 'Stepping onto this cell takes the player to that stairwell, facing its arrow. Put one on each storey; they pair up as you place them.'));
  }
  if (isDoor(t.type)) {
    box.append(field('flags', el('div', {}, flag('locked', 'locked until a script unlocks it'), flag('secret', 'secret (counts toward secrets)'))));
    const walls = S.manifest.assets.map((a) => a.id).filter((id) => id.startsWith('tex_'));
    box.append(field('looks like', input(t.texture, (v) => { if (v) t.texture = v; else delete t.texture; }, { list: datalist('dl-walls', walls), placeholder: 'its own art' })));
  }
  const del = el('button', {}, 'Delete');
  del.onclick = () => edit(() => { S.level.removeThing(t); S.sel = null; });
  box.append(el('div', { class: 'row' }, del));
}

const ACTION_FIELDS = {
  open: ['door'], close: ['door'], lock: ['door'], unlock: ['door'], wake: ['enemy'], shield: ['enemy', 'on'],
  spawn: ['what', 'at', 'count'], collapse: ['cell'], light: ['area', 'level'], floor: ['area', 'flat'], sound: ['sound'],
  message: ['text', 'seconds'], alarm: ['on'], wait: ['seconds'], trigger: ['trigger'], end: ['next'],
};
const ACTION_DEFAULTS = {
  open: { target: '' }, close: { target: '' }, lock: { target: '' }, unlock: { target: '' }, wake: { target: '' }, shield: { target: '', on: false },
  spawn: { what: 'enm_shambler', at: '', count: 1 }, collapse: { target: [1, 1] }, light: { area: [0, 0, 1, 1], level: 60 }, floor: { area: [0, 0, 1, 1], id: 'flr_water' },
  sound: { id: '' }, message: { text: 'Something stirs.' }, alarm: { on: true }, wait: { seconds: 1 }, trigger: { target: '' }, end: {},
};

function inspectTrigger(box, t) {
  const lvl = S.level;
  box.append(el('h2', {}, t.use ? 'Use trigger (switch)' : 'Area trigger'));
  box.append(field('id', input(t.id, (v) => { t.id = v; })));
  if (t.rect) {
    const r = t.rect;
    box.append(field('area', el('div', { class: 'row' }, ...[0, 1, 2, 3].map((i) => input(r[i], (v) => { r[i] = v; }, { type: 'number' })))));
  } else {
    box.append(field('wall cell', el('div', { class: 'row' }, ...[0, 1].map((i) => input(t.use[i], (v) => { t.use[i] = v; }, { type: 'number' })))));
  }
  box.append(field('once', check(t.once !== false, (on) => { if (on) delete t.once; else t.once = false; }, 'fire only once')));
  box.append(field('needs key', select([['', 'none'], ['red'], ['blue'], ['yellow']], t.requires?.key || '', (v) => {
    t.requires = { ...(t.requires || {}) };
    if (v) t.requires.key = v; else delete t.requires.key;
    if (!Object.keys(t.requires).length) delete t.requires;
  })));
  box.append(field('needs fired', input((t.requires?.fired || []).join(', '), (v) => {
    const ids = String(v).split(/[\s,]+/).filter(Boolean);
    t.requires = { ...(t.requires || {}) };
    if (ids.length) t.requires.fired = ids; else { delete t.requires.fired; delete t.requires.progress; }
    if (!Object.keys(t.requires).length) delete t.requires;
  }, { placeholder: 'trigger ids that must fire first, any order' })));
  if (t.requires?.fired) box.append(field('progress', input(t.requires.progress || '', (v) => {
    if (v) t.requires.progress = v; else delete t.requires.progress;
  }, { placeholder: 'e.g. Breakers on: {n} of {total}' })));
  box.append(field('needs kills', input(t.requires?.kills || '', (v) => {
    t.requires = { ...(t.requires || {}) };
    if (v > 0) t.requires.kills = v; else delete t.requires.kills;
    if (!Object.keys(t.requires).length) delete t.requires;
  }, { type: 'number', min: 0 })));

  box.append(el('h2', {}, 'Actions, in order'));
  const doors = [...lvl.things.filter((x) => isDoor(x.type) && x.id).map((x) => x.id)];
  const markers = lvl.things.filter((x) => x.id && !isDoor(x.type)).map((x) => x.id);
  const enemies = S.manifest.assets.map((a) => a.id).filter((id) => /^(enm|bos)_/.test(id) && id !== 'enm_gib');
  const triggers = lvl.triggers.map((x) => x.id).filter((id) => id && id !== t.id);
  t.actions = t.actions || [];
  t.actions.forEach((a, i) => {
    const card = el('div', { class: 'action' });
    const kind = select(ACTIONS.map((x) => [x]), a.do, (v) => { t.actions[i] = { do: v, ...ACTION_DEFAULTS[v] }; });
    const up = el('button', { title: 'Move up' }, '↑');
    up.onclick = () => edit(() => { if (i > 0) [t.actions[i - 1], t.actions[i]] = [t.actions[i], t.actions[i - 1]]; });
    const down = el('button', { title: 'Move down' }, '↓');
    down.onclick = () => edit(() => { if (i < t.actions.length - 1) [t.actions[i + 1], t.actions[i]] = [t.actions[i], t.actions[i + 1]]; });
    const del = el('button', { title: 'Remove' }, '✕');
    del.onclick = () => edit(() => t.actions.splice(i, 1));
    card.append(el('div', { class: 'row' }, kind, up, down, del));
    const row = el('div', { class: 'row' });
    for (const f of ACTION_FIELDS[a.do] || []) {
      if (f === 'door') row.append(select([['', '(door)'], ...doors.map((d) => [d])], a.target, (v) => { a.target = v; }));
      if (f === 'enemy') row.append(select([['', '(enemy with an id)'], ...lvl.things.filter((x) => x.id && /^(enm|bos)_/.test(x.type)).map((x) => [x.id, `${x.id} (${x.type})`])], a.target, (v) => { a.target = v; }));
      if (f === 'what') row.append(select(enemies.map((e) => [e]), a.what, (v) => { a.what = v; }));
      if (f === 'at') row.append('at', select([['', '(marker)'], ...markers.map((m) => [m])], a.at, (v) => { a.at = v; }));
      if (f === 'count') row.append('×', input(a.count ?? 1, (v) => { a.count = v; }, { type: 'number', min: 1 }));
      if (f === 'cell') { a.target = a.target || [1, 1]; row.append('cell', ...[0, 1].map((k) => input(a.target[k], (v) => { a.target[k] = v; }, { type: 'number' }))); }
      if (f === 'area') { a.area = a.area || [0, 0, 1, 1]; row.append('area', ...[0, 1, 2, 3].map((k) => input(a.area[k], (v) => { a.area[k] = v; }, { type: 'number' }))); }
      if (f === 'flat') row.append('to', select(S.manifest.assets.filter((x) => x.id.startsWith('flr_')).map((x) => [x.id]), a.id, (v) => { a.id = v; }));
      if (f === 'level') row.append('level', input(a.level ?? 60, (v) => { a.level = v; }, { type: 'number', min: 0, max: 255 }));
      if (f === 'sound') {
        row.append(input(a.id, (v) => { a.id = v; }, { placeholder: 'sound id', list: datalist('dl-sounds', [...Object.keys(SOUND_ALIASES), ...Object.keys(SOUNDS)]) }));
        row.append('at', select([['', '(everywhere)'], ...markers.map((m) => [m])], a.at || '', (v) => { if (v) a.at = v; else delete a.at; }));
      }
      if (f === 'text') { const ti = input(a.text, (v) => { a.text = v; }); ti.style.flex = '1'; row.append(ti); }
      if (f === 'seconds') row.append(input(a.seconds ?? '', (v) => { if (v) a.seconds = v; else delete a.seconds; }, { type: 'number', step: 0.1, placeholder: 'sec' }), 's');
      if (f === 'on') row.append(check(a.on !== false, (on) => { a.on = on; }, 'on'));
      if (f === 'trigger') row.append(select([['', '(trigger)'], ...triggers.map((x) => [x])], a.target, (v) => { a.target = v; }));
      if (f === 'next') row.append(input(a.next, (v) => { if (v) a.next = v; else delete a.next; }, { placeholder: 'next level id (optional)', list: datalist('dl-levels', S.levels.map((l) => l.id)) }));
    }
    card.append(row);
    box.append(card);
  });
  const add = el('button', {}, '+ Add action');
  add.onclick = () => edit(() => t.actions.push({ do: 'message', text: 'Something stirs.' }));
  const del = el('button', {}, 'Delete trigger');
  del.onclick = () => edit(() => { S.level.removeTrigger(t); S.sel = null; });
  box.append(el('div', { class: 'row' }, add, del));
}

function inspectLight(box, l) {
  box.append(el('h2', {}, 'Light area'));
  box.append(field('area', el('div', { class: 'row' }, ...[0, 1, 2, 3].map((i) => input(l.area[i], (v) => { l.area[i] = v; }, { type: 'number' })))));
  box.append(field('level', input(l.level, (v) => { l.level = Math.max(0, Math.min(255, v)); }, { type: 'number', min: 0, max: 255 })));
  const del = el('button', {}, 'Delete');
  del.onclick = () => edit(() => { S.level.removeLight(l); S.sel = null; });
  box.append(el('div', { class: 'row' }, del));
}

function renderProblems() {
  const ul = $('#problems');
  ul.replaceChildren();
  const errs = S.problems.filter((p) => p.severity === 'error').length;
  if (!S.problems.length) { ul.append(el('li', { class: 'ok' }, '✓ No problems. Ready to play.')); return; }
  ul.append(el('li', { class: errs ? 'error' : 'warning' }, `${errs} error${errs === 1 ? '' : 's'}, ${S.problems.length - errs} warning${S.problems.length - errs === 1 ? '' : 's'}`));
  for (const p of S.problems.slice(0, 60)) {
    const li = el('li', { class: p.severity }, `${p.severity === 'error' ? '✕' : '!'} ${p.message}${p.at ? ` (${p.at.map((v) => Math.floor(v)).join(', ')})` : ''}`);
    if (p.at || p.storey) li.onclick = () => {
      const i = Math.max(0, S.level.storeys.findIndex((s) => s.id === p.storey));
      if (i !== S.level.cur) setStorey(p.storey ? i : 0);
      if (p.at) centerOn(p.at[0] + 0.5, p.at[1] + 0.5);
    };
    ul.append(li);
  }
}

// ---------------------------------------------------------------- view
const canvas = $('#grid');
const ctx = canvas.getContext('2d');

function centerOn(x, y) {
  S.panX = canvas.width / 2 - x * S.zoom;
  S.panY = canvas.height / 2 - y * S.zoom;
  S.redraw = true;
}

function resizeCanvas() {
  const r = canvas.getBoundingClientRect();
  canvas.width = Math.max(1, Math.floor(r.width));
  canvas.height = Math.max(1, Math.floor(r.height));
  S.redraw = true;
}

function draw() {
  if (S.redraw) { S.redraw = false; paint(); }
  requestAnimationFrame(draw);
}

function paint() {
  const lvl = S.level, z = S.zoom;
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = '#0B0A0C';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const x0 = Math.max(0, Math.floor(-S.panX / z)), y0 = Math.max(0, Math.floor(-S.panY / z));
  const x1 = Math.min(lvl.w - 1, Math.ceil((canvas.width - S.panX) / z)), y1 = Math.min(lvl.h - 1, Math.ceil((canvas.height - S.panY) / z));
  const L = S.layer;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = S.panX + x * z, py = S.panY + y * z;
      const wall = lvl.get('walls', x, y), floor = lvl.get('floors', x, y), ceil = lvl.get('ceilings', x, y);
      if (L === 'ceilings') {
        if (ceil) ctx.drawImage(thumb(ceil), px, py, z, z);
        else { ctx.fillStyle = '#10182A'; ctx.fillRect(px, py, z, z); }
      } else if (floor) {
        ctx.globalAlpha = L === 'floors' ? 1 : 0.45;
        ctx.drawImage(thumb(floor), px, py, z, z);
        ctx.globalAlpha = 1;
      }
      if (HEIGHT_LAYERS.includes(L) && !wall) {
        const v = lvl.get(L, x, y) ?? heightDefault(L);
        ctx.fillStyle = heightColour(L, v);
        ctx.fillRect(px, py, z, z);
        if (v !== heightDefault(L) && z >= 18) label(String(v), px + 2, py + z / 2 + 4, '#F2EEE8');
      }
      if (wall) {
        ctx.globalAlpha = L === 'floors' || L === 'ceilings' || HEIGHT_LAYERS.includes(L) ? 0.25 : 1;
        ctx.drawImage(thumb(wall), px, py, z, z);
        ctx.globalAlpha = 1;
        if (L === 'floors' || L === 'ceilings' || HEIGHT_LAYERS.includes(L)) { ctx.fillStyle = 'rgba(11,10,12,.55)'; ctx.fillRect(px, py, z, z); }
        if (wall.startsWith('int_')) { ctx.strokeStyle = '#3BFF6A'; ctx.lineWidth = 1; ctx.strokeRect(px + 1.5, py + 1.5, z - 3, z - 3); }
      }
    }
  }
  if (z >= 10) {
    ctx.strokeStyle = 'rgba(207,203,208,.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = x0; x <= x1 + 1; x++) { ctx.moveTo(S.panX + x * z + 0.5, S.panY + y0 * z); ctx.lineTo(S.panX + x * z + 0.5, S.panY + (y1 + 1) * z); }
    for (let y = y0; y <= y1 + 1; y++) { ctx.moveTo(S.panX + x0 * z, S.panY + y * z + 0.5); ctx.lineTo(S.panX + (x1 + 1) * z, S.panY + y * z + 0.5); }
    ctx.stroke();
  }
  ctx.strokeStyle = '#6B6873';
  ctx.strokeRect(S.panX - 0.5, S.panY - 0.5, lvl.w * z + 1, lvl.h * z + 1);

  // Lights
  if (L === 'lights') {
    for (const l of lvl.lights) {
      const [x, y, w, h] = l.area;
      ctx.fillStyle = `rgba(255,210,90,${(l.level / 255) * 0.35})`;
      ctx.fillRect(S.panX + x * z, S.panY + y * z, w * z, h * z);
      ctx.strokeStyle = S.sel?.ref === l ? '#3BFF6A' : '#FFD25A';
      ctx.lineWidth = S.sel?.ref === l ? 2 : 1;
      ctx.strokeRect(S.panX + x * z + 0.5, S.panY + y * z + 0.5, w * z - 1, h * z - 1);
      label(String(l.level), S.panX + x * z + 3, S.panY + y * z + 11, '#FFD25A');
    }
  }

  // Things
  const dim = L !== 'things' && L !== 'triggers';
  for (const t of lvl.things) {
    const selected = S.sel?.ref === t;
    ctx.globalAlpha = dim && !selected ? 0.5 : 1;
    if (isDoor(t.type)) {
      const px = S.panX + t.x * z, py = S.panY + t.y * z;
      ctx.drawImage(thumb(t.texture || t.type), px, py, z, z);
      const ew = lvl.get('walls', t.x - 1, t.y) && lvl.get('walls', t.x + 1, t.y);
      ctx.fillStyle = (t.flags || []).includes('locked') ? '#C03028' : t.type.includes('secret') || (t.flags || []).includes('secret') ? '#C4853F' : '#FFD25A';
      if (ew) ctx.fillRect(px, py + z / 2 - 1.5, z, 3); else ctx.fillRect(px + z / 2 - 1.5, py, 3, z);
    } else {
      const tex = texFor(t.type);
      const s = (t.type.startsWith('ed_') ? 0.8 : 0.95) * z * Math.max(1, Math.min(2, Math.max(tex.w, tex.h) / 64));
      const k = s / Math.max(tex.w, tex.h);
      const w = tex.w * k, h = tex.h * k;
      const cx = S.panX + t.x * z, cy = S.panY + t.y * z;
      ctx.drawImage(thumb(t.type), cx - w / 2, cy - h / 2, w, h);
      if ('angle' in t) {
        const a = ((t.angle || 0) * Math.PI) / 180;
        ctx.strokeStyle = t.type === 'ed_player_start' ? '#3BFF6A' : '#C03028';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * z * 0.6, cy + Math.sin(a) * z * 0.6); ctx.stroke();
      }
      if ((t.flags || []).includes('ambush')) label('A', cx + z * 0.3, cy - z * 0.25, '#C4853F');
      if ((t.flags || []).includes('hard')) label('H', cx - z * 0.45, cy - z * 0.25, '#C03028');
      if ((t.flags || []).includes('easy')) label('E', cx - z * 0.45, cy - z * 0.25, '#3BFF6A');
      if (t.id && z >= 14) label(t.id, cx - z / 2, cy + z * 0.75, '#9A97A0');
    }
    if (selected) {
      ctx.strokeStyle = '#3BFF6A';
      ctx.lineWidth = 2;
      const bx = isDoor(t.type) ? S.panX + t.x * z : S.panX + t.x * z - z / 2, by = isDoor(t.type) ? S.panY + t.y * z : S.panY + t.y * z - z / 2;
      ctx.strokeRect(bx, by, z, z);
    }
    ctx.globalAlpha = 1;
  }

  // Triggers
  ctx.globalAlpha = L === 'triggers' ? 1 : 0.35;
  for (const t of lvl.triggers) {
    const selected = S.sel?.ref === t;
    ctx.lineWidth = selected ? 2 : 1;
    ctx.setLineDash(selected ? [] : [4, 3]);
    if (t.rect) {
      const [x, y, w, h] = t.rect;
      ctx.strokeStyle = selected ? '#3BFF6A' : '#5F86A6';
      ctx.fillStyle = 'rgba(95,134,166,.12)';
      ctx.fillRect(S.panX + x * z, S.panY + y * z, w * z, h * z);
      ctx.strokeRect(S.panX + x * z + 0.5, S.panY + y * z + 0.5, w * z - 1, h * z - 1);
      if (L === 'triggers') label(t.id || '?', S.panX + x * z + 3, S.panY + y * z + 11, '#5F86A6');
    } else if (t.use) {
      ctx.strokeStyle = selected ? '#3BFF6A' : '#FFD25A';
      ctx.strokeRect(S.panX + t.use[0] * z + 0.5, S.panY + t.use[1] * z + 0.5, z - 1, z - 1);
      if (L === 'triggers') label(t.id || '?', S.panX + t.use[0] * z + 2, S.panY + t.use[1] * z - 3, '#FFD25A');
    }
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  // Problems with a location
  for (const p of S.problems) {
    if (!p.at) continue;
    ctx.strokeStyle = p.severity === 'error' ? '#C03028' : '#C4853F';
    ctx.lineWidth = 2;
    ctx.strokeRect(S.panX + Math.floor(p.at[0]) * z + 1, S.panY + Math.floor(p.at[1]) * z + 1, z - 2, z - 2);
  }

  // Drag preview and hover
  if (S.drag?.rect) {
    const [ax, ay, bx, by] = S.drag.rect;
    ctx.strokeStyle = S.drag.erase ? '#C03028' : '#FFD25A';
    ctx.lineWidth = 2;
    ctx.strokeRect(S.panX + Math.min(ax, bx) * z, S.panY + Math.min(ay, by) * z, (Math.abs(bx - ax) + 1) * z, (Math.abs(by - ay) + 1) * z);
  }
  if (S.hover && lvl.inside(S.hover.cx, S.hover.cy)) {
    ctx.strokeStyle = 'rgba(255,210,90,.8)';
    ctx.lineWidth = 1;
    ctx.strokeRect(S.panX + S.hover.cx * z + 0.5, S.panY + S.hover.cy * z + 0.5, z - 1, z - 1);
  }
}

function label(text, x, y, color) {
  ctx.font = '10px ui-monospace, monospace';
  ctx.fillStyle = 'rgba(11,10,12,.75)';
  ctx.fillRect(x - 1, y - 9, ctx.measureText(text).width + 2, 11);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

function updateStatus() {
  const h = S.hover, lvl = S.level;
  if (!h || !lvl.inside(h.cx, h.cy)) { $('#status').textContent = `zoom ${S.zoom}px · ${lvl.w}×${lvl.h}`; return; }
  const light = lvl.lightAt(h.cx + 0.5, h.cy + 0.5)?.level ?? lvl.meta.ambient ?? 200;
  $('#status').textContent = `${h.cx}, ${h.cy}  (${h.x.toFixed(2)}, ${h.y.toFixed(2)})  ·  wall ${lvl.get('walls', h.cx, h.cy) || '—'}  ·  floor ${lvl.get('floors', h.cx, h.cy) || '—'}  ·  ceiling ${lvl.get('ceilings', h.cx, h.cy) || 'sky'}  ·  height ${lvl.get('heights', h.cx, h.cy) ?? 0} to ${lvl.get('ceilHeights', h.cx, h.cy) ?? 1}  ·  light ${light}  ·  zoom ${S.zoom}px`;
}

// ---------------------------------------------------------------- mouse
function worldAt(e) {
  const r = canvas.getBoundingClientRect();
  const x = (e.clientX - r.left - S.panX) / S.zoom, y = (e.clientY - r.top - S.panY) / S.zoom;
  return { x, y, cx: Math.floor(x), cy: Math.floor(y) };
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  const p = worldAt(e);
  const lvl = S.level;
  if (e.button === 1 || (e.button === 0 && S.space)) { S.drag = { pan: true, sx: e.clientX, sy: e.clientY, px: S.panX, py: S.panY }; return; }
  const erase = e.button === 2;
  const L = S.layer;

  if (PAINT_LAYERS.includes(L)) {
    if (e.altKey || (S.tool === 'pick' && !erase)) {
      S.pick[L] = lvl.get(L, p.cx, p.cy) ?? (HEIGHT_LAYERS.includes(L) ? heightDefault(L) : null);
      renderPalette();
      return;
    }
    // On a height layer the default height (floor 0, ceiling 1) is stored as empty.
    const id = erase || (HEIGHT_LAYERS.includes(L) && S.pick[L] === heightDefault(L)) ? null : S.pick[L];
    if (S.tool === 'fill') { edit(() => lvl.floodFill(L, p.cx, p.cy, id)); return; }
    lvl.checkpoint();
    if (S.tool === 'rect') { S.drag = { rect: [p.cx, p.cy, p.cx, p.cy], erase, id }; S.redraw = true; return; }
    S.drag = { brush: true, id };
    if (lvl.set(L, p.cx, p.cy, id)) changed();
    return;
  }

  if (L === 'things') {
    const hit = lvl.thingAt(p.x, p.y);
    if (erase) { if (hit) edit(() => { lvl.removeThing(hit); if (S.sel?.ref === hit) S.sel = null; }); return; }
    if (hit) { S.sel = { kind: 'thing', ref: hit }; S.drag = { move: hit, moved: false }; renderInspector(); S.redraw = true; return; }
    if (S.pick.things) edit(() => { const t = lvl.addThing(S.pick.things, p.x, p.y); S.sel = { kind: 'thing', ref: t }; });
    return;
  }

  if (L === 'triggers') {
    const hit = lvl.triggerAt(p.x, p.y);
    if (erase) { if (hit) edit(() => { lvl.removeTrigger(hit); if (S.sel?.ref === hit) S.sel = null; }); return; }
    if (lvl.get('walls', p.cx, p.cy)) {
      edit(() => { S.sel = { kind: 'trigger', ref: hit?.use ? hit : lvl.addTrigger(null, [p.cx, p.cy]) }; });
      return;
    }
    if (hit) { S.sel = { kind: 'trigger', ref: hit }; renderInspector(); S.redraw = true; return; }
    S.drag = { rect: [p.cx, p.cy, p.cx, p.cy], kind: 'trigger' };
    return;
  }

  if (L === 'lights') {
    const hit = lvl.lightAt(p.x, p.y);
    if (erase) { if (hit) edit(() => { lvl.removeLight(hit); S.sel = null; }); return; }
    if (hit && !e.shiftKey) { S.sel = { kind: 'light', ref: hit }; renderInspector(); S.redraw = true; return; }
    S.drag = { rect: [p.cx, p.cy, p.cx, p.cy], kind: 'light' };
  }
});

addEventListener('mousemove', (e) => {
  const p = worldAt(e);
  const prev = S.hover;
  S.hover = p;
  if (!prev || prev.cx !== p.cx || prev.cy !== p.cy) S.redraw = true;
  updateStatus();
  const d = S.drag;
  if (!d) return;
  if (d.pan) { S.panX = d.px + e.clientX - d.sx; S.panY = d.py + e.clientY - d.sy; S.redraw = true; return; }
  if (d.brush) { if (S.level.set(S.layer, p.cx, p.cy, d.id)) changed(); return; }
  if (d.rect) { d.rect[2] = p.cx; d.rect[3] = p.cy; S.redraw = true; return; }
  if (d.move) {
    if (!d.moved) { S.level.checkpoint(); d.moved = true; }
    S.level.moveThing(d.move, p.x, p.y);
    changed();
  }
});

addEventListener('mouseup', () => {
  const d = S.drag;
  S.drag = null;
  if (!d?.rect) return;
  const [ax, ay, bx, by] = d.rect;
  const x = Math.min(ax, bx), y = Math.min(ay, by), w = Math.abs(bx - ax) + 1, h = Math.abs(by - ay) + 1;
  const lvl = S.level;
  if (d.kind === 'trigger') edit(() => { S.sel = { kind: 'trigger', ref: lvl.addTrigger([x, y, w, h]) }; });
  else if (d.kind === 'light') edit(() => { S.sel = { kind: 'light', ref: lvl.addLight([x, y, w, h]) }; });
  else { lvl.fillRect(S.layer, ax, ay, bx, by, d.erase ? null : d.id); changed(); }
  S.redraw = true;
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  const mx = e.clientX - r.left, my = e.clientY - r.top;
  const wx = (mx - S.panX) / S.zoom, wy = (my - S.panY) / S.zoom;
  S.zoom = Math.max(6, Math.min(64, Math.round(S.zoom * (e.deltaY < 0 ? 1.2 : 1 / 1.2))));
  S.panX = mx - wx * S.zoom;
  S.panY = my - wy * S.zoom;
  S.redraw = true;
  updateStatus();
}, { passive: false });

// ---------------------------------------------------------------- keyboard
addEventListener('keydown', (e) => {
  if (e.target.matches('input, textarea, select')) return;
  const k = e.key.toLowerCase();
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'PageUp' || e.key === 'PageDown') { e.preventDefault(); setStorey(S.level.cur + (e.key === 'PageUp' ? 1 : -1)); return; }
  if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey ? S.level.redo() : S.level.undo()) { S.sel = null; changed(); } return; }
  if (mod && k === 'y') { e.preventDefault(); if (S.level.redo()) { S.sel = null; changed(); } return; }
  if (mod && k === 's') { e.preventDefault(); save(); return; }
  if (k === ' ') { S.space = true; e.preventDefault(); return; }
  if (k >= '1' && k <= '8') { setLayer(LAYERS[Number(k) - 1].id); return; }
  const tool = TOOLS.find((t) => t.key === k);
  if (tool && PAINT_LAYERS.includes(S.layer)) { setTool(tool.id); return; }
  if ((k === 'delete' || k === 'backspace') && S.sel) {
    const s = S.sel;
    edit(() => {
      if (s.kind === 'thing') S.level.removeThing(s.ref);
      if (s.kind === 'trigger') S.level.removeTrigger(s.ref);
      if (s.kind === 'light') S.level.removeLight(s.ref);
      S.sel = null;
    });
    return;
  }
  if ((k === 'q' || k === 'e') && S.sel?.kind === 'thing' && 'angle' in S.sel.ref) {
    const t = S.sel.ref;
    edit(() => { t.angle = (((t.angle || 0) + (k === 'e' ? 45 : -45)) % 360 + 360) % 360; });
    return;
  }
  if (k === 'p') { playtest(e.shiftKey ? null : S.hover); }
});
addEventListener('keyup', (e) => { if (e.key === ' ') S.space = false; });

// ---------------------------------------------------------------- files
function loadLevel(json, fileName, handle = null) {
  S.level = new EditorLevel(json);
  S.fileName = fileName;
  S.fileHandle = handle;
  S.dirty = false;
  S.sel = null;
  thumbs.clear();
  const z = Math.floor(Math.min(canvas.width / (S.level.w + 2), canvas.height / (S.level.h + 2)));
  S.zoom = Math.max(6, Math.min(32, z || 20));
  centerOn(S.level.w / 2, S.level.h / 2);
  S.problems = validateLevel(S.level.toJSON(), S.ids);
  renderProblems();
  renderInspector();
  renderPalette();
  renderStoreys();
  updateTitle();
  updateStatus();
  S.redraw = true;
}

function confirmDiscard() {
  return !S.dirty || confirm('Discard unsaved changes to this level?');
}

async function save() {
  const json = S.level.toJSON();
  const text = formatLevel(json);
  const name = S.fileName || `${json.id}.json`;
  try {
    if (window.showSaveFilePicker) {
      if (!S.fileHandle) {
        S.fileHandle = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: 'Wallrot level', accept: { 'application/json': ['.json'] } }] });
      }
      const w = await S.fileHandle.createWritable();
      await w.write(text);
      await w.close();
      S.fileName = S.fileHandle.name;
    } else {
      const a = el('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
      a.click();
      URL.revokeObjectURL(a.href);
      S.fileName = name;
    }
    S.dirty = false;
    updateTitle();
    const listed = S.levels.some((l) => l.id === json.id);
    $('#status').textContent = `Saved ${S.fileName}.${listed ? '' : ` Add it to levels/index.json to play it in order: { "id": "${json.id}", "file": "levels/${json.id}.json", "name": "${json.name}" }`}`;
  } catch (err) {
    if (err.name !== 'AbortError') alert(`Couldn't save: ${err.message}`);
  }
}

function playtest(from) {
  const json = S.level.toJSON();
  if (from && S.level.inside(from.cx, from.cy) && !S.level.get('walls', from.cx, from.cy)) {
    // Start at the cursor on the storey being edited: move the player start there.
    const bodies = [json, ...(json.storeys || [])];
    const start = bodies.flatMap((b) => b.things).find((t) => t.type === 'ed_player_start') || { type: 'ed_player_start', angle: 0 };
    for (const b of bodies) b.things = b.things.filter((t) => t.type !== 'ed_player_start');
    bodies[S.level.cur].things.push({ ...start, x: from.cx + 0.5, y: from.cy + 0.5 });
  }
  if (!store.set('wallrot.editor.playtest', JSON.stringify(json))) { alert('Playtest needs browser storage, which is turned off here.'); return; }
  window.open(`${ROOT}index.html?level=@editor${$('#god').checked ? '&god=1' : ''}`, 'wallrot-playtest');
}

// ---------------------------------------------------------------- boot
async function boot() {
  resizeCanvas();
  addEventListener('resize', resizeCanvas);
  S.manifest = await fetchJson('assets/manifest.json');
  S.ids = new Set(S.manifest.assets.map((a) => a.id));
  const present = await fetchJson('assets/present.json').then((l) => new Set(l)).catch(() => null);
  const load = browserImageLoader(ROOT);
  S.assets = new AssetStore({ manifest: S.manifest, loadImage: present ? (f) => (present.has(f) ? load(f) : Promise.resolve(null)) : load });
  const wanted = S.manifest.assets.map((a) => a.id).filter((id) => /^(tex|flr|cel|sky|int|enm|bos|pkp|wpk|prp)_/.test(id) || id === 'ed_icons');
  await S.assets.load([...wanted, ...FAVICON_IDS]);
  setFavicon(S.assets);
  S.levels = await fetchJson('levels/index.json');

  // Header
  const ls = $('#level-select');
  const fillLevels = () => {
    const mine = customLevels.list();
    ls.replaceChildren(...[el('option', { value: '' }, 'Open level…'),
      el('optgroup', { label: 'Campaign' }, ...S.levels.map((l) => el('option', { value: l.id }, `${l.name} (${l.id})`))),
      mine.length ? el('optgroup', { label: 'Your levels (this browser)' }, ...mine.map(({ json }) => el('option', { value: `@custom:${json.id}` }, `${json.name || json.id} (${json.id})`))) : null].filter(Boolean));
  };
  fillLevels();
  ls.onfocus = fillLevels;
  ls.onchange = async () => {
    const v = ls.value;
    ls.value = '';
    if (!v || !confirmDiscard()) return;
    if (v.startsWith('@custom:')) { const json = customLevels.get(v.slice(8)); if (json) loadLevel(json, `${json.id}.json`); return; }
    const entry = S.levels.find((l) => l.id === v);
    if (entry) loadLevel(await fetchJson(entry.file), entry.file.split('/').pop());
  };
  $('#btn-addgame').onclick = () => {
    const json = S.level.toJSON();
    const errors = validateLevel(json, S.ids).filter((p) => p.severity === 'error');
    if (errors.length) { alert(`Fix the ${errors.length} error${errors.length === 1 ? '' : 's'} in Problems first.`); return; }
    if (S.levels.some((l) => l.id === json.id) && !confirm(`"${json.id}" is a campaign level. Add your copy under Your levels? (The campaign file isn't changed.)`)) return;
    if (!customLevels.put(json, 'editor')) { alert('Browser storage is full or turned off.'); return; }
    fillLevels();
    $('#status').textContent = `Added "${json.name || json.id}" to the game: Levels → Your levels. Save it as a file too if you want to keep it outside this browser.`;
  };
  $('#btn-new').onclick = () => {
    if (!confirmDiscard()) return;
    const id = prompt('Level id (letters, digits and _):', 'z3_st_agnes');
    if (!id) return;
    const size = (prompt('Size, width x height:', '40x30') || '40x30').split(/[x×, ]+/).map(Number);
    loadLevel(EditorLevel.blank({ id, name: id, w: size[0] || 40, h: size[1] || 30, zone: (id.match(/^z(\d)/) || [])[1] ? `Z${id[1]}` : 'Z1' }), null);
    S.dirty = true;
    updateTitle();
  };
  $('#btn-open').onclick = () => { if (confirmDiscard()) $('#file-input').click(); };
  $('#file-input').onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try { loadLevel(JSON.parse(await f.text()), f.name); } catch (err) { alert(`Not a level file: ${err.message}`); }
    e.target.value = '';
  };
  $('#btn-save').onclick = save;
  $('#btn-undo').onclick = () => { if (S.level.undo()) { S.sel = null; changed(); } };
  $('#btn-redo').onclick = () => { if (S.level.redo()) { S.sel = null; changed(); } };
  $('#btn-play').onclick = () => playtest(null);
  $('#layers').append(...LAYERS.map((l, i) => {
    const b = el('button', { 'data-id': l.id, title: `${l.label} (${i + 1})` }, l.label);
    b.onclick = () => setLayer(l.id);
    return b;
  }));
  $('#zone-filter').append(el('option', { value: '' }, 'all zones'), ...['Z0', 'Z1', 'Z2', 'Z3', 'Z4', 'Z5', 'Z6', 'Z7'].map((z) => el('option', { value: z }, z)));
  $('#zone-filter').onchange = renderPalette;
  $('#search').oninput = renderPalette;
  addEventListener('beforeunload', (e) => { if (S.dirty) e.preventDefault(); });

  // Start where we left off, or on the first level.
  const params = new URLSearchParams(location.search);
  const auto = store.get('wallrot.editor.autosave');
  const want = params.get('level') && S.levels.find((l) => l.id === params.get('level'));
  const mine = params.get('custom') && customLevels.get(params.get('custom'));
  if (mine) loadLevel(mine, `${mine.id}.json`);
  else if (want) loadLevel(await fetchJson(want.file), want.file.split('/').pop());
  else if (auto) {
    const { fileName, json } = JSON.parse(auto);
    loadLevel(json, fileName);
    $('#status').textContent = 'Restored your last session from browser storage.';
  } else loadLevel(await fetchJson(S.levels[0].file), S.levels[0].file.split('/').pop());
  setLayer('walls');
  requestAnimationFrame(draw);
  window.editor = S; // for the console and tests
}

boot().catch((err) => {
  console.error(err);
  $('#status').textContent = `Editor failed to start: ${err.message}`;
});
