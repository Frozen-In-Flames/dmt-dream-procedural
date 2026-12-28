'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('../src/aql-map.js');
const { generateScene } = require('../src/engine.js');

test('energy landscape is deterministic with a zero valley floor at the optimum', () => {
  const m1 = A.makeEnergyModel('frozen-in-flames');
  const m2 = A.makeEnergyModel('frozen-in-flames');
  assert.deepStrictEqual(m1.optimum, m2.optimum);
  assert.strictEqual(m1.energyAt(m1.optimum), 0);
  assert.ok(m1.energyAt([0, 0, 0, 0, 0, 0]) > 0.1);
  assert.ok(m1.energyAt([1, 1, 1, 1, 1, 1]) > 0.1);
  // Couplings are real: the surface is not separable per axis.
  assert.ok(m1.couplings.some((c) => Math.abs(c.j_ij) > 0.05));
});

test('landscape map argmin sits at the optimum slice', () => {
  const m = A.makeEnergyModel('alpha');
  const map = A.landscapeMap(m, 48, 36);
  assert.strictEqual(map.cells.length, 36);
  assert.strictEqual(map.cells[0].length, 48);
  assert.ok(Math.abs(map.argmin.x - m.optimum[0]) <= 1.5 / 47, `x ${map.argmin.x} vs ${m.optimum[0]}`);
  assert.ok(Math.abs(map.argmin.y - m.optimum[1]) <= 1.5 / 35, `y ${map.argmin.y} vs ${m.optimum[1]}`);
  assert.ok(map.min < 0.01 && map.max > map.min);
});

test('optimum flags bracket the valley at the threshold', () => {
  const m = A.makeEnergyModel('beta');
  const map = A.landscapeMap(m, 48, 36);
  const flags = A.optimumFlags(map, 0.04);
  assert.ok(flags.x.lo <= flags.center.x && flags.center.x <= flags.x.hi);
  assert.ok(flags.y.lo <= flags.center.y && flags.center.y <= flags.y.hi);
  assert.ok(flags.x.span > 0 && flags.x.span < 1);
  assert.ok(flags.y.span > 0 && flags.y.span < 1);
  // One cell past each flag (where it exists) energy exceeds the limit.
  const { ix, iy } = map.argmin;
  const xLoIx = Math.round(flags.x.lo * 47), xHiIx = Math.round(flags.x.hi * 47);
  if (xLoIx > 0) assert.ok(map.cells[iy][xLoIx - 1] > flags.limit);
  if (xHiIx < 47) assert.ok(map.cells[iy][xHiIx + 1] > flags.limit);
});

test('GP is certain at observed points and EI orders candidates', () => {
  const m = A.makeEnergyModel('gamma');
  const X = [[0.2, 0.3, 0.4, 0.5, 0.6, 0.7], [0.8, 0.7, 0.6, 0.5, 0.4, 0.3]];
  const y = X.map((u) => m.energyAt(u));
  const gp = new A.GaussianProcess().fit(X, y);
  const at = gp.predict(X[0]);
  assert.ok(Math.abs(at.mean - y[0]) < 0.01, `mean ${at.mean} vs ${y[0]}`);
  assert.ok(at.sd < 0.05, `sd at observed point ${at.sd}`);
  const far = gp.predict([0.5, 0.05, 0.95, 0.05, 0.95, 0.05]);
  assert.ok(far.sd > at.sd);
  const best = Math.min(...y);
  assert.ok(A.expectedImprovement(best - 0.1, 0.05, best) >
            A.expectedImprovement(best + 0.2, 0.05, best));
  assert.strictEqual(A.expectedImprovement(best + 0.1, 0, best), 0);
});

test('Bayesian search path beats same-budget random search and is deterministic', () => {
  let wins = 0;
  const seeds = ['frozen-in-flames', 'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta'];
  for (const s of seeds) {
    const m = A.makeEnergyModel(s);
    const b = A.bayesianSearch(m, 40, s);
    const r = A.randomSearch(m, 40, s);
    if (b.bestEnergy < r.bestEnergy) wins++;
    assert.strictEqual(b.path.length, 40);
    assert.strictEqual(b.path[0].phase, 'seed-design');
    assert.strictEqual(b.path[39].phase, 'bayesian');
    // Best-so-far never rises along the path.
    for (let i = 1; i < b.path.length; i++) assert.ok(b.path[i].best <= b.path[i - 1].best);
  }
  assert.strictEqual(wins, seeds.length, `bayesian won ${wins}/${seeds.length}`);
  const m = A.makeEnergyModel('frozen-in-flames');
  assert.deepStrictEqual(A.bayesianSearch(m, 40, 'frozen-in-flames').path,
                         A.bayesianSearch(m, 40, 'frozen-in-flames').path);
});

test('qubit chain carries one qubit per dream parameter with coupling links', () => {
  const m = A.makeEnergyModel('delta');
  const chain = A.qubitChain(m, m.optimum);
  assert.strictEqual(chain.qubits.length, A.PARAMS.length);
  assert.strictEqual(chain.links.length, A.PARAMS.length - 1);
  chain.qubits.forEach((q, i) => {
    assert.strictEqual(q.param, A.PARAMS[i].key);
    assert.ok(q.theta >= 0 && q.theta <= Math.PI);
    assert.ok(q.excitation >= 0 && q.excitation <= 1);
    const norm = Math.hypot(q.bloch.x, q.bloch.y, q.bloch.z);
    assert.ok(Math.abs(norm - 1) < 0.01, `bloch norm ${norm}`);
  });
  chain.links.forEach((l, i) => {
    assert.strictEqual(l.from, i); assert.strictEqual(l.to, i + 1);
    assert.ok(Number.isFinite(l.coupling));
  });
});

test('optimizer derives a stable dream seed that actually dreams', () => {
  const o1 = A.optimizeDreamSeed('frozen-in-flames', 40);
  const o2 = A.optimizeDreamSeed('frozen-in-flames', 40);
  assert.strictEqual(o1.derivedSeed, o2.derivedSeed);
  assert.ok(o1.derivedSeed.startsWith('frozen-in-flames~aql~'));
  assert.ok(o1.energy < 0.01, `polished energy ${o1.energy}`);
  assert.ok(o1.energy <= o1.searchBestEnergy);
  for (const p of A.PARAMS) {
    assert.ok(o1.params[p.key] >= p.lo && o1.params[p.key] <= p.hi, p.key);
  }
  const scene = generateScene(o1.derivedSeed, 1, 0);
  assert.ok(scene.biome && scene.entities.length >= 3 && scene.forms.length >= 40);
  assert.deepStrictEqual(generateScene(o1.derivedSeed, 1, 0), scene);
});

test('no quantum speedup is claimed anywhere in the module surface', () => {
  assert.match(A.DISCLAIMER, /no quantum speedup is claimed/);
  assert.match(A.DISCLAIMER, /Nothing here runs on quantum hardware/);
  const o = A.optimizeDreamSeed('eta', 24);
  assert.strictEqual(o.disclaimer, A.DISCLAIMER);
});
