import { domainWarpedFbm2D, fbm2D, simplex2D } from './noise';
import type { SurfaceWeights } from './types';

export const WATER_LEVEL = 0.0;
export const TERRAIN_SIZE = 96; // 96m x 96m gently undulating garden extending toward horizon fog

export const DEFAULT_CAMERA_POSE = {
  position: { x: 2.35, y: 1.72, z: 7.45 },
  target: { x: -0.55, y: 0.32, z: -2.6 },
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}

function sdSegment2D(
  px: number,
  pz: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const pax = px - ax;
  const paz = pz - az;
  const bax = bx - ax;
  const baz = bz - az;
  const denom = bax * bax + baz * baz;
  const h = denom > 1e-8 ? Math.max(0, Math.min(1, (pax * bax + paz * baz) / denom)) : 0;
  const dx = pax - bax * h;
  const dz = paz - baz * h;
  return Math.hypot(dx, dz);
}

function sdEllipse2D(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  angleRad: number,
): number {
  const cosA = Math.cos(angleRad);
  const sinA = Math.sin(angleRad);
  const dx = px - cx;
  const dz = pz - cz;
  const lx = (dx * cosA + dz * sinA) / rx;
  const lz = (-dx * sinA + dz * cosA) / rz;
  const r = Math.hypot(lx, lz);
  return (r - 1.0) * Math.min(rx, rz);
}

/**
 * Signed distance to the irregular organic pond shoreline.
 * Negative inside the pond basin, 0 at shoreline, positive on land.
 * Shaped to match the reference: a broad foreground pool on the right/center,
 * narrowing across a gentle waist on the left-center, curving into a far-left arm.
 */
export function pondSignedDistance(x: number, z: number): number {
  // Domain warp so no contour is ever geometrically smooth or symmetric
  const warpX = fbm2D(x * 0.26 + 5.1, z * 0.26 - 2.3, 3) * 0.92;
  const warpZ = fbm2D(x * 0.26 - 8.4, z * 0.26 + 6.7, 3) * 0.88;
  const wx = x + warpX;
  const wz = z + warpZ;

  // Foreground right-center pool
  const mainPool = sdEllipse2D(wx, wz, 1.55, 3.65, 2.75, 1.95, -0.28);
  // Secondary southern/foreground lobe extending slightly toward bottom-right
  const foreLobe = sdEllipse2D(wx, wz, 2.8, 4.9, 1.75, 1.25, 0.35);
  // Narrow curved channel waist curving from center-left toward far-left
  const channelA = sdSegment2D(wx, wz, -0.3, 2.9, -2.55, 1.15) - 1.02;
  const channelB = sdSegment2D(wx, wz, -2.55, 1.15, -4.65, -1.1) - 1.25;
  const farStreamPool = sdEllipse2D(wx, wz, -5.6, -2.6, 1.65, 1.35, -0.62);

  let d = smin(mainPool, foreLobe, 1.15);
  d = smin(d, channelA, 0.95);
  d = smin(d, channelB, 0.85);
  d = smin(d, farStreamPool, 0.95);

  // Fine shoreline crinkles
  const coastRipple = simplex2D(x * 0.85 + 11.2, z * 0.85 - 4.7) * 0.22;
  return d + coastRipple;
}

/**
 * Mask [0, 1] for fine raked / natural gravel areas (left-foreground & right-midground).
 */
export function gravelZoneMask(x: number, z: number): number {
  const pondDist = pondSignedDistance(x, z);
  const dryEnough = smoothstep(0.35, 0.95, pondDist);

  const warp = simplex2D(x * 0.45 + 3.2, z * 0.45 + 7.1) * 0.55;
  // Foreground-left dry gravel court
  const dLeft = sdEllipse2D(x + warp * 0.5, z - warp * 0.4, -2.65, 5.45, 2.25, 1.65, 0.24);
  const leftMask = 1.0 - smoothstep(-0.35, 0.75, dLeft);

  // Midground-right dry gravel crescent next to pond bank
  const dRight = sdEllipse2D(x + warp * 0.4, z + warp * 0.35, 4.45, 1.35, 1.9, 1.35, -0.45);
  const rightMask = 1.0 - smoothstep(-0.3, 0.7, dRight);

  return Math.max(leftMask, rightMask) * dryEnough;
}

/**
 * Continuous procedural terrain height (meters) at world (x, z).
 * Pond water surface sits at y = 0.0.
 */
export function groundHeightAt(x: number, z: number): number {
  const pondDist = pondSignedDistance(x, z);

  // Gentle organic ground undulations across the garden
  const macroUndulation = domainWarpedFbm2D(x * 0.045, z * 0.045, 0.4) * 0.52;
  const microUndulation = fbm2D(x * 0.22 + 21.0, z * 0.22 - 14.0, 3) * 0.11;

  // Natural gentle perimeter berms rising subtly in the distance (so outer boundary is enclosed)
  const distFromCenter = Math.hypot(x * 0.92, (z - 0.5) * 0.95);
  const outerBerm =
    smoothstep(13.5, 36.0, distFromCenter) *
    (2.1 + fbm2D(x * 0.06 - 3.3, z * 0.06 + 8.8, 3) * 1.35);

  // Soft mossy knoll on the far-left & behind-right framing the basin
  const leftKnoll =
    Math.exp(-((x + 8.8) * (x + 8.8) * 0.025 + (z - 1.5) * (z - 1.5) * 0.032)) * 0.78;
  const rightKnoll =
    Math.exp(-((x - 7.8) * (x - 7.8) * 0.028 + (z + 4.5) * (z + 4.5) * 0.024)) * 0.95;
  const farCenterTerrace =
    Math.exp(-((x + 0.6) * (x + 0.6) * 0.018 + (z + 9.2) * (z + 9.2) * 0.022)) * 0.62;

  const baseLandHeight =
    0.26 +
    Math.max(-0.08, macroUndulation * 0.55) +
    microUndulation +
    outerBerm +
    leftKnoll +
    rightKnoll +
    farCenterTerrace;

  // Flatten gravel courts slightly so raked gravel sits naturally without steep slopes
  const gravelMask = gravelZoneMask(x, z);
  const flattenedLand =
    baseLandHeight * (1 - gravelMask * 0.52) + (0.24 + microUndulation * 0.25) * (gravelMask * 0.52);

  // Sloping shoreline transition: rises organically away from pondDist = 0
  const bankFactor = smoothstep(-0.15, 2.2, pondDist);
  const shorelineElevation = 0.04 + (flattenedLand - 0.04) * bankFactor;

  if (pondDist < 0) {
    // Inside pond basin: smooth sloping banks down to -0.85m max depth with natural bed bumps
    const depthNorm = smoothstep(0, -2.35, pondDist);
    const bedVariation = fbm2D(x * 0.55 - 7.2, z * 0.55 + 3.9, 3) * 0.09;
    const basinDepth = -(0.04 + depthNorm * 0.82) + bedVariation * depthNorm;
    return basinDepth;
  }

  // Smoothly blend shoreline lip right at pondDist near 0
  const lipBlend = smoothstep(0.0, 0.35, pondDist);
  return -0.04 * (1 - lipBlend) + shorelineElevation * lipBlend;
}

/**
 * Finite-difference surface slope [0, 1] where 0 = flat, 1 = vertical.
 */
export function groundSlopeAt(x: number, z: number): number {
  const eps = 0.25;
  const hx1 = groundHeightAt(x + eps, z);
  const hx0 = groundHeightAt(x - eps, z);
  const hz1 = groundHeightAt(x, z + eps);
  const hz0 = groundHeightAt(x, z - eps);
  const dx = (hx1 - hx0) / (2 * eps);
  const dz = (hz1 - hz0) / (2 * eps);
  const grad = Math.hypot(dx, dz);
  return Math.min(1, grad / Math.sqrt(1 + grad * grad));
}

/**
 * Procedural surface blending weights (moss, dampEarth, gravel, pondBed) summing to 1.0.
 */
export function getSurfaceWeights(x: number, z: number): SurfaceWeights {
  const h = groundHeightAt(x, z);
  const slope = groundSlopeAt(x, z);
  const pondDist = pondSignedDistance(x, z);
  const gravel = gravelZoneMask(x, z);

  // Pond bed dominates underwater
  const pondBedRaw = 1.0 - smoothstep(-0.08, 0.08, h);

  // Damp dark earth hugs the wet shoreline band & steeper damp bank cuts
  const shorelineBand =
    (1.0 - smoothstep(0.02, 0.85, Math.max(0, pondDist))) * smoothstep(-0.12, 0.03, h);
  const earthNoise = fbm2D(x * 0.65 + 17.4, z * 0.65 - 6.8, 3) * 0.5 + 0.5;
  const pathHint =
    Math.exp(-Math.pow((x + 0.45 + Math.sin(z * 0.35) * 0.65) / 1.15, 2)) *
    smoothstep(-2.0, -7.0, z) *
    0.45;
  const dampEarthRaw = Math.min(
    1,
    shorelineBand * 0.92 + smoothstep(0.55, 0.85, earthNoise) * 0.28 + slope * 0.55 + pathHint,
  );

  // Moss thrives on gentle sunlit/shaded garden mounds away from gravel & water
  const mossNoise = fbm2D(x * 0.42 - 9.1, z * 0.42 + 12.3, 3) * 0.5 + 0.5;
  const mossRaw =
    smoothstep(0.05, 0.48, h) * (1.0 - gravel * 0.95) * (0.65 + mossNoise * 0.35);

  const rawMoss = Math.max(0.001, mossRaw * (1 - pondBedRaw) * (1 - gravel * 0.92));
  const rawEarth = Math.max(0.001, dampEarthRaw * (1 - pondBedRaw) * (1 - gravel * 0.85));
  const rawGravel = Math.max(0, gravel * (1 - pondBedRaw));
  const rawBed = Math.max(0, pondBedRaw);

  const total = rawMoss + rawEarth + rawGravel + rawBed;
  return {
    moss: rawMoss / total,
    dampEarth: rawEarth / total,
    gravel: rawGravel / total,
    pondBed: rawBed / total,
  };
}
