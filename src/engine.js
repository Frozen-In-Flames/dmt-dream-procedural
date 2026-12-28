// DMT Dream Procedural — original procedural dream engine.
// Zero assets: every scene, entity, palette and diary line derives from a seed.
// Polyglot Procedural contract: seed + parameter sheet + op log => same dream.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DMTDream = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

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
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
  const range = (r, lo, hi) => lo + r() * (hi - lo);
  const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

  const BIOMES = [
    { name: 'Fractal Conservatory', forms: ['spire', 'arch', 'orb', 'stair'], flora: 'glass fern' },
    { name: 'Tessellated Shore', forms: ['prism', 'ring', 'pillar', 'orb'], flora: 'tide lattice' },
    { name: 'Infinite Stairwell Atrium', forms: ['stair', 'arch', 'pillar', 'door'], flora: 'paper vine' },
    { name: 'Chrysanthemum Void', forms: ['petal', 'ring', 'orb', 'spire'], flora: 'signal bloom' },
    { name: 'Submerged Cathedral', forms: ['arch', 'pillar', 'door', 'ring'], flora: 'choir kelp' },
    { name: 'Clockwork Meadow', forms: ['gear', 'pillar', 'prism', 'stair'], flora: 'second-hand grass' },
    { name: 'Mirror Desert', forms: ['prism', 'door', 'spire', 'ring'], flora: 'echo cactus' },
    { name: 'Velvet Observatory', forms: ['orb', 'ring', 'arch', 'spire'], flora: 'star moss' },
  ];
  const ENTITY_KINDS = ['watcher', 'gardener', 'courier', 'choir', 'cartographer', 'gatekeeper', 'weaver', 'archivist'];
  const ENTITY_NAMES = ['Vey', 'Ondine', 'Kite', 'Moth', 'Sable', 'Iris', 'Quill', 'Echo', 'Vesper', 'Tess', 'Orin', 'Lumen'];
  const BEHAVIORS = ['orbits slowly', 'gardens the geometry', 'hums in intervals', 'folds and unfolds', 'watches the horizon', 'carries a small door', 'plants light', 'rewinds its own shadow'];
  const DIARY_OPEN = ['I woke inside', 'The floor became', 'A corridor opened into', 'I followed a sound into', 'The sky folded into'];
  const DIARY_CLOSE = ['Nothing here asked to be believed.', 'Every surface remembered a different year.', 'I left by touching what was watching me.', 'The geometry was kind, then exact.', 'I wrote this before the colors changed.'];

  function generateScene(seedInput, day = 1, linkIndex = 0) {
    const seed = String(seedInput);
    const r = rng(hashSeed(`${seed}|day:${day}|link:${linkIndex}`));
    const biome = pick(r, BIOMES);
    const baseHue = Math.floor(range(r, 0, 360));
    const palette = [0, 40, 140, 210, 300].map((off, i) => ({
      h: (baseHue + off) % 360, s: Math.floor(range(r, 55, 95)), l: Math.floor(range(r, 35, 72)), role: i,
    }));
    const forms = [];
    const formCount = 42 + Math.floor(r() * 30);
    for (let i = 0; i < formCount; i++) {
      forms.push({
        type: pick(r, biome.forms),
        x: round(range(r, -60, 60), 2), z: round(range(r, -120, -8), 2),
        scale: round(range(r, 1, 9), 2), rotation: round(range(r, 0, Math.PI * 2)),
        hue: palette[Math.floor(r() * palette.length)].h,
        phase: round(range(r, 0, Math.PI * 2)),
      });
    }
    const entities = [];
    const entityCount = 3 + Math.floor(r() * 4);
    for (let i = 0; i < entityCount; i++) {
      entities.push({
        id: `e${i}`, name: pick(r, ENTITY_NAMES), kind: pick(r, ENTITY_KINDS),
        behavior: pick(r, BEHAVIORS),
        x: round(range(r, -22, 22), 2), z: round(range(r, -55, -12), 2),
        scale: round(range(r, 1.4, 3.2), 2),
        hue: palette[Math.floor(r() * palette.length)].h,
        linkSeed: `${seed}~${day}~${linkIndex}~${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    // Dream axes: lucidity (still <-> vivid) and valence (heavy <-> bright), each -1..1
    const axes = { lucidity: round(range(r, -1, 1)), valence: round(range(r, -1, 1)) };
    const diary = `${pick(r, DIARY_OPEN)} the ${biome.name.toLowerCase()}, where ${biome.flora} grew through ${forms[0].type}s. ${entities[0].name} the ${entities[0].kind} ${entities[0].behavior}. ${pick(r, DIARY_CLOSE)}`;
    return {
      seed, day, linkIndex, biome: biome.name, flora: biome.flora,
      palette, forms, entities, axes, diary,
      skyHue: baseHue, fog: round(range(r, 0.15, 0.6)),
      gravity: round(range(r, 0.4, 1.3)), tempo: round(range(r, 0.5, 1.8)),
    };
  }

  // Touching an entity links the dream: deterministic teleport to a new scene.
  function linkThrough(scene, entityId) {
    const entity = scene.entities.find((e) => e.id === entityId);
    if (!entity) throw new Error(`unknown entity: ${entityId}`);
    return generateScene(entity.linkSeed, scene.day, scene.linkIndex + 1);
  }

  class DiaryGraph {
    constructor() { this.nodes = []; this.edges = []; this.ops = []; }
    record(scene, viaEntity = null) {
      const node = {
        id: this.nodes.length, seed: scene.seed, day: scene.day, linkIndex: scene.linkIndex,
        biome: scene.biome, axes: scene.axes, diary: scene.diary, via: viaEntity,
      };
      if (this.nodes.length) this.edges.push({ from: this.nodes.length - 1, to: node.id, via: viaEntity });
      this.nodes.push(node);
      this.ops.push({ op: 'record', seed: scene.seed, day: scene.day, linkIndex: scene.linkIndex, via: viaEntity });
      return node;
    }
    stats() {
      const biomes = new Set(this.nodes.map((n) => n.biome));
      const mean = (k) => this.nodes.length ? round(this.nodes.reduce((a, n) => a + n.axes[k], 0) / this.nodes.length) : 0;
      return { scenes: this.nodes.length, links: this.edges.length, biomesVisited: biomes.size, meanLucidity: mean('lucidity'), meanValence: mean('valence') };
    }
    serialize() { return JSON.stringify({ nodes: this.nodes, edges: this.edges, ops: this.ops }); }
    static deserialize(json) {
      const data = JSON.parse(json); const g = new DiaryGraph();
      g.nodes = data.nodes; g.edges = data.edges; g.ops = data.ops; return g;
    }
  }

  // Replay: seed + op log reproduces the exact dream path (golden-path stability).
  function replay(seed, ops) {
    let scene = generateScene(seed, 1, 0);
    const path = [scene];
    for (const op of ops) {
      if (op.op === 'link') { scene = linkThrough(scene, op.entityId); path.push(scene); }
      if (op.op === 'nextDay') { scene = generateScene(seed, scene.day + 1, 0); path.push(scene); }
    }
    return path;
  }

  return { hashSeed, rng, generateScene, linkThrough, DiaryGraph, replay, BIOMES };
});
