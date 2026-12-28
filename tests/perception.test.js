'use strict';
const test = require('node:test');
const assert = require('node:assert');
const P = require('../src/perception.js');
const { generateScene } = require('../src/engine.js');

const scene = generateScene('frozen-in-flames', 1, 0);
const deep = () => { // a state at transformed perception
  let s = P.createState();
  for (let i = 0; i < 12; i++) s = P.record(s, 'link');
  for (let i = 0; i < 6; i++) s = P.record(s, 'notice');
  s = P.record(s, 'wake');
  return s;
};

test('blueprint completeness: 20 effects, six systems, five chapters, five levels', () => {
  assert.equal(P.EFFECTS.length, 20);
  assert.equal(new Set(P.EFFECTS.map((e) => e.id)).size, 20);
  assert.equal(new Set(P.EFFECTS.map((e) => e.param)).size, 20);
  for (const sys of Object.keys(P.SYSTEMS)) {
    assert.ok(P.EFFECTS.some((e) => e.system === sys), `system ${sys} has effects`);
  }
  assert.equal(P.CHAPTERS.length, 5);
  assert.deepEqual(P.CHAPTERS.map((c) => c.name),
    ['The Threshold', 'The Infinite', 'The Other', 'The Self', 'The Return']);
  assert.equal(P.LEVELS.length, 5);
  for (const e of P.EFFECTS) {
    assert.ok(e.mechanic.length > 20, `${e.id} states its mechanic`);
    assert.ok(e.level >= 0 && e.level <= 4 && e.chapter >= 1 && e.chapter <= 5);
  }
});

test('perception progression is earned by noticing and linking, monotonic', () => {
  let s = P.createState();
  assert.equal(P.levelFor(s), 0);
  assert.equal(P.chapterFor(s), 1);
  let last = 0;
  for (let i = 0; i < 30; i++) {
    s = P.record(s, i % 3 ? 'link' : 'notice');
    assert.ok(P.levelFor(s) >= last, 'level never regresses');
    last = P.levelFor(s);
  }
  assert.equal(P.levelFor(s), 4);
  assert.equal(P.chapterFor(s), 5);
});

test('effects are gated by perception level', () => {
  const fresh = P.createState();
  const ego = P.EFFECTS.find((e) => e.id === 'ego');
  assert.equal(P.effectIntensity(ego, fresh, scene, P.normalizeSettings({})), 0);
  assert.ok(P.effectIntensity(ego, deep(), scene, P.normalizeSettings({})) > 0);
});

test('accessibility: reduce effects scales intensity, calm kills flashing', () => {
  const s = deep();
  const full = P.frameParams(s, scene, {});
  const reduced = P.frameParams(s, scene, { reduceEffects: 0.8 });
  assert.ok(reduced.fractal < full.fractal);
  assert.ok(reduced.network < full.network);
  const calm = P.frameParams(s, scene, { calm: true });
  assert.equal(calm.flashScale, 0);
  assert.ok(calm.motionScale < 1);
  assert.ok(calm.absurdity < full.absurdity);
  const noFlash = P.frameParams(s, scene, { reduceFlashing: true });
  assert.equal(noFlash.flashScale, 0);
  assert.ok(noFlash.fractal > 0, 'flashing switch alone keeps other effects');
});

test('frame params: all 20 effects land in bounded concrete parameters', () => {
  const p = P.frameParams(deep(), scene, {});
  for (const e of P.EFFECTS) {
    assert.ok(e.id in p.intensities, `${e.id} intensity present`);
    assert.ok(p.intensities[e.id] >= 0 && p.intensities[e.id] <= 1);
  }
  assert.ok(p.timeScale > 0.3 && p.timeScale < 2);
  assert.ok(p.recursion >= 0 && p.recursion <= 3);
  assert.ok(p.identityFragments >= 0 && p.identityFragments <= 4);
  assert.ok(p.memoryOrbs >= 0 && p.memoryOrbs <= 6);
  assert.equal(p.level, 4); assert.equal(p.chapter, 5);
});

test('emotion state machine follows the blueprint table', () => {
  assert.equal(P.emotionalState({ valence: -0.9, lucidity: 0.8 }).name, 'fear');
  assert.equal(P.emotionalState({ valence: -0.9, lucidity: -0.5 }).name, 'sadness');
  assert.equal(P.emotionalState({ valence: 0.9, lucidity: 0.9 }).name, 'wonder');
  assert.equal(P.emotionalState({ valence: 0.9, lucidity: 0 }).name, 'joy');
  assert.equal(P.emotionalState({ valence: 0, lucidity: 0 }).name, 'peace');
  assert.equal(P.emotionalState({ valence: 0, lucidity: 0.9 }).name, 'confusion');
});

test('existential fear and transcendence are driven by the dream axes', () => {
  const s = deep();
  const heavy = { ...scene, axes: { valence: -1, lucidity: 0.5 } };
  const bright = { ...scene, axes: { valence: 1, lucidity: 1 } };
  assert.ok(P.frameParams(s, heavy, {}).fearVignette > P.frameParams(s, bright, {}).fearVignette);
  assert.ok(P.frameParams(s, bright, {}).transcendence > P.frameParams(s, heavy, {}).transcendence);
});

test('afterglow only exists after waking, then fades as the new dream links', () => {
  const before = P.frameParams(deep(), scene, {}); // deep() woke once
  let s = P.createState();
  for (let i = 0; i < 12; i++) s = P.record(s, 'link');
  assert.equal(P.frameParams(s, scene, {}).afterglow, 0, 'no wake, no afterglow');
  assert.ok(before.afterglow > 0);
});

test('ineffability glyphs are deterministic and learnable', () => {
  assert.equal(P.glyphFor('Vey the watcher'), P.glyphFor('Vey the watcher'));
  assert.notEqual(P.glyphFor('Vey the watcher'), P.glyphFor('Ondine the gardener'));
  assert.ok(P.glyphFor('anything').length >= 5);
});

test('settings normalization clamps and calm implies all reductions', () => {
  const s = P.normalizeSettings({ reduceEffects: 7 });
  assert.equal(s.reduceEffects, 1);
  const calm = P.normalizeSettings({ calm: true });
  assert.ok(calm.reduceFlashing && calm.reduceMotion && calm.reduceEffects >= 0.8);
});

test('first minutes: five effects visible in the first room, all twenty by score 14', () => {
  // A stranger opening the demo must see claims working immediately,
  // not after a dashboard session. Fresh state, default scene:
  const fresh = P.frameParams(P.createState(), scene, {});
  const visibleFresh = Object.entries(fresh.intensities).filter(([, v]) => v > 0.15);
  assert.ok(visibleFresh.length >= 5,
    `at least five effects perceptible at spawn, got ${visibleFresh.map(([k]) => k)}`);
  // Six notices and four links is a few minutes of play, and waking
  // once (button/hazard/timer) completes the set:
  let s = P.createState();
  for (let i = 0; i < 6; i++) s = P.record(s, 'notice');
  for (let i = 0; i < 4; i++) s = P.record(s, 'link');
  s = P.record(s, 'wake');
  const deep = P.frameParams(s, scene, {});
  assert.equal(deep.level, 4);
  for (const [id, v] of Object.entries(deep.intensities)) {
    assert.ok(v > 0.15, `${id} perceptible by score 14 (got ${v})`);
  }
  // Conditional peaks: fear in heavy dreams, transcendence bright+vivid.
  const heavy = P.frameParams(s, { ...scene, axes: { valence: -1, lucidity: 0.8 } }, {});
  const bright = P.frameParams(s, { ...scene, axes: { valence: 1, lucidity: 1 } }, {});
  assert.ok(heavy.fearVignette > 0.5, 'fear constricts in a heavy dream');
  assert.ok(bright.transcendence > 0.5, 'transcendence peaks bright and vivid');
  // Accessibility still scales the raised baselines down.
  const calm = P.frameParams(s, scene, { calm: true });
  assert.ok(calm.fractal < deep.fractal * 0.3, 'calm mode stills the raised baseline');
  assert.equal(calm.flashScale, 0);
});

test('every effect names how a player sees it; next framework is surfaced', () => {
  for (const e of P.EFFECTS) {
    assert.ok(e.trigger && e.trigger.length > 25, `${e.id} states its trigger`);
  }
  const info = P.nextLevelInfo(P.createState());
  assert.equal(info.level, 0);
  assert.equal(info.remaining, P.LEVEL_THRESHOLDS[1]);
  let s = P.createState();
  for (let i = 0; i < 6; i++) s = P.record(s, 'notice');
  for (let i = 0; i < 4; i++) s = P.record(s, 'link');
  assert.equal(P.nextLevelInfo(s).nextAt, null, 'all frameworks revealed at score 14');
});

test('chapter transition fires exactly when a framework is crossed', () => {
  let s = P.createState();
  assert.equal(P.chapterTransition(s, P.record(s, 'notice')), null,
    'one notice stays in chapter 1');
  s = P.record(s, 'notice');
  const ch2 = P.chapterTransition(s, P.record(s, 'notice'));
  assert.equal(ch2.id, 2);
  assert.equal(ch2.name, 'The Infinite');
  // Earning everything crosses each chapter once, in order, never back.
  const seen = [];
  let state = P.createState();
  for (const e of ['notice', 'notice', 'link', 'link', 'link', 'link', 'link', 'wake', 'link']) {
    const next = P.record(state, e);
    const ch = P.chapterTransition(state, next);
    if (ch) seen.push(ch.id);
    state = next;
  }
  assert.deepEqual(seen, [2, 3, 4, 5]);
  assert.equal(P.chapterTransition(state, state), null, 'no moment without a crossing');
});
