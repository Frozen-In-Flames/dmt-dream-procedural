# Perception audit: claims proven in play

Defect report (Dec 28, 2026, played on iPhone): most of the 20-effect
claims did not seem to work. Audit confirmed it: a fresh player saw
all twenty intensities at zero, the deepest effects needed discovery
score 28, fear and transcendence sat at zero on neutral dream axes,
synesthesia needed sound on, afterglow had no reachable wake verb in
the UI, and the backend panels were the front end.

Fixes shipped with this audit:

- The playable dream is the front end: full-bleed game first screen,
  minimal HUD, Notice/Sound/Wake quick actions. Diary graph,
  perception panel, AQL map, seed/quality/accessibility controls are
  behind the Inspect menu, closed by default on phone and desktop.
- Five effects are visible in the first room (geometry, emotion-amp,
  synesthesia, absurdity, existential unease). Framework thresholds
  are now score 0/2/5/9/14 (notice +1, link +2), so six notices and
  four links reveal everything, inside the first minutes.
- Baseline intensities raised; conditional effects keep honest
  peaks (fear in heavy dreams, transcendence bright and vivid) with
  a visible floor instead of zero.
- Every effect card in Inspect names how to see it in play, and the
  panel states discoveries remaining to the next framework.
- Accessibility reductions scale the raised baselines back down;
  calm mode stills the house and kills flashing.

## Effect by effect

| Effect | How a player triggers/sees it | Verified how |
|---|---|---|
| Geometric hallucinations | Visible in the first room; noticing deepens the lattice rings and wall lattice | Fresh-state intensity test; phone first-screen screenshot |
| Spatial distortion | Link twice (score 5): corridors bend, projection warps as you turn | Intensity test at score 14; house corridor-warp test |
| Time distortion | Link twice: time rings expand at the dream rate, entity pace and note tempo follow | frameParams timeScale test; deep screenshot rings |
| Ego dissolution | Score 14: crosshair, title, chapter badge, and HUD dissolve | Gating test; deep screenshot faded HUD |
| Interconnectedness | Score 9: bright web with nodes links inhabitants and doors | Intensity test; deep screenshot web |
| Autonomous entities | Score 9: inhabitants glow with a watching halo, gather, answer in glyphs | Entity-awareness code path; deep screenshot halos/glyphs |
| Alternate reality | Link twice: twin reality bleeds in from one side, one wall hue-flips | Intensity test; deep screenshot bleed |
| Disembodiment | Score 9: camera drifts off the body; the body stays as a seated light | Deep screenshot body silhouette |
| Emotional amplification | Visible in the first room: colour wash and light gain follow mood | Fresh-state test; dread/wonder screenshots |
| Infinite space | Link twice: recursive frames in the view and inside paintings | Recursion parameter test; deep screenshot frames |
| Synesthesia | Visible in the first room: pattern notes pulse as coloured shapes, sound on or off | Note-pulse path runs without audio; deep screenshot pulse |
| Profound familiarity | Link once: echo-ghosts of the previous place haunt this one | Familiarity drive test after one link |
| Identity fragmentation | Score 14: other selves orbit the crosshair and argue in Inspect | Identity parameter test; deep screenshot orbit |
| Ineffability | Score 9, then Notice: answers arrive as deterministic glyphs | Glyph determinism test; deep screenshot glyphs |
| Heightened introspection | Score 14: glowing memory orbs hang in the hall | Memory-orb parameter test; deep screenshot orbs |
| Cognitive overload | Link twice: signal density fills the air | Overload intensity test; deep screenshot density |
| Existential fear | Unease in the first room; constricting vignette in heavy-valence dreams | Heavy-scene fear test (>0.5); deep-heavy screenshot |
| Mystical transcendence | Score 14; light gathers, peaking bright and vivid, chandeliers first | Bright-scene transcendence test (>0.5); deep-bright screenshot |
| Absurdity | Visible in the first room: forms and paintings wobble and rehearse poses | Fresh-state test; first-screen screenshot |
| Emotional afterglow | Wake (button, stairwell, or timer), then tap Dream again: a banner names the afterglow and the return is warmer | Afterglow-only-after-waking test; Wake button records the wake; headless phone run shows the banner |

## Legibility pass (Dec 28, 2026, after real-iPhone play to Ch. 5)

Defect found by audit: the banner element Notice wrote to did not
exist in the page, so noticing threw and said nothing in play, even
though progression recorded. Chapter crossings changed only badge
text, behind-you changes were a stale HUD line with no direction,
and waking left no named route back. Fixes, all perceptible inside
the first minutes on phone:

- A real banner over the dream carries notice results, chapter
  crossings (chapter name + theme, rising cue when sound is on),
  waking, and the afterglow return. The Wake button renames itself
  Dream again while awake.
- Behind-you changes name their body-relative direction in the HUD
  (expiring, not stale), point a gold edge marker at the change
  while it is out of view, shimmer the changed painting/door frame
  gold for a few seconds once faced (steady outline under
  reduce-flashing/calm), and pan a soft cue toward it when sound is
  on. The first change of a run explains the marker in the banner.
- Pure logic is unit-tested: `mutationCue` direction/bearing cases
  and `chapterTransition` firing exactly on framework crossings
  (54 tests total). Visual proof: `proof/house/legibility-*.png`
  phone screenshots (notice banner, chapter banner, change marker,
  afterglow return) from headless Chromium, visually checked.

Automated proof: `node --test tests/*.test.js` includes
first-minutes reachability (five effects above 0.15 at spawn, all
twenty above 0.15 by score 14, conditional peaks, calm scaling) and
trigger completeness. Visual proof: `proof/house/` phone and desktop
first screens (game only, no dashboard) plus deep-perception phone
screenshots in bright and heavy moods. The `?perc=deep` parameter
sheet starts at the earned score-14 state for proof and sharing;
normal play earns it by noticing and linking.

Honest limits: screenshots are headless Chromium software rendering.
Real iPhone GPU and real RK3588/Ryzen hardware performance remain
UNVERIFIED. Effects at full transformed perception stack heavily by
design; calm mode and the reduce-effects slider are the control.
