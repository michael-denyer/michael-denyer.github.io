# Workshop assets

Workshop geometry, PBR basalt and brushed-metal surfaces, and custom GLSL shaders
are rendered live in WebGL through Three.js (self-hosted in `vendor/three-bundle.min.js`).

## Sculpted Rigged Crew (`assets/crew/*.bin`)

The six 3D animals (`stoker.bin`, `operator.bin`, `kitten.bin`, `engineer.bin`,
`sleeper.bin`, `pilot.bin`) are smooth SDF-sculpted, Surface-Nets-meshed,
Taubin-smoothed, AO-shaded, bone-skinned binary meshes generated reproducibly
via `bun scripts/build-crew-models.mjs`.

## Audio

See `assets/audio/README.md` for attribution and licensing details for the
recorded dog bark (`assets/audio/dog-bark.wav`). All other workshop effects
(purr, mew, Morse telegraph, steam whistle, metallic clank, aether surge) are
synthesized live via the Web Audio API in `js/audio.js`.
