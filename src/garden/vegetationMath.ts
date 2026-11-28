import { mulberry32, seededRange, simplex2D } from './noise';
import { gravelZoneMask, groundHeightAt, pondSignedDistance } from './terrainMath';

export interface Vec3Tuple {
  x: number;
  y: number;
  z: number;
}

export interface BranchSegment {
  points: Vec3Tuple[];
  startRadius: number;
  endRadius: number;
  level: number;
}

export interface BlossomAnchor {
  x: number;
  y: number;
  z: number;
  scale: number;
  density: number;
}

export interface TreeSpec {
  rootX: number;
  rootZ: number;
  leanX: number;
  leanZ: number;
  trunkHeight: number;
  baseRadius: number;
  seed: number;
  maxDepth: number;
}

function normalize3(v: Vec3Tuple): Vec3Tuple {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

function cross3(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

/**
 * Generates an organic, asymmetric recursive tree skeleton (no symmetry)
 * with curved twisted segments and twig-tip blossom anchors.
 */
export function generateOrganicTreeSkeleton(spec: TreeSpec): {
  branches: BranchSegment[];
  blossomAnchors: BlossomAnchor[];
} {
  const rng = mulberry32(spec.seed);
  const branches: BranchSegment[] = [];
  const blossomAnchors: BlossomAnchor[] = [];
  const rootY = groundHeightAt(spec.rootX, spec.rootZ) - 0.12;

  function growBranch(
    origin: Vec3Tuple,
    dir: Vec3Tuple,
    length: number,
    startRadius: number,
    endRadius: number,
    level: number,
  ) {
    const segCount = level === 0 ? 6 : level === 1 ? 5 : 3;
    const points: Vec3Tuple[] = [{ ...origin }];
    let curPos = { ...origin };
    let curDir = normalize3(dir);

    for (let s = 1; s <= segCount; s++) {
      const t = s / segCount;
      // Organic gnarly twist and upward/outward arch
      const twistScale = level === 0 ? 0.22 : 0.34;
      const jitterX = (rng() - 0.5) * twistScale + (level === 0 ? spec.leanX * 0.14 : 0);
      const jitterY = (rng() - 0.42) * twistScale * 0.55 + (level >= 2 ? -0.05 * t : 0.08);
      const jitterZ = (rng() - 0.5) * twistScale + (level === 0 ? spec.leanZ * 0.14 : 0);

      curDir = normalize3({
        x: curDir.x + jitterX,
        y: curDir.y + jitterY,
        z: curDir.z + jitterZ,
      });

      const stepLen = length / segCount;
      curPos = {
        x: curPos.x + curDir.x * stepLen,
        y: curPos.y + curDir.y * stepLen,
        z: curPos.z + curDir.z * stepLen,
      };
      points.push({ ...curPos });
    }

    branches.push({
      points,
      startRadius,
      endRadius,
      level,
    });

    // Record blossom anchor clouds along outer twigs & secondary limbs
    if (level >= 2) {
      const midIdx = Math.floor(points.length * 0.6);
      blossomAnchors.push({
        x: points[midIdx].x,
        y: points[midIdx].y,
        z: points[midIdx].z,
        scale: seededRange(rng, 0.75, 1.25),
        density: level >= 3 ? 1.0 : 0.65,
      });
      blossomAnchors.push({
        x: curPos.x,
        y: curPos.y,
        z: curPos.z,
        scale: seededRange(rng, 0.85, 1.35),
        density: 1.0,
      });
    }

    if (level >= spec.maxDepth) return;

    const childCount = level === 0 ? 3 : level === 1 ? (rng() < 0.65 ? 3 : 2) : 2;
    const upRef: Vec3Tuple = Math.abs(curDir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const tangent = normalize3(cross3(curDir, upRef));
    const bitangent = normalize3(cross3(curDir, tangent));

    const baseAzimuth = rng() * Math.PI * 2;
    for (let c = 0; c < childCount; c++) {
      // Spawn some children slightly below tip for natural gnarled fork spacing
      const spawnFraction = level === 0 ? seededRange(rng, 0.68, 0.98) : seededRange(rng, 0.65, 1.0);
      const idxFloat = spawnFraction * (points.length - 1);
      const spawnPt = points[Math.min(points.length - 1, Math.round(idxFloat))];
      const parentRadiusAtSpawn = startRadius + (endRadius - startRadius) * spawnFraction;

      const azimuth = baseAzimuth + c * ((Math.PI * 2) / childCount) + seededRange(rng, -0.55, 0.55);
      const spread = level === 0 ? seededRange(rng, 0.54, 0.86) : seededRange(rng, 0.48, 0.92);
      const cosA = Math.cos(azimuth);
      const sinA = Math.sin(azimuth);

      const childDir = normalize3({
        x: curDir.x * 0.72 + (tangent.x * cosA + bitangent.x * sinA) * spread + spec.leanX * 0.28,
        y: curDir.y * 0.65 + (tangent.y * cosA + bitangent.y * sinA) * spread * 0.55 + (level === 0 ? 0.14 : 0.02),
        z: curDir.z * 0.72 + (tangent.z * cosA + bitangent.z * sinA) * spread + spec.leanZ * 0.28,
      });

      const childLen = length * seededRange(rng, 0.68, 0.88);
      const childStartR = parentRadiusAtSpawn * seededRange(rng, 0.76, 0.88);
      const childEndR = childStartR * seededRange(rng, 0.54, 0.70);
      growBranch(spawnPt, childDir, childLen, childStartR, childEndR, level + 1);
    }
  }

  const initialDir = normalize3({
    x: spec.leanX * 0.35,
    y: 1.0,
    z: spec.leanZ * 0.35,
  });

  growBranch(
    { x: spec.rootX, y: rootY, z: spec.rootZ },
    initialDir,
    spec.trunkHeight,
    spec.baseRadius,
    spec.baseRadius * 0.52,
    0,
  );

  return { branches, blossomAnchors };
}

export interface SteppingStonePlacement {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  thickness: number;
  rotY: number;
  tiltX: number;
  tiltZ: number;
  variant: number;
}

/**
 * Generates an organic winding stepping-stone path (tobi-ishi) from the pond's
 * central bank winding naturally back into the distant garden.
 */
export function generateSteppingStonePath(seed = 51092): SteppingStonePlacement[] {
  const rng = mulberry32(seed);
  const stones: SteppingStonePlacement[] = [];

  // Control path winding from near the pond bank back toward the far garden
  const waypoints: Array<[number, number]> = [
    [-1.25, 2.55],
    [-0.95, 1.55],
    [-0.55, 0.45],
    [-0.25, -0.75],
    [-0.08, -1.95],
    [-0.32, -3.25],
    [-0.68, -4.55],
    [-0.95, -5.85],
    [-1.12, -7.15],
  ];

  let prevX = waypoints[0][0];
  let prevZ = waypoints[0][1];

  for (let w = 0; w < waypoints.length - 1; w++) {
    const [ax, az] = waypoints[w];
    const [bx, bz] = waypoints[w + 1];
    const steps = 2;
    for (let s = 0; s < steps; s++) {
      if (w === 0 && s === 0) {
        // place first stone
      }
      const t = s / steps;
      const baseX = ax + (bx - ax) * t;
      const baseZ = az + (bz - az) * t;
      const x = baseX + seededRange(rng, -0.16, 0.16);
      const z = baseZ + seededRange(rng, -0.09, 0.09);

      // Avoid placing inside deep water; keep on dry bank / edge
      if (pondSignedDistance(x, z) < 0.05) continue;
      if (Math.hypot(x - prevX, z - prevZ) < 0.44 && stones.length > 0) continue;

      const groundY = groundHeightAt(x, z);
      const thickness = seededRange(rng, 0.09, 0.13);
      stones.push({
        x,
        y: groundY + seededRange(rng, 0.032, 0.056),
        z,
        scaleX: seededRange(rng, 0.28, 0.42),
        scaleZ: seededRange(rng, 0.24, 0.36),
        thickness,
        rotY: seededRange(rng, 0, Math.PI * 2),
        tiltX: seededRange(rng, -0.035, 0.035),
        tiltZ: seededRange(rng, -0.035, 0.035),
        variant: stones.length % 3,
      });
      prevX = x;
      prevZ = z;
    }
  }

  return stones;
}

export interface ClusteredSample {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tintMix: number;
}

/**
 * Generates naturally clumped (Poisson-disc + cluster centers) plant placements.
 * Guarantees plants never form grid lines or uniform rows.
 */
export function generateClusteredPlants(options: {
  seed: number;
  targetCount: number;
  minSpacing: number;
  clusterCenters: Array<{ x: number; z: number; radius: number }>;
  pondDistRange: [number, number];
  avoidGravel?: boolean;
}): ClusteredSample[] {
  const rng = mulberry32(options.seed);
  const results: ClusteredSample[] = [];
  const minDistSq = options.minSpacing * options.minSpacing;
  const maxAttempts = options.targetCount * 22;

  for (let a = 0; a < maxAttempts && results.length < options.targetCount; a++) {
    const center = options.clusterCenters[Math.floor(rng() * options.clusterCenters.length)];
    // Bias distribution closer to cluster centers using squared radial falloff
    const r = Math.pow(rng(), 0.72) * center.radius;
    const angle = rng() * Math.PI * 2;
    const x = center.x + Math.cos(angle) * r;
    const z = center.z + Math.sin(angle) * r;

    const pDist = pondSignedDistance(x, z);
    if (pDist < options.pondDistRange[0] || pDist > options.pondDistRange[1]) continue;
    if (options.avoidGravel && gravelZoneMask(x, z) > 0.28) continue;

    // Organic noise dropout for natural voids
    if (simplex2D(x * 0.95 + 3.1, z * 0.95 - 5.7) < -0.45 && rng() < 0.7) continue;

    // Minimum spacing check (Poisson-disc style)
    let tooClose = false;
    for (let i = Math.max(0, results.length - 64); i < results.length; i++) {
      const dx = results[i].x - x;
      const dz = results[i].z - z;
      if (dx * dx + dz * dz < minDistSq) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    results.push({
      x,
      y: groundHeightAt(x, z),
      z,
      scale: seededRange(rng, 0.7, 1.3),
      rotY: rng() * Math.PI * 2,
      tintMix: rng(),
    });
  }

  return results;
}
