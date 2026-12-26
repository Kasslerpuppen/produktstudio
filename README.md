# Produktstudio

A small, local-first 3D product image studio for preparing square product photos. The first prototype uses Three.js and Vite and runs in a modern browser with WebGL 2, including Safari on macOS.

## Start

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Build a static site with `npm run build`.

## In this prototype

- Import a local GLB model; the model is fitted to the scene and its original materials are kept.
- Orbit, pan and zoom the camera.
- Save and reopen portable `.produktstudio` project files with embedded GLB models, camera views, background, output size and lighting settings.
- Fit the preview to the browser workspace and expand it for composition without changing camera zoom or export size.
- Use a large matte floor that receives a soft real-time shadow.
- Change floor color and shadow strength.
- Load a local equirectangular `.hdr` or `.exr` environment, or a 360° `.jpg`, `.jpeg` or `.png` panorama.
- Choose from ten included indoor panorama presets, grouped by the number of active light sources.
- Adjust environment intensity and rotation.
- Adjust object scale and rotation.
- Export a PNG with a square default size of **1200 × 1200 px**. Presets and custom dimensions up to 8192 px are available.

Models and HDRI files are loaded in the browser and are not uploaded by the app.

## Current limits

This is an initial real-time preview, not a path tracer. Shadows are shadow-map based; contact shading and material accuracy will vary by model and browser/GPU. JPG and PNG environment images must be 360° equirectangular panoramas and do not contain HDR lighting values. Project files include local models and custom environment maps, so file size depends on the assets in the scene. The app does not batch-render or package as a native macOS app.

## Next steps

1. Validate GLB and HDRI import, export dimensions, and rendering on Apple Silicon Safari.
2. Refine contact shadows and floor/background matching after visual review.
3. Preserve studio settings when replacing a model.
4. Evaluate path tracing only after measuring the real-time baseline on target Macs.
5. Package for macOS once the browser prototype is stable.

## Compatibility

This project has no Adobe dependency. It uses standard browser APIs, Three.js and Vite. Future macOS compatibility still needs to be checked against each Apple system release and the target Safari/WebGL implementation.
