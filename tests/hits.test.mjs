import assert from 'node:assert/strict';
import { test } from 'node:test';
import { P } from '../src/engine/color.js';
import { Renderer } from '../src/engine/renderer.js';
import { Hud } from '../src/game/hud.js';
import { World } from '../src/game/world.js';
import { placeholderAssets, readJson } from './helpers.mjs';

const assets = placeholderAssets();

function setup() {
  const w = new World(assets, readJson('levels/z1_main_street.json'), {}), hud = new Hud(), r = new Renderer();
  w.time = 5; w.player.angle = 0;
  /** The middle of the red mark, from the crosshair, or null when there is none. */
  const mark = () => {
    r.buf.fill(0);
    hud.drawHits(r.buf, w.player, w.time);
    let n = 0, sx = 0, sy = 0;
    r.buf.forEach((c, i) => { if (c === P('b3')) { n++; sx += (i % 384) - 192; sy += Math.floor(i / 384) - 92; } });
    return n ? { n, x: sx / n, y: sy / n } : null;
  };
  /** Hurt from this far ahead and to the right of the player (who looks east, so right is +y). */
  const hit = (ahead, right) => w.player.damage(3, w, { x: w.player.x + ahead, y: w.player.y + right });
  return { w, hud, mark, hit };
}

test('a hit shows which way it came from', () => {
  for (const [ahead, right, ok] of [[3, 0, (m) => m.y < -35], [-3, 0, (m) => m.y > 35], [0, 3, (m) => m.x > 35], [0, -3, (m) => m.x < -35]]) {
    const { mark, hit } = setup();
    assert.equal(mark(), null);
    hit(ahead, right);
    assert.ok(ok(mark()), `${ahead}, ${right}`);
  }
});

test('the mark keeps pointing at the spot as you turn, then goes', () => {
  const { w, mark, hit } = setup();
  hit(0, 3);
  mark();
  w.player.angle = Math.PI / 2; // now facing it
  assert.ok(mark().y < -35);
  w.time += 1.2;
  assert.equal(mark(), null);
});

test('two attackers get two marks, the same one hitting twice gets one', () => {
  const { w, hud, mark, hit } = setup();
  hit(3, 0); mark(); w.time += 0.2; hit(-3, 0); mark(); w.time += 0.2; hit(-3, 0.1); mark();
  assert.equal(hud.hits.length, 2);
});

test('damage from nowhere in particular has no mark', () => {
  const { w, mark, hit } = setup();
  hit(3, 0);
  w.time += 2;
  w.player.damage(3, w); // a toxic floor
  assert.equal(mark(), null);
});
