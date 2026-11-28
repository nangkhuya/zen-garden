import { mulberry32, seededRange } from '../noise';
import {
  WATER_LEVEL,
  groundHeightAt,
  groundSlopeAt,
  pondSignedDistance,
} from '../terrainMath';
import type {
  CatalogCategory,
  CatalogEntry,
  FootprintShape,
  PlacedObjectRecord,
  PlacementSurface,
  ScatterPoint,
} from './catalogTypes';

export const SCENE_FIXED_OBSTACLES: Array<{ x: number; z: number; radius: number }> = [
  { x: -5.55, z: 1.05, radius: 0.55 }, // Left sakura trunk
  { x: 4.15, z: -1.15, radius: 0.52 }, // Right sakura trunk
  { x: 1.05, z: -9.2, radius: 2.9 },   // Minka tea house
  { x: -2.75, z: 3.45, radius: 0.9 },  // Bridge south-west abutment
  { x: -0.25, z: 0.95, radius: 0.9 },  // Bridge north-east abutment
  { x: 2.28, z: -0.05, radius: 0.45 }, // Built-in tachi-gata lantern
  { x: -1.12, z: -0.58, radius: 0.42 }, // Built-in yukimi-gata lantern
];

/**
 * Strips Vietnamese diacritics for forgiving search matching.
 */
export function normalizeSearchText(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

export function filterCatalogEntries(
  entries: readonly CatalogEntry[],
  category: CatalogCategory,
  query: string,
): CatalogEntry[] {
  const q = normalizeSearchText(query);
  return entries.filter((entry) => {
    if (category !== 'all' && entry.category !== category) {
      return false;
    }
    if (!q) return true;
    const haystack = [
      entry.name.vi,
      entry.name.ja,
      entry.name.romaji,
      entry.desc_vi,
      ...entry.tags,
    ]
      .map(normalizeSearchText)
      .join(' ');
    return haystack.includes(q);
  });
}

export function snapValue(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}

export function snapAngleRad(rad: number, stepDeg: number): number {
  if (stepDeg <= 0) return rad;
  const stepRad = (stepDeg * Math.PI) / 180;
  return Math.round(rad / stepRad) * stepRad;
}

export function footprintRadius(footprint: FootprintShape, scale = 1): number {
  if (footprint.type === 'circle') {
    return footprint.radius * scale;
  }
  return Math.hypot(footprint.w * 0.5, footprint.d * 0.5) * scale;
}

export function checkPlacementSurfaceValid(
  placement: PlacementSurface,
  hitSurface: string | undefined,
  x: number,
  z: number,
): boolean {
  const pondDist = pondSignedDistance(x, z);
  switch (placement) {
    case 'ground':
      return (hitSurface === 'ground' || hitSurface === undefined) && pondDist >= -0.04;
    case 'water':
      return hitSurface === 'water' || pondDist < -0.15;
    case 'waterEdge':
      return Math.abs(pondDist) <= 0.9;
    case 'groundOrWater':
      return (
        hitSurface === 'ground' ||
        hitSurface === 'water' ||
        hitSurface === undefined
      );
    case 'floor':
      return hitSurface === 'floor' || hitSurface === 'ground';
    case 'tatami':
      return hitSurface === 'tatami' || hitSurface === 'floor';
    case 'wall':
      return hitSurface === 'wall';
    case 'surface':
      return (
        hitSurface === 'surface' ||
        hitSurface === 'floor' ||
        hitSurface === 'ground'
      );
    case 'scatter':
      return (hitSurface === 'ground' || hitSurface === undefined) && pondDist >= 0.02;
    default:
      return true;
  }
}

export interface PlacementSolveInput {
  entry: CatalogEntry;
  x: number;
  z: number;
  surfaceY?: number;
  hitSurface?: string;
  scale: number;
  rotY: number;
  existingObjects: readonly PlacedObjectRecord[];
  catalogMap: ReadonlyMap<string, CatalogEntry>;
  ignoreUid?: string;
  gridSnap?: boolean;
  gridStep?: number;
}

export interface PlacementSolveResult {
  valid: boolean;
  x: number;
  y: number;
  z: number;
  tiltX: number;
  tiltZ: number;
  pushed: boolean;
  reason?: string;
}

/**
 * Computes terrain height, stone sinking, 30% slope tilt for rocks,
 * and soft push-away against nearby placed objects and scene landmarks.
 */
export function resolvePlacementTransform(
  input: PlacementSolveInput,
): PlacementSolveResult {
  const step = input.gridSnap ? (input.gridStep ?? 0.1) : 0;
  let x = step > 0 ? snapValue(input.x, step) : input.x;
  let z = step > 0 ? snapValue(input.z, step) : input.z;

  const myRadius = footprintRadius(input.entry.footprint, input.scale);
  let pushed = false;

  // Soft push-away from nearby placed objects (2 relaxation iterations)
  for (let pass = 0; pass < 2; pass++) {
    for (const obj of input.existingObjects) {
      if (obj.uid === input.ignoreUid || obj.hidden) continue;
      if (obj.params && obj.params.isScatterGroup) continue;
      const otherEntry = input.catalogMap.get(obj.id);
      const otherRadius = otherEntry
        ? footprintRadius(otherEntry.footprint, obj.scale)
        : 0.35 * obj.scale;
      const dx = x - obj.pos[0];
      const dz = z - obj.pos[2];
      const dist = Math.hypot(dx, dz);
      const minDist = (myRadius + otherRadius) * 0.88;
      if (dist < minDist) {
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        const push = minDist - dist + 0.02;
        x += nx * push;
        z += nz * push;
        pushed = true;
      }
    }

    for (const obs of SCENE_FIXED_OBSTACLES) {
      const dx = x - obs.x;
      const dz = z - obs.z;
      const dist = Math.hypot(dx, dz);
      const minDist = myRadius + obs.radius * 0.85;
      if (dist < minDist) {
        const nx = dist > 1e-4 ? dx / dist : 1;
        const nz = dist > 1e-4 ? dz / dist : 0;
        const push = minDist - dist + 0.02;
        x += nx * push;
        z += nz * push;
        pushed = true;
      }
    }
  }

  // Re-check hard overlap after soft push-away
  let hardOverlap = false;
  for (const obj of input.existingObjects) {
    if (obj.uid === input.ignoreUid || obj.hidden) continue;
    if (obj.params && obj.params.isScatterGroup) continue;
    const otherEntry = input.catalogMap.get(obj.id);
    const otherRadius = otherEntry
      ? footprintRadius(otherEntry.footprint, obj.scale)
      : 0.35 * obj.scale;
    const dist = Math.hypot(x - obj.pos[0], z - obj.pos[2]);
    if (dist < (myRadius + otherRadius) * 0.72) {
      hardOverlap = true;
      break;
    }
  }

  const surfaceValid = checkPlacementSurfaceValid(
    input.entry.placement,
    input.hitSurface,
    x,
    z,
  );

  // Settle Y height cleanly onto terrain, water, or architectural deck
  const terrainY = groundHeightAt(x, z);
  const useCustomSurface =
    input.surfaceY !== undefined &&
    (input.hitSurface === 'floor' ||
      input.hitSurface === 'tatami' ||
      input.hitSurface === 'wall' ||
      input.hitSurface === 'surface');

  let y: number;
  if (input.entry.placement === 'water') {
    y = WATER_LEVEL;
  } else if (
    input.entry.placement === 'groundOrWater' &&
    pondSignedDistance(x, z) < -0.1
  ) {
    // Partially sunken boulder sitting in shallow pond bed
    y = terrainY - 0.03 * input.scale;
  } else if (useCustomSurface && input.surfaceY !== undefined) {
    y = input.surfaceY;
  } else {
    y = terrainY;
  }

  // Heavy stone objects sink slightly into soft earth/moss so they never look perched
  const isHeavy = input.entry.heavyStone ?? false;
  if (isHeavy && !useCustomSurface && input.entry.placement !== 'water') {
    y -= Math.min(0.055, 0.028 * input.scale);
  }

  // Rocks tilt 30% toward the local terrain slope normal
  let tiltX = 0;
  let tiltZ = 0;
  if (
    (input.entry.id.includes('boulder') || input.entry.id.includes('stone') || isHeavy) &&
    !useCustomSurface &&
    input.entry.placement !== 'water'
  ) {
    const eps = 0.22;
    const hx1 = groundHeightAt(x + eps, z);
    const hx0 = groundHeightAt(x - eps, z);
    const hz1 = groundHeightAt(x, z + eps);
    const hz0 = groundHeightAt(x, z - eps);
    const dhdx = (hx1 - hx0) / (2 * eps);
    const dhdz = (hz1 - hz0) / (2 * eps);
    // Slope normal tilt ~ atan(grad) * 0.30, clamped safely so lanterns remain dignified
    const maxTilt = input.entry.id.includes('lantern') || input.entry.id.includes('toro') ? 0.06 : 0.28;
    tiltX = Math.max(-maxTilt, Math.min(maxTilt, Math.atan(-dhdz) * 0.3));
    tiltZ = Math.max(-maxTilt, Math.min(maxTilt, Math.atan(dhdx) * 0.3));
  }

  const slopeTooSteep =
    !useCustomSurface &&
    !input.entry.id.includes('boulder') &&
    groundSlopeAt(x, z) > 0.62;

  const valid = surfaceValid && !hardOverlap && !slopeTooSteep;
  return {
    valid,
    x,
    y,
    z,
    tiltX,
    tiltZ,
    pushed,
    reason: !surfaceValid
      ? 'Bề mặt không phù hợp'
      : hardOverlap
        ? 'Trùng vị trí vật thể khác'
        : slopeTooSteep
          ? 'Địa hình quá dốc'
          : undefined,
  };
}

/**
 * Poisson-like scatter brush generator for natural organic clumps (never rows/grids).
 */
export function generateScatterBrushSamples(options: {
  centerX: number;
  centerZ: number;
  radius: number;
  density: number;
  seed: number;
  minSpacing?: number;
  existingPoints: readonly ScatterPoint[];
}): ScatterPoint[] {
  const { centerX, centerZ, radius, density, seed, existingPoints } = options;
  const minSpacing = options.minSpacing ?? 0.24;
  const rng = mulberry32(seed);
  const targetAttempts = Math.max(4, Math.round(density * radius * radius * 6));
  const added: ScatterPoint[] = [];

  for (let i = 0; i < targetAttempts; i++) {
    // Uniform area disc sampling via sqrt(u)
    const ang = rng() * Math.PI * 2;
    const rad = Math.sqrt(rng()) * radius;
    const x = centerX + Math.cos(ang) * rad;
    const z = centerZ + Math.sin(ang) * rad;

    // Scatter plants belong on dry land / banks, never deep underwater
    if (pondSignedDistance(x, z) < 0.04) continue;
    if (groundSlopeAt(x, z) > 0.58) continue;

    // Avoid fixed landmarks (house, trunks)
    let hitsLandmark = false;
    for (const obs of SCENE_FIXED_OBSTACLES) {
      if (Math.hypot(x - obs.x, z - obs.z) < obs.radius + 0.15) {
        hitsLandmark = true;
        break;
      }
    }
    if (hitsLandmark) continue;

    // Check Poisson spacing against existing + newly added points
    let tooClose = false;
    for (const pt of existingPoints) {
      if (Math.hypot(x - pt.x, z - pt.z) < minSpacing) {
        tooClose = true;
        break;
      }
    }
    if (!tooClose) {
      for (const pt of added) {
        if (Math.hypot(x - pt.x, z - pt.z) < minSpacing) {
          tooClose = true;
          break;
        }
      }
    }
    if (tooClose) continue;

    added.push({
      x,
      y: groundHeightAt(x, z) - 0.015,
      z,
      rotY: rng() * Math.PI * 2,
      scale: seededRange(rng, 0.7, 1.3),
      tint: seededRange(rng, -0.08, 0.08),
    });
  }

  return added;
}

export function eraseScatterPointsInRadius(
  points: readonly ScatterPoint[],
  centerX: number,
  centerZ: number,
  radius: number,
): ScatterPoint[] {
  const r2 = radius * radius;
  return points.filter((p) => {
    const dx = p.x - centerX;
    const dz = p.z - centerZ;
    return dx * dx + dz * dz > r2;
  });
}
