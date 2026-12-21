import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Pickup, Prop } from '../src/game/entities.js';
import { World } from '../src/game/world.js';
import { miniLevel, placeholderAssets, seeded } from './helpers.mjs';

const room = (things) => miniLevel([
  '##########',
  '#........#',
  '##########',
], { things: [{ type: 'ed_player_start', x: 1.5, y: 1.5, angle: 0 }, ...things] });

const smash = (w, crate) => { for (let i = 0; i < 5 && !crate.removed; i++) crate.damage(10, w); };

test('a crate takes a few hits, bursts with a crack and a cloud of dust', () => {
  const w = new World(placeholderAssets(), room([{ type: 'prp_crate', x: 5.5, y: 1.5, drops: null }]));
  const crate = w.things.find((t) => t instanceof Prop);
  assert.ok(crate.shootable && crate.blocks);
  crate.damage(10, w);
  assert.ok(!crate.removed, 'one pistol shot does not break it');
  smash(w, crate);
  assert.ok(crate.removed);
  assert.ok(w.events.some((e) => e.id === 'crate_break'));
  assert.ok(w.things.some((t) => t.type === 'fx_ceiling_dust'));
  assert.ok(!w.things.some((t) => t instanceof Pickup), 'drops: null leaves nothing');
});

test('a level can name what a crate holds; otherwise it is a chance of ammo', () => {
  const w = new World(placeholderAssets(), room([{ type: 'prp_crate', x: 5.5, y: 1.5, drops: 'pkp_medkit' }]));
  smash(w, w.things.find((t) => t instanceof Prop));
  assert.deepEqual(w.things.filter((t) => t instanceof Pickup).map((t) => t.type), ['pkp_medkit']);
  let dropped = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const r = new World(placeholderAssets(), room([{ type: 'prp_crate', x: 5.5, y: 1.5 }]), { rand: seeded(seed) });
    smash(r, r.things.find((t) => t instanceof Prop));
    const p = r.things.filter((t) => t instanceof Pickup);
    assert.ok(p.length <= 1);
    if (p.length) { dropped++; assert.match(p[0].type, /^pkp_(ammo|bandage)/); }
  }
  assert.ok(dropped > 12 && dropped < 36, `about 60% drop something (${dropped} of 40)`);
});

test('a pipe bomb breaks crates; a level preloads what its crates can hold', () => {
  const w = new World(placeholderAssets(), room([{ type: 'prp_crate', x: 5.5, y: 1.5, drops: null }]));
  w.explode(5.0, 1.5, [80, 80], 2.5);
  assert.ok(w.things.every((t) => !(t instanceof Prop) || t.removed), 'blown apart');
  const ids = World.assetIds(room([{ type: 'prp_crate', x: 5.5, y: 1.5, drops: 'pkp_medkit' }]));
  assert.ok(ids.includes('pkp_ammo_shells') && ids.includes('pkp_medkit'));
});
