// Grid ray casting (DDA) with Wolfenstein-style sliding doors.
// Used by the renderer for walls, and by gameplay for hitscan, line of sight
// and "use".

/**
 * Cast a ray from (ox, oy) along (dx, dy).
 * Distances are in units of the direction vector: pass a unit vector to get
 * world distance, or a camera ray (dir + plane * camX) to get the
 * perpendicular distance the renderer wants.
 *
 * `through` is for the renderer only: { see(id) => boolean, layers: [], max }. A wall whose
 * texture has see-through texels (a chain-link fence) is pushed onto `layers`, nearest
 * first, and the ray goes on to what's behind it, up to `max` of them. Gameplay (shots,
 * sight, use) leaves it out, so a fence still stops bullets and blocks the view.
 *
 * @returns {{dist:number, side:0|1, cellX:number, cellY:number, u:number,
 *            id:string, door:object|null, jamb:boolean}|null}
 */
export function castRay(level, ox, oy, dx, dy, maxDist = 64, through = null) {
  let mapX = Math.floor(ox);
  let mapY = Math.floor(oy);
  const deltaX = dx === 0 ? 1e30 : Math.abs(1 / dx);
  const deltaY = dy === 0 ? 1e30 : Math.abs(1 / dy);
  const stepX = dx < 0 ? -1 : 1;
  const stepY = dy < 0 ? -1 : 1;
  let sideX = dx < 0 ? (ox - mapX) * deltaX : (mapX + 1 - ox) * deltaX;
  let sideY = dy < 0 ? (oy - mapY) * deltaY : (mapY + 1 - oy) * deltaY;
  let side = 0;
  let prevDoor = level.doorAt(mapX, mapY);

  // Starting inside a door cell: the door can still be hit.
  for (let guard = 0; guard < 512; guard++) {
    const door = level.doorAt(mapX, mapY);
    if (door) {
      const hit = doorHit(door, ox, oy, dx, dy);
      const exit = Math.min(sideX, sideY);
      if (hit && hit.t <= exit + 1e-9 && hit.t >= 0) {
        return { dist: hit.t, side: door.orient === 'ns' ? 0 : 1, cellX: mapX, cellY: mapY, u: hit.u, id: door.tex, door, jamb: false };
      }
    }
    prevDoor = door;
    if (sideX < sideY) {
      sideX += deltaX;
      mapX += stepX;
      side = 0;
    } else {
      sideY += deltaY;
      mapY += stepY;
      side = 1;
    }
    const dist = side === 0 ? sideX - deltaX : sideY - deltaY;
    if (dist > maxDist) return null;
    if (!level.inside(mapX, mapY) || level.walls[mapY * level.w + mapX] !== null) {
      let u = side === 0 ? oy + dist * dy : ox + dist * dx;
      u -= Math.floor(u);
      // Flip so textures read left-to-right from whichever side they're seen.
      if (side === 0 && dx < 0) u = 1 - u;
      if (side === 1 && dy > 0) u = 1 - u;
      const id = level.wallAt(mapX, mapY);
      const hit = { dist, side, cellX: mapX, cellY: mapY, u, id, door: null, jamb: Boolean(prevDoor) };
      if (through && !hit.jamb && through.layers.length < through.max && level.inside(mapX, mapY) && through.see(id)) {
        through.layers.push(hit);
        continue; // on through the fence's cell to whatever is behind it
      }
      return hit;
    }
  }
  return null;
}

/** Intersection with a door's mid-plane, accounting for how far it has slid open. */
function doorHit(door, ox, oy, dx, dy) {
  if (door.orient === 'ns') {
    if (dx === 0) return null;
    const t = (door.x + 0.5 - ox) / dx;
    const y = oy + dy * t;
    if (y < door.y || y >= door.y + 1) return null;
    const u = y - door.y;
    return u >= door.open ? { t, u: u - door.open } : null;
  }
  if (dy === 0) return null;
  const t = (door.y + 0.5 - oy) / dy;
  const x = ox + dx * t;
  if (x < door.x || x >= door.x + 1) return null;
  const u = x - door.x;
  return u >= door.open ? { t, u: u - door.open } : null;
}

/**
 * True if nothing solid lies between the two points. On a level with heights, the sight line
 * runs from a little over each point's floor (`z0`, `z1`: eye heights, by default 0.6 above
 * it), and a ledge or a low ceiling it passes through blocks it too.
 */
export function lineOfSight(level, x0, y0, x1, y1, z0 = null, z1 = null) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy);
  if (len < 1e-6) return true;
  const hit = castRay(level, x0, y0, dx / len, dy / len, len);
  if (hit && hit.dist < len - 1e-6) return false;
  if (!level.hasHeights) return true;
  const a = z0 ?? level.floorZ(x0, y0) + 0.6, b = z1 ?? level.floorZ(x1, y1) + 0.6;
  return heightClear(level, x0, y0, dx / len, dy / len, a, (b - a) / len, len) >= len;
}

/**
 * How far a line from (x, y) along unit (dx, dy), at height z rising `slope` per unit, goes
 * before a floor rises above it or a ceiling drops below it (heights only). Checked every
 * quarter cell, which is fine enough for cells a whole unit wide.
 */
export function heightClear(level, x, y, dx, dy, z, slope, maxDist) {
  const H = level.heights, C = level.ceilz, W = level.w;
  for (let t = 0.25; t < maxDist; t += 0.25) {
    const cx = Math.floor(x + dx * t), cy = Math.floor(y + dy * t);
    if (!level.inside(cx, cy)) return t;
    const i = cy * W + cx, h = z + slope * t;
    if (H[i] > h || (C[i] < h && level.ceilings[i])) return t; // no ceiling texture is open sky: nothing to hit
  }
  return maxDist;
}
