// Perception systems: the 20 psychological effects blueprint, encoded as
// mechanics rather than decoration. Each effect is a parameter the
// renderer, movement, sound, entities, and diary actually consume, gated
// by a perception-progression level and a five-chapter arc, and scaled by
// accessibility settings (reduce effects / flashing / motion). Creative
// interpretation of reported dream phenomenology; artistic simulation
// only, no substance instructions, no medical claims.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Perception = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

  // Six gameplay systems from the blueprint.
  const SYSTEMS = {
    reality: 'A · Reality manipulation',
    shader: 'B · Perception shader',
    emotion: 'C · Emotional environment',
    entity: 'D · Nonhuman intelligence',
    memory: 'E · Memory and identity',
    audio: 'F · Audio-reactive world',
  };

  // Five chapters; each unlocks its effects as perception deepens.
  const CHAPTERS = [
    { id: 1, name: 'The Threshold', theme: 'Sensory distortion', goal: 'Explore an increasingly unstable room' },
    { id: 2, name: 'The Infinite', theme: 'Time and space distortion', goal: 'Navigate impossible architecture' },
    { id: 3, name: 'The Other', theme: 'Entity encounters', goal: 'Communicate with nonhuman intelligence' },
    { id: 4, name: 'The Self', theme: 'Ego dissolution and memories', goal: 'Explore fragmented identities' },
    { id: 5, name: 'The Return', theme: 'Interconnectedness and integration', goal: 'Reconstruct the world through discoveries' },
  ];

  // Perception progression: not abilities unlocked, frameworks learned.
  const LEVELS = [
    { id: 0, name: 'Ordinary perception', reveals: 'A normal room, conventional objects' },
    { id: 1, name: 'Expanded perception', reveals: 'Hidden patterns, pathways, relationships' },
    { id: 2, name: 'Spatial perception', reveals: 'Architecture is not fixed' },
    { id: 3, name: 'Relational perception', reveals: 'Connections between unrelated entities' },
    { id: 4, name: 'Transformed perception', reveals: 'One interconnected system' },
  ];
  // Discovery score per level. Tuned so a real player reaches every
  // framework in the first minutes: noticing (F) is 1, linking is 2,
  // so six notices and four links (score 14) reveal everything.
  const LEVEL_THRESHOLDS = [0, 2, 5, 9, 14];

  // The 20 effects. level = perception level that reveals it,
  // chapter = chapter that introduces it, param = frame parameter driven.
  const EFFECTS = [
    { id: 'geometry', name: 'Geometric hallucinations', system: 'shader', level: 0, chapter: 1, param: 'fractal', mechanic: 'Fractal lattice overlays walls and sky, breathing with movement; the environment is a living puzzle.' },
    { id: 'spatial', name: 'Spatial distortion', system: 'reality', level: 2, chapter: 2, param: 'spatialWarp', mechanic: 'Projection warps non-Euclidean: distances stretch and fold as you turn.' },
    { id: 'time', name: 'Time distortion', system: 'reality', level: 2, chapter: 2, param: 'timeScale', mechanic: 'Entity time, pattern tempo, and animation run at a dream rate, not a clock rate.' },
    { id: 'ego', name: 'Ego dissolution', system: 'memory', level: 4, chapter: 4, param: 'egoDissolve', mechanic: 'Crosshair, name, and HUD dissolve; you steer the environment, not a character.' },
    { id: 'interconnected', name: 'Sense of interconnectedness', system: 'entity', level: 3, chapter: 5, param: 'network', mechanic: 'Visible energy network links entities, gates, and forms; touching one lights the web.' },
    { id: 'entities', name: 'Autonomous entity encounters', system: 'entity', level: 3, chapter: 3, param: 'entityAwareness', mechanic: 'Entities notice you first: they turn toward you, answer scans with glyphs, and gather.' },
    { id: 'alternate', name: 'Alternate-reality perception', system: 'reality', level: 2, chapter: 3, param: 'dualWorld', mechanic: 'Two worlds share the space: a hue-shifted twin reality bleeds through one side.' },
    { id: 'disembodiment', name: 'Disembodiment', system: 'shader', level: 3, chapter: 4, param: 'cameraDetach', mechanic: 'The camera drifts off the body and watches from beside and above you.' },
    { id: 'emotion-amp', name: 'Intense emotional amplification', system: 'emotion', level: 0, chapter: 1, param: 'emotionGain', mechanic: 'Valence and lucidity drive light, color, tempo, and entity behavior at amplified gain.' },
    { id: 'infinite', name: 'Infinite-space perception', system: 'reality', level: 2, chapter: 2, param: 'recursion', mechanic: 'Recursive frames: every view contains a smaller, larger-feeling copy of itself.' },
    { id: 'synesthesia', name: 'Synesthesia', system: 'audio', level: 0, chapter: 1, param: 'synesthesia', mechanic: 'Notes are shapes and colors: each tone pulses geometry in its pitch hue.' },
    { id: 'familiarity', name: 'Profound familiarity', system: 'memory', level: 3, chapter: 4, param: 'familiarity', mechanic: 'Echo-ghosts of forms from earlier scenes haunt new places you have never been.' },
    { id: 'identity', name: 'Identity fragmentation', system: 'memory', level: 4, chapter: 4, param: 'identityFragments', mechanic: 'Other selves disagree in the diary margin; fragments orbit the crosshair.' },
    { id: 'ineffability', name: 'Ineffability', system: 'entity', level: 3, chapter: 3, param: 'glyphs', mechanic: 'Dialogue becomes glyphs, gesture, and interval: understood without readable text.' },
    { id: 'introspection', name: 'Heightened introspection', system: 'memory', level: 4, chapter: 4, param: 'memoryOrbs', mechanic: 'Memories become explorable orbs placed through the scene, each a diary fragment.' },
    { id: 'overload', name: 'Cognitive overload', system: 'shader', level: 2, chapter: 2, param: 'overload', mechanic: 'Signal density rises; noticing (F) is how meaning is picked out of the sea.' },
    { id: 'existential', name: 'Existential fear', system: 'emotion', level: 0, chapter: 3, param: 'fearVignette', mechanic: 'Heavy-valence scenes constrict: vignette closes, landmarks dim, silence weighs.' },
    { id: 'mystical', name: 'Mystical transcendence', system: 'emotion', level: 4, chapter: 5, param: 'transcendence', mechanic: 'Monumental light: a celestial glow gathers as valence and lucidity peak together.' },
    { id: 'absurdity', name: 'Absurdity and playful humor', system: 'reality', level: 0, chapter: 3, param: 'absurdity', mechanic: 'Forms wobble, tilt, and rehearse impossible poses; curiosity is rewarded.' },
    { id: 'afterglow', name: 'Emotional afterglow', system: 'emotion', level: 0, chapter: 5, param: 'afterglow', mechanic: 'After waking, the next ordinary scene returns warmer; familiar things carry new weight.' },
  ];

  // How a player triggers/sees each effect in play. Shown in the
  // panel so no claim is a mystery bar: every effect names its verb.
  const TRIGGERS = {
    geometry: 'Visible in the first room; noticing (F) deepens the lattice on the walls.',
    spatial: 'Link twice: corridors bend and distances stretch as you turn.',
    time: 'Link twice: watch the time rings and entity pace change rate.',
    ego: 'Reach Transformed perception (score 14): crosshair and HUD dissolve.',
    interconnected: 'Reach Relational perception (score 9): the web links inhabitants and doors.',
    entities: 'Reach Relational perception (score 9): inhabitants turn, glow, and gather to you.',
    alternate: 'Link twice: a twin reality bleeds in from one side.',
    disembodiment: 'Reach Relational perception (score 9): the camera drifts off your body.',
    'emotion-amp': 'Visible in the first room: colour and light gain follows the dream mood.',
    infinite: 'Link twice: frames inside frames, in the view and the paintings.',
    synesthesia: 'Visible in the first room: every pattern note pulses as a coloured shape, sound on or off.',
    familiarity: 'Link once, then look around: echoes of the last place haunt this one.',
    identity: 'Reach Transformed perception (score 14): other selves orbit and argue in the panel.',
    ineffability: 'Reach Relational perception (score 9), then notice (F): answers arrive as glyphs.',
    introspection: 'Reach Transformed perception (score 14): memory orbs hang in the hall.',
    overload: 'Link twice: signal density fills the air; noticing picks out meaning.',
    existential: 'A faint unease in the first room; strongest in heavy-valence dreams: the vignette constricts.',
    mystical: 'Reach Transformed perception (score 14); strongest bright and vivid: light gathers.',
    absurdity: 'Visible in the first room: forms and paintings wobble and rehearse poses.',
    afterglow: 'Wake (button, hazard, or timer), then tap Dream again: a banner names the afterglow and the return is visibly warmer.',
  };
  EFFECTS.forEach((e) => { e.trigger = TRIGGERS[e.id]; });

  function createState() {
    return { notices: 0, links: 0, entitiesMet: 0, days: 1, wakes: 0, glyphsRead: 0, memoriesFound: 0 };
  }
  // Discovery score: noticing and linking are the progression verbs.
  function score(state) {
    return state.notices + state.links * 2 + state.entitiesMet * 2
      + (state.days - 1) * 3 + state.memoriesFound * 2 + state.glyphsRead;
  }
  function levelFor(state) {
    const s = score(state);
    let lvl = 0;
    LEVEL_THRESHOLDS.forEach((th, i) => { if (s >= th) lvl = i; });
    return lvl;
  }
  function nextLevelInfo(state) {
    const lvl = levelFor(state), s = score(state);
    const nextAt = lvl < LEVEL_THRESHOLDS.length - 1 ? LEVEL_THRESHOLDS[lvl + 1] : null;
    return { level: lvl, score: s, nextAt, remaining: nextAt == null ? 0 : nextAt - s };
  }
  // Chapter follows perception, with waking into a new day never regressing.
  function chapterFor(state) {
    return clamp(levelFor(state) + 1, 1, 5);
  }
  // The chapter a record() call just entered, or null. The app turns
  // this into a visible transition moment instead of a silent badge
  // text change the player never notices.
  function chapterTransition(before, after) {
    const from = chapterFor(before), to = chapterFor(after);
    return to > from ? CHAPTERS[to - 1] : null;
  }
  function record(state, event) {
    const next = { ...state };
    if (event === 'notice') next.notices++;
    else if (event === 'link') next.links++;
    else if (event === 'entity') { next.entitiesMet++; next.links++; }
    else if (event === 'wake') next.wakes++;
    else if (event === 'nextDay') { next.days++; next.wakes++; }
    else if (event === 'glyph') next.glyphsRead++;
    else if (event === 'memory') next.memoriesFound++;
    return next;
  }

  // Accessibility: reduceEffects 0..1 scales every intensity; flashing and
  // motion are hard switches. Calm mode is all three at once.
  function normalizeSettings(input = {}) {
    const calm = !!input.calm;
    return {
      calm,
      reduceEffects: calm ? 0.85 : clamp(Number(input.reduceEffects) || 0, 0, 1),
      reduceFlashing: calm || !!input.reduceFlashing,
      reduceMotion: calm || !!input.reduceMotion,
    };
  }

  // Emotional environment state machine (blueprint table).
  function emotionalState(axes) {
    const { valence: v, lucidity: l } = axes;
    if (v < -0.45 && l > 0.2) return { name: 'fear', response: 'Constricted spaces', hueShift: -30, tempoMul: 0.8, saturation: 45 };
    if (v < -0.45) return { name: 'sadness', response: 'Muted colors and distant sounds', hueShift: -15, tempoMul: 0.7, saturation: 35 };
    if (v > 0.45 && l > 0.45) return { name: 'wonder', response: 'Expansive environments', hueShift: 25, tempoMul: 1.15, saturation: 95 };
    if (v > 0.45) return { name: 'joy', response: 'Vibrant animation', hueShift: 15, tempoMul: 1.25, saturation: 90 };
    if (Math.abs(l) < 0.25) return { name: 'peace', response: 'Slow organic movement', hueShift: 0, tempoMul: 0.85, saturation: 60 };
    return { name: 'confusion', response: 'Unstable architecture', hueShift: 40, tempoMul: 1.05, saturation: 75 };
  }

  const GLYPHS = '◇◆○●△▽✦✧☾☀♾⌘⏣⟁⟡◈◎✺❂';
  // Ineffability: deterministic glyph rendering of a phrase. Same text,
  // same glyphs, so a player can learn to read a repeated entity.
  function glyphFor(text) {
    let h = 2166136261 >>> 0;
    const s = String(text);
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    let out = '';
    const n = 5 + (h % 5);
    for (let i = 0; i < n; i++) { h = Math.imul(h ^ (h >>> 13), 16777619) >>> 0; out += GLYPHS[h % GLYPHS.length]; }
    return out;
  }

  // Intensity of one effect right now: gated by level, driven by scene
  // axes where the blueprint says emotion/perception drives it, scaled by
  // accessibility. Always 0..1.
  function effectIntensity(effect, state, scene, settings) {
    const lvl = levelFor(state);
    if (lvl < effect.level) return 0;
    const unlock = 0.62 + 0.38 * clamp((lvl - effect.level + 1) / 2, 0, 1);
    const v = scene ? scene.axes.valence : 0, l = scene ? scene.axes.lucidity : 0;
    const mut = scene ? scene.mutation : 0;
    let drive = 0.82 + mut * 0.18;
    if (effect.id === 'existential') drive = clamp(0.3 - v * 0.8, 0.08, 1); // unease always; dread when heavy
    else if (effect.id === 'mystical') drive = clamp(0.28 + ((v + l) / 2) * 0.85, 0.1, 1); // light always gathers; peaks bright+vivid
    else if (effect.id === 'emotion-amp') drive = clamp(0.55 + Math.abs(v) * 0.45 + Math.abs(l) * 0.3, 0, 1);
    else if (effect.id === 'afterglow') drive = state.wakes > 0 ? clamp(0.95 - state.links * 0.05, 0.45, 0.95) : 0;
    else if (effect.id === 'familiarity') drive = state.links > 0 ? clamp(0.5 + state.links / 8, 0, 1) : 0;
    else if (effect.id === 'overload') drive = clamp(0.6 + Math.abs(l) * 0.4, 0, 1);
    const scaled = unlock * drive * (1 - settings.reduceEffects);
    return round(clamp(scaled, 0, 1));
  }

  // Concrete frame parameters the app consumes every frame. Every one of
  // the 20 effects lands here; nothing is display-only.
  function frameParams(state, scene, settingsInput, t = 0) {
    const settings = normalizeSettings(settingsInput);
    const byId = {};
    for (const e of EFFECTS) byId[e.id] = effectIntensity(e, state, scene, settings);
    const emotion = emotionalState(scene ? scene.axes : { valence: 0, lucidity: 0 });
    const motion = settings.reduceMotion ? 0.15 : 1;
    return {
      level: levelFor(state), chapter: chapterFor(state), score: score(state),
      emotion, intensities: byId,
      fractal: byId.geometry,                       // overlay rings alpha/count
      spatialWarp: round(byId.spatial * 0.55 * motion), // projection x-warp
      timeScale: round(1 + (byId.time - 0.5) * 1.1 * (settings.reduceMotion ? 0.3 : 1)), // entity/tempo rate
      egoDissolve: byId.ego,                        // HUD/crosshair fade
      network: byId.interconnected,                 // link-web alpha
      entityAwareness: byId.entities,               // entities turn/gather
      dualWorld: byId.alternate,                    // twin-reality bleed
      cameraDetach: round(byId.disembodiment * motion), // camera offset
      emotionGain: byId['emotion-amp'],
      recursion: Math.round(byId.infinite * 3),     // recursive frame depth 0..3
      synesthesia: byId.synesthesia,                // note-shape pulses
      familiarity: byId.familiarity,                // echo ghosts
      identityFragments: Math.round(byId.identity * 4),
      glyphs: byId.ineffability,                    // glyph dialogue share
      memoryOrbs: Math.round(byId.introspection * 6),
      overload: byId.overload,                      // particle/signal density
      fearVignette: byId.existential,
      transcendence: byId.mystical,
      absurdity: round(byId.absurdity * motion),    // form wobble
      afterglow: byId.afterglow,
      flashScale: settings.reduceFlashing ? 0 : 1 - settings.reduceEffects * 0.7,
      motionScale: motion,
    };
  }

  return { SYSTEMS, CHAPTERS, LEVELS, LEVEL_THRESHOLDS, EFFECTS, TRIGGERS, createState, score, levelFor, nextLevelInfo, chapterFor, chapterTransition, record, normalizeSettings, emotionalState, glyphFor, effectIntensity, frameParams };
});
