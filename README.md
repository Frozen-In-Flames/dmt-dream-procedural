# DMT Dream Procedural

An original procedural dream in the Polyglot Procedural style: zero assets, seed in, surreal world out. First person, no inventory, no combat, no enemies, no weapons. You wake inside a painterly house that refuses to say whether it is horror or psychedelic. The objective is perception itself: noticing and linking deepen it through five frameworks and five chapters.

**Live demo:** https://frozen-in-flames.github.io/dmt-dream-procedural/

The playable dream is the front end: full-bleed game first screen,
minimal HUD, Notice/Sound/Wake quick actions. The diary graph,
perception panel, AQL map, and seed/quality/accessibility controls
are backend inspection behind the **Inspect** menu, closed by
default on phone and desktop. Claims are proven in play, not in
panels; see [PERCEPTION-AUDIT.md](PERCEPTION-AUDIT.md).

## What it does

- **First-person movement** on every device: W A S D heading-relative move/strafe, drag to look (yaw + pitch), Shift to run, arrow keys turn, R looks behind, F notices/scans what you face. Mobile gets a left joystick, drag-look, and a RUN button. The dream
  itself is the whole first screen on phone and desktop alike, with a
  boot watchdog that offers a fresh reload instead of ever sitting on
  a loading screen.
- **The house** (`src/house.js`). A procedural interior of painterly rooms and corridors: framed paintings that distort, melt, and change their motif; side doors and corridor bends that rearrange **only while unobserved**, outside your view direction; a far door threshold; chandeliers, wainscot, brush-stroked walls, a rug that runs the length of the hall. The threshold day always starts inside, interior places keep their interior, and other linked scenes enter their house by seed. Perception **stability** replaces health: as it falls the corridor bends and the walls breathe; noticing restores it.
- **Horror, or psychedelic?** The same house, same seed, same architecture reads as dread at low valence (muted, constricted, red-eyed portraits, heavy silence in the vignette) and as wonder at high valence and lucidity (saturated, gilded, flower-crowned portraits, light through every seam). Between them both readings are present at once. The house asks the question and never answers it. Share a reading with the parameter sheet: `?seed=…&valence=-1&lucidity=0.8` dreams the dread house, `?valence=1&lucidity=1` the wonder house.
- **Behind-you changes are ops, and they are legible.** Every painting change, door relocation, and corridor shift is a seeded op recorded in the house op log with the player pose and view dot that proved it unobserved. Seed + parameter sheet + op log replays the run exactly; the diary graph records each mutation too. In play, each change names its body-relative direction in the HUD ("A painting changed behind you to the left"), a gold marker at the screen edge points toward it while it is out of view, the changed frame shimmers gold for a few seconds once you turn to it (steady outline under reduce-flashing/calm), and with sound on a soft cue pans toward it. The first change of a run explains the marker in a banner.
- **Collision is the route.** Touching anything — a painting, a door, a statue, a roaming entity, a glowing threshold gate, even the edge of the world — links the dream deterministically into a new scene derived from what you touched. Falling into a pit or the dark stairwell ends the dream early.
- **Places recur, surfaces mutate.** 16 original place archetypes (village, street, works, shore, field, plaza, interior, void) return across days, but palettes and surfaces swap more often the more days and links accumulate. The horizon itself starts to wobble as mutation rises.
- **A dream is time-boxed.** Ten minutes, then you wake; the day is recorded and the next day dreams differently. Occasional days open with a short poem interlude instead of free exploration.
- **Diary graph.** Every scene is plotted on lucidity (still to vivid) and valence (heavy to bright) axes with quadrant labels, link edges, diary entries, and statistics. Flashback replays the recorded path in condensed form.
- **Sound as pattern pool.** Each scene generates a 16-step melodic pattern (scale, root, tempo, waveform from the seed and the dream axes); linking shifts the pattern with the place. Toggle with the Sound button.
- **Replay:** seed + op log reproduces the exact dream path and every behind-you house change, the Polyglot Procedural golden-path contract (seed + parameter sheet + op log).
- **20 psychological effects as mechanics** (`src/perception.js`). The full blueprint encoded as systems, not decoration: geometric hallucinations (fractal lattice), spatial distortion (non-Euclidean projection warp), time distortion (dream-rate entity/tempo clock), ego dissolution (HUD/crosshair fade), interconnectedness (visible link web), autonomous entities (they notice and gather first), alternate reality (twin-world bleed), disembodiment (detached camera), emotional amplification (valence/lucidity gain), infinite space (recursive frames), synesthesia (notes pulse as pitch-hued shapes), profound familiarity (echo-ghosts of prior scenes), identity fragmentation (orbiting selves), ineffability (deterministic glyph dialogue), heightened introspection (memory orbs), cognitive overload (signal density), existential fear (constricting vignette), mystical transcendence (celestial light), absurdity (wobbling forms), and emotional afterglow (the next scene returns warmer after waking). Six systems: reality manipulation, perception shader, emotional environment (wonder/fear/peace/confusion/joy/sadness state machine), nonhuman intelligence, memory/identity, audio-reactive world. All twenty act inside the house: fractal lattice on the walls, corridor warp, house clock rate, HUD fade, entity web through the rooms, twin-house bleed on one wall, detached camera, mood gain, recursive frames inside paintings, notes as wall shapes, echo-ghosts, other selves in portraits, glyph answers behind open doors, memory orbs in the hall, signal density, fear constriction, chandelier transcendence, paintings rehearsing impossible poses, and afterglow warmth on return.
- **Perception progression and chapters.** Ordinary → Expanded → Spatial → Relational → Transformed perception, earned by noticing (F or Notice, +1) and linking by touch (+2) at discovery thresholds 0/2/5/9/14, so every effect is reachable inside the first minutes and five are visible in the first room, across five chapters: The Threshold, The Infinite, The Other, The Self, The Return. Crossing into a new chapter is a moment in play: a banner names the chapter and its theme over the dream (with a rising cue when sound is on), not just a badge text change. Noticing answers in the same banner with what you faced. Waking (button, hazard, or timer) renames the Wake button to Dream again, and the warm return is announced as afterglow while the warmth is on the woodwork. The Inspect panel shows every effect, its system, chapter, unlock framework, live intensity, and exactly how to see it in play, plus discoveries remaining to the next framework.
- **Accessibility.** Calm mode, reduce-effects slider, reduce-flashing and reduce-motion switches, persisted, with the OS reduced-motion preference as the default. Flashing can be taken to zero without losing the other effects. Reducing effects also stills the house: straighter corridors, slower behind-you changes.
- **AQL dream map.** The IBM Quantum AQL visualization geometry adapted to dream tuning (`src/aql-map.js`): an Ising-style coupled energy landscape over six dream parameters (valence, lucidity, mutation, tempo, fog, gravity), drawn as a valence-by-lucidity map; a Bayesian search path (Latin-hypercube seed design, Gaussian-process surrogate, expected-improvement acquisition) walking it; flags bracketing the optimum valley; and the qubit chain each parameter drives. "Optimize dream seed" runs 40 evaluations plus pattern polish and derives a tuned seed; "Dream the optimum" dreams it. Tap the map to read energy anywhere. Classical quantum-inspired code: nothing runs on quantum hardware, no IBM/Qiskit dependency, and no quantum speedup is claimed. The energy model is an analytic stand-in for dream quality; the derived seed is what actually dreams.

## Why

Dream exploration as a math system instead of stored content: the world is a function, collision is graph traversal, the diary is its trace. No two seeds dream alike, and every dream is reproducible and shareable by seed alone. It runs in any browser; the renderer-independent engine core (`src/engine.js`) is portable to other Polyglot Procedural session types, including XR.

## Run

Open `index.html`, or serve the folder with any static server.

## Test

```sh
node --test tests/*.test.js
```

Tests prove determinism, procedural completeness, heading-relative movement, collision-linking through forms/gates/entities/boundary, hazard waking, spawn clearing, mutation growth, sound-pattern generation, entity roaming, notice/scan facing, diary graph round-trip, op-log replay, place variety across seeds, the house (deterministic generation, no combat/enemies/weapons/health, behind-you mutations only on unobserved targets and never when everything is watched, seeded op-log replay exactness, painting state/motif/distortion change, door relocation, the same house flipping dread to wonder with valence and staying ambiguous between, all 20 effects bounded inside the house, accessibility stilling the interior, walls holding while doors and paintings link, indoor noticing, mutation-cue direction), the perception systems (20-effect completeness across six systems, progression monotonicity, level gating, accessibility scaling and calm-mode flashing, emotion state machine, axis-driven fear/transcendence, afterglow only after waking, deterministic glyphs, chapter-transition moments), and the AQL map: landscape determinism and zero valley floor, map argmin at the optimum slice, flag bracketing, GP certainty at observed points, expected-improvement ordering, Bayesian path beating same-budget random search on every tested seed, qubit-chain shape, stable derived seed that generates a real scene, and the no-speedup disclaimer.

## Quality baselines

Renders at the RK3588 ARM64 floor (720p internal cap, 60 fps target,
300 draw-call budget) by default and scales to the Ryzen mini-PC
class (1080p, supersample headroom) only when the device proves it.
Auto tier detection, dynamic-resolution governor, Quality selector,
`?quality=` override, `?bench=1` proof mode. See [QUALITY.md](QUALITY.md).
On-device RK3588/Ryzen performance is UNVERIFIED until a bench run on
real hardware.

Real-iPhone play is verified: Aries played the live build on his own
iPhone and sent gameplay video on Dec 28, 2026, reaching chapters
1-5 in play. That video also exposed a phone HUD overlap (status
wrapping under RUN, joystick over status text, hint clipped at the
bottom edge); the HUD now sits in the clear column between the
joystick and the RUN/quick-action column with safe-area insets on
all sides. RK3588/Ryzen hardware remains unverified.

## Limits

Artistic dream simulation only. All names, places, entities, text, sound patterns, and geometry are original and generated; no third-party assets, characters, or text are used. Rendering is a dependency-free first-person canvas projection, not a full 3D engine session.
