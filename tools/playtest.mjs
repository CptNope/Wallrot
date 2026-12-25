// Plays the campaign by itself, in Node, and reports how it went: npm run playtest
//
//   npm run playtest -- --difficulty hard --runs 4       four full runs on Hard
//   npm run playtest -- --level z6 --debug               one level, saying what it's doing
//
// It walks to pickups, triggers, secrets and the exit with a flood fill of its own (so it also
// finds places a player can get stuck), shoots what it can see with a human's reaction time and
// aim, and sidesteps projectiles. When it dies it stands up again with 60 health, so one run
// shows every hard spot. Deaths are for comparing one build with another: it uses no cover.
import { readFileSync, existsSync } from 'node:fs';
import { PNG } from 'pngjs';
import { AssetStore } from '../src/engine/assets.js';
import { Texture } from '../src/engine/texture.js';
import { manifest, ROOT, seeded, NO_INPUT } from '../tests/helpers.mjs';
import { World } from '../src/game/world.js';
import { Enemy, Pickup, Prop, Projectile } from '../src/game/entities.js';
import { lineOfSight } from '../src/engine/raycast.js';
import { EYE, PROJ } from '../src/config.js';
import { WEAPON_BY_ID, PICKUPS, FLOORS } from '../src/game/defs.js';
import { parseArgs } from 'node:util';
import { fileURLToPath } from 'node:url';
/** The real sprites, not placeholders: shots only count where the picture is, so its shape decides fights. */
const assets = new AssetStore({
  manifest,
  loadImage: async (file) => {
    if (!existsSync(`${ROOT}/${file}`)) return null;
    const { width, height, data } = PNG.sync.read(readFileSync(`${ROOT}/${file}`));
    return new Texture(width, height, new Uint32Array(new Uint8Array(data).buffer)).finalize();
  },
});
await assets.load(manifest.assets.map((a) => a.id).filter((id) => /^(enm|bos|prp)_/.test(id)));
const D4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ],
  norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const LEVELS = JSON.parse(readFileSync(new URL('../levels/index.json', import.meta.url))).map((l) => l);
export function play(
  json,
  { seed = 1, kit = null, maxT = 700, log = () => {}, secrets = true, onTick = null, difficulty = 'normal', dodge = true, debug = false } = {},
) {
  Math.random = seeded(seed);
  const w = new World(assets, structuredClone(json), { rand: seeded(seed), kit, difficulty });
  w.rand = seeded(seed);
  const rnd = seeded(seed + 99),
    P = w.player;
  const S = { t: 0, done: false, deaths: 0, dmg: 0, by: {}, stuck: [], noway: null, storeys: new Set(), skipped: [] };
  const od = P.damage.bind(P);
  let kd = 0;
  P.damage = (a, wo, src, o) => {
    const h = P.health,
      ar = P.armor;
    kd = 0;
    od(a, wo, src, o);
    const d = (kd ? h : h - P.health) + ar - P.armor;
    S.dmg += d;
    const k = src?.type || 'hazard';
    S.by[k] = Math.round((S.by[k] || 0) + d);
  };
  w.onPlayerDied = () => {
    P.dead = false;
    P.health = 60;
    kd = 1;
    S.deaths++;
    S.deathAt = S.deathAt || [];
    S.deathAt.push(`${w.storey.id} ${P.x.toFixed(0)},${P.y.toFixed(0)}`);
  };
  const W = w.level.w,
    H = w.level.h,
    N = W * H,
    sts = w.storeys,
    trig = sts.flatMap((s) => s.triggers.triggers.map((t) => ({ t, s })));
  const gave = new Map();
  const skip = (k) => gave.has(k) && gave.get(k) > S.t;
  const things = (s) => (s === w.storey ? w.things : s.things);
  const si = () => sts.indexOf(w.storey);
  const R = 4,
    WR = W * R,
    HR = H * R,
    NN = WR * HR,
    cellOf = (n) => {
      const m = n % NN,
        x = m % WR,
        y = (m / WR) | 0;
      return ((n / NN) | 0) * N + ((y / R) | 0) * W + ((x / R) | 0);
    },
    posOf = (n) => {
      const m = n % NN;
      return [((m % WR) + 0.5) / R, (((m / WR) | 0) + 0.5) / R];
    };
  const flood = (hot) => {
    const r = P.radius + 0.01,
      sx = Math.floor(P.x * R),
      sy = Math.floor(P.y * R),
      from = si() * NN + sy * WR + sx,
      sunkN = new Set(),
      par = new Int32Array(NN * sts.length).fill(-2),
      q = [from];
    par[from] = -1;
    const solid = sts.map((s) => {
      const o = new Uint8Array(NN);
      for (const t of things(s))
        if (t instanceof Prop && t.blocks) {
          const d = t.radius + P.radius + 0.02;
          for (let y = Math.floor((t.y - d) * R); y <= (t.y + d) * R; y++)
            for (let x = Math.floor((t.x - d) * R); x <= (t.x + d) * R; x++)
              if (x >= 0 && y >= 0 && x < WR && y < HR && Math.hypot((x + 0.5) / R - t.x, (y + 0.5) / R - t.y) < d) o[y * WR + x] = 1;
        }
      return o;
    });
    const cell = sts.map((s) => {
      const L = s.level,
        o = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        const d = L.doors.get(k);
        const f = L.floors[k];
        if (L.isWall(k % W, (k / W) | 0) && !d) continue;
        if (d && !d.passable && (d.locked || (d.key && !P.keys.has(d.key)) || (d.secret && !d.found))) continue;
        if (f === null && !L.downShaft?.[k]) continue;
        o[k] = !hot && FLOORS[f]?.damage ? 0 : 1;
      }
      return o;
    });
    // the free part of the start: it may be squeezed against something
    for (let i = 0; i < q.length; i++) {
      const n = q[i],
        s = (n / NN) | 0,
        L = sts[s].level,
        m = n % NN,
        x = m % WR,
        y = (m / WR) | 0,
        cx = (x / R) | 0,
        cy = (y / R) | 0,
        k = cy * W + cx;
      if (n !== from && w.leadsOff(L, k)) {
        const o = sts.findIndex((z) => z.level === (L.upShaft?.[k] && L.heights[k] >= 0.5 ? L.up : L.down));
        if (o >= 0) {
          const e = o * NN + m;
          if (par[e] === -2) {
            par[e] = n;
            q.push(e);
          }
          continue;
        }
      }
      if (cellOf(n) !== cellOf(from)) {
        const mk = sts[s].stairs.find((z) => Math.floor(z.y) * W + Math.floor(z.x) === k);
        if (mk) {
          const e = w.stairsById(mk.to);
          if (e) {
            const t = sts.indexOf(e.st) * NN + Math.floor(e.s.y * R) * WR + Math.floor(e.s.x * R);
            if (par[t] === -2) {
              par[t] = n;
              q.push(t);
            }
          }
          continue;
        }
      }
      const h = L.hasHeights ? L.heights[k] : 0;
      for (const [dx, dy] of D4) {
        const X = x + dx,
          Y = y + dy;
        if (X < 0 || Y < 0 || X >= WR || Y >= HR) continue;
        const e = s * NN + Y * WR + X;
        if (par[e] !== -2) continue;
        if (solid[s][Y * WR + X] && !solid[s][m]) continue;
        const px = (X + 0.5) / R,
          py = (Y + 0.5) / R;
        let good = true,
          sink = false;
        if (L.hasHeights && L.heights[((Y / R) | 0) * W + ((X / R) | 0)] - h > 0.3) continue;
        for (const [a, b] of [
          [-r, -r],
          [r, -r],
          [-r, r],
          [r, r],
        ]) {
          const c = Math.floor(py + b) * W + Math.floor(px + a);
          if (!cell[s][c]) {
            good = n === from && cell[s][Math.floor(py) * W + Math.floor(px)] === 1;
            break;
          }
          if (L.hasHeights && (L.heights[c] - h > 0.3 || L.ceilz[c] - Math.max(L.heights[c], h) < 0.75)) {
            const was = Math.floor((y + 0.5) / R + b) * W + Math.floor((x + 0.5) / R + a);
            const dep = (c, qx, qy) => r - Math.max((c % W) - qx, 0, qx - (c % W) - 1, ((c / W) | 0) - qy, qy - ((c / W) | 0) - 1);
            if (!(L.heights[was] - h > 0.3) || dep(c, px, py) > dep(was, (x + 0.5) / R, (y + 0.5) / R) + 1e-6 || (n !== from && !sunkN.has(n))) {
              good = false;
              break;
            }
            sink = true;
          }
        }
        if (good) {
          par[e] = n;
          q.push(e);
          if (sink) sunkN.add(e);
        }
      }
    }
    const first = new Map();
    q.forEach((n, i) => {
      const c = cellOf(n);
      if (!first.has(c)) first.set(c, i);
    });
    const path = (n) => {
      const o = [];
      for (; n >= 0; n = par[n]) o.push(n);
      return o.reverse();
    };
    return { path, order: q, first };
  };
  const goals = (hot = false) => {
    const f = flood(hot);
    const pos = f.first;
    let best = null;
    const put = (rank, n, o) => {
      const i = pos.get(n);
      if (i === undefined || skip(o.k)) return;
      const c = rank * 1e6 + i;
      if (!best || c < best.c) best = { c, cell: n, n: f.order[i], ...o };
    };
    sts.forEach((s, j) => {
      for (const t of things(s)) {
        if (!(t instanceof Pickup) || t.removed) continue;
        const d = PICKUPS[t.type] || {};
        if (d.ammo && !d.weapon && !d.backpack && Object.keys(d.ammo).every((k) => P.ammo[k] >= P.ammoMax[k])) continue;
        if ((d.health && P.health >= 85) || (d.armor && P.armor >= (d.max || 100) * 0.95)) continue;
        put(0, j * N + Math.floor(t.y) * W + Math.floor(t.x), { k: t, t, name: t.type });
      }
    });
    for (const { t, s } of trig) {
      if (t.fired && t.once) continue;
      const j = sts.indexOf(s);
      if (t.use) {
        if (S.t - (t.tried ?? -99) < 40 && !t.actions.some((a) => a.do === 'end')) continue;
        const end = t.actions.some((a) => a.do === 'end');
        for (const [dx, dy] of D4) put(end ? 3 : 1, j * N + (t.use[1] + dy) * W + t.use[0] + dx, { k: t, use: t.use, trig: t, name: t.id, end });
      } else if (t.rect && t.once)
        for (let y = t.rect[1]; y < t.rect[1] + t.rect[3]; y++)
          for (let x = t.rect[0]; x < t.rect[0] + t.rect[2]; x++) put(2, j * N + y * W + x, { k: t, name: t.id });
    }
    if (secrets)
      sts.forEach((s, j) => {
        for (const [c, d] of s.level.doors)
          if (d.secret && !d.found)
            for (const [dx, dy] of D4)
              put(2, j * N + c + dx + dy * W, { k: d, use: [c % W, (c / W) | 0], name: 'secret ' + (c % W) + ',' + ((c / W) | 0) });
      });
    // a boss still up: go to where it can be seen
    sts.forEach((s, j) => {
      for (const t of things(s))
        if (t instanceof Enemy && (t.def.boss || t.def.still) && t.alive && !t.shielded && t.awake)
          for (const n of f.first.keys()) {
            if (((n / N) | 0) !== j) continue;
            const x = ((n % N) % W) + 0.5,
              y = (((n % N) / W) | 0) + 0.5,
              d = Math.hypot(x - t.x, y - t.y);
            if (d > (t.def.boss ? 4 : 2.2) && d < (t.def.boss ? 9 : 5.5) && lineOfSight(s.level, x, y, t.x, t.y)) {
              put(2, n, { k: t, name: 'boss' });
              break;
            }
          }
    });
    if (best) best.path = f.path(best.n);
    else if (!hot) {
      const b = goals(true);
      if (b) S.hotUsed = (S.hotUsed || 0) + 1;
      return b;
    }
    return best;
  };
  let goal = null,
    tgt = null,
    react = 0,
    noise = 0,
    mark = [0, 0, 0, ''],
    kick = 0,
    ka = 0,
    lastFlood = -9,
    none = 0;
  const visT = (t, st) =>
    st
      ? w.crossSight(w.level, P.x, P.y, (P.viewZ || 0) + EYE, st.level, t.x, t.y, st.level.floorZ(t.x, t.y) + 0.55)
      : lineOfSight(w.level, P.x, P.y, t.x, t.y);
  const safe = (mx, my) => {
    const L = w.level,
      x = Math.floor(P.x + mx * 0.7),
      y = Math.floor(P.y + my * 0.7);
    if (!L.inside(x, y) || L.isWall(x, y)) return false;
    const k = y * W + x;
    return !FLOORS[L.floors[k]]?.damage && L.floorZ(x + 0.5, y + 0.5) >= L.floorZ(P.x, P.y) - 0.3;
  };
  for (let i = 0; i < 60 * maxT; i++) {
    S.t = i / 60;
    const inp = { ...NO_INPUT };
    S.storeys.add(w.storey.id);
    if (w.transit) {
      w.update(1 / 60, inp);
      goal = null;
      continue;
    }
    if (i % 6 === 0) {
      let b = null;
      for (const [ts, st] of [[w.things, null], ...w.neighbours().map((s) => [s.things, s])])
        for (const t of ts) {
          if (!(t instanceof Enemy) || !t.alive || t.shielded) continue;
          const d = Math.hypot(t.x - P.x, t.y - P.y);
          if (d > (t.def.boss ? 18 : 12)) continue;
          if (t.noHit > S.t) continue;
          const c = d + (st ? 3 : 0);
          if (b && c >= b.c) continue;
          if (visT(t, st)) b = { t, d, c, st };
        }
      if (b?.t !== tgt?.t) {
        react = 0.28;
        noise = (rnd() - 0.5) * 0.12;
        if (b) {
          b.t.hpSeen = b.t.hp;
          b.t.seenAt = S.t;
        }
      }
      tgt = b;
      if (tgt && S.t - tgt.t.seenAt > 6) {
        if (tgt.t.hp >= tgt.t.hpSeen) {
          tgt.t.noHit = S.t + 8;
          tgt = null;
        } else {
          tgt.t.hpSeen = tgt.t.hp;
          tgt.t.seenAt = S.t;
        }
      }
    }
    if (react > 0) react -= 1 / 60;
    let mx = 0,
      my = 0;
    if (tgt && tgt.t.alive) {
      const t = tgt.t,
        d = Math.hypot(t.x - P.x, t.y - P.y);
      if (i % 20 === 0) noise = (rnd() - 0.5) * 0.08;
      const a = Math.atan2(t.y - P.y, t.x - P.x) + noise,
        off = norm(a - P.angle);
      P.angle += Math.max(-0.09, Math.min(0.09, off));
      const lv = tgt.st ? tgt.st.level : w.level;
      P.pitch = Math.max(
        -60,
        Math.min(60, ((lv.floorZ(t.x, t.y) + (tgt.st ? lv.z - w.level.z : 0) + (t.def.boss && !t.def.still ? 0.8 : t.type === 'bos_hiveheart' ? 1 : 0.45) - (P.viewZ || 0) - EYE) / Math.max(0.5, d)) * PROJ),
      );
      const has = (id) => P.owned.has(id) && P.mag[id] + P.ammo[WEAPON_BY_ID[id].ammo] >= (WEAPON_BY_ID[id].perShot || 1);
      const big = t.def.hp > 200;
      const id =
        (d < 4
          ? ['wpn_dbl', 'wpn_shotgun', 'wpn_nailgun', 'wpn_rifle', 'wpn_pistol']
          : big
            ? ['wpn_rifle', 'wpn_nailgun', 'wpn_shotgun', 'wpn_pistol', 'wpn_dbl']
            : ['wpn_rifle', 'wpn_pistol', 'wpn_nailgun', 'wpn_shotgun', 'wpn_dbl']
        ).find(has) || 'wpn_axe';
      if (P.weapon !== id && !P.pending) inp.weaponSlot = WEAPON_BY_ID[id].slot;
      if (react <= 0 && Math.abs(off) < 0.14 && !(id === 'wpn_axe' && d > 1.3)) {
        inp.fire = true;
        inp.firePressed = i % 4 === 0;
      }
      const c = Math.cos(a),
        s = Math.sin(a),
        k = i % 110 < 55 ? 1 : -1;
      let opts = [];
      if (id === 'wpn_axe' && !tgt.st) opts = [[c, s]];
      else if (d < (t.def.boss ? 5 : 2.8) && !tgt.st)
        opts = [
          [-c, -s],
          [-s * k, c * k],
          [s * k, -c * k],
        ];
      else if (t.def.attack?.type !== 'melee' || t.def.alt)
        opts = [
          [-s * k, c * k],
          [s * k, -c * k],
        ];
      const o = opts.find(([x, y]) => safe(x, y));
      if (o) [mx, my] = o;
    } else P.pitch = 0;
    if (!tgt || (tgt.d > 8 && !tgt.t.def.boss) || (tgt.t.def.still && !tgt.t.def.boss && tgt.d > 6)) {
      if (!goal || goal.t?.removed || (goal.trig?.fired && goal.trig.once) || i - lastFlood > 45) {
        goal = goals();
        lastFlood = i;
      }
      if (!goal) {
        none++;
        if (none > 60 * 70) { // longer than it sets a goal aside for
          S.noway = { at: [w.storey.id, P.x.toFixed(1), P.y.toFixed(1)], hot: S.reachHot };
          break;
        }
      } else {
        none = 0;
        const g = goal,
          me = si();
        const L = w.level;
        let bi = -1,
          bd = 1e9;
        g.path.forEach((n, q) => {
          if (((n / NN) | 0) !== me) return;
          const [x, y] = posOf(n),
            d = Math.hypot(x - P.x, y - P.y);
          if (d < bd - 1e-6 || d < 0.07) {
            bd = Math.min(bd, d);
            bi = q;
          }
        });
        let n = g.path[bi + 1];
        if (n !== undefined && ((n / NN) | 0) !== me) n = g.path[bi];
        else if (n !== undefined) {
          const n2 = g.path[bi + 2];
          if (n2 !== undefined && ((n2 / NN) | 0) === me && n2 - n === n - g.path[bi] && bd < 0.12) n = n2;
        }
        if (bi < 0 || bd > 1.2) {
          goal = null;
        } else if (g.path[bi + 1] === undefined) {
          if (g.use) {
            P.angle = Math.atan2(g.use[1] + 0.5 - P.y, g.use[0] + 0.5 - P.x);
            if (i % 24 === 0) {
              inp.use = true;
              g.trig && !g.end && (g.trig.tried = S.t);
            }
            if (i % 240 > 120) {
              mx = Math.cos(P.angle) * 0.6;
              my = Math.sin(P.angle) * 0.6;
            }
          } else {
            const [gx, gy] = g.t ? [g.t.x, g.t.y] : posOf(g.n);
            mx = gx - P.x;
            my = gy - P.y;
            const l = Math.hypot(mx, my);
            if (l < 0.1) {
              gave.set(g.k, S.t + (g.name === 'boss' ? 4 : 60));
              goal = null;
            } else {
              mx /= l;
              my /= l;
            }
          }
        } else {
          const [nx, ny] = posOf(n);
          const a = Math.atan2(ny - P.y, nx - P.x);
          if (!tgt) P.angle += Math.max(-0.16, Math.min(0.16, norm(a - P.angle)));
          mx = Math.cos(a);
          my = Math.sin(a);
          // a closed door on the way, close by: face it and open it
          for (let q = bi; q < Math.min(bi + 5, g.path.length); q++) {
            const c = cellOf(g.path[q]);
            if (((c / N) | 0) !== me) break;
            const d = L.doors.get(c % N);
            if (d && !d.passable) {
              const dx = ((c % N) % W) + 0.5,
                dy = (((c % N) / W) | 0) + 0.5;
              P.angle = Math.atan2(dy - P.y, dx - P.x);
              if (d.target < 0.5 && i % 20 === 0) inp.use = true;
              if (Math.hypot(dx - P.x, dy - P.y) < 1) mx = my = 0;
              break;
            }
          }
        }
      }
      if (!tgt && P.def.mag && P.mag[P.weapon] < P.def.mag * 0.5) inp.reload = true;
    }
    // sidestep what's flying at it, once it has been in the air long enough to react to
    if (dodge) {
      let b = null;
      for (const q of w.things) {
        if (!(q instanceof Projectile) || q.owner !== 'enemy' || q.removed || q.age < 0.25) continue;
        const rx = P.x - q.x,
          ry = P.y - q.y,
          al = rx * q.dx + ry * q.dy;
        if (al < 0 || al > 6) continue;
        const off = rx * -q.dy + ry * q.dx;
        if (Math.abs(off) > 0.75) continue;
        if (!b || al < b.al) b = { q, al, off };
      }
      if (b) {
        const g = b.off >= 0 ? 1 : -1,
          ok = (k) => safe(-b.q.dy * k, b.q.dx * k),
          k = ok(g) ? g : ok(-g) ? -g : 0;
        if (k) {
          mx = -b.q.dy * k;
          my = b.q.dx * k;
        }
      }
    }
    // stuck: a goal and nobody to fight, yet no progress for 4 s
    const key = goal?.name || '';
    if (tgt || !goal || key !== mark[3] || Math.hypot(P.x - mark[0], P.y - mark[1]) > 0.6) {
      mark = [P.x, P.y, i, key];
    } else if (i - mark[2] > 240) {
      const e = `${key} at ${w.storey.id} ${P.x.toFixed(2)},${P.y.toFixed(2)} z${P.z}`;
      S.stuck.push(
        `${S.t.toFixed(0)}s ${e} near ${things(w.storey)
          .filter((t) => t.blocks && Math.hypot(t.x - P.x, t.y - P.y) < 1.3)
          .map((t) => t.type + ' ' + t.x.toFixed(1) + ',' + t.y.toFixed(1))
          .join(' ')}`,
      );
      gave.set(goal.k, S.t + (goal.end ? 5 : 60));
      kick = 50;
      ka = rnd() * 6.28;
      goal = null;
      mark = [P.x, P.y, i, ''];
    }
    if (kick > 0) {
      kick--;
      mx = Math.cos(ka + (kick >> 4));
      my = Math.sin(ka + (kick >> 4));
    }
    const c = Math.cos(P.angle),
      s = Math.sin(P.angle);
    inp.forward = mx * c + my * s;
    inp.strafe = -mx * s + my * c;
    if (debug && i % 180 === 0)
      console.log(
        S.t.toFixed(0),
        w.storey.id,
        P.x.toFixed(1),
        P.y.toFixed(1),
        'hp',
        P.health,
        'goal',
        goal?.name,
        'tgt',
        tgt && tgt.t.type + ' ' + tgt.d.toFixed(1) + (tgt.st ? ' other' : '') + ' hp' + tgt.t.hp,
        P.weapon,
        'k',
        w.kills,
      );
    w.update(1 / 60, inp);
    onTick?.(w, S);
    if (w.state === 'complete') {
      S.done = true;
      break;
    }
  }
  S.kills = w.kills;
  S.total = w.totalEnemies;
  S.secrets = w.secrets;
  S.secretsAll = sts.reduce((n, s) => n + s.level.secrets, 0);
  S.snap = P.snapshot();
  S.hp = P.health;
  S.unfired = trig.filter(({ t }) => !t.fired).map(({ t }) => t.id);
  S.at = [w.storey.id, P.x.toFixed(1), P.y.toFixed(1)];
  S.left = sts.flatMap((s) =>
    things(s)
      .filter((t) => t instanceof Enemy && t.alive)
      .map((t) => `${s.id[0]}:${t.type.slice(4)}@${t.x.toFixed(1)},${t.y.toFixed(1)}${t.awake ? '!' : ''}${t.hunting ? 'h' : ''}`),
  );
  S.world = w;
  return S;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: o } = parseArgs({
    options: {
      level: { type: 'string' },
      difficulty: { type: 'string', default: 'normal' },
      runs: { type: 'string', default: '1' },
      seed: { type: 'string', default: '1' },
      'no-dodge': { type: 'boolean' },
      debug: { type: 'boolean' },
    },
  });
  const files = LEVELS.filter((l) => !o.level || l.id.includes(o.level));
  if (!files.length) {
    console.error(`No campaign level matches "${o.level}".`);
    process.exit(1);
  }
  let failed = 0;
  for (let seed = +o.seed; seed < +o.seed + +o.runs; seed++) {
    let kit = null;
    for (const l of files) {
      const json = JSON.parse(readFileSync(new URL('../' + l.file, import.meta.url)));
      const r = play(json, { seed, kit, difficulty: o.difficulty, dodge: !o['no-dodge'], debug: o.debug });
      // gear carries over in a full run, as it does for a player
      kit = o.level ? null : r.snap;
      if (!r.done) failed++;
      console.log(
        `${l.id.padEnd(16)} seed ${seed}  ${r.done ? 'finished' : 'NOT FINISHED'} in ${r.t.toFixed(0)} s  deaths ${r.deaths}  damage ${r.dmg}  kills ${r.kills}/${r.total}  secrets ${r.secrets}/${r.secretsAll}`,
      );
      console.log(
        '  hurt by',
        Object.entries(r.by)
          .sort((a, b) => b[1] - a[1])
          .map(([k, v]) => `${k} ${v}`)
          .join(', ') || 'nothing',
      );
      if (r.deathAt) console.log('  died at', r.deathAt.slice(0, 8).join(' | '));
      if (!r.done) console.log('  stopped at', r.at.join(' '), 'triggers not fired:', r.unfired.join(', ') || 'none');
      for (const x of r.stuck.slice(0, 6)) console.log('  stuck', x);
    }
  }
  process.exitCode = failed ? 1 : 0;
}
