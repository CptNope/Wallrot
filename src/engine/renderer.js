// Software renderer. Two layers:
//   - `view`: the 3D view at 384 x 184 times `scale` (Settings → Render resolution).
//     Walls by DDA ray casting, floors and ceilings by row casting, a wrapping sky
//     panorama where the ceiling is open, billboard sprites clipped against a
//     per-column depth buffer, then the first-person weapon (kept at its pixel size).
//   - `buf`: a 384 x 216 layer for the status bar, text, crosshair and screens,
//     transparent over the view. The presenter puts `buf` on top of `view`.
// Higher scales give walls, floors and sprites more screen pixels, so distant
// art keeps its detail instead of dropping texels; the HUD stays pixel art.
// With high-res art (Settings → Art detail), every surface is drawn from the detail level
// that suits its size on screen (src/engine/detail.js); without it, from the 1× texture.

import { EYE, MAX_DIST, MIN_SHADE, PLANE, PROJ, SCREEN_H, SCREEN_W, SIDE_SHADE, SKY_H, SKY_W, VIEW_H, VIEW_W } from '../config.js';
import { shade } from './color.js';
import { flickerFrame } from './assets.js';
import { detailFrame, pickDetail } from './detail.js';
import { castRay } from './raycast.js';
import { faceOf, floorUV } from './decals.js';

const TAU = Math.PI * 2;
const MAX_LAYERS = 4; // see-through walls one column can look through before the rest draw solid
// A step's face is drawn with the floor's own flat, darker, so the edge reads against the floor.
const STEP_SHADE = 0.62;
const MAX_OWN = 48; // runs of rows one column can show of other storeys (renderHeights)
const MAX_CP = 32; // height changes one column remembers for clipping sprites (renderHeights)

/**
 * Draw the newest floor decal covering floor point (fx, fy) into pixel k, lit `s`.
 * True if one did; false leaves the floor to be drawn.
 */
// A decal's texture, looked up once a frame (art can arrive mid-game, so not once for good).
let decalFrame = 0;
function decalTex(dc, assets) {
  if (dc.frameNo !== decalFrame) { dc.frameNo = decalFrame; dc.t0 = assets.frame(dc.id); }
  return dc.t0;
}

function floorDecal(list, fx, fy, pxPerUnit, assets, buf, glow, k, s) {
  for (let n = list.length - 1; n >= 0; n--) {
    const dc = list[n];
    const uv = floorUV(dc, fx, fy);
    if (!uv) continue;
    const t0 = decalTex(dc, assets);
    const t = t0.detail ? pickDetail(t0, (pxPerUnit * dc.size) / t0.w) : t0;
    const i = Math.min(t.h - 1, (uv[1] * t.h) | 0) * t.w + Math.min(t.w - 1, (uv[0] * t.w) | 0);
    const c = t.data[i];
    if ((c >>> 24) < 128) continue;
    if (t.bright[i]) buf[k] = glow[k] = c | 0xff000000;
    else buf[k] = shade(c, s);
    return true;
  }
  return false;
}

export class Renderer {
  constructor(scale = 1) {
    this.buf = new Uint32Array(SCREEN_W * SCREEN_H);
    this.level = null;
    this.minShade = MIN_SHADE;
    this.setScale(scale);
  }

  /** Render the 3D view at `s` times 384 x 184 (1 to 4). */
  setScale(s) {
    s = Math.max(1, Math.min(4, Math.round(s) || 1));
    if (s === this.scale) return;
    this.scale = s;
    this.vw = VIEW_W * s;
    this.vh = VIEW_H * s;
    this.proj = PROJ * s;
    this.view = new Uint32Array(this.vw * this.vh);
    // Emissive layer: the colour of every fullbright pixel in the 3D view, black elsewhere.
    // The presenter blurs it into bloom, so only things that give off light glow.
    this.glow = new Uint32Array(this.vw * this.vh);
    this.zbuf = new Float32Array(this.vw);
    // Scratch space reused every frame.
    this.wallTop = new Int32Array(this.vw);
    this.wallBot = new Int32Array(this.vw);
    this.skyU = new Int32Array(this.vw);
    this.rowV = new Int32Array(this.vh);
    this.colShade = new Uint32Array(1024);
    this.colBright = new Uint8Array(1024);
    // See-through walls in front of each column's wall, nearest first (drawn after the flats).
    this.maskN = new Uint8Array(this.vw);
    this.masks = Array.from({ length: this.vw * MAX_LAYERS }, () => ({ d: 0, top: 0, y0: 0, y1: 0, vStep: 0, tx: 0, t: null, s: 0 }));
    // Levels with heights: per column, the free rows left after each step face (see renderHeights).
    this.cpN = new Uint8Array(this.vw);
    this.cpD = new Float32Array(this.vw * MAX_CP);
    this.cpTop = new Int16Array(this.vw * MAX_CP);
    this.cpBot = new Int16Array(this.vw * MAX_CP);
  }

  /** Index the level's flats once, so the per-pixel loop works on small integers. */
  prepare(level) {
    this.level = level;
    this.levelVersion = Renderer.versionOf(level);
    // The level and the storeys you can see from it (ADR 0024): two up, two down.
    const levels = [level];
    for (let l = level.up, n = 0; l && n < 2; l = l.up, n++) levels.push(l);
    for (let l = level.down, n = 0; l && n < 2; l = l.down, n++) levels.push(l);
    const ids = [...new Set(levels.flatMap((l) => [...l.floors, ...l.ceilings]).filter(Boolean))];
    this.flatIds = ids;
    const index = new Map(ids.map((id, i) => [id, i]));
    this.ctxs = levels.map((l, gi) => ({
      gi, level: l, z: l.z || 0, eye: 0, up: null, down: null,
      floorIdx: Int16Array.from(l.floors, (v) => (v ? index.get(v) : -1)),
      ceilIdx: Int16Array.from(l.ceilings, (v) => (v ? index.get(v) : -1)),
    }));
    for (const g of this.ctxs) { g.up = this.ctxs.find((o) => o.level === g.level.up) || null; g.down = this.ctxs.find((o) => o.level === g.level.down) || null; }
    // Cells that need the height renderer (see seesHeights).
    this.solid = null; // filled in render: which walls are see-through depends on the art loaded
    this.bumpyBox = null;
    this.bumpy = Uint8Array.from(level.heights, (z, i) => (level.walls[i] === null && (z !== 0 || level.ceilz[i] !== 1) ? 1 : 0));
    for (let i = 0; i < this.bumpy.length; i++) {
      if (!this.bumpy[i]) continue;
      const x = i % level.w, y = Math.floor(i / level.w), b = this.bumpyBox || (this.bumpyBox = [x, y, x + 1, y + 1]);
      b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], y); b[2] = Math.max(b[2], x + 1); b[3] = Math.max(b[3], y + 1);
    }
    this.floorIdx = this.ctxs[0].floorIdx;
    this.ceilIdx = this.ctxs[0].ceilIdx;
    this.wallIds = [...new Set(levels.flatMap((l) => l.walls).filter(Boolean))]; // checked each frame for see-through art
    this.cellFrame = new Int8Array(level.w * level.h); // per-cell frame of flickering flats
    this.flickerCells = null;
  }

  /**
   * Does the view take in any cell that isn't flat (floor 0, ceiling 1)? If not, the flat renderer
   * draws the same picture faster, so a level pays for heights only where they can be seen.
   */
  seesHeights(level, assets, px, py, dirX, dirY, planeX, planeY, viewZ) {
    if (viewZ !== 0) return true;
    const W = level.w, H = level.h, VW = this.vw, bumpy = this.bumpy, box = this.bumpyBox;
    if (!box) return false;
    const clear = this.wallIds.filter((id) => assets.frame(id).hasAlpha).join();
    if (!this.solid || this.solidFor !== clear) {
      const see = new Set(clear.split(','));
      this.solidFor = clear;
      this.solid = Uint8Array.from(level.walls, (id, i) => {
        const x = i % W, y = Math.floor(i / W);
        return x === 0 || y === 0 || x === W - 1 || y === H - 1 || (id !== null && !see.has(id)) ? 1 : 0; // the rim stops every ray
      });
    }
    // Behind the view or off to one side altogether: the usual case, settled without a ray.
    let ahead = false, left = false, right = false;
    for (const cx of [box[0], box[2]]) for (const cy of [box[1], box[3]]) {
      const rx = cx - px, ry = cy - py, depth = rx * dirX + ry * dirY, side = (rx * planeX + ry * planeY) / (PLANE * PLANE);
      if (depth > 0) ahead = true;
      if (side > -depth) right = true;
      if (side < depth) left = true;
    }
    const within = px >= box[0] && px <= box[2] && py >= box[1] && py <= box[3];
    if (!within && !(ahead && left && right)) return false;
    // A ray for each 1× column, spread out first: a view with heights in it is found in a few.
    // Doors count as open, and see-through walls as nothing.
    const solid = this.solid, px0 = Math.floor(px), py0 = Math.floor(py), step = this.scale, wide = 16 * step;
    for (let s = 0; s < wide; s += step) for (let x = s; x < VW; x += wide) {
      const camX = (2 * x) / VW - 1, rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      const deltaX = rdx === 0 ? 1e30 : Math.abs(1 / rdx), deltaY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -W : W;
      let sideX = rdx < 0 ? (px - px0) * deltaX : (px0 + 1 - px) * deltaX, sideY = rdy < 0 ? (py - py0) * deltaY : (py0 + 1 - py) * deltaY;
      for (let c = py0 * W + px0, n = W + H; n > 0 && !solid[c]; n--) {
        if (bumpy[c]) return true;
        if (sideX < sideY) { sideX += deltaX; c += stepX; } else { sideY += deltaY; c += stepY; }
      }
    }
    return false;
  }

  /** The drawing context of a level prepared with the current one. */
  ctxOf(level) {
    return this.ctxs.find((g) => g.level === level) || this.ctxs[0];
  }

  /** A level's version, with those of the storeys seen from it (doors, flats, lights change). */
  static versionOf(level) {
    let v = level.version || 0;
    for (let l = level.up, n = 0; l && n < 2; l = l.up, n++) v += (l.version || 0) * 7919;
    for (let l = level.down, n = 0; l && n < 2; l = l.down, n++) v += (l.version || 0) * 104729;
    return v;
  }

  /** 0..256 brightness for a surface at distance d in a cell with light level L (0..255). */
  light(d, L) {
    const fall = Math.max(this.minShade, 1 - d / MAX_DIST);
    return Math.max(0, Math.min(256, Math.round(fall * L)));
  }

  render(world) {
    const { level, assets, player, time } = world;
    const decals = world.decals || null;
    decalFrame++;
    if (level !== this.level || Renderer.versionOf(level) !== this.levelVersion) this.prepare(level);
    detailFrame();
    this.buf.fill(0); // the HUD layer starts transparent
    const buf = this.view;
    const glow = this.glow;
    glow.fill(0);
    const S = this.scale, VW = this.vw, VH = this.vh, PJ = this.proj;
    this.minShade = player.nightVision > 0 ? 0.75 : MIN_SHADE;

    const dirX = Math.cos(player.angle), dirY = Math.sin(player.angle);
    const planeX = -dirY * PLANE, planeY = dirX * PLANE;
    const px = player.x, py = player.y;
    const horizon = Math.floor(VH / 2 + (player.pitch + player.viewBob) * S);
    // The eye's height: EYE over the floor the player stands on (0 on a flat level).
    let eyeZ = EYE + (player.viewZ || 0);
    const heights = level.hasHeights && this.seesHeights(level, assets, px, py, dirX, dirY, planeX, planeY, player.viewZ || 0);
    if (heights) {
      // Open storeys: the eye may have risen into the storey above (or sunk into the one below)
      // in a shaft before the player has: draw from the storey it is in. Kept a little off the
      // boundary, where a storey's floor or ceiling would shrink to a line at the horizon.
      let root = this.ctxs[0], rootEye = eyeZ;
      const ci = level.inside(Math.floor(px), Math.floor(py)) ? Math.floor(py) * level.w + Math.floor(px) : -1;
      if (ci >= 0 && root.up && level.upShaft[ci] && rootEye >= 1) { root = root.up; rootEye -= 1; }
      else if (ci >= 0 && root.down && level.downShaft[ci] && rootEye < 0) { root = root.down; rootEye += 1; }
      if (root.down && root.level.downShaft[ci]) rootEye = Math.max(rootEye, 0.02);
      if (root.up && root.level.upShaft[ci]) rootEye = Math.min(rootEye, 0.98);
      this.renderHeights(world, { dirX: Math.cos(player.angle), dirY: Math.sin(player.angle), horizon, eyeZ: rootEye, root });
      // Sprites are this storey's, placed from its own eye height.
      eyeZ = rootEye + root.z - this.ctxs[0].z;
    }

    // Walls are drawn first, onto the glow layer cleared above, so they only write glow for
    // texels that glow. The order below is walls, then floors and ceilings only where no wall was drawn
    // (each column's wall span is recorded), then sprites. It gives exactly the picture
    // of drawing flats first and walls over them, without shading pixels that get covered.
    const W = level.w;
    const wallTop = this.wallTop, wallBot = this.wallBot;
    // Rays reach right across the biggest map, so a long view never ends in a gap.
    const reach = Math.max(64, Math.hypot(level.w, level.h) + 1);
    // Walls with see-through texels (a chain-link fence) let the ray carry on behind them.
    // Checked every frame, since art can arrive mid-game; a level without any skips it all.
    const clear = new Set(this.wallIds.filter((id) => assets.frame(id).hasAlpha));
    const through = clear.size ? (this.through || (this.through = { layers: [], max: MAX_LAYERS, see: null })) : null;
    if (through) through.see = (id) => clear.has(id);
    const maskN = this.maskN, masks = this.masks;
    let anyMask = false;

    // ---------------------------------------------------------------- walls
    // (A level with heights was drawn by renderHeights above; this is the flat-level renderer.)
    const colShade = this.colShade, colBright = this.colBright;
    if (!heights) for (let x = 0; x < VW; x++) {
      const camX = (2 * x) / VW - 1;
      const rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      if (through) through.layers.length = 0;
      const hit = castRay(level, px, py, rdx, rdy, reach, through);
      maskN[x] = 0;
      if (through && through.layers.length) { this.recordMasks(x, through.layers, level, assets, time, horizon, rdx, rdy); anyMask = true; }
      if (!hit) { this.zbuf[x] = 1e9; wallTop[x] = wallBot[x] = 0; continue; }
      const d = Math.max(hit.dist, 1e-4);
      this.zbuf[x] = d;
      const lineH = PJ / d;
      const top = horizon - (1 - EYE) * lineH;
      const bottom = horizon + EYE * lineH;
      const y0 = Math.max(0, Math.ceil(top));
      const y1 = Math.min(VH, Math.ceil(bottom));
      wallTop[x] = y0;
      wallBot[x] = Math.max(y0, y1);
      if (y1 <= y0) continue;
      const id = hit.jamb ? 'int_door_jamb' : hit.id;
      const ci = level.inside(hit.cellX, hit.cellY) ? hit.cellY * W + hit.cellX : -1;
      const fixed = ci >= 0 && !hit.door ? level.wallFrame[ci] : -1;
      const t0 = fixed >= 0 ? assets.frame(id, null, fixed) : assets.animated(id, time, 2, null, ci);
      const t = t0.detail ? pickDetail(t0, lineH / t0.h) : t0;
      const tx = Math.min(t.w - 1, Math.floor(hit.u * t.w));
      // Light from the open cell the ray came from, so a wall is lit like the room in front of it.
      const lx = hit.door ? hit.cellX : hit.cellX - (hit.side === 0 ? Math.sign(rdx) : 0);
      const ly = hit.door ? hit.cellY : hit.cellY - (hit.side === 1 ? Math.sign(rdy) : 0);
      const L = level.inside(lx, ly) ? level.light[ly * W + lx] : level.ambient;
      const s = Math.round(this.light(d, L) * (hit.side === 1 ? SIDE_SHADE : 1));
      const vStep = t.h / lineH;
      let v = (y0 - top) * vStep;
      const data = t.data, bright = t.bright, tw = t.w, th = t.h;
      if (y1 - y0 > th && th <= colShade.length) {
        // Taller than the texture: shade each texel of this column once.
        for (let ty = 0, i = tx; ty < th; ty++, i += tw) {
          const c = data[i];
          colBright[ty] = bright[i];
          colShade[ty] = bright[i] ? (c | 0xff000000) >>> 0 : shade(c, s);
        }
        for (let y = y0, k = y0 * VW + x; y < y1; y++, v += vStep, k += VW) {
          const ty = Math.min(th - 1, Math.floor(v));
          const c = colShade[ty];
          buf[k] = c;
          if (colBright[ty]) glow[k] = c;
        }
      } else {
        for (let y = y0, k = y0 * VW + x; y < y1; y++, v += vStep, k += VW) {
          const i = Math.min(th - 1, Math.floor(v)) * tw + tx;
          const c = data[i];
          if (bright[i]) buf[k] = glow[k] = c | 0xff000000;
          else buf[k] = shade(c, s);
        }
      }
      // Decals on this face of the wall, over the column just drawn, lit like the wall.
      const wallDecals = decals && ci >= 0 && !hit.door && !hit.jamb ? decals.wallAt(ci, faceOf(hit.side, rdx, rdy)) : undefined;
      if (wallDecals) {
        for (const dc of wallDecals) {
          const du = (hit.u - dc.u) / dc.size + 0.5;
          if (du < 0 || du >= 1) continue;
          const dt0 = decalTex(dc, assets);
          const dt = dt0.detail ? pickDetail(dt0, (lineH * dc.size) / dt0.h) : dt0;
          const dTop = top + (dc.v - dc.half) * lineH, dH = dc.size * lineH;
          const ys = Math.max(y0, Math.ceil(dTop)), ye = Math.min(y1, Math.ceil(dTop + dH));
          const dcol = Math.min(dt.w - 1, Math.floor(du * dt.w)), ddata = dt.data, dbright = dt.bright;
          for (let y = ys, k = ys * VW + x; y < ye; y++, k += VW) {
            const i = Math.min(dt.h - 1, Math.floor(((y - dTop) / dH) * dt.h)) * dt.w + dcol;
            const c = ddata[i];
            if ((c >>> 24) < 128) continue;
            if (dbright[i]) buf[k] = glow[k] = c | 0xff000000;
            else { buf[k] = shade(c, s); glow[k] = 0; }
          }
        }
      }
    }

    // ---------------------------------------------------------------- sky + flats
    if (!heights) {
    const flatTex = this.flatIds.map((id) => assets.animated(id, time, 4));
    // Flickering flats (fluorescent panels) pick a frame per cell, so lights blink independently.
    const flick = this.flatIds.map((id) => (assets.anim(id) === 'flicker' ? Array.from({ length: assets.frameCount(id) }, (_, f) => assets.frame(id, null, f)) : null));
    if (!this.flickerCells) {
      this.flickerCells = [];
      level.floors.forEach((_, i) => { const a = this.floorIdx[i], b = this.ceilIdx[i]; if ((a >= 0 && flick[a]) || (b >= 0 && flick[b])) this.flickerCells.push(i); });
    }
    for (const ci of this.flickerCells) this.cellFrame[ci] = flickerFrame(time, ci, 2);
    // One 1× sky texel is 1.5 x S view pixels tall; a detail level f times denser is sampled f times finer.
    const sky0 = assets.frame(level.sky);
    const sky = sky0.detail ? pickDetail(sky0, 1.5 * S) : sky0;
    const skyF = sky === sky0 ? 1 : sky.w / sky0.w, skyWf = SKY_W * skyF, skyHf = SKY_H * skyF;
    const skyData = sky.data, skyW = sky.w;
    const rayLX = dirX - planeX, rayLY = dirY - planeY;
    const rayRX = dirX + planeX, rayRY = dirY + planeY;
    const skyU = this.skyU;
    for (let x = 0; x < VW; x++) {
      const camX = (2 * x) / VW - 1;
      const ang = player.angle + Math.atan(camX * PLANE);
      skyU[x] = (((Math.floor((ang / TAU) * skyWf) % skyWf) + skyWf) % skyWf);
    }
    const LH = level.h, light = level.light, cellFrame = this.cellFrame, minShade = this.minShade;
    for (let y = 0; y < VH; y++) {
      const floor = y >= horizon;
      const p = floor ? y - horizon + 0.5 : horizon - y - 0.5;
      const rowDist = ((floor ? EYE : 1 - EYE) * PJ) / p;
      const stepX = (rowDist * (rayRX - rayLX)) / VW;
      const stepY = (rowDist * (rayRY - rayLY)) / VW;
      let fx = px + rowDist * rayLX;
      let fy = py + rowDist * rayLY;
      const grid = floor ? this.floorIdx : this.ceilIdx;
      const skyRow = Math.max(0, Math.min(skyHf - 1, skyHf - 1 - Math.floor(((horizon - y) * skyF) / (1.5 * S)))) * skyW;
      const fall = Math.max(minShade, 1 - rowDist / MAX_DIST); // this.light(rowDist, L) = round(fall * L), clamped
      // Screen pixels per world unit along this row (across, or down the row to the next,
      // whichever is coarser), for picking detail levels: a flat is 1 world unit wide.
      const pxPerUnit = 1 / Math.max(Math.hypot(stepX, stepY), (0.5 * rowDist) / p);
      // Everything below depends only on the map cell, and a row crosses few cells,
      // so it's looked up again only when the cell changes.
      let lastCx = -0x7fffffff, lastCy = -0x7fffffff;
      let ti = -1, s = 0, t = null, tdata = null, tbright = null, tw = 0, th = 0, inside = false;
      let flatDecals; // floor decals touching this cell, if any
      const row = y * VW;
      for (let x = 0; x < VW; x++, fx += stepX, fy += stepY) {
        if (y >= wallTop[x] && y < wallBot[x]) continue; // a wall is drawn here
        const cx = Math.floor(fx), cy = Math.floor(fy);
        if (cx !== lastCx || cy !== lastCy) {
          lastCx = cx; lastCy = cy;
          inside = cx >= 0 && cy >= 0 && cx < W && cy < LH;
          ti = inside ? grid[cy * W + cx] : -1;
          if (ti >= 0) {
            const ci = cy * W + cx;
            const fl = flick[ti];
            t = fl ? fl[Math.min(fl.length - 1, cellFrame[ci])] : flatTex[ti];
            if (t.detail) t = pickDetail(t, pxPerUnit / t.w);
            tdata = t.data; tbright = t.bright; tw = t.w; th = t.h;
            s = Math.max(0, Math.min(256, Math.round(fall * light[ci])));
            flatDecals = floor && decals ? decals.floorAt(ci) : undefined;
          } else flatDecals = undefined;
        }
        if (ti < 0) {
          buf[row + x] = floor ? 0xff0b0a0c : (skyData[skyRow + skyU[x]] | 0xff000000) >>> 0;
          continue;
        }
        if (flatDecals && floorDecal(flatDecals, fx, fy, pxPerUnit, assets, buf, glow, row + x, s)) continue;
        // (fx - cx) is in [0, 1), so truncating with | 0 is the same as Math.floor.
        const i = ((((fy - cy) * th) | 0) & (th - 1)) * tw + ((((fx - cx) * tw) | 0) & (tw - 1));
        const c = tdata[i];
        if (tbright[i]) { buf[row + x] = glow[row + x] = c | 0xff000000; continue; }
        buf[row + x] = shade(c, s);
      }
    }

    // ---------------------------------------------------------------- see-through walls
    // Over the wall and flats behind them, farthest first; their clear texels show what's beyond.
    if (anyMask) {
      for (let x = 0; x < VW; x++) {
        for (let n = maskN[x] - 1; n >= 0; n--) {
          const m = masks[x * MAX_LAYERS + n], t = m.t, data = t.data, bright = t.bright, tw = t.w, th = t.h;
          for (let y = m.y0, k = m.y0 * VW + x; y < m.y1; y++, k += VW) {
            // Worked out the same way as masked() below, so sprites line up with the texels.
            const i = Math.min(th - 1, Math.floor((y - m.top) * m.vStep)) * tw + m.tx;
            const c = data[i];
            if ((c >>> 24) < 128) continue;
            if (bright[i]) buf[k] = glow[k] = c | 0xff000000;
            else { buf[k] = shade(c, m.s); glow[k] = 0; }
          }
        }
      }
    }

    } // end of the flat-level renderer

    // ---------------------------------------------------------------- sprites
    const invDet = 1 / (planeX * dirY - dirX * planeY);
    const sprites = [];
    for (const sp of world.sprites()) {
      const rx = sp.x - px, ry = sp.y - py;
      const tx = invDet * (dirY * rx - dirX * ry);
      const depth = invDet * (-planeY * rx + planeX * ry);
      if (depth < 0.1) continue;
      sprites.push({ sp, tx, depth });
    }
    sprites.sort((a, b) => b.depth - a.depth);
    const rowV = this.rowV;
    for (const { sp, tx, depth } of sprites) {
      const t = sp.tex; // its 1× size sets the sprite's size; a detail level may supply the pixels
      const screenX = (VW / 2) * (1 + tx / depth);
      const scale = (PJ / depth / 64) * (sp.scale || 1); // 64 sprite pixels per world unit
      const sw = t.w * scale, sh = t.h * scale;
      const floorY = horizon + (eyeZ - (sp.z || 0)) * (PJ / depth);
      const x0 = Math.floor(screenX - sw / 2), y0 = Math.floor(floorY - sh);
      const xs = Math.max(0, x0), xe = Math.min(VW, Math.floor(screenX + sw / 2));
      const ys = Math.max(0, y0), ye = Math.min(VH, Math.floor(floorY));
      if (xs >= xe || ys >= ye) continue;
      // A thing on another storey (ADR 0024): only where that storey shows through.
      const og = sp.storey ? this.ctxs.find((g) => g.level === sp.storey) : null;
      if (sp.storey && (!og || !heights || !this.ownN)) continue;
      const s = sp.fullbright ? 256 : this.light(depth, (sp.storey || level).lightAt(sp.x, sp.y));
      const d = t.detail ? pickDetail(t, scale) : t;
      const data = d.data, bright = d.bright, tw = d.w, th = d.h, fb = Boolean(sp.fullbright);
      // Texture row for each screen row, worked out once for the whole sprite.
      for (let y = ys; y < ye; y++) rowV[y] = Math.min(th - 1, Math.floor(((y - y0) / sh) * th)) * tw;
      for (let x = xs; x < xe; x++) {
        if (og) {
          let u = Math.min(tw - 1, Math.floor(((x - x0) / sw) * tw));
          if (sp.flip) u = tw - 1 - u;
          for (let y = ys, k = ys * VW + x; y < ye; y++, k += VW) {
            const o = this.ownerAt(x, y);
            // Rows no walk into another storey filled show the one the eye is in, up to its wall.
            if (o < 0 ? og.gi !== this.rootGi || this.zbuf[x] < depth : this.ownG[o] !== og.gi || this.ownD[o] < depth) continue;
            if (maskN[x] && this.masked(x, y, depth)) continue; // behind a fence on its storey
            const i = rowV[y] + u;
            const c = data[i];
            if ((c >>> 24) < 128) continue;
            if (bright[i] || fb) buf[k] = glow[k] = c | 0xff000000;
            else { buf[k] = shade(c, s); glow[k] = 0; }
          }
          continue;
        }
        if (this.zbuf[x] < depth) continue;
        // On a level with heights, steps and ledges nearer than the sprite hide part of it.
        let cy0 = ys, cy1 = ye;
        if (heights) {
          const n = this.cpN[x], base = x * MAX_CP;
          for (let c = n - 1; c >= 0; c--) if (this.cpD[base + c] <= depth) { cy0 = Math.max(ys, this.cpTop[base + c]); cy1 = Math.min(ye, this.cpBot[base + c]); break; }
          if (cy0 >= cy1) continue;
        }
        let u = Math.min(tw - 1, Math.floor(((x - x0) / sw) * tw));
        if (sp.flip) u = tw - 1 - u; // a view drawn for one side, mirrored for the other
        let behind = false; // behind a fence in this column
        for (let n = 0; n < maskN[x] && !behind; n++) behind = masks[x * MAX_LAYERS + n].d < depth;
        for (let y = cy0, k = cy0 * VW + x; y < cy1; y++, k += VW) {
          const i = rowV[y] + u;
          const c = data[i];
          if ((c >>> 24) < 128) continue;
          if (behind && this.masked(x, y, depth)) continue;
          if (bright[i] || fb) buf[k] = glow[k] = c | 0xff000000;
          else { buf[k] = shade(c, s); glow[k] = 0; }
        }
      }
    }

    // ---------------------------------------------------------------- weapon
    const Lp = level.lightAt(px, py);
    const ws = Math.max(140, this.light(0, Lp));
    // The weapon keeps its pixel-art size: each 1× texel covers S x S view pixels. A
    // detail level f times denser puts f x f texels in that space.
    for (const layer of player.weaponLayers(world)) {
      const t0 = layer.tex;
      const t = t0.detail ? pickDetail(t0, S) : t0;
      const f = t === t0 ? 1 : t.w / t0.w;
      const ox = Math.round(((VIEW_W - t0.w) / 2 + layer.dx) * S);
      const oy = Math.round((VIEW_H - t0.h + layer.dy) * S);
      const ys = Math.max(0, oy), ye = Math.min(VH, oy + t0.h * S);
      const xs = Math.max(0, ox), xe = Math.min(VW, ox + t0.w * S);
      for (let sy = ys; sy < ye; sy++) {
        const row = Math.min(t.h - 1, ((sy - oy) * f) / S | 0) * t.w;
        for (let sx = xs; sx < xe; sx++) {
          const i = row + Math.min(t.w - 1, ((sx - ox) * f) / S | 0);
          const c = t.data[i];
          if ((c >>> 24) < 128) continue;
          const k = sy * VW + sx;
          if (t.bright[i] || layer.fullbright) buf[k] = glow[k] = c | 0xff000000;
          else { buf[k] = shade(c, ws); glow[k] = 0; }
        }
      }
    }

    // ---------------------------------------------------------------- screen tints
    for (const tint of player.tints()) this.tint(tint);
  }

  /**
   * Walls, step faces, floors and ceilings for a level with heights (ADR 0023), column by
   * column, Doom-style. Each column walks the map cells its ray crosses, nearest first, keeping
   * the rows still free [top, bot). Where the floor rises at a cell's edge the step's face is
   * drawn and the rows under its top are used up; where the ceiling drops, the same from above.
   * Each cell's floor and ceiling fill the rows between their near and far edges, and the wall
   * the ray ends on fills what's left (sky above a wall where the ceiling is open). After each
   * step the free rows are kept (cpD/cpTop/cpBot) so sprites behind a step are cut by it.
   *
   * Open storeys (ADR 0024): in a shaft, the rows whose ray crosses into the storey above (or
   * below) inside that cell are handed to the same walk on that storey's grid, from that cell on,
   * with the eye one wall height lower (or higher). `root` is the storey the eye is in.
   */
  renderHeights(world, { dirX, dirY, horizon, eyeZ, root }) {
    const { assets, time, player } = world;
    const decals = world.decals || null;
    const buf = this.view, glow = this.glow;
    const S = this.scale, VW = this.vw, VH = this.vh, PJ = this.proj;
    const planeX = -dirY * PLANE, planeY = dirX * PLANE;
    const px = player.x, py = player.y;
    const g0 = root || this.ctxOf(world.level);
    const W = g0.level.w, LH = g0.level.h, N = W * LH;
    const reach = Math.max(64, Math.hypot(W, LH) + 1);
    const minShade = this.minShade;
    const flatTex = this.flatIds.map((id) => assets.animated(id, time, 4));
    // Each storey's eye height, for its flats (the root's is eyeZ).
    for (const g of this.ctxs) g.eye = eyeZ + g0.z - g.z;
    const sky0 = assets.frame(g0.level.sky);
    const sky = sky0.detail ? pickDetail(sky0, 1.5 * S) : sky0;
    const skyF = sky === sky0 ? 1 : sky.w / sky0.w, skyWf = SKY_W * skyF, skyHf = SKY_H * skyF;
    const skyData = sky.data, skyW = sky.w;
    this.maskN.fill(0);
    buf.fill(0xff0b0a0c);
    // See-through walls (a chain-link fence): the ray goes on through them, and each is kept as
    // a mask drawn over what's behind it once the flats are in, as on a flat level, in whichever
    // storey the walk is.
    if (!this.throughD) this.throughD = [];
    const clear = new Set(this.wallIds.filter((id) => assets.frame(id).hasAlpha));
    const through = clear.size ? (this.throughH || (this.throughH = { layers: [], max: MAX_LAYERS, see: null })) : null;
    if (through) through.see = (id) => clear.has(id);
    const masks = this.masks, maskN = this.maskN;
    let anyMask = false;

    // Joined storeys: which storey each pixel shows, and how far that storey's wall is in it, so
    // things on another storey are drawn only where it shows through, in front of its walls.
    const joined = this.ctxs.length > 1;
    // Kept as runs of rows per column, a later run lying over an earlier one (see ownerAt).
    if (joined && (!this.ownN || this.ownN.length !== VW)) {
      this.ownN = new Uint8Array(VW);
      this.ownG = new Int8Array(VW * MAX_OWN); this.ownD = new Float32Array(VW * MAX_OWN);
      this.ownTop = new Int16Array(VW * MAX_OWN); this.ownBot = new Int16Array(VW * MAX_OWN);
    }
    const ownN = this.ownN;
    this.rootGi = g0.gi;
    if (joined) ownN.fill(0);
    // Which flat each pixel shows ((storey * cells + cell) << 1 | floor), -1 for none: filled by
    // the columns.
    const flatCode = this.flatCode && this.flatCode.length === VW * VH ? this.flatCode : (this.flatCode = new Int32Array(VW * VH));
    flatCode.fill(-1);
    const colRdx = this.colRdx && this.colRdx.length === VW ? this.colRdx : (this.colRdx = new Float32Array(VW));
    const colRdy = this.colRdy && this.colRdy.length === VW ? this.colRdy : (this.colRdy = new Float32Array(VW));
    // Per row: PJ over the row's distance from the horizon (floors below it, ceilings above), so
    // a flat's distance at a row is just its height difference times this.
    const invRow = this.invRow && this.invRow.length === VH ? this.invRow : (this.invRow = new Float32Array(VH));
    for (let y = 0; y < VH; y++) invRow[y] = PJ / Math.max(0.5, Math.abs(y - horizon + 0.5));

    // The sky's row for each screen row, once a frame.
    const skyRows = this.skyRows && this.skyRows.length === VH ? this.skyRows : (this.skyRows = new Int32Array(VH));
    for (let y = 0; y < VH; y++) skyRows[y] = Math.max(0, Math.min(skyHf - 1, skyHf - 1 - Math.floor(((horizon - y) * skyF) / (1.5 * S)))) * skyW;
    const skyCol = (x, y0, y1, skyU) => {
      for (let y = y0, k = y0 * VW + x; y < y1; y++, k += VW) buf[k] = skyData[skyRows[y] + skyU] | 0xff000000;
    };

    // A flat (floor or ceiling) of storey g's cell ci between rows y0 and y1.
    const flat = (g, x, y0, y1, ci, floor, skyU) => {
      const ti = floor ? g.floorIdx[ci] : g.ceilIdx[ci];
      if (ti < 0) {
        // No ceiling: the sky (no floor: the void, already black).
        if (!floor) skyCol(x, y0, y1, skyU);
        return;
      }
      // Textured: note which cell's floor or ceiling each pixel shows, and shade them all by
      // rows afterwards (rows are kind to memory; this loop runs down a column).
      const code = ((g.gi * N + ci) << 1) | (floor ? 1 : 0);
      for (let y = y0, k = y0 * VW + x; y < y1; y++, k += VW) flatCode[k] = code;
    };

    // A vertical surface at distance d between rows y0 and y1: texture t, column u, its top at
    // height zTop (texture rows repeat every wall height below that), lit s, seen from eye height eye.
    const colShade = this.colShade, colBright = this.colBright;
    const face = (x, y0, y1, d, t0, u, zTop, s, eye) => {
      const lineH = PJ / d;
      const t = t0.detail ? pickDetail(t0, lineH / t0.h) : t0;
      const tw = t.w, th = t.h, data = t.data, bright = t.bright;
      const tx = Math.min(tw - 1, Math.floor(u * tw));
      // Texture row at y0, in texels, wrapped into [0, th): rows repeat every wall height
      // below zTop. Then step down the column (as the flat renderer samples walls).
      const step = th / lineH;
      let v = ((zTop - eye) * lineH + (y0 - horizon)) * step;
      v -= Math.floor(v / th) * th;
      if (y1 - y0 > th && th <= colShade.length) {
        // Taller than the texture: shade each texel of this column once (2 = see-through).
        for (let ty = 0, i = tx; ty < th; ty++, i += tw) {
          const c = data[i];
          colBright[ty] = (c >>> 24) < 128 ? 2 : bright[i];
          colShade[ty] = bright[i] ? (c | 0xff000000) >>> 0 : shade(c, s);
        }
        for (let y = y0, k = y0 * VW + x; y < y1; y++, k += VW) {
          const ty = v | 0;
          v += step; if (v >= th) v -= th;
          const b = colBright[ty];
          if (b === 2) continue;
          buf[k] = colShade[ty];
          if (b) glow[k] = colShade[ty]; // elsewhere it is still clear from the frame's start
        }
        return;
      }
      for (let y = y0, k = y0 * VW + x; y < y1; y++, k += VW) {
        const i = Math.min(th - 1, v | 0) * tw + tx;
        v += step; if (v >= th) v -= th;
        const c = data[i];
        if ((c >>> 24) < 128) continue;
        if (bright[i]) buf[k] = glow[k] = c | 0xff000000;
        else { buf[k] = shade(c, s); glow[k] = 0; }
      }
    };

    /**
     * Walk storey g's cells along column x's ray from (mapX, mapY), entered at distance dEnter,
     * filling rows [top, bot) seen from eye height eye. depth 0 is the root storey (it keeps the
     * sprite clip, the z-buffer, see-through walls and decals); `way` +1 came up from below
     * (don't look back down), -1 came down from above, 0 either.
     */
    const march = (g, x, rdx, rdy, skyU, mapX, mapY, sideX, sideY, dEnter, top, bot, eye, depth, way) => {
      const level = g.level, floorH = level.heights, ceilH = level.ceilz, light = level.light;
      const floorIdx = g.floorIdx, ceilIdx = g.ceilIdx;
      const upS = depth < 2 && way >= 0 && g.up ? level.upShaft : null;
      const downS = depth < 2 && way <= 0 && g.down ? level.downShaft : null;
      const deltaX = rdx === 0 ? 1e30 : Math.abs(1 / rdx), deltaY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      const stepX = rdx < 0 ? -1 : 1, stepY = rdy < 0 ? -1 : 1;
      let hit;
      // Each walk keeps its own list of see-through walls it passed (one per depth).
      const thr = through ? (this.throughD[depth] || (this.throughD[depth] = { layers: [], max: MAX_LAYERS, see: through.see })) : null;
      if (thr) { thr.layers.length = 0; thr.see = through.see; }
      if (depth === 0) {
        hit = castRay(level, px, py, rdx, rdy, reach, thr);
      } else {
        // From where the ray enters this cell, kept inside it.
        const sx = Math.min(mapX + 0.9999, Math.max(mapX + 1e-4, px + rdx * dEnter));
        const sy = Math.min(mapY + 0.9999, Math.max(mapY + 1e-4, py + rdy * dEnter));
        hit = castRay(level, sx, sy, rdx, rdy, reach, thr);
        if (hit) hit = { ...hit, dist: hit.dist + dEnter };
      }
      let layer = 0;
      const wallD = hit ? Math.max(hit.dist, 1e-4) : 1e9;
      if (depth === 0) this.zbuf[x] = wallD;
      else if (ownN[x] < MAX_OWN) {
        const o = x * MAX_OWN + ownN[x]++;
        this.ownG[o] = g.gi; this.ownD[o] = wallD; this.ownTop[o] = top; this.ownBot[o] = bot;
      }
      let ncp = 0;
      const cpBase = x * MAX_CP;
      let ci = level.inside(mapX, mapY) ? mapY * W + mapX : -1;
      // In a shaft the boundary between the storeys stands in for the floor or ceiling.
      const fzOf = (c) => (downS && downS[c] ? 0 : floorH[c]);
      const czOf = (c) => (upS && upS[c] ? 1 : ceilH[c]);
      let fz = ci >= 0 ? fzOf(ci) : 0, cz = ci >= 0 ? czOf(ci) : 1;
      // The row of shaft cells the ray is in, if any: where it began, and the rows it opens.
      let dnOn = false, dnX = 0, dnY = 0, dnSX = 0, dnSY = 0, dnD = 0, dnTop = 0, dnBot = 0;
      let upOn = false, upX = 0, upY = 0, upSX = 0, upSY = 0, upD = 0, upTop = 0, upBot = 0;
      for (let guard = 0; guard < 1024 && top < bot && ci >= 0; guard++) {
        const side = sideX < sideY ? 0 : 1;
        const dExit = Math.min(side === 0 ? sideX : sideY, wallD);
        // This cell's floor (below the eye) and ceiling (above it), near edge to far edge.
        if (fz < eye) {
          const yNear = horizon + ((eye - fz) * PJ) / dEnter, yFar = horizon + ((eye - fz) * PJ) / dExit;
          const y0 = Math.max(top, Math.ceil(yFar)), y1 = Math.min(bot, Math.ceil(yNear));
          if (y1 > y0) {
            // A shaft down: the storey below shows through.
            // Shaft cells in a row share one walk, from the first of them.
            if (downS && downS[ci]) {
              if (dnOn) dnTop = y0;
              else { dnOn = true; dnX = mapX; dnY = mapY; dnSX = sideX; dnSY = sideY; dnD = dEnter; dnTop = y0; dnBot = y1; }
            }
            else flat(g, x, y0, y1, ci, true, skyU);
          }
          bot = Math.min(bot, Math.max(top, y0));
        }
        if (cz > eye) {
          const yNear = horizon - ((cz - eye) * PJ) / dEnter, yFar = horizon - ((cz - eye) * PJ) / dExit;
          const y0 = Math.max(top, Math.ceil(yNear)), y1 = Math.min(bot, Math.ceil(yFar));
          if (y1 > y0) {
            // A shaft up: the storey above shows through.
            if (upS && upS[ci]) {
              if (upOn) upBot = y1;
              else { upOn = true; upX = mapX; upY = mapY; upSX = sideX; upSY = sideY; upD = dEnter; upTop = y0; upBot = y1; }
            }
            else flat(g, x, y0, y1, ci, false, skyU);
          }
          top = Math.max(top, Math.min(bot, y1));
        }
        if (dExit >= wallD || top >= bot) break;
        // Into the next cell.
        if (side === 0) { sideX += deltaX; mapX += stepX; } else { sideY += deltaY; mapY += stepY; }
        dEnter = dExit;
        const ni = mapY * W + mapX;
        if (!level.inside(mapX, mapY)) { ci = -1; break; }
        if (level.walls[ni] !== null) {
          // A see-through wall the ray went through: a mask over this cell's front, then on
          // across the cell as if it were open (its floor and ceiling show through the gaps).
          const lh = thr && layer < thr.layers.length ? thr.layers[layer] : null;
          if (!lh || lh.cellX !== mapX || lh.cellY !== mapY) break; // the wall itself is drawn below
          layer++;
          const lineH = PJ / dEnter;
          const lz = floorH[ni];
          const mTop = horizon - (lz + 1 - eye) * lineH, mBot = horizon + (eye - lz) * lineH;
          const y0 = Math.max(top, Math.ceil(mTop)), y1 = Math.min(bot, Math.ceil(mBot));
          if (y1 > y0 && maskN[x] < MAX_LAYERS) {
            const fixed = level.wallFrame[ni];
            const mt0 = fixed >= 0 ? assets.frame(lh.id, null, fixed) : assets.animated(lh.id, time, 2, null, ni);
            const mt = mt0.detail ? pickDetail(mt0, lineH / mt0.h) : mt0;
            const m = masks[x * MAX_LAYERS + maskN[x]++];
            m.d = dEnter; m.top = mTop; m.y0 = y0; m.y1 = y1; m.vStep = mt.h / lineH; m.t = mt;
            m.tx = Math.min(mt.w - 1, Math.floor(lh.u * mt.w));
            m.s = Math.round(this.light(dEnter, light[ci]) * (lh.side === 1 ? SIDE_SHADE : 1));
            anyMask = true;
          }
        }
        // Out of a row of shaft cells: draw what showed through it.
        if (dnOn && !downS[ni]) { dnOn = false; march(g.down, x, rdx, rdy, skyU, dnX, dnY, dnSX, dnSY, dnD, dnTop, dnBot, eye + 1, depth + 1, -1); }
        if (upOn && !upS[ni]) { upOn = false; march(g.up, x, rdx, rdy, skyU, upX, upY, upSX, upSY, upD, upTop, upBot, eye - 1, depth + 1, 1); }
        const nfz = fzOf(ni), ncz = czOf(ni);
        const u0 = side === 0 ? py + dEnter * rdy : px + dEnter * rdx;
        const u = u0 - Math.floor(u0);
        const sideShade = side === 1 ? SIDE_SHADE : 1;
        let changed = false;
        if (nfz > fz) {
          // A step up: its face, from the lower floor to the higher, textured with the higher floor.
          const yTop = horizon + ((eye - nfz) * PJ) / dEnter, yBot = horizon + ((eye - fz) * PJ) / dEnter;
          const y0 = Math.max(top, Math.ceil(yTop)), y1 = Math.min(bot, Math.ceil(yBot));
          const ti = floorIdx[ni];
          if (y1 > y0 && ti >= 0) face(x, y0, y1, dEnter, flatTex[ti], u, nfz, Math.round(this.light(dEnter, light[ci]) * sideShade * STEP_SHADE), eye);
          if (y1 > y0) bot = Math.min(bot, y0);
          changed = true;
        }
        if (ncz < cz) {
          // The ceiling drops: a lintel or soffit, textured with the lower ceiling.
          const yTop = horizon - ((cz - eye) * PJ) / dEnter, yBot = horizon - ((ncz - eye) * PJ) / dEnter;
          const y0 = Math.max(top, Math.ceil(yTop)), y1 = Math.min(bot, Math.ceil(yBot));
          const ti = ceilIdx[ni] >= 0 ? ceilIdx[ni] : ceilIdx[ci];
          if (y1 > y0 && ti >= 0) face(x, y0, y1, dEnter, flatTex[ti], u, cz, Math.round(this.light(dEnter, light[ci]) * sideShade * STEP_SHADE), eye);
          if (y1 > y0) top = Math.max(top, y1);
          changed = true;
        }
        if (depth === 0 && changed && ncp < MAX_CP) {
          this.cpD[cpBase + ncp] = dEnter; this.cpTop[cpBase + ncp] = top; this.cpBot[cpBase + ncp] = bot; ncp++;
        }
        ci = ni; fz = nfz; cz = ncz;
      }
      if (dnOn) march(g.down, x, rdx, rdy, skyU, dnX, dnY, dnSX, dnSY, dnD, dnTop, dnBot, eye + 1, depth + 1, -1);
      if (upOn) march(g.up, x, rdx, rdy, skyU, upX, upY, upSX, upSY, upD, upTop, upBot, eye - 1, depth + 1, 1);
      if (depth === 0) this.cpN[x] = ncp;

      // The wall the ray ends on fills the rows left, up to the ceiling it meets (sky above,
      // where the last cell is open to the sky). Its texture is aligned to that cell's floor.
      if (hit && top < bot) {
        const lineH = PJ / wallD;
        const open = ci >= 0 && ceilIdx[ci] < 0 && !(upS && upS[ci]);
        const wallTopZ = open ? Math.max(1, fz + 1) : cz;
        const yTop = horizon - (wallTopZ - eye) * lineH;
        if (open) {
          const sy1 = Math.min(bot, Math.ceil(yTop));
          if (sy1 > top) skyCol(x, top, sy1, skyU);
          top = Math.max(top, sy1);
        }
        const id = hit.jamb ? 'int_door_jamb' : hit.id;
        const wi = level.inside(hit.cellX, hit.cellY) ? hit.cellY * W + hit.cellX : -1;
        const fixed = wi >= 0 && !hit.door ? level.wallFrame[wi] : -1;
        const t0 = fixed >= 0 ? assets.frame(id, null, fixed) : assets.animated(id, time, 2, null, wi);
        const L = ci >= 0 ? light[ci] : level.ambient;
        const s = Math.round(this.light(wallD, L) * (hit.side === 1 ? SIDE_SHADE : 1));
        if (bot > top) {
          face(x, top, bot, wallD, t0, hit.u, fz + 1, s, eye);
          // Decals on this face of the wall (bullet holes, blood), placed on its lowest wall
          // height, over the floor in front of it, as on a flat level.
          const wallDecals = depth === 0 && decals && wi >= 0 && !hit.door && !hit.jamb ? decals.wallAt(wi, faceOf(hit.side, rdx, rdy)) : undefined;
          if (wallDecals) {
            const wTop = horizon - (fz + 1 - eye) * lineH;
            for (const dc of wallDecals) {
              const du = (hit.u - dc.u) / dc.size + 0.5;
              if (du < 0 || du >= 1) continue;
              const dt0 = decalTex(dc, assets);
              const dt = dt0.detail ? pickDetail(dt0, (lineH * dc.size) / dt0.h) : dt0;
              const dTop = wTop + (dc.v - dc.half) * lineH, dH = dc.size * lineH;
              const ys = Math.max(top, Math.ceil(dTop)), ye = Math.min(bot, Math.ceil(dTop + dH));
              const dcol = Math.min(dt.w - 1, Math.floor(du * dt.w)), ddata = dt.data, dbright = dt.bright;
              for (let y = ys, k = ys * VW + x; y < ye; y++, k += VW) {
                const i = Math.min(dt.h - 1, Math.floor(((y - dTop) / dH) * dt.h)) * dt.w + dcol;
                const c = ddata[i];
                if ((c >>> 24) < 128) continue;
                if (dbright[i]) buf[k] = glow[k] = c | 0xff000000;
                else { buf[k] = shade(c, s); glow[k] = 0; }
              }
            }
          }
        }
      } else if (!hit && top < bot) {
        // Nothing at all: sky above the horizon, the void below.
        skyCol(x, top, Math.min(bot, horizon), skyU);
      }
    };

    for (let x = 0; x < VW; x++) {
      const camX = (2 * x) / VW - 1;
      const rdx = dirX + planeX * camX, rdy = dirY + planeY * camX;
      colRdx[x] = rdx; colRdy[x] = rdy;
      const ang = player.angle + Math.atan(camX * PLANE);
      const skyU = (((Math.floor((ang / TAU) * skyWf) % skyWf) + skyWf) % skyWf);
      const mapX = Math.floor(px), mapY = Math.floor(py);
      const deltaX = rdx === 0 ? 1e30 : Math.abs(1 / rdx), deltaY = rdy === 0 ? 1e30 : Math.abs(1 / rdy);
      const sideX = rdx < 0 ? (px - mapX) * deltaX : (mapX + 1 - px) * deltaX;
      const sideY = rdy < 0 ? (py - mapY) * deltaY : (mapY + 1 - py) * deltaY;
      march(g0, x, rdx, rdy, skyU, mapX, mapY, sideX, sideY, 1e-4, 0, VH, eyeZ, 0, 0);
    }

    // ---------------------------------------------------------------- flats, by rows
    // Every pixel the columns gave to a floor or ceiling: its distance from its height and the
    // row, its texel from where that lands. The cell's look (texture, detail level, light,
    // decals) is fetched again only when the cell changes along the row.
    // Along a row, every pixel of one flat is at the same distance: its light, and its step
    // across the texture, are worked out once per run of pixels.
    const drx = (2 * planeX) / VW, dry = (2 * planeY) / VW; // change of the camera ray per column
    for (let y = 0; y < VH; y++) {
      const inv = invRow[y], row = y * VW;
      let last = -2, tw = 0, th = 0, mw = 0, mh = 0, data = null, bright = null, fl;
      let fx = 0, fy = 0, sx = 0, sy = 0, sh = 0, dist = 0;
      for (let x = 0; x < VW;) {
        const code = flatCode[row + x];
        if (code < 0) { x++; continue; }
        {
          if (code !== last) {
            last = code;
            const gc = code >> 1, gi = (gc / N) | 0, ci = gc - gi * N, floor = code & 1;
            const g = this.ctxs[gi], lv = g.level;
            const t0 = flatTex[floor ? g.floorIdx[ci] : g.ceilIdx[ci]];
            const dz = floor ? g.eye - lv.heights[ci] : lv.ceilz[ci] - g.eye;
            dist = dz * inv;
            const t = t0.detail ? pickDetail(t0, PJ / dist / t0.w) : t0; // screen pixels per texel, as the flat renderer
            tw = t.w; th = t.h; mw = tw - 1; mh = th - 1; data = t.data; bright = t.bright;
            const f = 1 - dist / MAX_DIST;
            sh = Math.min(256, Math.round((f > minShade ? f : minShade) * lv.light[ci]));
            fl = floor && decals && g === g0 && lv === world.level ? decals.floorAt(ci) : undefined;
            sx = dist * drx; sy = dist * dry;
          }
          fx = px + dist * colRdx[x]; fy = py + dist * colRdy[x];
        }
        // The run of this flat: everything about it is fixed, so only the texel is left to find.
        let k = row + x;
        const k0 = k, end = row + VW;
        for (; k < end && flatCode[k] === code; k++, fx += sx, fy += sy) {
          if (fl && floorDecal(fl, fx, fy, PJ / dist, assets, buf, glow, k, sh)) continue;
          // Inside the map, coordinates are positive: | 0 floors them.
          const i = (((fy - (fy | 0)) * th) & mh) * tw + (((fx - (fx | 0)) * tw) & mw);
          const c = data[i];
          if (bright[i]) buf[k] = glow[k] = c | 0xff000000;
          else buf[k] = shade(c, sh);
        }
        x += k - k0;
      }
    }

    // ---------------------------------------------------------------- see-through walls
    // Over the walls and flats behind them, farthest first, as on a flat level.
    if (anyMask) {
      const order = this.maskOrder || (this.maskOrder = []);
      for (let x = 0; x < VW; x++) {
        // Farthest first: a column can hold fences from more than one storey (ADR 0024).
        order.length = 0;
        for (let n = 0; n < maskN[x]; n++) order.push(masks[x * MAX_LAYERS + n]);
        if (order.length > 1) order.sort((a, b) => b.d - a.d);
        for (const m of order) {
          const t = m.t, data = t.data, bright = t.bright, tw = t.w, th = t.h;
          for (let y = m.y0, k = m.y0 * VW + x; y < m.y1; y++, k += VW) {
            const i = Math.min(th - 1, Math.floor((y - m.top) * m.vStep)) * tw + m.tx;
            const c = data[i];
            if ((c >>> 24) < 128) continue;
            if (bright[i]) buf[k] = glow[k] = c | 0xff000000;
            else { buf[k] = shade(c, m.s); glow[k] = 0; }
          }
        }
      }
    }
  }

  /** Keep the see-through walls a column passed, to draw over what's behind them. */
  recordMasks(x, layers, level, assets, time, horizon, rdx, rdy) {
    const VH = this.vh, W = level.w;
    let n = 0;
    for (const hit of layers) {
      const d = Math.max(hit.dist, 1e-4);
      const lineH = this.proj / d;
      const top = horizon - (1 - EYE) * lineH;
      const y0 = Math.max(0, Math.ceil(top)), y1 = Math.min(VH, Math.ceil(horizon + EYE * lineH));
      if (y1 <= y0) continue;
      const ci = hit.cellY * W + hit.cellX;
      const fixed = level.wallFrame[ci];
      const t0 = fixed >= 0 ? assets.frame(hit.id, null, fixed) : assets.animated(hit.id, time, 2, null, ci);
      const t = t0.detail ? pickDetail(t0, lineH / t0.h) : t0;
      const lx = hit.cellX - (hit.side === 0 ? Math.sign(rdx) : 0);
      const ly = hit.cellY - (hit.side === 1 ? Math.sign(rdy) : 0);
      const L = level.inside(lx, ly) ? level.light[ly * W + lx] : level.ambient;
      const m = this.masks[x * MAX_LAYERS + n++];
      m.d = d; m.top = top; m.y0 = y0; m.y1 = y1; m.vStep = t.h / lineH; m.t = t;
      m.tx = Math.min(t.w - 1, Math.floor(hit.u * t.w));
      m.s = Math.round(this.light(d, L) * (hit.side === 1 ? SIDE_SHADE : 1));
    }
    this.maskN[x] = n;
  }

  /** True if a solid texel of a see-through wall nearer than `depth` covers pixel (x, y). */
  /** The run of another storey's rows that pixel (x, y) shows, or -1 for the storey the eye is in. */
  ownerAt(x, y) {
    for (let n = this.ownN[x] - 1, o = x * MAX_OWN + n; n >= 0; n--, o--) if (y >= this.ownTop[o] && y < this.ownBot[o]) return o;
    return -1;
  }

  masked(x, y, depth) {
    for (let n = 0; n < this.maskN[x]; n++) {
      const m = this.masks[x * MAX_LAYERS + n];
      if (m.d >= depth || y < m.y0 || y >= m.y1) continue; // fences from two storeys can be out of order
      const t = m.t;
      const i = Math.min(t.h - 1, Math.floor((y - m.top) * m.vStep)) * t.w + m.tx;
      if ((t.data[i] >>> 24) >= 128) return true;
    }
    return false;
  }

  /** Blend a colour over the 3D view. */
  tint({ r, g, b, a }) {
    if (a <= 0) return;
    const k = Math.round(Math.min(1, a) * 256), ik = 256 - k;
    const buf = this.view;
    for (let i = 0; i < buf.length; i++) {
      const c = buf[i];
      const cr = ((c & 255) * ik + r * k) >> 8;
      const cg = (((c >>> 8) & 255) * ik + g * k) >> 8;
      const cb = (((c >>> 16) & 255) * ik + b * k) >> 8;
      buf[i] = ((255 << 24) | (cb << 16) | (cg << 8) | cr) >>> 0;
    }
  }

  /** Draw a texture at a fixed screen position (HUD, overlays). */
  blit(t, ox, oy) {
    for (let y = 0; y < t.h; y++) {
      const sy = oy + y;
      if (sy < 0 || sy >= SCREEN_H) continue;
      for (let x = 0; x < t.w; x++) {
        const sx = ox + x;
        if (sx < 0 || sx >= SCREEN_W) continue;
        const c = t.data[y * t.w + x];
        if ((c >>> 24) < 128) continue;
        this.buf[sy * SCREEN_W + sx] = c | 0xff000000;
      }
    }
  }
}
