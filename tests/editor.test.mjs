import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decodeGrid, Level } from '../src/engine/level.js';
import { validateLevel } from '../src/engine/validate.js';
import { EditorLevel, formatLevel } from '../src/editor/model.js';
import { manifest, readJson } from './helpers.mjs';

const ids = new Set(manifest.assets.map((a) => a.id));

for (const file of ['levels/z1_main_street.json', 'levels/z2_overpass.json']) {
  test(`${file}: loads and saves without changing the level`, () => {
    const original = readJson(file);
    const ed = new EditorLevel(original);
    const saved = JSON.parse(formatLevel(ed.toJSON()));
    const a = new Level(original), b = new Level(saved);
    for (const layer of ['walls', 'floors', 'ceilings']) assert.deepEqual(b[layer], a[layer], layer);
    assert.deepEqual(saved.things, original.things);
    assert.deepEqual(saved.triggers, original.triggers);
    assert.deepEqual(saved.lights, original.lights);
    assert.deepEqual(saved.walls.legend, original.walls.legend, 'legend characters are kept');
    assert.deepEqual(saved.walls.rows, original.walls.rows);
    assert.deepEqual(Object.keys(saved), Object.keys(original), 'key order is kept');
  });
}

test('a blank level is valid apart from having no exit', () => {
  const json = EditorLevel.blank({ w: 12, h: 10 });
  const errors = validateLevel(json, ids).filter((p) => p.severity === 'error');
  assert.deepEqual(errors, []);
});

test('painting, rectangles and flood fill', () => {
  const ed = new EditorLevel(EditorLevel.blank({ w: 10, h: 8 }));
  ed.set('walls', 3, 3, 'tex_z1_brick_a');
  assert.equal(ed.get('walls', 3, 3), 'tex_z1_brick_a');
  assert.equal(ed.fillRect('walls', 5, 2, 6, 3, 'tex_z1_shutter'), 4);
  const filled = ed.floodFill('floors', 1, 1, 'flr_wood');
  assert.equal(filled, 80, 'the whole floor layer is one connected area');
  const json = ed.toJSON();
  const walls = decodeGrid(json.walls, 10, 8);
  assert.equal(walls[3 * 10 + 3], 'tex_z1_brick_a');
  assert.equal(Object.values(json.walls.legend).length, 3, 'one legend entry per wall type used');
});

test('undo and redo restore whole edits', () => {
  const ed = new EditorLevel(EditorLevel.blank({ w: 8, h: 6 }));
  ed.checkpoint();
  ed.fillRect('walls', 2, 2, 4, 3, 'tex_z1_brick_a');
  ed.checkpoint();
  ed.addThing('enm_shambler', 2.3, 1.6);
  assert.equal(ed.things.length, 2);
  ed.undo();
  assert.equal(ed.things.length, 1);
  assert.equal(ed.get('walls', 3, 2), 'tex_z1_brick_a');
  ed.undo();
  assert.equal(ed.get('walls', 3, 2), null);
  ed.redo();
  ed.redo();
  assert.equal(ed.things.length, 2);
});

test('things snap: doors to cells, everything else to quarter cells', () => {
  const ed = new EditorLevel(EditorLevel.blank());
  const door = ed.addThing('int_door_metal', 4.8, 2.2);
  assert.deepEqual([door.x, door.y], [4, 2]);
  assert.match(door.id, /^door_\d+$/);
  const z = ed.addThing('enm_runner', 3.62, 5.4);
  assert.deepEqual([z.x, z.y], [3.5, 5.5]);
  ed.addThing('ed_player_start', 6.5, 6.5);
  assert.equal(ed.things.filter((t) => t.type === 'ed_player_start').length, 1, 'only one player start');
  assert.equal(ed.thingAt(4.5, 2.5), door);
});

test('resize keeps the top-left and drops things outside', () => {
  const ed = new EditorLevel(EditorLevel.blank({ w: 10, h: 10 }));
  ed.addThing('enm_shambler', 8.5, 8.5);
  ed.resize(6, 12);
  assert.equal(ed.toJSON().walls.rows.length, 12);
  assert.equal(ed.toJSON().walls.rows[0].length, 6);
  assert.equal(ed.things.some((t) => t.type === 'enm_shambler'), false);
});

test('the formatter never alters text inside strings', () => {
  const ed = new EditorLevel(EditorLevel.blank());
  const t = ed.addTrigger([1, 1, 2, 2]);
  t.actions = [{ do: 'message', text: 'He said "run": now, "go",' }];
  const back = JSON.parse(formatLevel(ed.toJSON()));
  assert.equal(back.triggers[0].actions[0].text, 'He said "run": now, "go",');
});

test('storeys: the editor adds one, pairs stairwells across it, and saves both storeys', () => {
  const ed = new EditorLevel(EditorLevel.blank({ w: 12, h: 10 }));
  const down = ed.addThing('ed_stairs', 9.5, 4.5);
  assert.equal(down.to, '', 'no partner yet');
  ed.addStorey('Second floor');
  assert.equal(ed.cur, 1);
  assert.equal(ed.things.length, 0, 'a new storey starts empty');
  assert.equal(ed.get('walls', 0, 0), 'tex_z0_conc_a', 'and walled in');
  const up = ed.addThing('ed_stairs', 9.5, 4.5);
  assert.equal(up.to, down.id);
  assert.equal(down.to, up.id, 'the first stairwell points back');
  ed.setStorey(0);
  assert.ok(ed.things.includes(down), 'switching storeys switches what is edited');
  const json = JSON.parse(formatLevel(ed.toJSON()));
  assert.equal(json.storeys.length, 1);
  assert.equal(json.storeys[0].name, 'Second floor');
  assert.deepEqual(json.storeys[0].things, [up]);
  assert.equal(json.storeys[0].walls.rows.length, 10);
  const errors = validateLevel(json, ids).filter((p) => p.severity === 'error');
  assert.deepEqual(errors, []);
  // Round trip: load what was saved and get the same file again.
  const again = new EditorLevel(json);
  assert.equal(formatLevel(again.toJSON()), formatLevel(json));
  // Undo keeps you on the storey you were on, and resize resizes every storey.
  again.setStorey(1);
  again.checkpoint();
  again.resize(14, 10);
  again.undo();
  assert.equal(again.cur, 1);
  again.resize(14, 11);
  assert.deepEqual([again.storeys[0].grids.walls.length, again.storeys[1].grids.walls.length], [154, 154]);
});
