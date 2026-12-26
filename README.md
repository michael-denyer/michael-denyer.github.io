# Michael Denyer · Genomics · Data Engineering · AI

Personal landing page at [michael-denyer.github.io](https://michael-denyer.github.io) —
an interactive 3D obsidian and bioluminescent glass workshop run by cats and dogs,
powered by live GitHub commits.

## What's in the scene

- Boiler plasma reactors, the airship's waving PR pennant, the mainspring double-helix
  streak reactor, analog dials, the 19-cell per-character Solari split-flap repo board
  with hover preview cards, and the bottom commit telemetry ticker all read live GitHub
  data client-side (unauthenticated API + the profile repo's rendered café SVG), with
  baked fallbacks so the workshop never goes dark.
- Real-time Three.js WebGL scene with ACES Filmic tone mapping, studio PMREM metallic
  reflections, selective `UnrealBloomPass`, and custom GLSL shaders for the cathedral
  aurora skyline, bioluminescent plasma cores, flowing aether conduits, volumetric
  firebox flames, and diagonal cathedral god rays.
- Six articulated 3D animals (English bulldog stoker scooping from a riveted coal bunker,
  grey tabby telegraph operator, ginger-and-white kitten chasing a fluttering clockwork
  aether moth, orange tabby ladder engineer ratcheting Boiler 1's side valve, charcoal
  boiler sleeper, and aviator airship pilot dog) with hierarchical multi-joint kinematics,
  blinking eyelids, swiveling ears, flowing tails, cursor tracking, 3D acoustic ripple
  rings, cathedral-reverb Web Audio synthesis, and a recorded dog bark.
- Smooth camera parallax on wide screens; on portrait phones and tablets, drag the room or use
  the slider to pan along it.
- The ◐ control transitions between Midnight Bioluminescence and Twilight Sapphire
  Atelier lighting. The pause icon freezes animation (and starts paused when
  `prefers-reduced-motion` is enabled).

## Stack

Zero-build static ES modules with a self-hosted, MIT-licensed Three.js bundle
(`vendor/three-bundle.min.js`) under a strict `script-src 'self'` Content Security Policy.
Run `python3 -m http.server` and open it.

```text
index.html                  shell, header, split-flap repo board, HUD overlay, and ticker
style.css                   obsidian and frosted-glass chrome + 3D split-flap animations
vendor/three-bundle.min.js  self-hosted Three.js + post-processing passes (MIT)
js/main.js                  WebGLRenderer, EffectComposer, raycasting, camera, loop
js/workshop.js              obsidian cathedral architecture, reactors, gears, airship, moth
js/workshop-details.js      instanced hardware, trusses, fittings, telemetry, and prop details
js/shaders.js               custom GLSL aurora, plasma, conduit, flame, and god-ray shaders
js/textures.js              procedural basalt/stone/metal/fur PBR maps, gauges, plaques
js/crew3d.js                sculpted SkinnedMesh cats and dogs with 2-bone IK animation
js/crew-rig.js              binary SkinnedMesh loader, 2-bone analytical IK, spline sampler
js/crew-animation.js        chase physics, damped springs, and blink/bark/Morse envelopes
js/crew-gait.js             kitten footfall planner: planted paws, trot and gallop
js/effects3d.js             3D particles, acoustic ripples, steam plumes, parachuted PR crates
js/split-flap.js            per-character Solari repo display and expanded hover preview card
js/audio.js                 cathedral-reverb Web Audio synth + dog-bark.wav playback
js/data.js                  live GitHub data with public-only filtering and fallbacks
```

For an up-close turntable of all six 3D crew members with interactive pose controls,
open `/scripts/crew-preview.html` on the local server. Run `node scripts/check-crew.mjs`
to drive the real rigs in Node and check that paws stay planted, joints never snap when a
reaction starts or ends, clothing covers the fur, and pause holds the pose. After changing a
sculpt, run `node scripts/build-crew-models.mjs` to rebuild `assets/crew/*.bin`.

`npm ci --ignore-scripts && npm run lint` runs ESLint over the `.js` and `.mjs`
files. Before publishing edits, run `node scripts/version-assets.mjs` to stamp every
local asset with the same content-derived release ID, and verify with
`node scripts/version-assets.mjs --check`.
