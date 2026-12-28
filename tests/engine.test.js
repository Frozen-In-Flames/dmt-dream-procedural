'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { generateScene, linkThrough, DiaryGraph, replay } = require('../src/engine.js');

test('same seed + day + link reproduces identical scene (deterministic)', () => {
  assert.deepStrictEqual(generateScene('aries', 1, 0), generateScene('aries', 1, 0));
});
test('different seeds produce different dreams', () => {
  assert.notDeepStrictEqual(generateScene('aries', 1, 0), generateScene('other', 1, 0));
});
test('scene is fully procedural: forms, entities, palette, diary, axes in range', () => {
  const s = generateScene('frozen', 3, 2);
  assert.ok(s.forms.length >= 42 && s.entities.length >= 3 && s.palette.length === 5);
  assert.ok(s.diary.length > 40);
  for (const v of [s.axes.lucidity, s.axes.valence]) assert.ok(v >= -1 && v <= 1);
  for (const e of s.entities) assert.ok(e.linkSeed && e.name && e.kind);
});
test('touching an entity links to a new deterministic scene', () => {
  const s = generateScene('link-me', 1, 0);
  const next = linkThrough(s, s.entities[0].id);
  assert.strictEqual(next.linkIndex, 1);
  assert.notStrictEqual(next.seed, s.seed);
  assert.deepStrictEqual(next, linkThrough(s, s.entities[0].id));
  assert.throws(() => linkThrough(s, 'nope'), /unknown entity/);
});
test('diary graph records nodes, edges, stats and round-trips', () => {
  const g = new DiaryGraph();
  let s = generateScene('diary', 1, 0); g.record(s);
  s = linkThrough(s, s.entities[0].id); g.record(s, s.entities[0].name);
  const stats = g.stats();
  assert.strictEqual(stats.scenes, 2); assert.strictEqual(stats.links, 1);
  const restored = DiaryGraph.deserialize(g.serialize());
  assert.deepStrictEqual(restored.stats(), stats);
});
test('op log replay reproduces the exact dream path', () => {
  const ops = [{ op: 'link', entityId: 'e0' }, { op: 'nextDay' }, { op: 'link', entityId: 'e1' }];
  const a = replay('golden', ops), b = replay('golden', ops);
  assert.strictEqual(a.length, 4);
  assert.deepStrictEqual(a.map((s) => s.seed + s.biome), b.map((s) => s.seed + s.biome));
  assert.strictEqual(a[2].day, 2);
});
test('many seeds yield varied biomes (not one static room)', () => {
  const biomes = new Set();
  for (let i = 0; i < 200; i++) biomes.add(generateScene('seed-' + i, 1, 0).biome);
  assert.ok(biomes.size >= 6, `only ${biomes.size} biomes`);
});
