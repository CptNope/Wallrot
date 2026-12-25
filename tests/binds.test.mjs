import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ACTIONS, DEFAULT_BINDS, keyName, rebind, refuse, resolveBinds } from '../src/engine/binds.js';

globalThis.addEventListener ??= () => {};
globalThis.document ??= { addEventListener() {} };
const { Input } = await import('../src/engine/input.js');

test('every action has a name and a default key that is allowed, and no key does two things', () => {
  assert.deepEqual(Object.keys(ACTIONS).sort(), Object.keys(DEFAULT_BINDS).sort());
  const all = Object.values(DEFAULT_BINDS).flat();
  assert.equal(new Set(all).size, all.length);
  for (const c of all) assert.equal(refuse(c), null, c);
});

test('Ctrl can\'t be a game key: Ctrl+W while walking forward closes the tab', () => {
  for (const c of ['ControlLeft', 'AltLeft', 'MetaLeft', 'F5', 'Enter', 'Digit3', '', undefined]) assert.ok(refuse(c), String(c));
  assert.deepEqual(resolveBinds({ fire: ['ControlLeft'] }).fire, [], 'nor from an old or edited save');
});

test('a new key replaces the old ones and leaves whatever had it', () => {
  const one = rebind(null, 'use', 'KeyR');
  assert.deepEqual(one, { use: ['KeyR'], reload: [] });
  const b = resolveBinds(one);
  assert.deepEqual([b.use, b.reload, b.forward], [['KeyR'], [], ['KeyW', 'ArrowUp']]);
  assert.deepEqual(resolveBinds(rebind(null, 'fire', 'ArrowUp')).forward, ['KeyW'], 'its other key stays');
  assert.deepEqual(resolveBinds(rebind(one, 'use', 'KeyR')).use, ['KeyR'], 'the same key again');
});

test('malformed settings fall back to the defaults', () => {
  for (const bad of [null, undefined, 'x', { fire: 'KeyF' }, { nope: ['KeyA'] }]) assert.deepEqual(resolveBinds(bad), { ...DEFAULT_BINDS });
});

test('the game listens to the chosen keys and forgets the old ones', () => {
  const input = new Input({ addEventListener() {} });
  input.setBinds({ fire: ['KeyG'] });
  input.down.add('KeyF');
  assert.equal(input.snapshot().fire, false);
  input.down.add('KeyG'); input.pressed.add('KeyG');
  const s = input.snapshot();
  assert.ok(s.fire && s.firePressed);
  input.pressed.add('Enter');
  assert.equal(input.snapshot().enter, true, 'Enter always goes on');
  input.pressed.add('KeyV'); input.consume('video');
  assert.equal(input.was('video'), false);
});

test('key names read as they do on the keyboard', () => {
  assert.deepEqual(['KeyW', 'ShiftLeft', 'ArrowUp', 'Space', 'Numpad5', 'BracketLeft', 'Digit9'].map((c) => keyName(c)), ['W', 'Left Shift', 'Up', 'Space', 'Numpad 5', '[', '9']);
  assert.equal(keyName('KeyW', new Map([['KeyW', 'z']])), 'Z', 'the letter printed on a French keyboard');
});

test('Reduce flashing: lights stay lit, no muzzle flash, a fainter red', async () => {
  const { flickerFrame, setCalm } = await import('../src/engine/assets.js');
  const frames = () => Array.from({ length: 400 }, (_, i) => flickerFrame(i / 12, 3, 2));
  assert.ok(frames().some((f) => f > 0));
  setCalm(true);
  try { assert.ok(frames().every((f) => f === 0)); } finally { setCalm(false); }
});
