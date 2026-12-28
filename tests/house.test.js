'use strict';
const test = require('node:test');
const assert = require('node:assert');
const H = require('../src/house.js');
const P = require('../src/perception.js');
const { generateScene } = require('../src/engine.js');

const scene = generateScene('frozen-in-flames', 1, 0);
const house = () => H.generateHouse(scene.seed, scene.day, scene.linkIndex, scene);
const deepState = () => {
  let s = P.createState();
  for (let i = 0; i < 12; i++) s = P.record(s, 'link');
  for (let i = 0; i < 6; i++) s = P.record(s, 'notice');
  return P.record(s, 'wake');
};

test('house generation is deterministic, seeded, and complete', () => {
  const a = house(), b = house();
  assert.deepEqual(a, b);
  assert.ok(a.rooms.length >= 4);
  assert.ok(a.paintings.length >= 11, 'paintings on both walls plus the far frame');
  assert.ok(a.doors.some((d) => d.far), 'a far door threshold exists');
  assert.ok(a.doors.filter((d) => !d.far).length >= 4, 'side doors can rearrange');
  assert.ok(a.props.length >= 7);
  assert.equal(a.entities.length, scene.entities.length, 'scene inhabitants move indoors');
  for (const p of a.paintings) assert.ok(H.PAINTING_STATES.includes(p.state));
  const other = H.generateHouse('another-seed', 1, 0, generateScene('another-seed', 1, 0));
  assert.notDeepEqual(
    a.paintings.map((p) => p.linkSeed), other.paintings.map((p) => p.linkSeed));
});

test('no combat, no enemies, no weapons, no health: stability bends space instead', () => {
  const a = house();
  const keys = JSON.stringify(Object.keys(a)).toLowerCase();
  for (const banned of ['enemy', 'weapon', 'health', 'damage', 'combat']) {
    assert.ok(!keys.includes(banned), `house has no ${banned}`);
  }
  const calm = H.stabilityFor({ mutation: 0, links: 0, notices: 10, valence: 1 });
  const bent = H.stabilityFor({ mutation: 0.9, links: 12, notices: 0, valence: -1 });
  assert.ok(calm > bent, 'stability falls as mutation and links accumulate');
  assert.ok(bent >= 0.08 && calm <= 1);
});

test('behind-you mutations only ever target the unobserved', () => {
  let a = house();
  // Walk the hall, turning as we go; every planned op must name a
  // target outside the view direction at planning time.
  const poses = [
    { x: 0, z: 14, yaw: 0 }, { x: 0, z: 4, yaw: 0 }, { x: 2, z: -6, yaw: Math.PI },
    { x: -2, z: -16, yaw: Math.PI / 2 }, { x: 0, z: -24, yaw: -Math.PI / 2 },
    { x: 0, z: 10, yaw: Math.PI }, { x: 3, z: -2, yaw: 2.4 }, { x: -3, z: -12, yaw: -2.1 },
  ];
  let planned = 0;
  poses.forEach((player, i) => {
    const op = H.planMutation(a, player, i);
    if (!op) return;
    planned++;
    assert.ok(op.viewDot < 0.25, `op ${i} target is unobserved (dot ${op.viewDot})`);
    const target = [...a.paintings, ...a.doors].find((t) => t.id === op.targetId);
    if (target) assert.equal(H.isObserved(player, target), false);
    a = H.applyOp(a, op);
  });
  assert.ok(planned >= 5, 'the house keeps changing behind the player');
});

test('when everything changeable is watched, nothing changes', () => {
  const a = house();
  // Compress every changeable thing into the cone the player faces.
  for (const p of a.paintings) { p.x = 0; p.z = -10; }
  for (const d of a.doors) { d.x = 0; d.z = -12; }
  for (const room of a.rooms) { room.z0 = -14; room.z1 = -8; }
  const player = { x: 0, z: 14, yaw: 0 };
  assert.equal(H.planMutation(a, player, 0), null);
});

test('seeded ops replay exactly: seed + op log rebuilds the run', () => {
  const initial = house();
  let live = initial;
  const ops = [];
  const poses = [
    { x: 0, z: 14, yaw: 0 }, { x: 0, z: 0, yaw: Math.PI },
    { x: 1, z: -10, yaw: 0 }, { x: -1, z: -20, yaw: Math.PI },
    { x: 0, z: 8, yaw: -Math.PI / 2 }, { x: 2, z: -4, yaw: Math.PI / 2 },
  ];
  poses.forEach((player, i) => {
    const op = H.planMutation(live, player, i);
    assert.ok(op, `pose ${i} plans an op`);
    ops.push(op);
    live = H.applyOp(live, op);
  });
  const replayed = H.replayHouse(initial, ops);
  assert.deepEqual(replayed, live, 'replay from the initial house is exact');
  assert.deepEqual(replayed.opLog, ops, 'every mutation is recorded in the op log');
  // Planning is deterministic: same house, pose, and index, same op.
  assert.deepEqual(H.planMutation(initial, poses[0], 0), ops[0]);
  // Applying is pure: the initial house never changed.
  assert.equal(initial.opLog.length, 0);
});

test('painting ops change state, motif, and distortion; door ops relocate', () => {
  const a = house();
  const painting = a.paintings[0];
  const changed = H.applyOp(a, {
    op: 'house-mutation', index: 0, kind: 'painting', targetId: painting.id,
    to: { state: 'melted', hue: 12, motif: 'eye', distortion: 0.9, tilt: 0.1 },
  });
  const after = changed.paintings.find((p) => p.id === painting.id);
  assert.equal(after.state, 'melted');
  assert.equal(after.motif, 'eye');
  assert.ok(after.distortion > painting.distortion);
  assert.notEqual(a.paintings[0].state === 'melted' && a.paintings[0].motif === 'eye', true,
    'original painting untouched');
  const door = a.doors.find((d) => !d.far);
  const moved = H.applyOp(a, {
    op: 'house-mutation', index: 1, kind: 'door', targetId: door.id,
    to: { wall: door.wall === 'west' ? 'east' : 'west', x: door.wall === 'west' ? 7.2 : -7.2, z: -3, open: true, hue: 200 },
  });
  const doorAfter = moved.doors.find((d) => d.id === door.id);
  assert.notEqual(doorAfter.wall, door.wall);
  assert.equal(doorAfter.z, -3);
  assert.throws(() => H.applyOp(a, { op: 'house-mutation', kind: 'painting', targetId: 'nope', to: {} }));
});

test('the same house flips horror to wonder with valence, ambiguous between', () => {
  const dread = H.moodFor({ valence: -1, lucidity: 0.8 });
  const wonder = H.moodFor({ valence: 1, lucidity: 1 });
  const between = H.moodFor({ valence: 0, lucidity: 0 });
  assert.equal(dread.name, 'dread');
  assert.equal(wonder.name, 'wonder');
  assert.equal(between.name, 'ambiguity');
  assert.ok(dread.dread > dread.wonder);
  assert.ok(wonder.wonder > wonder.dread);
  assert.ok(between.dread > 0 && between.wonder > 0, 'both readings present at once');
  assert.ok(between.ambiguity > dread.ambiguity);
  assert.ok(wonder.saturation > dread.saturation, 'wonder saturates, dread mutes');
  assert.ok(dread.constriction > wonder.constriction, 'dread constricts the space');
  // Same seed, same architecture; only the axes decide the reading.
  const heavy = H.generateHouse('same-house', 1, 0,
    { ...scene, seed: 'same-house', axes: { valence: -1, lucidity: 0.8 } });
  const bright = H.generateHouse('same-house', 1, 0,
    { ...scene, seed: 'same-house', axes: { valence: 1, lucidity: 1 } });
  assert.deepEqual(heavy.paintings.map((p) => p.id), bright.paintings.map((p) => p.id));
  assert.equal(heavy.mood.name, 'dread');
  assert.equal(bright.mood.name, 'wonder');
});

test('all 20 effects act inside the house, bounded', () => {
  const a = house();
  const perc = P.frameParams(deepState(),
    { ...scene, axes: { valence: 0.6, lucidity: 0.8 } }, {});
  const frame = H.houseFrameParams(a, perc, {});
  assert.deepEqual(Object.keys(frame.effects).sort(),
    P.EFFECTS.map((e) => e.id).sort(), 'every effect present in the house');
  for (const [id, v] of Object.entries(frame.effects)) {
    assert.ok(v >= 0 && v <= 1, `${id} bounded`);
  }
  assert.ok(frame.fractalLattice > 0, 'fractal lattice on the walls');
  assert.ok(frame.recursiveFrames >= 1, 'recursive frames in the paintings');
  assert.ok(frame.memoryOrbs >= 1, 'memory orbs in the hall');
  assert.ok(frame.selves >= 1, 'other selves present');
  assert.ok(frame.corridorWarp > 0, 'stability loss bends the corridor');
  assert.ok(frame.mood.question.length > 10, 'the house asks its question');
});

test('accessibility scaling stills the house: calm, reduce, flashing, motion', () => {
  const a = house();
  const perc = P.frameParams(deepState(), scene, {});
  const full = H.houseFrameParams(a, perc, {});
  const reduced = H.houseFrameParams(a, perc, { reduceEffects: 0.9 });
  assert.ok(reduced.fractalLattice < full.fractalLattice);
  assert.ok(reduced.overloadDensity < full.overloadDensity);
  assert.ok(reduced.mutationInterval > full.mutationInterval,
    'behind-you changes slow down as effects reduce');
  const calm = H.houseFrameParams(a, perc, { calm: true });
  assert.equal(calm.flashScale, 0);
  assert.ok(calm.motionScale < 1);
  assert.ok(calm.corridorWarp < full.corridorWarp, 'calm straightens the corridor');
  const noFlash = H.houseFrameParams(a, perc, { reduceFlashing: true });
  assert.equal(noFlash.flashScale, 0);
  assert.ok(noFlash.fractalLattice > 0, 'flashing switch alone keeps the lattice');
});

test('walls hold, doors and paintings link, the stairwell wakes', () => {
  const a = house();
  const clamped = H.clampToHouse(a, { x: 99, z: -99, yaw: 0 });
  assert.equal(clamped.x, a.bounds.maxX);
  assert.equal(clamped.z, a.bounds.minZ);
  const far = a.doors.find((d) => d.far);
  const doorHit = H.collideHouse(a, { x: far.x, z: a.bounds.minZ + 0.4, yaw: 0 }, []);
  assert.equal(doorHit.kind, 'door');
  assert.ok(doorHit.linkSeed, 'door carries its link seed');
  const painting = a.paintings[0];
  const paintHit = H.collideHouse(a,
    { x: Math.sign(painting.x) * a.bounds.maxX, z: painting.z, yaw: 0 }, []);
  assert.ok(paintHit && paintHit.linkSeed, 'touching a painting links');
  if (a.hazards.length) {
    const hz = a.hazards[0];
    assert.equal(H.collideHouse(a, { x: hz.x, z: hz.z, yaw: 0 }, []).kind, 'hazard');
  }
  assert.equal(H.collideHouse(a, { x: 0, z: 14, yaw: 0 }, []), null,
    'spawn foyer is clear: the dream never links instantly');
});

test('noticing inside the house reads paintings, doors, and inhabitants', () => {
  const a = house();
  const far = a.doors.find((d) => d.far);
  const hit = H.scanHouse(a, { x: far.x, z: far.z + 12, yaw: 0 }, []);
  assert.ok(hit, 'the far door or far painting is noticed');
  assert.ok(hit.distance > 0 && hit.detail.length > 10);
  const behind = H.scanHouse(a, { x: 0, z: 14, yaw: Math.PI }, []);
  assert.ok(!behind || behind.label !== 'the far door', 'you cannot notice behind you');
});

test('entering the house is seeded; the threshold always starts inside', () => {
  assert.equal(H.shouldEnterHouse(scene, true), true);
  const interior = { ...scene, archetype: 'interior' };
  assert.equal(H.shouldEnterHouse(interior), true);
  assert.equal(H.shouldEnterHouse(scene), H.shouldEnterHouse(scene), 'seeded, stable');
});

test('mutation cue names where the change happened, body-relative', () => {
  const a = house();
  const player = { x: 0, z: 14, yaw: 0 }; // spawn, facing the far door (-Z)
  const south = a.paintings.find((p) => p.wall === 'south');
  const behind = H.mutationCue(a,
    { op: 'house-mutation', kind: 'painting', targetId: south.id }, player);
  assert.match(behind.direction, /behind you/, 'foyer painting is behind the spawn');
  assert.match(behind.text, /^A painting changed behind you/);
  assert.ok(behind.distance > 0 && Math.abs(behind.bearing) > Math.PI / 2);
  // Turn around and the same painting is ahead: the cue follows the body.
  const turned = H.mutationCue(a,
    { op: 'house-mutation', kind: 'painting', targetId: south.id },
    { ...player, yaw: Math.PI });
  assert.match(turned.direction, /ahead of you|to your/);
  assert.ok(Math.abs(turned.bearing) < Math.PI / 2, 'turned around, it is in front of the body');
  // A planned op always cues to its unobserved target, whatever the kind.
  for (const yaw of [0, 1.3, Math.PI, -2.2]) {
    const p = { x: 0, z: 2, yaw };
    const op = H.planMutation(a, p);
    if (!op) continue;
    const cue = H.mutationCue(H.applyOp(a, op), op, p);
    assert.equal(cue.targetId, op.targetId);
    assert.ok(cue.text.length > 18 && cue.distance >= 0);
    assert.ok(Math.abs(cue.bearing) > 0.2, 'cue never claims an unobserved change is dead ahead');
  }
  assert.equal(H.mutationCue(a, { kind: 'painting', targetId: 'nope' }, player), null);
});
