// DMT Dream Procedural — original procedural dream engine.
// Zero assets: every scene, entity, palette, sound pattern and diary line
// derives from a seed. Polyglot Procedural contract:
// seed + parameter sheet + op log => same dream, replayable exactly.
//
// Design lessons encoded (mechanics, not content): collision is a route,
// not an obstacle; familiar place-archetypes recur with mutated surfaces;
// a dream is time-boxed and ends in waking; the diary graphs each day;
// sound is a pool of short patterns that shifts with place; no objective,
// no inventory — travelling and noticing is the play.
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
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

  // Place archetypes recur across days; surfaces mutate more as days pass.
  const BIOMES = [
    { name: 'Fractal Conservatory', archetype: 'interior', forms: ['spire', 'arch', 'orb', 'stair'], flora: 'glass fern' },
    { name: 'Tessellated Shore', archetype: 'shore', forms: ['prism', 'ring', 'pillar', 'orb'], flora: 'tide lattice' },
    { name: 'Infinite Stairwell Atrium', archetype: 'interior', forms: ['stair', 'arch', 'pillar', 'door'], flora: 'paper vine' },
    { name: 'Chrysanthemum Void', archetype: 'void', forms: ['petal', 'ring', 'orb', 'spire'], flora: 'signal bloom' },
    { name: 'Submerged Cathedral', archetype: 'interior', forms: ['arch', 'pillar', 'door', 'ring'], flora: 'choir kelp' },
    { name: 'Clockwork Meadow', archetype: 'field', forms: ['gear', 'pillar', 'prism', 'stair'], flora: 'second-hand grass' },
    { name: 'Mirror Desert', archetype: 'field', forms: ['prism', 'door', 'spire', 'ring'], flora: 'echo cactus' },
    { name: 'Velvet Observatory', archetype: 'plaza', forms: ['orb', 'ring', 'arch', 'spire'], flora: 'star moss' },
    { name: 'Lantern Village', archetype: 'village', forms: ['house', 'pillar', 'arch', 'orb'], flora: 'window moss' },
    { name: 'Neon Canal District', archetype: 'street', forms: ['house', 'door', 'prism', 'ring'], flora: 'signage ivy' },
    { name: 'Rust Cathedral Works', archetype: 'works', forms: ['gear', 'pillar', 'stair', 'door'], flora: 'iron fern' },
    { name: 'Paper Forest', archetype: 'field', forms: ['spire', 'petal', 'arch', 'orb'], flora: 'folded fern' },
    { name: 'Gravity Market', archetype: 'plaza', forms: ['stall', 'orb', 'ring', 'door'], flora: 'price-tag vine' },
    { name: 'Flooded Library', archetype: 'interior', forms: ['pillar', 'door', 'stair', 'orb'], flora: 'ink kelp' },
    { name: 'Antenna Highlands', archetype: 'field', forms: ['spire', 'ring', 'prism', 'pillar'], flora: 'static grass' },
    { name: 'Porcelain Harbor', archetype: 'shore', forms: ['arch', 'ring', 'house', 'orb'], flora: 'glaze coral' },
  ];
  const ENTITY_KINDS = ['watcher', 'gardener', 'courier', 'choir', 'cartographer', 'gatekeeper', 'weaver', 'archivist'];
  const ENTITY_NAMES = ['Vey', 'Ondine', 'Kite', 'Moth', 'Sable', 'Iris', 'Quill', 'Echo', 'Vesper', 'Tess', 'Orin', 'Lumen'];
  const BEHAVIORS = ['orbits slowly', 'gardens the geometry', 'hums in intervals', 'folds and unfolds', 'watches the horizon', 'carries a small door', 'plants light', 'rewinds its own shadow'];
  const DIARY_OPEN = ['I woke inside', 'The floor became', 'A corridor opened into', 'I followed a sound into', 'The sky folded into'];
  const DIARY_CLOSE = ['Nothing here asked to be believed.', 'Every surface remembered a different year.', 'I left by touching what was watching me.', 'The geometry was kind, then exact.', 'I wrote this before the colors changed.'];
  const POEM_LINES = ['the stairs counted me back', 'a door rehearsed opening', 'the moon filed its reflection', 'my shadow arrived early', 'the garden hummed in fractions', 'a window dreamed of weather'];

  const WORLD_RADIUS = 72;      // soft boundary; touching it also links
  const DREAM_SECONDS = 600;    // a dream is time-boxed, then waking
  const SCALES = [[0,2,4,7,9],[0,3,5,7,10],[0,2,3,7,8],[0,4,6,9,11]];

  function quadrant(axes) {
    const v = axes.valence >= 0 ? 'bright' : 'heavy';
    const l = axes.lucidity >= 0 ? 'vivid' : 'still';
    return `${v}-${l}`;
  }

  function generateScene(seedInput, day = 1, linkIndex = 0) {
    const seed = String(seedInput);
    const r = rng(hashSeed(`${seed}|day:${day}|link:${linkIndex}`));
    const biome = pick(r, BIOMES);
    // Mutation: surfaces swap more often the more days/links accumulate.
    const mutation = round(clamp(0.08 + day * 0.045 + linkIndex * 0.03, 0, 0.92));
    const baseHue = Math.floor(range(r, 0, 360));
    const palette = [0, 40, 140, 210, 300].map((off, i) => ({
      h: (baseHue + off) % 360, s: Math.floor(range(r, 55, 95)), l: Math.floor(range(r, 35, 72)), role: i,
    }));
    const mutatedHue = () => (palette[Math.floor(r() * palette.length)].h + (r() < mutation ? Math.floor(range(r, 60, 300)) : 0)) % 360;

    // Solid forms: every one is a collider and therefore a link route.
    const forms = [];
    const formCount = 46 + Math.floor(r() * 30);
    for (let i = 0; i < formCount; i++) {
      let x = 0, z = 0, tries = 0;
      do { // keep spawn clearing so the dream never links instantly
        let ang = range(r, 0, Math.PI * 2), dist = range(r, 9, WORLD_RADIUS - 4);
        x = round(Math.cos(ang) * dist, 2); z = round(Math.sin(ang) * dist, 2);
      } while (Math.hypot(x, z - 14) < 8 && ++tries < 20);
      const scale = round(range(r, 1, 7), 2);
      forms.push({
        id: `f${i}`, type: pick(r, biome.forms), x, z, scale,
        height: round(scale * range(r, 0.8, 2.6), 2),
        radius: round(clamp(scale * 0.55, 0.8, 3.4), 2),
        rotation: round(range(r, 0, Math.PI * 2)),
        hue: mutatedHue(), phase: round(range(r, 0, Math.PI * 2)),
        linkSeed: `${seed}~${day}~${linkIndex}~form${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    // Gates/tunnels: deliberate thresholds, also link routes.
    const gates = [];
    for (let i = 0; i < 3; i++) {
      let ang = range(r, 0, Math.PI * 2), dist = range(r, 18, 46);
      if (Math.hypot(Math.cos(ang)*dist, Math.sin(ang)*dist - 14) < 9) dist += 14;
      gates.push({
        id: `g${i}`, x: round(Math.cos(ang) * dist, 2), z: round(Math.sin(ang) * dist, 2),
        radius: 2.2, height: round(range(r, 5, 9), 2), hue: mutatedHue(),
        rotation: round(ang + Math.PI / 2),
        linkSeed: `${seed}~${day}~${linkIndex}~gate${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    // Hazards: falling in ends the dream early (waking).
    const hazards = [];
    const hazardCount = Math.floor(r() * 3);
    for (let i = 0; i < hazardCount; i++) {
      let ang = range(r, 0, Math.PI * 2), dist = range(r, 16, 55);
      if (Math.hypot(Math.cos(ang)*dist, Math.sin(ang)*dist - 14) < 9) dist += 16;
      hazards.push({ id: `h${i}`, x: round(Math.cos(ang) * dist, 2), z: round(Math.sin(ang) * dist, 2), radius: round(range(r, 2.5, 4.5), 2) });
    }
    const entities = [];
    const entityCount = 3 + Math.floor(r() * 5);
    for (let i = 0; i < entityCount; i++) {
      let ang = range(r, 0, Math.PI * 2), dist = range(r, 13, 48);
      if (Math.hypot(Math.cos(ang)*dist, Math.sin(ang)*dist - 14) < 10) dist += 16;
      // First two entities seed ahead of spawn so the dream opens inhabited.
      const ex = i < 2 ? round(range(r, -16, 16), 2) : round(Math.cos(ang) * dist, 2);
      const ez = i < 2 ? round(range(r, -26, -4), 2) : round(Math.sin(ang) * dist, 2);
      entities.push({
        id: `e${i}`, name: pick(r, ENTITY_NAMES), kind: pick(r, ENTITY_KINDS),
        behavior: pick(r, BEHAVIORS),
        x: ex, z: ez,
        scale: round(range(r, 1.4, 3.2), 2), radius: 1.6,
        hue: mutatedHue(),
        wander: { speed: round(range(r, 0.4, 1.6), 2), turn: round(range(r, 0.2, 1.1), 2), phase: round(range(r, 0, 6.28)) },
        linkSeed: `${seed}~${day}~${linkIndex}~${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    const axes = { lucidity: round(range(r, -1, 1)), valence: round(range(r, -1, 1)) };
    // Sound: a short pattern from a pool, shifting with place and axes.
    const scaleNotes = pick(r, SCALES);
    const root = 45 + Math.floor(range(r, 0, 12)) + (axes.valence > 0.4 ? 5 : 0);
    const pattern = Array.from({ length: 16 }, () => {
      if (r() < 0.28) return null;
      return root + pick(r, scaleNotes) + 12 * Math.floor(range(r, 0, 2));
    });
    const diary = `${pick(r, DIARY_OPEN)} the ${biome.name.toLowerCase()}, where ${biome.flora} grew through ${forms[0].type}s. ${entities[0].name} the ${entities[0].kind} ${entities[0].behavior}. ${pick(r, DIARY_CLOSE)}`;
    // Occasional interlude day: a poem fragment instead of free exploration.
    const interlude = linkIndex === 0 && day > 1 && r() < 0.14
      ? { kind: 'poem', lines: [pick(r, POEM_LINES), pick(r, POEM_LINES), pick(r, POEM_LINES)] }
      : null;
    return {
      seed, day, linkIndex, biome: biome.name, archetype: biome.archetype, flora: biome.flora,
      palette, forms, gates, hazards, entities, axes, quadrant: quadrant(axes), diary,
      mutation, interlude,
      sound: { pattern, tempo: round(range(r, 0.5, 1.8)), wave: pick(r, ['sine', 'triangle', 'square']) },
      skyHue: baseHue, fog: round(range(r, 0.15, 0.6)),
      gravity: round(range(r, 0.4, 1.3)), tempo: round(range(r, 0.5, 1.8)),
      dreamSeconds: DREAM_SECONDS, worldRadius: WORLD_RADIUS,
    };
  }

  // Anything touchable can be linked through: entity, form, or gate.
  function findTarget(scene, id) {
    return scene.entities.find((e) => e.id === id)
      || scene.forms.find((f) => f.id === id)
      || scene.gates.find((g) => g.id === id) || null;
  }
  function linkThrough(scene, targetId) {
    const target = findTarget(scene, targetId);
    if (!target) throw new Error(`unknown link target: ${targetId}`);
    return generateScene(target.linkSeed, scene.day, scene.linkIndex + 1);
  }

  // Pure first-person step: heading-relative move, run, strafe.
  // input: {forward:-1..1, strafe:-1..1, turn:rad, run:bool, dt:sec}
  function stepPlayer(player, input, scene) {
    const yaw = player.yaw + (input.turn || 0);
    const speed = (input.run ? 13 : 6.5) * (scene ? clamp(scene.gravity, 0.6, 1.2) : 1);
    const f = clamp(input.forward || 0, -1, 1), s = clamp(input.strafe || 0, -1, 1);
    const dt = clamp(input.dt || 0, 0, 0.05);
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    // Forward is -Z rotated by yaw; strafe is +X rotated by yaw.
    const dx = (-sin * f + cos * s) * speed * dt;
    const dz = (-cos * f - sin * s) * speed * dt;
    return { x: round(player.x + dx, 4), z: round(player.z + dz, 4), yaw: round(yaw, 4), pitch: player.pitch || 0 };
  }

  // Collision is discovery: report what was touched, or a hazard/boundary.
  function collide(scene, player, entityPositions) {
    for (const h of scene.hazards) {
      if (Math.hypot(player.x - h.x, player.z - h.z) < h.radius) return { kind: 'hazard', id: h.id };
    }
    const ents = entityPositions || scene.entities;
    for (const e of ents) {
      if (Math.hypot(player.x - e.x, player.z - e.z) < (e.radius || 1.6)) return { kind: 'entity', id: e.id, label: `${e.name} the ${e.kind}` };
    }
    for (const g of scene.gates) {
      if (Math.hypot(player.x - g.x, player.z - g.z) < g.radius) return { kind: 'gate', id: g.id, label: 'a threshold' };
    }
    for (const f of scene.forms) {
      if (Math.hypot(player.x - f.x, player.z - f.z) < f.radius + 0.4) return { kind: 'form', id: f.id, label: `a ${f.type}` };
    }
    if (Math.hypot(player.x, player.z) > scene.worldRadius) return { kind: 'boundary', id: 'edge', label: 'the edge of the dream' };
    return null;
  }

  // Entities roam deterministically from time; same t, same positions.
  function entityPositionsAt(scene, t) {
    return scene.entities.map((e) => {
      const w = e.wander;
      const a = w.phase + t * w.turn * 0.35;
      const d = Math.sin(t * w.speed * 0.22 + w.phase) * 6;
      return { ...e, x: round(e.x + Math.cos(a) * d, 3), z: round(e.z + Math.sin(a) * d, 3) };
    });
  }

  // Notice/scan: looking closely is play too. Nearest faced thing within
  // range yields a diary fragment; it never gates progress (there is none).
  function scanTarget(scene, player, entityPositions) {
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    let best = null;
    const consider = (x, z, label, detail) => {
      const dx = x - player.x, dz = z - player.z, d = Math.hypot(dx, dz);
      if (d < 2 || d > 36) return;
      const dot = (dx * fx + dz * fz) / d;
      if (dot < 0.82) return;
      if (!best || d < best.distance) best = { label, detail, distance: round(d, 1) };
    };
    for (const e of (entityPositions || scene.entities)) consider(e.x, e.z, `${e.name} the ${e.kind}`, e.behavior);
    for (const f of scene.forms) consider(f.x, f.z, `a ${f.type}`, `grown through with ${scene.flora}`);
    for (const g of scene.gates) consider(g.x, g.z, 'a threshold', 'touching it links the dream elsewhere');
    return best;
  }

  class DiaryGraph {
    constructor() { this.nodes = []; this.edges = []; this.ops = []; }
    record(scene, via = null) {
      const node = {
        id: this.nodes.length, seed: scene.seed, day: scene.day, linkIndex: scene.linkIndex,
        biome: scene.biome, archetype: scene.archetype, axes: scene.axes,
        quadrant: scene.quadrant, diary: scene.diary, via,
      };
      if (this.nodes.length) this.edges.push({ from: this.nodes.length - 1, to: node.id, via });
      this.nodes.push(node);
      this.ops.push({ op: 'record', seed: scene.seed, day: scene.day, linkIndex: scene.linkIndex, via });
      return node;
    }
    stats() {
      const biomes = new Set(this.nodes.map((n) => n.biome));
      const quads = {};
      for (const n of this.nodes) quads[n.quadrant] = (quads[n.quadrant] || 0) + 1;
      const mean = (k) => this.nodes.length ? round(this.nodes.reduce((a, n) => a + n.axes[k], 0) / this.nodes.length) : 0;
      return { scenes: this.nodes.length, links: this.edges.length, biomesVisited: biomes.size, quadrants: quads, meanLucidity: mean('lucidity'), meanValence: mean('valence') };
    }
    serialize() { return JSON.stringify({ nodes: this.nodes, edges: this.edges, ops: this.ops }); }
    static deserialize(json) {
      const data = JSON.parse(json); const g = new DiaryGraph();
      g.nodes = data.nodes; g.edges = data.edges; g.ops = data.ops; return g;
    }
  }

  function replay(seed, ops) {
    let scene = generateScene(seed, 1, 0);
    const path = [scene];
    for (const op of ops) {
      if (op.op === 'link') { scene = linkThrough(scene, op.entityId || op.targetId); path.push(scene); }
      if (op.op === 'nextDay') { scene = generateScene(seed, scene.day + 1, 0); path.push(scene); }
    }
    return path;
  }

  return { hashSeed, rng, generateScene, linkThrough, findTarget, stepPlayer, collide, entityPositionsAt, scanTarget, quadrant, DiaryGraph, replay, BIOMES, DREAM_SECONDS, WORLD_RADIUS };
});
