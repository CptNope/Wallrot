import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Projectile } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { placeholderAssets, readJson } from './helpers.mjs';

const assets = placeholderAssets();

/** Fly one shot at the player from 2.5 cells away; the effect it leaves, and the damage it did. */
function hit(extra) {
  const w = new World(assets, readJson('levels/z1_main_street.json'), {});
  w.things.length = 0;
  const p = w.player, health = p.health;
  const [dx, dy] = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([x, y]) => [0.5, 1, 1.5, 2, 2.5].every((k) => !w.level.blocks(Math.floor(p.x - x * k), Math.floor(p.y - y * k))));
  const shot = new Projectile({ fx: 'fx_acid_spit', hitFx: 'fx_acid_splash', x: p.x - dx * 2.5, y: p.y - dy * 2.5, dx, dy, speed: 5, damage: [5, 5], owner: 'enemy', ...extra }, assets);
  w.things.push(shot);
  for (let i = 0; i < 90 && !shot.removed; i++) shot.update(1 / 60, w);
  const fx = w.things.find((t) => t.type === shot.hitFx);
  return { fx, gap: Math.hypot(fx.x - p.x, fx.y - p.y), hurt: health - p.health };
}

test('acid that hits you splashes in front of your eyes, not inside them', () => {
  const { gap, hurt } = hit({});
  assert.ok(hurt > 0, 'it still hurts');
  assert.ok(gap >= 0.89 && gap < 1, `splash ${gap.toFixed(2)} cells away`);
});

test('a firebomb still burns where it lands', () => {
  assert.ok(hit({ hitFx: 'fx_fire_loop', fire: 3 }).gap < 0.45);
});
