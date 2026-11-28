# PROJECT_STATE — Tĩnh Viên (3D Japanese Garden)
Goal: Photorealistic, explorable procedural 3D Japanese garden at golden hour (Three.js + React + Vite), natural/organic/imperfect, 60fps target on integrated GPU at "Trung bình".
Principles: Seeded RNG (`mulberry32`), zero external assets/HDRIs, PBR procedural materials, `InstancedMesh` batching, no symmetric/grid layouts.
Conventions: Units in meters (`1 = 1m`), `+Y` up, `WATER_LEVEL = 0.0`, shared RNG/noise in `src/garden/noise.ts`.

## Checklist (A–F)
- A. Terrain: **DONE** (`terrainMath.ts` `groundHeightAt`/`getSurfaceWeights`, `terrainBuilder.ts` `createTerrainRig`)
- B. Pond water: **DONE** (`waterBuilder.ts` `createWaterRig`)
- C. Lighting: **DONE** (`lightingMath.ts` `computeLightingForTime`, `atmosphereBuilder.ts` `createAtmosphereRig`)
- D. Camera: **DONE** (`terrainMath.ts` `DEFAULT_CAMERA_POSE`, `GardenCanvas.tsx` `OrbitControls`)
- E. Vietnamese UI: **DONE** (`GardenControls.tsx` `GardenControls`)
- F. Tech/Perf: **DONE** (`GardenCanvas.tsx`, `types.ts` `QUALITY_CONFIGS`, `adaptiveQualityMath.ts` `stepAdaptiveQuality`)

## Architecture Map (File → Responsibility)
- `index.html`, `package.json`, `tsconfig.json`, `vite.config.ts`, `metadata.json`: App entry, deps, TS/Vite config (0.0.0.0:3000), metadata.
- `src/main.tsx`, `src/index.css`, `src/App.tsx`: React root mount, Tailwind v4 + slider styles, state/autosave/shortcuts orchestration.
- `src/components/GardenCanvas.tsx`: WebGLRenderer (ACESFilmic/sRGB/PCFSoft), Orbit/TransformControls, EffectComposer, render loop.
- `src/components/GardenControls.tsx`: Vietnamese HUD dock (Thấp/Trung bình/Cao, time-of-day, wind, petals, DOF, camera reset).
- `src/components/LibraryPanel.tsx`, `InspectorOutlinerPanel.tsx`: Extra object-library browser, inspector & outliner UI (beyond A–F).
- `src/garden/types.ts`, `noise.ts`, `adaptiveQualityMath.ts`: Quality presets, deterministic `mulberry32`/Simplex/fBm, FPS auto-scaler.
- `src/garden/proceduralTextures.ts`: Procedural Canvas/Data textures (moss, earth, gravel, stone, bark, wood, tile, shoji, foliage, koi, water).
- `src/garden/terrainMath.ts`, `terrainBuilder.ts`: Pond SDF, ground height/slope/masks, multi-texture blended terrain + Karesansui raking.
- `src/garden/waterBuilder.ts`: Dark teal pond shader with depth alpha, animated ripple normals, Fresnel sky reflection & sun specular.
- `src/garden/lightingMath.ts`, `atmosphereBuilder.ts`: Time-of-day solar/sky/fog math, `Sky`, PMREM env, `DirectionalLight`, haze, god rays.
- `src/garden/rocksBuilder.ts`, `steppingStonesBuilder.ts`: Displaced boulders with moss/wet band, river pebbles, tobi-ishi stone path.
- `src/garden/bridgeBuilder.ts`, `lanternsBuilder.ts`, `minkaBuilder.ts`: Arched cedar bridge, flickering stone lanterns, background minka house.
- `src/garden/koiMath.ts`, `koiBuilder.ts`: Boids koi school avoiding piers/rocks, animated swimming shader & species textures.
- `src/garden/vegetationMath.ts`, `sakuraBuilder.ts`, `undergrowthBuilder.ts`, `petalsBuilder.ts`: Asymmetric trees, blossoms, undergrowth, petals.
- `src/garden/library/catalogTypes.ts`, `catalog.ts`, `proceduralBuilders.ts`: Built-in placeable asset specs & procedural builders.
- `src/garden/library/placementMath.ts`, `historyStack.ts`, `thumbnailRenderer.ts`, `userLibraryManager.ts`: Snap/collision, undo/redo, GLB import.
- `src/garden/gardenMath.test.ts`, `src/garden/library/libraryMath.test.ts`: 18 Node unit tests for math, boids, placement, and history.

## Known Issues
- No truncation, syntax errors, or test failures (18/18 tests pass; `tsc --noEmit` & `vite build` pass).
- `waterBuilder.ts` uses an approximated sky tint in Fresnel reflection rather than sampling the live PMREM env directly.
- `GardenGradeVignetteShader` runs after `OutputPass` (post-tonemap/sRGB); `SCENE_FIXED_OBSTACLES` in `placementMath.ts` slightly diverges from right sakura/tall lantern positions.

## NEXT
- Stage 2 (if requested): Review A–F edge cases (e.g., water reflection fidelity vs PMREM, god-ray visibility across angles).
- Stage 3 (after "next"): Natural-look polish pass on shaders, water reflections, shoreline transitions, and visual cohesion.
