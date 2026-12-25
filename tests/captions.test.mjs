import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SOUND_ALIASES, SOUNDS } from '../src/audio/synth.js';
import { Captions, captionFor, direction } from '../src/game/captions.js';
import { ENEMIES, voiceOf } from '../src/game/defs.js';
import { textWidth } from '../src/engine/font.js';
import { readJson } from './helpers.mjs';

const player = { x: 10, y: 10, angle: 0 }; // facing east

test('every sound has words, or is left out on purpose', () => {
  const ids = new Set([...Object.keys(SOUNDS), ...Object.keys(SOUND_ALIASES), ...Object.keys(readJson('assets/audio/sounds.json')).filter((k) => !k.startsWith('music_'))]);
  for (const type of Object.keys(ENEMIES)) for (const k of ['wake', 'attack', 'pain', 'die']) ids.add(`${voiceOf(type)}_${k}`);
  for (const l of readJson('levels/index.json')) for (const m of JSON.stringify(readJson(l.file)).matchAll(/"do":"sound","id":"(\w+)"/g)) ids.add(m[1]);
  for (const id of ids) {
    const c = captionFor(id);
    assert.notEqual(c, undefined, `Add "${id}" to CAPTIONS in src/game/captions.js`);
    if (c) assert.ok(textWidth(`${c.text} (behind)`) < 150, `${id}: too long`);
  }
});

test('directions are the player\'s: y grows to the right when facing east', () => {
  assert.deepEqual([[15, 10], [10, 15], [10, 5], [5, 10]].map(([x, y]) => direction(player, x, y)), ['ahead', 'right', 'left', 'behind']);
});

test('a caption follows the player as they turn, and fades', () => {
  const c = new Captions(), p = { ...player };
  c.hear('zombie_wake', 5, 10, p);
  assert.equal(c.view(p)[0].text, 'Zombie growls (behind)');
  p.angle = Math.PI / 2; // turn right: it's on the right now
  assert.equal(c.view(p)[0].text, 'Zombie growls >');
  c.update(2); assert.equal(c.lines.length, 1);
  c.update(1); assert.equal(c.lines.length, 0);
});

test('repeats keep one line, out-of-earshot and silent sounds none, and danger outlasts the rest', () => {
  const c = new Captions();
  for (let i = 0; i < 5; i++) c.hear('raider_shot', 15, 10, player);
  assert.equal(c.lines.length, 1);
  c.hear('raider_shot', 5, 10, player);
  assert.equal(c.view(player).length, 2, 'another side is another line');
  assert.deepEqual(c.view({ x: 0, y: 10, angle: 0 }).map((l) => l.text), ['Gunfire'], 'until both are on the same side');
  c.hear('zombie_wake', 60, 10, player); c.hear('pistol', null, null, player); c.hear('zombie_pain', 12, 10, player);
  assert.equal(c.lines.length, 2);
  c.hear('door_open', 12, 10, player); c.hear('dog_wake', 12, 10, player); c.hear('scream', 12, 10, player);
  assert.ok(c.lines.length === 4 && c.lines.every((l) => l.threat), 'the door went first');
  c.clear(); c.hear('alarm', undefined, undefined, player);
  assert.equal(c.view(player)[0].text, 'Alarm blares', 'a sound with no place has no direction');
});
