import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CAMERA_POSE,
  WATER_LEVEL,
  getSurfaceWeights,
  gravelZoneMask,
  groundHeightAt,
  pondSignedDistance,
} from './terrainMath';
import { computeLightingForTime, formatTimeClock } from './lightingMath';
import { fbm2D, mulberry32 } from './noise';
import {
  generateClusteredPlants,
  generateOrganicTreeSkeleton,
  generateSteppingStonePath,
} from './vegetationMath';

test('deterministic noise & PRNG yield repeatable values', () => {
  const r1 = mulberry32(42);
  const r2 = mulberry32(42);
  assert.equal(r1(), r2());
  assert.equal(r1(), r2());
  assert.equal(fbm2D(1.5, -2.25, 4), fbm2D(1.5, -2.25, 4));
});

test('pond basin is organic, non-circular, and submerged below water level', () => {
  // Foreground pool center should be deeply submerged
  const poolDist = pondSignedDistance(1.55, 3.65);
  assert.ok(poolDist < -0.5, `Expected negative pond SDF in pool center, got ${poolDist}`);
  const poolHeight = groundHeightAt(1.55, 3.65);
  assert.ok(poolHeight < WATER_LEVEL - 0.3, `Expected submerged pond bed, got ${poolHeight}`);

  // Left-channel arm should also be submerged
  const armHeight = groundHeightAt(-4.6, -1.1);
  assert.ok(armHeight < WATER_LEVEL - 0.2, `Expected submerged far-left arm, got ${armHeight}`);

  // Non-circular check: radial distances around (1.55, 3.65) differ significantly across angles
  const probeNorth = pondSignedDistance(1.55, 3.65 - 2.6);
  const probeWest = pondSignedDistance(1.55 - 2.6, 3.65);
  assert.notEqual(
    Math.round(probeNorth * 100),
    Math.round(probeWest * 100),
    'Pond shoreline must not be rotationally symmetric',
  );
});

test('camera starts at human eye height (~1.6m above terrain) on dry land', () => {
  const { x, y, z } = DEFAULT_CAMERA_POSE.position;
  const groundY = groundHeightAt(x, z);
  assert.ok(groundY > WATER_LEVEL, `Camera should stand on dry land, groundY=${groundY}`);
  const eyeOffset = y - groundY;
  assert.ok(
    eyeOffset >= 1.25 && eyeOffset <= 1.85,
    `Expected camera eye height ~1.6m above ground, got ${eyeOffset.toFixed(2)}m`,
  );
});

test('surface blending weights are normalized and match terrain zones', () => {
  const pondWeights = getSurfaceWeights(1.55, 3.65);
  const sumPond =
    pondWeights.moss + pondWeights.dampEarth + pondWeights.gravel + pondWeights.pondBed;
  assert.ok(Math.abs(sumPond - 1.0) < 1e-6);
  assert.ok(pondWeights.pondBed > 0.7, 'Pond center should be dominated by pondBed');

  const gravelWeights = getSurfaceWeights(-2.65, 5.45);
  const sumGravel =
    gravelWeights.moss + gravelWeights.dampEarth + gravelWeights.gravel + gravelWeights.pondBed;
  assert.ok(Math.abs(sumGravel - 1.0) < 1e-6);
  assert.ok(gravelZoneMask(-2.65, 5.45) > 0.5, 'Left courtyard should be a gravel zone');
  assert.ok(gravelWeights.gravel > 0.4, 'Left courtyard should have strong gravel weight');
});

test('golden-hour lighting places low warm sun behind-right', () => {
  const golden = computeLightingForTime(17.33);
  assert.equal(formatTimeClock(17.33), '17:20');
  assert.equal(golden.phaseLabelVi, 'Giờ vàng');
  assert.ok(
    golden.elevationDeg > 5 && golden.elevationDeg < 18,
    `Golden hour sun should be low, got ${golden.elevationDeg}°`,
  );
  // Behind-right relative to camera looking toward -Z: sunDirection.x > 0 and sunDirection.z < 0
  assert.ok(golden.sunDirection.x > 0.15, 'Sun should be to the right (+X)');
  assert.ok(golden.sunDirection.z < -0.5, 'Sun should be behind the garden (-Z)');
  // Warm sun vs cool sky fill
  assert.ok(golden.sunColor[0] > golden.sunColor[2], 'Sun should be warm');
  assert.ok(golden.hemiSkyColor[2] > golden.hemiSkyColor[0], 'Sky fill should be cool');
});

test('sakura recursive skeleton produces asymmetric branching and blossom anchors', () => {
  const treeL = generateOrganicTreeSkeleton({
    rootX: -4.8,
    rootZ: -2.4,
    leanX: 0.45,
    leanZ: 0.12,
    trunkHeight: 2.3,
    baseRadius: 0.34,
    seed: 1001,
    maxDepth: 3,
  });
  const treeR = generateOrganicTreeSkeleton({
    rootX: 4.2,
    rootZ: -1.4,
    leanX: -0.42,
    leanZ: 0.1,
    trunkHeight: 2.25,
    baseRadius: 0.32,
    seed: 2002,
    maxDepth: 3,
  });
  assert.ok(treeL.branches.length > 15, 'Left sakura must have multi-level recursive branches');
  assert.ok(treeL.blossomAnchors.length > 20, 'Left sakura must have outer twig blossom anchors');
  assert.notEqual(
    treeL.branches[1].points[1].x,
    -treeR.branches[1].points[1].x,
    'Trees must be asymmetric, never mirrored clones',
  );
});

test('stepping stones wind on dry land with varied sizes and heights', () => {
  const stones = generateSteppingStonePath(51092);
  assert.ok(stones.length >= 10, `Expected >= 10 stepping stones, got ${stones.length}`);
  for (const s of stones) {
    assert.ok(pondSignedDistance(s.x, s.z) > 0, 'Stepping stones must sit outside deep water');
    assert.ok(s.y > groundHeightAt(s.x, s.z), 'Stepping stone top must sit above ground');
  }
});

test('clustered Poisson undergrowth respects minimum spacing and organic scale bounds', () => {
  const ferns = generateClusteredPlants({
    seed: 7711,
    targetCount: 80,
    minSpacing: 0.32,
    clusterCenters: [
      { x: -3.2, z: 2.2, radius: 1.8 },
      { x: 3.6, z: 2.6, radius: 1.6 },
    ],
    pondDistRange: [0.08, 2.5],
    avoidGravel: true,
  });
  assert.ok(ferns.length > 20, 'Clustered generator should place plants in valid clusters');
  for (let i = 0; i < ferns.length; i++) {
    assert.ok(ferns[i].scale >= 0.7 && ferns[i].scale <= 1.3);
    for (let j = i + 1; j < ferns.length; j++) {
      const dist = Math.hypot(ferns[i].x - ferns[j].x, ferns[i].z - ferns[j].z);
      assert.ok(dist >= 0.319, `Poisson spacing violated: ${dist}`);
    }
  }
});

test('wooden bridge anchors on dry banks spanning across the narrow pond channel', async () => {
  const { BRIDGE_ENDPOINTS } = await import('./koiMath');
  assert.ok(pondSignedDistance(BRIDGE_ENDPOINTS.start.x, BRIDGE_ENDPOINTS.start.z) > 0.2);
  assert.ok(pondSignedDistance(BRIDGE_ENDPOINTS.end.x, BRIDGE_ENDPOINTS.end.z) > 0.2);
  const midX = (BRIDGE_ENDPOINTS.start.x + BRIDGE_ENDPOINTS.end.x) * 0.5;
  const midZ = (BRIDGE_ENDPOINTS.start.z + BRIDGE_ENDPOINTS.end.z) * 0.5;
  assert.ok(pondSignedDistance(midX, midZ) < -0.5, 'Bridge center should span over water');
});

test('koi boids remain inside pond water and avoid bridge piers and rocks', async () => {
  const { createKoiSchool, stepKoiSchool, DEFAULT_KOI_OBSTACLES } = await import('./koiMath');
  const school = createKoiSchool(10, 70811);
  assert.equal(school.length, 10);

  for (let step = 0; step < 180; step++) {
    stepKoiSchool(school, 0.033, step * 0.033);
  }

  for (const k of school) {
    assert.ok(pondSignedDistance(k.x, k.z) < -0.15, `Koi ${k.id} escaped pond water`);
    assert.ok(k.y < WATER_LEVEL - 0.04, `Koi ${k.id} swam above water surface`);
    for (const obs of DEFAULT_KOI_OBSTACLES) {
      const dist = Math.hypot(k.x - obs.x, k.z - obs.z);
      assert.ok(dist >= obs.radius, `Koi ${k.id} collided with obstacle at ${obs.x},${obs.z}`);
    }
  }
});

test('adaptive quality automatically lowers effects when FPS drops below 40', async () => {
  const { createAdaptiveQualityState, stepAdaptiveQuality } = await import('./adaptiveQualityMath');
  const state = createAdaptiveQualityState();
  assert.equal(state.level, 0);

  // Advance past 2.5s warmup at smooth 60fps -> level stays 0
  for (let i = 0; i < 200; i++) {
    stepAdaptiveQuality(state, 1 / 60, false);
  }
  assert.equal(state.level, 0);

  // Simulate sustained 28 FPS (dt ~ 0.036s) -> should trigger step down to level 1
  let stepped = false;
  for (let i = 0; i < 90; i++) {
    const res = stepAdaptiveQuality(state, 1 / 28, false);
    if (res.changed) stepped = true;
  }
  assert.ok(stepped, 'Expected adaptive quality to step down under 40 FPS');
  assert.ok(state.level >= 1);
});

test('lantern light factor turns on automatically at dusk and obeys manual overrides', async () => {
  const { computeLanternLightFactor } = await import('./lightingMath');
  assert.equal(computeLanternLightFactor(12.0, 'auto'), 0);
  const golden = computeLanternLightFactor(17.33, 'auto');
  const dusk = computeLanternLightFactor(18.3, 'auto');
  assert.ok(golden > 0.5 && golden < dusk, `Expected golden factor >0.5 and <dusk, got ${golden}`);
  assert.ok(dusk > 1.0, `Expected dusk factor >1.0, got ${dusk}`);
  assert.equal(computeLanternLightFactor(18.3, 'off'), 0);
  assert.ok(computeLanternLightFactor(12.0, 'on') > 1.0);
});


