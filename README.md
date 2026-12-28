# DMT Dream Procedural

An original procedural dream emulator in the Polyglot Procedural style: zero assets, seed in, surreal world out.

**Live demo:** https://frozen-in-flames.github.io/dmt-dream-procedural/

## What it does

- Generates deterministic surreal dream scenes from a seed: biome, palette, 42-71 procedural forms, entities, gravity, tempo, fog, and a diary entry. Same seed + day + link index always reproduces the same dream.
- Entities (watchers, gardeners, couriers, choirs, cartographers, gatekeepers, weavers, archivists) inhabit each scene. Walk into one or tap it to **link**: a deterministic teleport into a new scene derived from that entity.
- A **diary graph** records every scene on two axes, lucidity (still to vivid) and valence (heavy to bright), with nodes, link edges, statistics, and serialization.
- **Replay:** seed + op log reproduces the exact dream path, the Polyglot Procedural golden-path contract (seed + parameter sheet + op log).

## Why

Dream exploration as a math system instead of stored content: the world is a function, the diary is its trace, and linking is graph traversal. No two seeds dream alike, and every dream is reproducible and shareable by seed alone.

## Run

Open `index.html`, or serve the folder with any static server. Move with W A S D / arrows; touch an entity to link deeper; change the seed to dream differently; Next day advances the dream calendar.

## Test

```sh
node --test "tests/*.test.js"
```

Tests prove determinism, procedural completeness, entity linking, diary graph round-trip, op-log replay, and biome variety across seeds.

## Limits

Artistic dream simulation only. All names, biomes, entities, text, and geometry are original and generated; no third-party assets, characters, or text are used. Rendering is a dependency-free canvas projection, not a full 3D engine session; the engine core (`src/engine.js`) is renderer-independent and portable to other Polyglot Procedural session types.
