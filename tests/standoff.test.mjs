import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Enemy } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { generateFloor, generatorContext } from '../src/procgen/generate.js';
import { manifest, NO_INPUT, placeholderAssets, seeded } from './helpers.mjs';

const ctx = generatorContext(manifest);
const standoffs = (zone, depth, n = 40) => {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const json = generateFloor({ seed: `SO${zone}${depth}${i}`, zone, depth }, ctx);
    if (json.triggers.some((t) => t.id === 't_standoff')) out.push(json);
  }
  return out;
};

test('Scavenge floors with raiders sometimes have a standoff room; floors without raiders never do', () => {
  const z6 = standoffs('Z6', 2);
  assert.ok(z6.length >= 6 && z6.length <= 30, `${z6.length} of 40 Wall floors`);
  assert.equal(standoffs('Z7', 3, 20).length, 0, 'the Bloom has no raiders');
  for (const json of z6) {
    const t = json.triggers.find((x) => x.id === 't_standoff');
    const [rx, ry, rw, rh] = t.rect;
    const inRoom = (o) => o.x >= rx && o.x < rx + rw && o.y >= ry && o.y < ry + rh;
    const raiders = json.things.filter((o) => o.type.startsWith('enm_raider_') && inRoom(o));
    const bags = json.things.filter((o) => o.type === 'prp_sandbags' && inRoom(o));
    // At least two raiders dug in: each with sandbags in the next cell toward the other end.
    const dugIn = raiders.filter((o) => bags.some((b) => (b.x === o.x + 1 && b.y === o.y) || (b.x === o.x && b.y === o.y + 1)));
    assert.ok(dugIn.length >= 2, 'raiders behind sandbags');
    assert.ok(json.things.some((o) => o.id === 'sp_standoff' && inRoom(o)));
  }
});

test('walking into a standoff starts the fight without you', () => {
  let fought = 0, tried = 0;
  for (const json of standoffs('Z6', 2, 30).slice(0, 4)) {
    tried++;
    const w = new World(placeholderAssets(), json, { god: true, rand: seeded(3) });
    const [rx, ry, rw, rh] = json.triggers.find((x) => x.id === 't_standoff').rect;
    const inRoom = (o) => o.x >= rx && o.x < rx + rw && o.y >= ry && o.y < ry + rh;
    // Stand just inside the room, then do nothing.
    const door = (() => { for (let y = ry; y < ry + rh; y++) for (let x = rx; x < rx + rw; x++) if (!w.level.blocks(x, y) && (x === rx || y === ry)) return [x + 0.5, y + 0.5]; return [rx + 0.5, ry + 0.5]; })();
    w.player.x = door[0]; w.player.y = door[1];
    const before = w.kills;
    for (let i = 0; i < 60 * 20; i++) w.update(1 / 60, NO_INPUT);
    const raidersLeft = w.things.filter((t) => t instanceof Enemy && t.alive && t.faction === 'raider' && inRoom(t)).length;
    if (w.kills > before || raidersLeft < json.things.filter((o) => o.type.startsWith('enm_raider_') && inRoom(o)).length) fought++;
  }
  assert.ok(tried > 0);
  assert.ok(fought >= Math.ceil(tried / 2), `the two sides fought in ${fought} of ${tried} rooms`);
});
