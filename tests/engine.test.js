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
  assert.throws(() => linkThrough(s, 'nope'), /unknown link target/);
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

const { stepPlayer, collide, entityPositionsAt, quadrant } = require('../src/engine.js');

test('first-person step is heading-relative; run is faster; strafe is lateral', () => {
  const s = generateScene('move', 1, 0);
  const p0 = { x: 0, z: 14, yaw: 0, pitch: 0 };
  const fwd = stepPlayer(p0, { forward: 1, dt: 0.016 }, s);
  assert.ok(fwd.z < 14 && Math.abs(fwd.x) < 0.001, 'forward moves -Z at yaw 0');
  const run = stepPlayer(p0, { forward: 1, run: true, dt: 0.016 }, s);
  assert.ok(run.z < fwd.z, 'run covers more ground');
  const strafe = stepPlayer(p0, { strafe: 1, dt: 0.016 }, s);
  assert.ok(strafe.x > 0 && Math.abs(strafe.z - 14) < 0.001);
  const turned = stepPlayer({ ...p0, yaw: Math.PI / 2 }, { forward: 1, dt: 0.016 }, s);
  assert.ok(turned.x < 0, 'forward follows heading');
});

test('collision with anything links: form, gate, entity, boundary; hazard wakes', () => {
  const s = generateScene('collide', 2, 1);
  const f = s.forms[0];
  assert.strictEqual(collide(s, { x: f.x, z: f.z }).kind, 'form');
  const g = s.gates[0];
  assert.strictEqual(collide(s, { x: g.x, z: g.z }).kind, 'gate');
  const e = s.entities[0];
  assert.strictEqual(collide(s, { x: e.x, z: e.z }).kind, 'entity');
  assert.strictEqual(collide(s, { x: 500, z: 0 }).kind, 'boundary');
  if (s.hazards.length) assert.strictEqual(collide(s, { x: s.hazards[0].x, z: s.hazards[0].z }).kind, 'hazard');
  // Every collider is a valid deterministic link target.
  for (const target of [f, g, e]) {
    const next = linkThrough(s, target.id);
    assert.strictEqual(next.linkIndex, s.linkIndex + 1);
    assert.deepStrictEqual(next, linkThrough(s, target.id));
  }
});

test('spawn clearing: no instant link at dream start across seeds', () => {
  for (let i = 0; i < 60; i++) {
    const s = generateScene('spawn-' + i, 1 + (i % 9), i % 5);
    assert.strictEqual(collide(s, { x: 0, z: 14 }, entityPositionsAt(s, 0)), null, `seed ${i}`);
  }
});

test('mutation grows with days; sound pattern and quadrant are generated', () => {
  const early = generateScene('mut', 1, 0), late = generateScene('mut', 30, 0);
  assert.ok(late.mutation > early.mutation);
  assert.strictEqual(early.sound.pattern.length, 16);
  assert.ok(early.sound.pattern.some((n) => n !== null));
  assert.strictEqual(quadrant({ valence: 0.5, lucidity: -0.5 }), 'bright-still');
  assert.strictEqual(early.quadrant, quadrant(early.axes));
  assert.strictEqual(early.dreamSeconds, 600);
});

test('entities roam deterministically; 16 place archetypes recur', () => {
  const s = generateScene('roam', 4, 2);
  assert.deepStrictEqual(entityPositionsAt(s, 12.5), entityPositionsAt(s, 12.5));
  assert.notDeepStrictEqual(entityPositionsAt(s, 0), entityPositionsAt(s, 30));
  const biomes = new Set();
  for (let i = 0; i < 400; i++) biomes.add(generateScene('place-' + i, 1, 0).biome);
  assert.ok(biomes.size >= 12, `only ${biomes.size} places`);
});

const { scanTarget } = require('../src/engine.js');
test('notice/scan finds the faced thing, ignores what is behind', () => {
  const s = generateScene('scan', 1, 0);
  const e = s.entities[0];
  const toward = Math.atan2(-(e.x - 0), -(e.z - 14));
  const hit = scanTarget(s, { x: 0, z: 14, yaw: toward }, [e]);
  if (Math.hypot(e.x, e.z - 14) <= 36) { assert.ok(hit); assert.ok(hit.label.includes(e.name)); }
  const away = scanTarget(s, { x: 0, z: 14, yaw: toward + Math.PI }, [e]);
  assert.ok(!away || !away.label.includes(e.name), 'entity behind is not scanned');
});
