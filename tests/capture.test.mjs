import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SHOTS } from '../tools/capture/shots.js';
import { REELS } from '../tools/capture/reels.js';
import { ROOT } from './helpers.mjs';

test('every capture job has a kind, a title and a script (or a page)', () => {
  for (const [id, s] of Object.entries(SHOTS)) {
    assert.ok(['still', 'page', 'clip', 'audio'].includes(s.kind), `${id}: kind ${s.kind}`);
    assert.ok(s.title, `${id}: no title`);
    assert.ok(s.kind === 'page' ? s.url : typeof s.run === 'function', `${id}: nothing to run`);
    if (s.kind === 'clip' || s.kind === 'audio') assert.ok(s.seconds > 0, `${id}: no length`);
  }
});

test('the short videos only cut from clips, screenshots and slides that exist', () => {
  for (const [id, r] of Object.entries(REELS)) {
    assert.ok(r.segments.length, id);
    for (const seg of r.segments) {
      assert.ok(seg.seconds > 0, `${id}: a segment without a length`);
      if (seg.clip) {
        assert.equal(SHOTS[seg.clip]?.kind, 'clip', `${id}: ${seg.clip} isn't a clip job`);
        assert.ok((seg.from || 0) + seg.seconds <= SHOTS[seg.clip].seconds + 0.05, `${id}: ${seg.clip} is only ${SHOTS[seg.clip].seconds} s`);
      }
      if (seg.still) assert.ok(SHOTS[seg.still] && SHOTS[seg.still].kind !== 'clip', `${id}: no screenshot ${seg.still}`);
      if (seg.slide) assert.ok(existsSync(join(ROOT, seg.slide)), `${id}: missing ${seg.slide}`);
      for (const c of seg.captions || []) {
        const text = Array.isArray(c) ? c[0] : c;
        for (const line of text.split('|')) assert.ok(line.length <= 22, `${id}: "${line}" is too long for one line at ×6`);
        assert.match(text, /^[ -~]+$/, `${id}: "${text}" has a character the game font doesn't have`);
      }
    }
    if (r.music) assert.equal(SHOTS[r.music]?.kind, 'audio', `${id}: no audio job ${r.music}`);
  }
});

test('the press page links only to files that are in the repo', () => {
  const html = readFileSync(join(ROOT, 'press/index.html'), 'utf8');
  const local = [...html.matchAll(/(?:src|href|poster)="\.\.\/([^"#]+)"/g)].map((m) => m[1]).filter((p) => p && !p.endsWith('/') && !p.includes('${'));
  assert.ok(local.length > 20);
  for (const p of local) assert.ok(existsSync(join(ROOT, p)), `press/index.html links to ${p}, which isn't there`);
  for (const m of html.matchAll(/\['(s\d\d_[a-z0-9_]+)'/g)) {
    assert.ok(existsSync(join(ROOT, `promo/screenshots/${m[1]}.png`)), `missing screenshot ${m[1]}`);
    assert.ok(existsSync(join(ROOT, `promo/screenshots/thumbs/${m[1]}.jpg`)), `missing thumbnail ${m[1]}`);
  }
});

test('audio on a capture clock: scheduled by the clock, and voices free up by time, not by events', async () => {
  const { AudioSystem } = await import('../src/audio/audio.js');
  const a = new AudioSystem();
  const started = [];
  const node = () => ({ connect: (n) => n, disconnect() {}, gain: { value: 1, setTargetAtTime() {} }, pan: { value: 0 } });
  a.ctx = { state: 'suspended', currentTime: 0, createBufferSource: () => ({ ...node(), playbackRate: { value: 1 }, start: (t) => started.push(t) }),
    createGain: node, createStereoPanner: node, createBuffer: () => ({ copyToChannel() {}, duration: 0.5 }) };
  a.sfxBus = a.reverbIn = node();
  a.clock = 2.5;
  a.buffer = () => ({ duration: 0.5, getChannelData: () => new Float32Array(100).fill(0.5) });
  assert.ok(a.ready, 'an offline capture is ready without a running context');
  a.play('pistol');
  assert.deepEqual(started, [2.5], 'starts at the capture clock, not the context time');
  for (let i = 0; i < 40; i++) { a.clock = 3 + i * 0.001; a.last.clear(); a.play('pistol'); }
  assert.equal(started.length, 1 + 28, 'never more than 28 voices at once');
  a.clock = 10;
  a.play('shotgun');
  assert.equal(started.length, 30, 'voices that have finished by the clock free up');
});
