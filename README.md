# Winter Night

An independent Three.js Christmas scene inspired by the supplied reference video. It opens on a spiral galaxy of silver-white particles turning on the ice; the particles then wind up from the centre of the disc and grow into a dense particle tree while the camera cranes down to meet it. A fine spiral light ribbon wraps the tree, a star flares on top, snow crystals drift through green and violet aurora curtains, fireworks open at both sides, and a softly reflective frozen lake mirrors it all. “Merry Christmas” stands glowing on the ice in front of the tree. The scene is silent and does not use personal photos or external 3D assets.

## Run locally

```sh
npm install
npm run dev
```

Open the local address printed by Vite. Drag with the mouse to orbit and use the scroll wheel to zoom; the camera does not rotate automatically. To create a static website bundle, run `npm run build`; the output is written to `dist/` and can be published by a static hosting service.

Tree particles use custom GPU shader attributes and additive glow, based on the [official Three.js custom-attribute particle example](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_buffergeometry_custom_attributes_particles.html). Each particle carries two positions — one on the galaxy disc, one on the tree — and the vertex shader blends between them, so the whole morph runs on the GPU. Particle placement is seeded, and reduced-motion preferences show the settled scene with no camera move or fireworks.
