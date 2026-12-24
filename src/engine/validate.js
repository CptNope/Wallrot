// Level checks shared by the test suite and the editor's live problem list.
// Each problem: { severity: 'error' | 'warning', message, at?: [x, y] }.
// Errors make a level unplayable or broken; warnings are worth a look.

import { SOUND_ALIASES, SOUNDS } from '../audio/synth.js';
import { ACTIONS } from '../game/triggers.js';
import { joinStoreys, Level, MARKERS, storeysOf } from './level.js';

/**
 * @param {object} json      a level file
 * @param {Set<string>} ids  every asset ID in the manifest
 */
export function validateLevel(json, ids) {
  const out = [];
  const problem = (severity, st) => (message, at) => out.push({
    severity, message: st && st.id !== st0 ? `${st.name || st.id}: ${message}` : message, at, ...(st && st.id !== st0 ? { storey: st.id } : {}),
  });
  let st0 = null;
  let storeys;
  try {
    storeys = storeysOf(json).map((s) => ({ ...s, l: new Level(s.json) }));
  } catch (e) {
    out.push({ severity: 'error', message: `Level can't be read: ${e.message}` });
    return out;
  }
  st0 = storeys[0].id;
  const err = problem('error', storeys[0]);
  const warn = problem('warning', storeys[0]);
  joinStoreys(storeys.map((s) => s.l));

  // Open storeys (ADR 0024): cells open between them must be open in both, with a floor at the bottom.
  for (const lo of storeys) {
    const up = storeys.find((s) => s.l === lo.l.up);
    if (!up) continue;
    const { l } = lo, u = up.l;
    const holes = [], noBottom = [], skies = [];
    for (let c = 0; c < l.w * l.h; c++) {
      const at = [c % l.w + 0.5, Math.floor(c / l.w) + 0.5];
      if (l.upShaft[c]) { if (!l.floors[c]) noBottom.push(at); continue; }
      if (u.walls[c] === null && !u.floors[c]) holes.push(at);
      else if (l.walls[c] === null && !l.ceilings[c] && u.walls[c] === null) skies.push(at);
    }
    if (holes.length) problem('error', up)(`${holes.length} cell(s) with no floor over ${lo.name || lo.id}'s walls or ceilings: holes into nothing`, holes[0]);
    if (noBottom.length) problem('error', lo)(`${noBottom.length} cell(s) open to ${up.name || up.id} have no floor at the bottom`, noBottom[0]);
    if (skies.length) problem('warning', lo)(`${skies.length} cell(s) with no ceiling under ${up.name || up.id}'s floor show the sky`, skies[0]);
  }

  // Things that link across storeys: trigger ids (chains, requires.fired, onDeath) and stairs.
  const allTriggers = storeys.flatMap((s) => s.l.triggers);
  const triggerIds = new Set(allTriggers.map((t) => t.id).filter(Boolean));
  const allThings = storeys.flatMap((s) => s.json.things || []);
  const calledBy = new Set([
    ...allTriggers.flatMap((t) => (t.actions || []).filter((a) => a.do === 'trigger').map((a) => a.target)),
    ...allThings.flatMap((t) => [t.onDeath, t.onHalf]).filter(Boolean),
  ]);
  const sids = storeys.map((s) => s.id);
  for (const id of new Set(sids.filter((id, i) => sids.indexOf(id) !== i))) err(`Two storeys share the id "${id}"`);
  const stairs = storeys.flatMap((s) => (s.json.things || []).filter((t) => t.type === 'ed_stairs').map((t) => ({ ...t, st: s })));

  let hasEnd = false;
  for (const s of storeys) hasEnd = checkStorey(s, problem('error', s), problem('warning', s)) || hasEnd;

  function checkStorey({ l, json: sj }, err, warn) {
    // Assets and markers
    for (const id of l.assetIds()) if (!ids.has(id)) err(`Unknown asset ID "${id}"`);
    for (const t of l.things) {
      if (t.type.startsWith('ed_') && !MARKERS.includes(t.type)) err(`Unknown marker type "${t.type}"`, [t.x, t.y]);
      if (!l.inside(Math.floor(t.x), Math.floor(t.y))) err(`${t.type} is outside the map`, [t.x, t.y]);
      else if (l.walls[Math.floor(t.y) * l.w + Math.floor(t.x)] !== null) err(`${t.type} is inside a wall`, [t.x, t.y]);
    }
    const ids2 = l.things.map((t) => t.id).filter(Boolean).concat([...l.doors.values()].map((d) => d.id).filter(Boolean));
    for (const id of new Set(ids2.filter((id, i) => ids2.indexOf(id) !== i))) err(`Two things share the id "${id}"`);

    // Cells
    for (let y = 0; y < l.h; y++) {
      for (let x = 0; x < l.w; x++) {
        const open = l.walls[y * l.w + x] === null;
        if (open && !l.floors[y * l.w + x] && !(l.downShaft && l.downShaft[y * l.w + x])) err(`No floor under an open cell`, [x, y]);
        if (open && (x === 0 || y === 0 || x === l.w - 1 || y === l.h - 1)) err('Open cell on the map edge: the player could walk off the map', [x, y]);
      }
    }

    // Heights: every open cell needs room to stand
    if (l.hasHeights) {
      for (let y = 0; y < l.h; y++) for (let x = 0; x < l.w; x++) {
        const i = y * l.w + x;
        if (l.walls[i] === null && l.ceilz[i] - l.heights[i] < 0.75) err(`Ceiling only ${(l.ceilz[i] - l.heights[i]).toFixed(2)} above the floor: too low to stand under (0.75 at least)`, [x, y]);
      }
    }

    // Doors
    for (const d of l.doors.values()) {
      const ew = l.isWall(d.x - 1, d.y) && l.isWall(d.x + 1, d.y);
      const ns = l.isWall(d.x, d.y - 1) && l.isWall(d.x, d.y + 1);
      if (!ew && !ns) err(`Door ${d.id || d.type} needs walls on two opposite sides`, [d.x, d.y]);
    }

    // Enemy hooks: trigger ids fired on death or at half health
    for (const t of sj.things || []) {
      for (const k of ['onDeath', 'onHalf']) {
        if (!t[k]) continue;
        if (!/^(enm|bos)_/.test(t.type)) warn(`${t.type} has ${k}, but only enemies use it`, [t.x, t.y]);
        if (!triggerIds.has(t[k])) err(`${t.type}: ${k} names no trigger "${t[k]}"`, [t.x, t.y]);
      }
    }

    // Stairwells
    for (const t of (sj.things || []).filter((x) => x.type === 'ed_stairs')) {
      if (!t.id) { err('A stairwell (ed_stairs) needs an id', [t.x, t.y]); continue; }
      const to = stairs.find((o) => o.id === t.to);
      if (!t.to || !to) err(`Stairwell ${t.id} leads nowhere: "to" must name another ed_stairs`, [t.x, t.y]);
      else if (to.st.l === l) err(`Stairwell ${t.id} leads to ${t.to} on the same storey`, [t.x, t.y]);
      else if (to.to !== t.id) warn(`Stairwell ${t.id} goes to ${t.to}, but ${t.to} doesn't come back to it`, [t.x, t.y]);
      if (t.kind && !['stairs', 'elevator', 'ladder'].includes(t.kind)) err(`Stairwell ${t.id}: kind must be stairs, elevator or ladder, not "${t.kind}"`, [t.x, t.y]);
      if (t.dir && !['up', 'down'].includes(t.dir)) err(`Stairwell ${t.id}: dir must be up or down`, [t.x, t.y]);
      if (to && (to.kind || 'stairs') !== (t.kind || 'stairs')) warn(`Stairwell ${t.id} is ${t.kind || 'stairs'} but ${t.to} is ${to.kind || 'stairs'}`, [t.x, t.y]);
    }

    // Triggers
    const markerIds = new Set(l.things.map((t) => t.id).filter(Boolean));
    let ends = false;
    for (const t of l.triggers) {
      const name = t.id || '(trigger without id)';
      if (!t.rect && !t.use && !calledBy.has(t.id)) warn(`${name} has no rect or use cell, and nothing fires it`);
      for (const id of t.requires?.fired || []) if (!triggerIds.has(id)) err(`${name}: requires a trigger "${id}" that doesn't exist`);
      if (t.use && !l.isWall(t.use[0], t.use[1])) err(`${name}: its use cell is not a wall`, t.use);
      for (const a of t.actions || []) {
        if (!ACTIONS.includes(a.do)) { err(`${name}: unknown action "${a.do}"`); continue; }
        if (['open', 'close', 'lock', 'unlock'].includes(a.do) && !l.doorById(a.target)) err(`${name}: no door with id "${a.target}" on this storey`);
        if (a.do === 'spawn') {
          if (typeof a.at === 'string' && !markerIds.has(a.at)) err(`${name}: no marker with id "${a.at}"`);
          if (!ids.has(a.what)) err(`${name}: unknown enemy "${a.what}"`);
        }
        if (a.do === 'collapse' && !l.isWall(a.target?.[0], a.target?.[1])) warn(`${name}: nothing to collapse at ${a.target}`, a.target);
        if (a.do === 'trigger' && !triggerIds.has(a.target)) err(`${name}: no trigger with id "${a.target}"`);
        if (a.do === 'shield' && !(sj.things || []).some((t) => t.id === a.target && /^(enm|bos)_/.test(t.type))) err(`${name}: "shield" needs the id of an enemy, got "${a.target}"`);
        if (a.do === 'wake' && !(sj.things || []).some((t) => t.id === a.target && /^(enm|bos)_/.test(t.type))) err(`${name}: "wake" needs the id of an enemy, got "${a.target}"`);
        if (a.do === 'floor') {
          if (!/^flr_/.test(a.id || '') || !ids.has(a.id)) err(`${name}: "floor" needs a floor ID (flr_…), got "${a.id}"`);
          if (!Array.isArray(a.area) || a.area.length !== 4) err(`${name}: "floor" needs an area [x, y, w, h]`);
        }
        if (a.do === 'sound') {
          if (!SOUNDS[SOUND_ALIASES[a.id] || a.id]) warn(`${name}: no built-in sound "${a.id}" (fine only if assets/audio/sounds.json supplies it)`);
          if (typeof a.at === 'string' && !markerIds.has(a.at)) err(`${name}: no marker with id "${a.at}"`);
        }
        if (a.do === 'end') ends = true;
      }
    }
    return ends;
  }

  // Player start: exactly one, on any storey
  const starts = storeys.filter((s) => (s.json.things || []).some((t) => t.type === 'ed_player_start'));
  const home = starts[0];
  if (!home) err('No player start (ed_player_start)');
  else if (starts.length > 1) err(`More than one storey has a player start (${starts.map((s) => s.name || s.id).join(', ')})`);
  if (!hasEnd) warn('No trigger ends the level (an "end" action)');
  if (!home) return out;
  const { l: hl } = home;
  const sx = Math.floor(hl.start.x), sy = Math.floor(hl.start.y);
  if (!hl.inside(sx, sy) || hl.walls[sy * hl.w + sx] !== null) {
    problem('error', home)('The player starts inside a wall', [hl.start.x, hl.start.y]);
    return out;
  }

  // Reachability from the start, through every door and stairwell; cells behind collapsible walls count.
  const seen = new Map(storeys.map((s) => [s, new Set()]));
  const queue = [[home, sx, sy]];
  seen.get(home).add(sy * hl.w + sx);
  while (queue.length) {
    const [s, x, y] = queue.shift();
    const { l } = s;
    const step = (ts, nx, ny) => {
      const i = ny * ts.l.w + nx;
      if (!ts.l.inside(nx, ny) || seen.get(ts).has(i) || ts.l.walls[i] !== null) return;
      seen.get(ts).add(i);
      queue.push([ts, nx, ny]);
    };
    for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) step(s, nx, ny);
    // Stairs you can see: a shaft is the same cell on the storey above or below.
    const ci = y * l.w + x;
    for (const [shaft, other] of [[l.upShaft, l.up], [l.downShaft, l.down]]) {
      if (shaft && shaft[ci]) { const os = storeys.find((o) => o.l === other); if (os) step(os, x, y); }
    }
    for (const t of stairs) {
      if (t.st !== s || Math.floor(t.x) !== x || Math.floor(t.y) !== y) continue;
      const to = stairs.find((o) => o.id === t.to);
      if (to) step(to.st, Math.floor(to.x), Math.floor(to.y));
    }
  }
  const collapses = allTriggers.some((t) => (t.actions || []).some((a) => a.do === 'collapse'));
  for (const s of storeys) {
    const { l } = s;
    const reachable = (x, y) => seen.get(s).has(Math.floor(y) * l.w + Math.floor(x));
    const e = problem('error', s), w = problem('warning', s);
    if (s !== home && !seen.get(s).size) { e('No stairwell or stairs lead to this storey from the start'); continue; }
    for (const t of l.things) {
      if (!/^(pkp|wpk|enm|bos)_/.test(t.type) || reachable(t.x, t.y)) continue;
      (collapses ? w : e)(`${t.type} can't be reached from the start`, [t.x, t.y]);
    }
    for (const t of l.triggers.filter((tr) => tr.use)) {
      const [ux, uy] = t.use;
      if (![[ux + 1, uy], [ux - 1, uy], [ux, uy + 1], [ux, uy - 1]].some(([x, y]) => reachable(x, y))) {
        e(`Switch ${t.id || ''} can't be reached`, t.use);
      }
    }
  }
  return out;
}
