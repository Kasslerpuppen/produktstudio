# Produktstudio

A small, local-first 3D product image studio for preparing square product photos. The first prototype uses Three.js and Vite and runs in a modern browser with WebGL 2, including Safari on macOS.

## Start

Requires Node.js 20.19+ or 22.12+.

```sh
npm install
npm run dev
```

Open the local URL printed by Vite. Do not open `index.html` directly; browser modules need to be served over HTTP. Build a static site with `npm run build`.

## In this prototype

- Import a local GLB model; the model is fitted to the scene and its original materials are kept.
- Orbit, pan and zoom the camera.
- Save and reopen portable `.produktstudio` project files with embedded GLB models, camera views, background, output size and lighting settings.
- Fit the preview to the browser workspace and expand it for composition without changing camera zoom or export size.
- Use a large matte floor that receives a soft real-time shadow.
- Change floor color and shadow strength.
- Load a local equirectangular `.hdr` or `.exr` environment, or a 360° `.jpg`, `.jpeg` or `.png` panorama.
- Start with the neutral Standardstudio environment, or choose from ten included indoor panorama presets grouped by the number of active light sources.
- Adjust environment intensity and rotation.
- Adjust object scale and rotation.
- Export a PNG with a square default size of **1200 × 1200 px**. Presets and custom dimensions up to 8192 px are available.

Models and HDRI files are loaded in the browser and are not uploaded by the app.

## Current limits

The interactive preview is real-time and shadow-map based; contact shading and material accuracy will vary by model and browser/GPU. JPG and PNG environment images must be 360° equirectangular panoramas and do not contain HDR lighting values. Project files include local models and custom environment maps, so file size depends on the assets in the scene. The app does not batch-render or package as a native macOS app.

## Rendering

The real-time WebGL preview remains the composing view. The separate **Rendera slutbild · path tracing** action starts a progressive WebGPU path-traced PNG export. The first prototype uses 64 samples, accepts images up to 4 megapixels, and requires a browser and GPU with WebGPU. Keep the project open while it renders. If WebGPU is unavailable or the render fails, use the regular real-time PNG export.

Path tracing uses the active equirectangular HDRI/EXR/JPG/PNG as the lighting environment, so bright areas in a panorama can contribute light and soft shadows. Standardstudio uses a generated environment with broad light panels for the path-traced mode. The path-traced mode is an early prototype: it has no denoiser yet, can take a while, and some GLB material types may not match the real-time preview. It creates a matte floor that matches the selected background tone, while the path tracer computes cast shadows physically instead of applying the preview’s shadow-strength slider.

WebGPU is required by the current path tracer library. This does not turn the real-time preview into a ray tracer; it adds a separate export backend and means path-traced export availability depends on the browser and GPU.

## Compatibility

This project has no Adobe dependency. It uses standard browser APIs, Three.js and Vite. Future macOS compatibility still needs to be checked against each Apple system release and the target Safari/WebGL implementation.
