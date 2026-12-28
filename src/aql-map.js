// AQL dream map — the IBM Quantum AQL visualization geometry, adapted
// to dream-seed tuning.
//
// Origin: AQL (MPS/TEBD Bayesian quantum control, run on IBM Quantum
// hardware) mapped a control problem as an energy landscape, walked a
// Bayesian search path across it, and bracketed the optimum with flags,
// beside a qubit chain. That geometry transfers directly to procedural
// dream tuning, where each candidate seed is an evaluation and the
// quality surface is coupled and rippled with local minima.
//
// What this is: original classical code. Nothing here runs on quantum
// hardware, there is no IBM or Qiskit dependency, and no quantum
// speedup is claimed. The label is quantum-inspired, stated plainly.
// The energy model is an analytic stand-in for dream quality (lucidity,
// valence, mutation, tempo, fog, gravity couplings), not a measurement
// of a generated scene; the derived seed it returns is what actually
// dreams, through the engine's generateScene.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.AQLMap = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DISCLAIMER = 'Classical quantum-inspired optimization in the AQL map geometry. ' +
    'Nothing here runs on quantum hardware and no quantum speedup is claimed.';

  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    const s = String(str);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const round = (n, d = 6) => Math.round(n * 10 ** d) / 10 ** d;
  const clamp01 = (n) => Math.max(0, Math.min(1, n));

  // The dream parameter sheet the map tunes. x/y of the visible map are
  // valence and lucidity, the same axes as the diary graph.
  const PARAMS = [
    { key: 'valence', label: 'valence (heavy to bright)', lo: -1, hi: 1 },
    { key: 'lucidity', label: 'lucidity (still to vivid)', lo: -1, hi: 1 },
    { key: 'mutation', label: 'mutation', lo: 0, hi: 0.92 },
    { key: 'tempo', label: 'tempo', lo: 0.5, hi: 1.8 },
    { key: 'fog', label: 'fog', lo: 0.15, hi: 0.6 },
    { key: 'gravity', label: 'gravity', lo: 0.4, hi: 1.3 },
  ];
  const DIM = PARAMS.length;
  const toUnit = (p, i) => (p - PARAMS[i].lo) / (PARAMS[i].hi - PARAMS[i].lo);
  const fromUnit = (u, i) => PARAMS[i].lo + clamp01(u) * (PARAMS[i].hi - PARAMS[i].lo);
  function paramsFromUnit(u) {
    const out = {};
    PARAMS.forEach((p, i) => { out[p.key] = round(fromUnit(u[i], i), 4); });
    return out;
  }

  // Ising-style coupled energy over the unit hypercube: a quadratic bowl
  // at a seed-derived optimum, pairwise couplings so the axes cannot be
  // tuned independently, and sinusoidal ripples so local minima are
  // real. Energy 0 is the valley floor.
  function makeEnergyModel(seedInput) {
    const r = rng(hashSeed('aql-dream|' + String(seedInput)));
    const optimum = Array.from({ length: DIM }, () => 0.18 + r() * 0.64);
    const weights = Array.from({ length: DIM }, () => 0.7 + r() * 0.9);
    const couplings = [];
    for (let i = 0; i < DIM; i++) for (let j = i + 1; j < DIM; j++) {
      couplings.push({ i, j, j_ij: (r() - 0.5) * 0.55 });
    }
    const ripples = Array.from({ length: DIM }, () => ({
      amp: 0.015 + r() * 0.03, freq: 2 + Math.floor(r() * 3), phase: r() * Math.PI * 2,
    }));
    function energyAt(u) {
      let e = 0;
      const d = u.map((v, i) => clamp01(v) - optimum[i]);
      for (let i = 0; i < DIM; i++) e += weights[i] * d[i] * d[i];
      for (const c of couplings) e += c.j_ij * d[c.i] * d[c.j];
      for (let i = 0; i < DIM; i++) {
        const rp = ripples[i];
        // Ripples are centered on the optimum so the valley floor is 0
        // there; away from it they carve real local minima.
        e += rp.amp * (1 - Math.cos(rp.freq * Math.PI * 2 * d[i] + rp.phase * d[i])) *
          Math.exp(-6 * d[i] * d[i]);
      }
      return round(Math.max(0, e));
    }
    return { seed: String(seedInput), optimum, weights, couplings, ripples, energyAt };
  }

  // The map made visible: a 2D slice over valence (x) and lucidity (y),
  // remaining parameters held at the given unit point (default optimum).
  function landscapeMap(model, nx = 48, ny = 36, hold) {
    const base = (hold || model.optimum).slice();
    const cells = [];
    let min = Infinity, max = -Infinity, argmin = null;
    for (let iy = 0; iy < ny; iy++) {
      const row = [];
      for (let ix = 0; ix < nx; ix++) {
        const u = base.slice();
        u[0] = nx === 1 ? 0.5 : ix / (nx - 1);
        u[1] = ny === 1 ? 0.5 : iy / (ny - 1);
        const e = model.energyAt(u);
        row.push(e);
        if (e < min) { min = e; argmin = { ix, iy, x: u[0], y: u[1], energy: e }; }
        if (e > max) max = e;
      }
      cells.push(row);
    }
    return { nx, ny, cells, min, max, argmin, xKey: PARAMS[0].key, yKey: PARAMS[1].key };
  }

  // Optimum flags: walk outward from the best cell along each map axis
  // until energy rises past best + threshold. The flag span is the width
  // of the valley a dreamer can move inside without leaving the good
  // region, the same bracket the AQL map drew.
  function optimumFlags(map, threshold = 0.04) {
    const { nx, ny, cells, argmin } = map;
    const limit = argmin.energy + threshold;
    let xLo = argmin.ix, xHi = argmin.ix, yLo = argmin.iy, yHi = argmin.iy;
    while (xLo > 0 && cells[argmin.iy][xLo - 1] <= limit) xLo--;
    while (xHi < nx - 1 && cells[argmin.iy][xHi + 1] <= limit) xHi++;
    while (yLo > 0 && cells[yLo - 1][argmin.ix] <= limit) yLo--;
    while (yHi < ny - 1 && cells[yHi + 1][argmin.ix] <= limit) yHi++;
    const ux = (ix) => (nx === 1 ? 0.5 : ix / (nx - 1));
    const uy = (iy) => (ny === 1 ? 0.5 : iy / (ny - 1));
    return {
      threshold, limit: round(limit),
      x: { lo: round(ux(xLo), 4), hi: round(ux(xHi), 4), span: round(ux(xHi) - ux(xLo), 4) },
      y: { lo: round(uy(yLo), 4), hi: round(uy(yHi), 4), span: round(uy(yHi) - uy(yLo), 4) },
      center: { x: round(argmin.x, 4), y: round(argmin.y, 4), energy: argmin.energy },
    };
  }

  // --- Gaussian-process surrogate (RBF kernel, Cholesky solve) ---
  function cholesky(A) {
    const n = A.length, L = Array.from({ length: n }, () => new Array(n).fill(0));
    for (let i = 0; i < n; i++) {
      for (let j = 0; j <= i; j++) {
        let s = A[i][j];
        for (let k = 0; k < j; k++) s -= L[i][k] * L[j][k];
        L[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-12)) : s / L[j][j];
      }
    }
    return L;
  }
  function solveTri(L, b, transpose) {
    const n = L.length, x = new Array(n).fill(0);
    if (!transpose) {
      for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i][k] * x[k]; x[i] = s / L[i][i]; }
    } else {
      for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; }
    }
    return x;
  }
  class GaussianProcess {
    constructor(lengthScale = 0.32, signalVar = 0.25, noiseVar = 1e-6) {
      this.ls = lengthScale; this.sv = signalVar; this.nv = noiseVar;
      this.X = []; this.y = []; this.L = null; this.alpha = null; this.mean = 0;
    }
    kernel(a, b) {
      let d2 = 0;
      for (let i = 0; i < a.length; i++) { const d = (a[i] - b[i]) / this.ls; d2 += d * d; }
      return this.sv * Math.exp(-0.5 * d2);
    }
    fit(X, y) {
      this.X = X.map((x) => x.slice()); this.y = y.slice();
      this.mean = y.reduce((a, b) => a + b, 0) / Math.max(y.length, 1);
      const n = X.length;
      const K = Array.from({ length: n }, (_, i) =>
        Array.from({ length: n }, (_, j) => this.kernel(X[i], X[j]) + (i === j ? this.nv : 0)));
      this.L = cholesky(K);
      this.alpha = solveTri(this.L, solveTri(this.L, y.map((v) => v - this.mean), false), true);
      return this;
    }
    predict(x) {
      if (!this.X.length) return { mean: 0, sd: Math.sqrt(this.sv) };
      const k = this.X.map((xi) => this.kernel(xi, x));
      let mean = this.mean;
      for (let i = 0; i < k.length; i++) mean += k[i] * this.alpha[i];
      const v = solveTri(this.L, k, false);
      let varr = this.sv;
      for (const vi of v) varr -= vi * vi;
      return { mean, sd: Math.sqrt(Math.max(varr, 0)) };
    }
  }
  // Expected improvement for minimization.
  function expectedImprovement(mean, sd, best) {
    if (sd <= 1e-12) return Math.max(0, best - mean);
    const z = (best - mean) / sd;
    const cdf = 0.5 * (1 + erf(z / Math.SQRT2));
    const pdf = Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
    return Math.max(0, (best - mean) * cdf + sd * pdf);
  }
  function erf(x) {
    const s = x < 0 ? -1 : 1; x = Math.abs(x);
    const t = 1 / (1 + 0.3275911 * x);
    const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return s * y;
  }

  function latinHypercube(r, n, dim) {
    const cols = [];
    for (let d = 0; d < dim; d++) {
      const col = Array.from({ length: n }, (_, i) => (i + r()) / n);
      for (let i = n - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [col[i], col[j]] = [col[j], col[i]]; }
      cols.push(col);
    }
    return Array.from({ length: n }, (_, i) => cols.map((c) => c[i]));
  }

  // Bayesian search path: Latin-hypercube seed design, then GP/EI steps
  // over mixed global and incumbent-local candidates. Deterministic per
  // seed. The returned path is the trajectory drawn on the map.
  function bayesianSearch(model, budget = 40, seedInput) {
    const r = rng(hashSeed('aql-search|' + String(seedInput != null ? seedInput : model.seed)));
    const n0 = Math.min(10, Math.max(4, Math.floor(budget / 4)));
    const X = [], y = [], path = [];
    const evaluate = (u, phase) => {
      const e = model.energyAt(u);
      X.push(u.slice()); y.push(e);
      path.push({ step: path.length, phase, u: u.map((v) => round(v, 4)), energy: e,
        best: round(Math.min(...y)) });
      return e;
    };
    for (const u of latinHypercube(r, n0, DIM)) evaluate(u, 'seed-design');
    while (X.length < budget) {
      const gp = new GaussianProcess().fit(X, y);
      const best = Math.min(...y);
      const incumbent = X[y.indexOf(best)];
      let cand = null, candEI = -Infinity;
      for (let c = 0; c < 600; c++) {
        let u;
        if (c % 2 === 0) u = Array.from({ length: DIM }, () => r());
        else u = incumbent.map((v) => clamp01(v + (r() + r() + r() - 1.5) * 0.16));
        const p = gp.predict(u);
        const ei = expectedImprovement(p.mean, p.sd, best);
        if (ei > candEI) { candEI = ei; cand = u; }
      }
      evaluate(cand, 'bayesian');
    }
    const bi = y.indexOf(Math.min(...y));
    return { path, bestU: X[bi].slice(), bestEnergy: y[bi], evaluations: X.length };
  }

  // Same-budget random search, the honest baseline the path must beat.
  function randomSearch(model, budget = 40, seedInput) {
    const r = rng(hashSeed('aql-random|' + String(seedInput != null ? seedInput : model.seed)));
    let bestU = null, bestEnergy = Infinity;
    for (let i = 0; i < budget; i++) {
      const u = Array.from({ length: DIM }, () => r());
      const e = model.energyAt(u);
      if (e < bestEnergy) { bestEnergy = e; bestU = u; }
    }
    return { bestU, bestEnergy, evaluations: budget };
  }

  // Deterministic pattern polish: coordinate descent closing the last
  // distance after global search. Not counted in the Bayesian budget.
  function patternPolish(model, u0) {
    let u = u0.slice(), e = model.energyAt(u), step = 0.08, evals = 0;
    while (step > 0.0008) {
      let improved = false;
      for (let i = 0; i < DIM; i++) {
        for (const dir of [1, -1]) {
          const v = u.slice(); v[i] = clamp01(v[i] + dir * step);
          const ev = model.energyAt(v); evals++;
          if (ev < e) { u = v; e = ev; improved = true; }
        }
      }
      if (!improved) step /= 2;
    }
    return { u, energy: e, evaluations: evals };
  }

  // Qubit chain: the AQL map's chain geometry as classical data. Each
  // dream parameter drives one qubit's rotation angle; neighbor links
  // carry the model's coupling strength between adjacent parameters.
  // A visualization of the geometry, not a quantum state.
  function qubitChain(model, u) {
    const qubits = PARAMS.map((p, i) => {
      const theta = round(Math.PI * clamp01(u[i]), 4);       // polar angle
      const phi = round(2 * Math.PI * ((hashSeed(model.seed + '|' + p.key) % 1000) / 1000), 4);
      return {
        index: i, param: p.key, value: round(fromUnit(u[i], i), 4),
        theta, phi,
        // Bloch-sphere projection for drawing: x/y on the disc, z up.
        bloch: {
          x: round(Math.sin(theta) * Math.cos(phi), 4),
          y: round(Math.sin(theta) * Math.sin(phi), 4),
          z: round(Math.cos(theta), 4),
        },
        excitation: round(Math.sin(theta / 2) ** 2, 4), // P(|1>) of the drawn angle
      };
    });
    const links = [];
    for (let i = 0; i < DIM - 1; i++) {
      const c = model.couplings.find((k) => k.i === i && k.j === i + 1);
      links.push({ from: i, to: i + 1, coupling: c ? round(c.j_ij, 4) : 0 });
    }
    return { qubits, links };
  }

  // Full pipeline: one seed in; tuned dream parameters, a derived dream
  // seed, the recorded search path, the landscape map, optimum flags,
  // and the qubit chain out.
  function optimizeDreamSeed(seedInput, budget = 40) {
    const model = makeEnergyModel(seedInput);
    const search = bayesianSearch(model, budget, seedInput);
    const polished = patternPolish(model, search.bestU);
    const u = polished.u;
    const params = paramsFromUnit(u);
    const derivedSeed = `${String(seedInput)}~aql~${u.map((v) => Math.round(v * 1000)).join('-')}`;
    const map = landscapeMap(model, 48, 36, u);
    const flags = optimumFlags(map);
    return {
      seed: String(seedInput), budget,
      params, unit: u.map((v) => round(v, 4)),
      energy: polished.energy,
      searchBestEnergy: search.bestEnergy,
      evaluations: search.evaluations,
      polishEvaluations: polished.evaluations,
      path: search.path,
      map, flags,
      chain: qubitChain(model, u),
      derivedSeed,
      disclaimer: DISCLAIMER,
    };
  }

  return {
    PARAMS, DISCLAIMER, hashSeed, rng, paramsFromUnit, toUnit, fromUnit,
    makeEnergyModel, landscapeMap, optimumFlags,
    GaussianProcess, expectedImprovement,
    bayesianSearch, randomSearch, patternPolish, qubitChain,
    optimizeDreamSeed,
  };
});
