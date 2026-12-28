// The house: an original procedural interior where dread and wonder
// share one architecture. Painterly rooms and corridors, framed
// paintings that distort, melt, and change, and doors that rearrange
// only while nobody is looking at them. There is no combat, no enemy,
// and no health here: perception stability bends the space instead.
//
// Polyglot Procedural contract: seed + parameter sheet + op log.
// Every behind-you rearrangement and painting change is a seeded op
// recorded in the op log, so replaying the ops from the initial house
// reproduces the run exactly. Zero external assets: every room,
// painting, motif, and name derives from the seed.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DreamHouse = api;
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
  const clone = (o) => JSON.parse(JSON.stringify(o));

  // Original room names: the house is familiar in the way a half-
  // remembered home is familiar, never a copy of anywhere real.
  const ROOM_NAMES = [
    'Foyer of Wet Paint', 'Long Gallery', 'Corridor of Doors',
    'Portrait Room', 'Stair Landing', 'Glass Conservatory Room',
    'Room of Small Windows', 'Choir Loft', 'Archive of Keys',
    'Winter Parlour', 'Room That Listens', 'Gallery of Returns',
  ];
  const MOTIFS = ['portrait', 'landscape', 'eye', 'garden', 'stair', 'sea', 'orbit', 'door'];
  const PAINTING_STATES = ['intact', 'distorted', 'melted', 'changed'];
  const PROP_TYPES = ['pillar', 'orb', 'prism', 'stair', 'pillar', 'orb'];

  // Hall geometry: one long gallery the player walks, foyer at the
  // south end, far door at the north end, paintings and doors along
  // both walls. Bounds are the playable interior.
  const BOUNDS = { minX: -6.4, maxX: 6.4, minZ: -29, maxZ: 15.4, wallX: 7.2, height: 6.2 };

  // Mood: the same house reads as dread at low valence and as wonder
  // at high valence and lucidity. Between them both are present at
  // once, which is the point: horror or psychedelic is a question the
  // house refuses to answer for you.
  function moodFor(axes) {
    const v = clamp(axes ? axes.valence : 0, -1, 1);
    const l = clamp(axes ? axes.lucidity : 0, -1, 1);
    const dread = round(clamp((-v + 0.35) / 1.35, 0, 1) * clamp(0.65 + Math.abs(l) * 0.5, 0, 1));
    const wonder = round(clamp((v + 0.2) / 1.2, 0, 1) * clamp(0.55 + (l + 1) * 0.35, 0, 1));
    const ambiguity = round(clamp(1 - Math.abs(dread - wonder), 0, 1));
    const name = dread > 0.62 && dread - wonder > 0.25 ? 'dread'
      : wonder > 0.62 && wonder - dread > 0.25 ? 'wonder' : 'ambiguity';
    return {
      name, dread, wonder, ambiguity,
      question: name === 'dread' ? 'Is this house haunted, or only heavy?'
        : name === 'wonder' ? 'Is this house blooming, or only bright?'
          : 'Horror, or psychedelic? The house will not say.',
      saturation: round(28 + wonder * 62 - dread * 10, 1),
      light: round(0.32 + wonder * 0.55 - dread * 0.16),
      constriction: round(dread * 0.55),
      hueShift: Math.round(wonder * 46 - dread * 34),
    };
  }

  // Perception stability replaces health: as it falls the corridor
  // bends, walls breathe, and paintings lean. It recovers by noticing.
  function stabilityFor(input = {}) {
    const mutation = clamp(input.mutation || 0, 0, 1);
    const links = Math.max(0, input.links || 0);
    const notices = Math.max(0, input.notices || 0);
    const v = clamp(input.valence || 0, -1, 1);
    return round(clamp(0.92 - mutation * 0.45 - Math.min(links, 12) * 0.02
      + Math.min(notices, 10) * 0.025 + v * 0.08, 0.08, 1));
  }

  function generateHouse(seedInput, day = 1, linkIndex = 0, scene = null) {
    const seed = String(seedInput);
    const r = rng(hashSeed(`${seed}|house|day:${day}|link:${linkIndex}`));
    const axes = scene && scene.axes ? { ...scene.axes }
      : { valence: round(range(r, -1, 1)), lucidity: round(range(r, -1, 1)) };
    const mutation = scene ? scene.mutation
      : round(clamp(0.08 + day * 0.045 + linkIndex * 0.03, 0, 0.92));
    const baseHue = scene ? scene.skyHue : Math.floor(range(r, 0, 360));
    const roomCount = 4 + Math.floor(r() * 3);
    const rooms = [];
    const usedNames = new Set();
    for (let i = 0; i < roomCount; i++) {
      let name = pick(r, ROOM_NAMES);
      let guard = 0;
      while (usedNames.has(name) && guard++ < 12) name = pick(r, ROOM_NAMES);
      usedNames.add(name);
      rooms.push({
        id: `room${i}`, name,
        z0: round(BOUNDS.maxZ - (i + 1) * ((BOUNDS.maxZ - BOUNDS.minZ) / roomCount), 2),
        z1: round(BOUNDS.maxZ - i * ((BOUNDS.maxZ - BOUNDS.minZ) / roomCount), 2),
        hue: (baseHue + Math.floor(range(r, -50, 90)) + 360) % 360,
        // Corridor bend per room; behind-you ops shift this.
        bend: round(range(r, -0.6, 0.6), 3),
        lengthShift: 0,
      });
    }
    // Paintings along both walls plus one great frame on the far wall.
    const paintings = [];
    const perWall = 5 + Math.floor(r() * 3);
    for (const wall of ['west', 'east']) {
      for (let i = 0; i < perWall; i++) {
        const z = round(range(r, BOUNDS.minZ + 3, BOUNDS.maxZ - 2), 2);
        paintings.push({
          id: `p-${wall}-${i}`, wall, x: wall === 'west' ? -BOUNDS.wallX : BOUNDS.wallX, z,
          y: round(range(r, 2.1, 3.4), 2),
          width: round(range(r, 1.7, 3.1), 2), height: round(range(r, 2.2, 3.6), 2),
          hue: Math.floor(range(r, 0, 360)), motif: pick(r, MOTIFS),
          state: r() < mutation * 0.6 ? pick(r, PAINTING_STATES.slice(1)) : 'intact',
          distortion: round(clamp(mutation * range(r, 0.2, 1), 0, 1), 3),
          tilt: round(range(r, -0.05, 0.05), 3),
          phase: round(range(r, 0, Math.PI * 2), 3),
          linkSeed: `${seed}~house~${day}~${linkIndex}~painting-${wall}-${i}~${Math.floor(r() * 1e9)}`,
        });
      }
    }
    paintings.push({
      id: 'p-far', wall: 'north', x: r() < 0.5 ? -3.9 : 3.9, z: BOUNDS.minZ - 0.6,
      y: 3.1, width: 4.4, height: 4.2, hue: Math.floor(range(r, 0, 360)),
      motif: pick(r, MOTIFS), state: 'intact',
      distortion: round(mutation * 0.5, 3), tilt: 0,
      phase: round(range(r, 0, Math.PI * 2), 3),
      linkSeed: `${seed}~house~${day}~${linkIndex}~painting-far~${Math.floor(r() * 1e9)}`,
    });
    // Foyer paintings on the south wall, behind the spawn: the first
    // thing the house can change while you are not looking.
    for (let i = 0; i < 2; i++) {
      paintings.push({
        id: `p-south-${i}`, wall: 'south', x: i ? 3.6 : -3.6, z: BOUNDS.maxZ + 0.8,
        y: round(range(r, 2.4, 3.2), 2), width: round(range(r, 2, 2.8), 2),
        height: round(range(r, 2.6, 3.4), 2), hue: Math.floor(range(r, 0, 360)),
        motif: pick(r, MOTIFS), state: 'intact',
        distortion: round(mutation * 0.4, 3), tilt: 0,
        phase: round(range(r, 0, Math.PI * 2), 3),
        linkSeed: `${seed}~house~${day}~${linkIndex}~painting-south-${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    // Doors: side doors that can relocate while unobserved, and the
    // far door, which is the deliberate threshold out of the house.
    const doors = [];
    const doorCount = 4 + Math.floor(r() * 3);
    for (let i = 0; i < doorCount; i++) {
      const wall = i % 2 ? 'east' : 'west';
      doors.push({
        id: `door${i}`, wall, x: wall === 'west' ? -BOUNDS.wallX : BOUNDS.wallX,
        z: round(range(r, BOUNDS.minZ + 4, BOUNDS.maxZ - 3), 2),
        width: 1.7, height: 3.6, hue: (baseHue + Math.floor(range(r, 20, 160))) % 360,
        open: r() < 0.35, far: false,
        linkSeed: `${seed}~house~${day}~${linkIndex}~door${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    doors.push({
      id: 'door-far', wall: 'north', x: 0, z: BOUNDS.minZ - 0.4,
      width: 3.4, height: 5.3, hue: (baseHue + 150) % 360,
      open: true, far: true,
      linkSeed: `${seed}~house~${day}~${linkIndex}~door-far~${Math.floor(r() * 1e9)}`,
    });
    // Props: statues, orbs, arches inside the hall. Touching links.
    const props = [];
    const propCount = 7 + Math.floor(r() * 5);
    for (let i = 0; i < propCount; i++) {
      const side = i % 2 ? 1 : -1;
      props.push({
        id: `prop${i}`, type: pick(r, PROP_TYPES),
        x: round(side * range(r, 4.3, 5.8), 2),
        z: round(range(r, BOUNDS.minZ + 4, 3), 2),
        scale: round(range(r, 0.9, 1.9), 2), height: round(range(r, 1.6, 3.4), 2),
        radius: 1.1, rotation: round(range(r, 0, Math.PI * 2), 3),
        hue: Math.floor(range(r, 0, 360)), phase: round(range(r, 0, Math.PI * 2), 3),
        linkSeed: `${seed}~house~${day}~${linkIndex}~prop${i}~${Math.floor(r() * 1e9)}`,
      });
    }
    // Entities from the scene, remapped into the hall so the same
    // inhabitants haunt or bless the interior.
    const entities = (scene && scene.entities ? scene.entities : []).map((e, i) => ({
      ...e,
      x: round(clamp((i % 2 ? 1 : -1) * (1.6 + (i % 3)) + e.x * 0.05, -5, 5), 2),
      z: round(clamp(-7 - i * 4.5 + (e.z % 3), BOUNDS.minZ + 4, 4), 2),
      radius: 1.5,
    }));
    // One dark stairwell hazard at most: falling wakes you, as outside.
    const hazards = r() < 0.55 ? [{
      id: 'stairwell', x: round((r() < 0.5 ? -1 : 1) * range(r, 3.8, 5.2), 2),
      z: round(range(r, BOUNDS.minZ + 8, -4), 2), radius: 1.7,
    }] : [];
    return {
      seed, day, linkIndex, axes, mutation, baseHue,
      bounds: { ...BOUNDS }, rooms, paintings, doors, props, entities, hazards,
      mood: moodFor(axes), opLog: [], mutationCount: 0,
    };
  }

  // Should the next linked scene be entered through its house? The
  // threshold day always starts inside; after that it is seeded, with
  // interior places always keeping their interior.
  function shouldEnterHouse(scene, isStart = false) {
    if (isStart) return true;
    if (!scene) return false;
    if (scene.archetype === 'interior') return true;
    return hashSeed(`${scene.seed}|house|${scene.day}|${scene.linkIndex}`) % 2 === 0;
  }

  function roomAt(house, z) {
    return house.rooms.find((room) => z >= room.z0 && z <= room.z1)
      || house.rooms[house.rooms.length - 1];
  }

  // Observed means inside the view direction. Anything outside that
  // cone, or behind the player, may change. This is the whole rule.
  function viewDot(player, target) {
    const dx = target.x - player.x, dz = target.z - player.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.001) return 1;
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    return round((dx * fx + dz * fz) / d);
  }
  function isObserved(player, target, cone = 0.25) {
    return viewDot(player, target) >= cone;
  }

  // Plan one behind-you mutation. Deterministic in (house seed, op
  // index, player pose): the same run plans the same ops, and every
  // op names a target that is unobserved right now. Returns null
  // when everything changeable is being watched.
  function planMutation(house, player, opIndex = house.opLog.length) {
    const r = rng(hashSeed(`${house.seed}|house-op|${house.day}|${house.linkIndex}|${opIndex}`));
    const candidates = [];
    for (const p of house.paintings) {
      if (!isObserved(player, p)) candidates.push({ kind: 'painting', target: p });
    }
    for (const d of house.doors) {
      if (!d.far && !isObserved(player, d)) candidates.push({ kind: 'door', target: d });
    }
    for (const room of house.rooms) {
      const probe = { x: 0, z: (room.z0 + room.z1) / 2 };
      if (!isObserved(player, probe)) candidates.push({ kind: 'corridor', target: room, probe });
    }
    if (!candidates.length) return null;
    const chosen = candidates[Math.floor(r() * candidates.length)];
    const base = {
      op: 'house-mutation', index: opIndex, kind: chosen.kind,
      targetId: chosen.target.id,
      player: { x: round(player.x), z: round(player.z), yaw: round(player.yaw) },
      viewDot: viewDot(player, chosen.probe || chosen.target),
    };
    if (chosen.kind === 'painting') {
      const nextState = PAINTING_STATES[
        (PAINTING_STATES.indexOf(chosen.target.state) + 1 + Math.floor(r() * 2)) % PAINTING_STATES.length];
      return {
        ...base, to: {
          state: nextState,
          hue: Math.floor(range(r, 0, 360)),
          motif: pick(r, MOTIFS),
          distortion: round(clamp(chosen.target.distortion + range(r, 0.15, 0.5), 0, 1), 3),
          tilt: round(range(r, -0.14, 0.14), 3),
        },
      };
    }
    if (chosen.kind === 'door') {
      const wall = r() < 0.4 ? (chosen.target.wall === 'west' ? 'east' : 'west') : chosen.target.wall;
      return {
        ...base, to: {
          wall, x: wall === 'west' ? -BOUNDS.wallX : BOUNDS.wallX,
          z: round(range(r, BOUNDS.minZ + 4, BOUNDS.maxZ - 3), 2),
          open: r() < 0.5,
          hue: Math.floor(range(r, 0, 360)),
        },
      };
    }
    return {
      ...base, to: {
        bend: round(clamp(chosen.target.bend + range(r, -0.9, 0.9), -1.4, 1.4), 3),
        lengthShift: round(clamp(chosen.target.lengthShift + range(r, -2.4, 2.4), -4, 4), 3),
        hue: (chosen.target.hue + Math.floor(range(r, 30, 200))) % 360,
      },
    };
  }

  // Apply one op, purely: the input house is never mutated, the op is
  // appended to the log, and replaying the log rebuilds the result.
  function applyOp(house, op) {
    if (!op || op.op !== 'house-mutation') throw new Error('unknown house op');
    const next = clone(house);
    if (op.kind === 'painting') {
      const p = next.paintings.find((x) => x.id === op.targetId);
      if (!p) throw new Error(`unknown painting: ${op.targetId}`);
      Object.assign(p, clone(op.to));
    } else if (op.kind === 'door') {
      const d = next.doors.find((x) => x.id === op.targetId);
      if (!d) throw new Error(`unknown door: ${op.targetId}`);
      Object.assign(d, clone(op.to));
    } else if (op.kind === 'corridor') {
      const room = next.rooms.find((x) => x.id === op.targetId);
      if (!room) throw new Error(`unknown room: ${op.targetId}`);
      Object.assign(room, clone(op.to));
    } else {
      throw new Error(`unknown house mutation kind: ${op.kind}`);
    }
    next.opLog = [...next.opLog, clone(op)];
    next.mutationCount = next.opLog.length;
    return next;
  }

  function replayHouse(initialHouse, ops) {
    return ops.reduce((h, op) => applyOp(h, op), clone(initialHouse));
  }

  // Where a behind-you change happened, in body-relative words. A
  // mutation the player cannot locate is a mutation they never see:
  // the cue names the direction, and the app points a marker at it
  // and shimmers the changed frame until it is found. Bearing is
  // radians from straight ahead, positive to the player's right
  // (forward = -Z rotated by yaw, right = +X rotated by yaw, the
  // same convention as movement and viewDot).
  function mutationCue(house, op, player) {
    let target = null;
    if (op.kind === 'painting') target = house.paintings.find((p) => p.id === op.targetId);
    else if (op.kind === 'door') target = house.doors.find((d) => d.id === op.targetId);
    else if (op.kind === 'corridor') {
      const room = house.rooms.find((r) => r.id === op.targetId);
      if (room) target = { id: room.id, x: 0, z: (room.z0 + room.z1) / 2 };
    }
    if (!target) return null;
    const dx = target.x - player.x, dz = target.z - player.z;
    const distance = Math.hypot(dx, dz);
    const fwd = dx * -Math.sin(player.yaw) + dz * -Math.cos(player.yaw);
    const right = dx * Math.cos(player.yaw) + dz * -Math.sin(player.yaw);
    const bearing = Math.atan2(right, fwd);
    const deg = Math.abs(bearing * 180 / Math.PI);
    const side = bearing >= 0 ? 'right' : 'left';
    const where = deg < 14 ? 'ahead of you'
      : deg < 40 ? `ahead of you to the ${side}`
        : deg < 95 ? `to your ${side}`
          : deg < 150 ? `behind you to the ${side}`
            : 'behind you';
    const what = op.kind === 'painting' ? 'A painting changed'
      : op.kind === 'door' ? 'A door moved' : 'The corridor shifted';
    return {
      kind: op.kind, targetId: op.targetId,
      x: round(target.x), z: round(target.z),
      distance: round(distance, 1), bearing: round(bearing),
      direction: where, text: `${what} ${where}.`,
    };
  }

  // Walls hold you; doors, paintings, props, and entities link you;
  // the stairwell wakes you. Same verbs as the open dream.
  function clampToHouse(house, player) {
    return {
      ...player,
      x: round(clamp(player.x, house.bounds.minX, house.bounds.maxX)),
      z: round(clamp(player.z, house.bounds.minZ, house.bounds.maxZ)),
    };
  }
  function collideHouse(house, player, entityPositions) {
    for (const h of house.hazards) {
      if (Math.hypot(player.x - h.x, player.z - h.z) < h.radius) {
        return { kind: 'hazard', id: h.id, label: 'the dark stairwell' };
      }
    }
    for (const e of (entityPositions || house.entities)) {
      if (Math.hypot(player.x - e.x, player.z - e.z) < (e.radius || 1.5)) {
        return { kind: 'entity', id: e.id, label: `${e.name} the ${e.kind}`, linkSeed: e.linkSeed };
      }
    }
    for (const d of house.doors) {
      const reach = d.far ? 1.9 : 1.35;
      if (Math.abs(player.x - d.x) < reach + 0.9 && Math.abs(player.z - d.z) < 1.25) {
        return { kind: 'door', id: d.id, label: d.far ? 'the far door' : 'a door that was not there before', linkSeed: d.linkSeed };
      }
    }
    for (const p of house.paintings) {
      if (Math.abs(player.x - p.x) < 1.7 && Math.abs(player.z - p.z) < p.width / 2 + 0.5) {
        return { kind: 'painting', id: p.id, label: `${p.state === 'intact' ? 'an' : 'a'} ${p.state} painting of a ${p.motif}`, linkSeed: p.linkSeed };
      }
    }
    for (const f of house.props) {
      if (Math.hypot(player.x - f.x, player.z - f.z) < f.radius + 0.35) {
        return { kind: 'form', id: f.id, label: `a ${f.type}`, linkSeed: f.linkSeed };
      }
    }
    return null;
  }

  function scanHouse(house, player, entityPositions) {
    const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
    let best = null;
    const consider = (x, z, label, detail) => {
      const dx = x - player.x, dz = z - player.z, d = Math.hypot(dx, dz);
      if (d < 1.2 || d > 38) return;
      if ((dx * fx + dz * fz) / d < 0.8) return;
      if (!best || d < best.distance) best = { label, detail, distance: round(d, 1) };
    };
    for (const p of house.paintings) {
      consider(p.x, p.z, `${p.state === 'intact' ? 'an' : 'a'} ${p.state} painting of a ${p.motif}`,
        p.state === 'melted' ? 'its colours are still deciding where to stop'
          : p.state === 'changed' ? 'it was not this picture a moment ago'
            : p.state === 'distorted' ? 'the frame is honest; the picture is not'
              : 'touching it links the dream elsewhere');
    }
    for (const d of house.doors) {
      consider(d.x, d.z, d.far ? 'the far door' : 'a side door',
        d.open ? 'light comes through in a colour with no name' : 'closed, but listening');
    }
    for (const e of (entityPositions || house.entities)) {
      consider(e.x, e.z, `${e.name} the ${e.kind}`, e.behavior);
    }
    for (const f of house.props) consider(f.x, f.z, `a ${f.type}`, 'grown through the floorboards');
    return best;
  }

  // All 20 perception effects, expressed inside the house. Input is
  // the perception frame params (already accessibility-scaled); the
  // house adds its own scaling so calm/reduce visibly stills the
  // interior too. Every effect id lands here, bounded 0..1.
  function houseFrameParams(house, perc, settingsInput = {}) {
    const reduce = settingsInput.calm ? 0.85
      : clamp(Number(settingsInput.reduceEffects) || 0, 0, 1);
    const motion = settingsInput.calm || settingsInput.reduceMotion ? 0.15 : 1;
    const keep = 1 - reduce;
    const inten = (perc && perc.intensities) || {};
    const v = (id) => round(clamp((inten[id] || 0) * keep, 0, 1));
    const mood = moodFor(house.axes);
    const stability = stabilityFor({
      mutation: house.mutation, links: house.linkIndex,
      notices: settingsInput.notices || 0, valence: house.axes.valence,
    });
    const warp = round(clamp((1 - stability) * (0.35 + v('spatial')) * motion, 0, 1));
    return {
      mood, stability, corridorWarp: warp,
      wallBreath: round(warp * 0.6),
      effects: {
        geometry: v('geometry'),            // fractal lattice on the walls
        spatial: v('spatial'),              // corridor warp / bend
        time: v('time'),                    // house clock rate
        ego: v('ego'),                      // HUD and name fade
        interconnected: v('interconnected'),// entity web through rooms
        entities: v('entities'),            // inhabitants notice first
        alternate: v('alternate'),          // twin-house bleed
        disembodiment: v('disembodiment'),  // camera leaves the body
        'emotion-amp': v('emotion-amp'),    // mood gain on light/colour
        infinite: v('infinite'),            // recursive frames and rooms
        synesthesia: v('synesthesia'),      // notes as shapes on walls
        familiarity: v('familiarity'),      // echo-ghosts of prior rooms
        identity: v('identity'),            // other selves in portraits
        ineffability: v('ineffability'),    // glyph answers, no text
        introspection: v('introspection'),  // memory orbs in the hall
        overload: v('overload'),            // signal density in the air
        existential: v('existential'),      // fear constriction vignette
        mystical: v('mystical'),            // transcendence light
        absurdity: v('absurdity'),          // paintings rehearse poses
        afterglow: v('afterglow'),          // warmth on return
      },
      fractalLattice: v('geometry'),
      timeRate: round(1 + (v('time') - 0.5) * 1.1 * motion),
      hudFade: v('ego'),
      entityWeb: v('interconnected'),
      altBleed: v('alternate'),
      cameraDetach: round(v('disembodiment') * motion),
      recursiveFrames: Math.round(v('infinite') * 3),
      synesthesiaNotes: v('synesthesia'),
      echoGhosts: v('familiarity'),
      selves: Math.round(v('identity') * 4),
      glyphAnswers: v('ineffability'),
      memoryOrbs: Math.round(v('introspection') * 6),
      overloadDensity: v('overload'),
      fearVignette: round(clamp(Math.max(v('existential'), mood.constriction * keep), 0, 1)),
      transcendenceLight: v('mystical'),
      absurdPoses: round(v('absurdity') * motion),
      afterglowWarmth: v('afterglow'),
      mutationInterval: round(4.2 * (1 + reduce * 3) / Math.max(0.4, 1 + house.mutation), 2),
      flashScale: settingsInput.calm || settingsInput.reduceFlashing ? 0 : round(1 - reduce * 0.7),
      motionScale: motion,
    };
  }

  return {
    BOUNDS, ROOM_NAMES, MOTIFS, PAINTING_STATES,
    generateHouse, shouldEnterHouse, roomAt, moodFor, stabilityFor,
    viewDot, isObserved, planMutation, applyOp, replayHouse, mutationCue,
    clampToHouse, collideHouse, scanHouse, houseFrameParams,
  };
});
