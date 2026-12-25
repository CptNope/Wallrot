import assert from 'node:assert/strict';
import { test } from 'node:test';
import { average, gainTo, joinLoop, leadIn, LEVELS, loudest, targetLevel } from '../src/audio/mix.js';
import { SOUNDS } from '../src/audio/synth.js';
import { readJson } from './helpers.mjs';

const RATE = 8000;
const tone = (seconds, amp, f = 220) => Float32Array.from({ length: seconds * RATE }, (_, i) => Math.sin((i / RATE) * f * 2 * Math.PI) * (typeof amp === 'function' ? amp(i / RATE) : amp));
const near = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} is not ${b}`);

test('a recording is brought to its level, loud or quiet', () => {
  for (const amp of [0.9, 0.1]) {
    const s = tone(0.6, amp), g = gainTo(loudest([s], RATE), -16);
    near(loudest([s.map((v) => v * g)], RATE), -16, 0.1, `amp ${amp}`);
  }
  near(gainTo(-60, -10), 10 ** (12 / 20), 1e-6, 'a near-silent file is not blown up');
});

test('the pause before a sound is skipped, and a sound that starts at once is left alone', () => {
  near(leadIn([tone(1, (t) => (t < 0.5 ? 0.02 : 0.8))], RATE), 0.492, 0.005, 'late');
  assert.equal(leadIn([tone(0.5, 0.8)], RATE), 0);
});

test('music that fades out loops without a hole or a click', () => {
  const s = tone(40, (t) => 0.3 * Math.min(1, t / 3, (40 - t) / 4));
  const { begin, from, to } = joinLoop([s], RATE);
  const level = (t) => loudest([s.slice(t * RATE, (t + 0.2) * RATE)], RATE);
  for (let t = to - 3; t < to - 0.2; t += 0.2) assert.ok(level(t) > -22, `${t.toFixed(1)} s: ${level(t).toFixed(1)} dB`);
  assert.ok(begin < from && from < to && to <= 40);
  // Where it jumps back, the wave carries on from where it was.
  near(s[Math.round(to * RATE) - 1], s[Math.round(from * RATE) - 1], 0.02, 'the join');
});

test('a quiet passage in the middle of a track stays', () => {
  const { begin, to } = joinLoop([tone(60, (t) => (t > 20 && t < 35 ? 0.005 : 0.3))], RATE);
  assert.ok(begin === 0 && to === 60);
  near(average([tone(4, 0.3)], RATE), -13.5, 0.2, 'average');
});

test('the levels name real sounds, and guns are louder than doors', () => {
  const list = readJson('assets/audio/sounds.json');
  for (const id of Object.keys(LEVELS)) assert.ok(list[id] || SOUNDS[id], `no sound ${id}`);
  assert.ok(targetLevel('shotgun') > targetLevel('door_close') + 4);
  assert.ok(targetLevel('zombie_wake') > targetLevel('zombie_pain'));
});
