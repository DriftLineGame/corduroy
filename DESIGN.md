# Corduroy: design notes

Read this first if you are picking the project up in a new session. The brief is `ski-hill-sim-build-prompt.md`.

## Status

See "Known issues" at the bottom and `CHANGELOG.md` for what is done. **The look has not been approved yet.**
Chunks 1 and 2 were built in one unattended night session, with the owner's permission to skip the stops for that session only.

## 3D tools and asset sources (checked in this environment)

| Source | Usable? | Notes |
|---|---|---|
| Blender 4.5.9 LTS, no window, driven by Python | **Yes** | From `download.blender.org`. Modelling, cloth, rigging, Cycles baking (CPU only) and GLB export all work |
| Blender Studio "Human Base Meshes" bundle v1.4.1 | **Yes** | CC0 (checked in the file's own asset data). Real anatomical male and female bodies, used under the riders' clothes |
| three.js 0.188.0 with `WebGPURenderer` and TSL | **Yes** | Pinned. Both WebGPU and the WebGL 2 fallback run here, but only on a software renderer |
| Poly Haven | **No** | The catalogue API answers, but the files are on `dl.polyhaven.org`, which this environment blocks |
| ambientCG | **No** | The site answers, but downloads redirect to `acg-download.struffelproductions.com`, which is blocked |
| Motion capture libraries | Not used | None reachable that I could verify the licence of |

**Choice:** Blender scripts for every important model, with materials baked to textures (base colour, normal, roughness, metal, AO).
Textures are made by our own scripts, so nothing depends on the blocked sites. The CC0 human meshes give the riders real proportions.
Nothing important falls back to basic Three.js shapes.

**Would help later:** allowing `dl.polyhaven.org` in the environment's network settings (scanned bark, rock and wood textures).
