import { mulberry32, seededRange } from './noise';
import { WATER_LEVEL, groundHeightAt, pondSignedDistance } from './terrainMath';

export type KoiSpecies = 'kohaku' | 'yamabuki' | 'utsuri';

export interface ObstacleCircle {
  x: number;
  z: number;
  radius: number;
}

export interface KoiAgent {
  id: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  baseSpeed: number;
  size: number;
  species: KoiSpecies;
  phase: number;
  swimFreq: number;
  wanderAngle: number;
}

// Bridge span from (-2.75, 3.45) to (-0.25, 0.95): 4 timber pier pilings in water
export const BRIDGE_ENDPOINTS = {
  start: { x: -2.75, z: 3.45 },
  end: { x: -0.25, z: 0.95 },
} as const;

export const BRIDGE_PIER_OBSTACLES: ObstacleCircle[] = [
  { x: -2.18, z: 2.88, radius: 0.34 },
  { x: -1.86, z: 2.56, radius: 0.34 },
  { x: -1.16, z: 1.86, radius: 0.34 },
  { x: -0.84, z: 1.54, radius: 0.34 },
];

// Large shoreline rocks near shallow edges so koi smoothly steer around them
export const POND_ROCK_OBSTACLES: ObstacleCircle[] = [
  { x: 0.15, z: 5.15, radius: 0.62 },
  { x: 3.35, z: 4.95, radius: 0.56 },
  { x: -0.95, z: 3.45, radius: 0.58 },
  { x: -2.65, z: 2.35, radius: 0.62 },
  { x: 3.45, z: 3.1, radius: 0.58 },
];

export const DEFAULT_KOI_OBSTACLES: ObstacleCircle[] = [
  ...BRIDGE_PIER_OBSTACLES,
  ...POND_ROCK_OBSTACLES,
];

function pondGradient(x: number, z: number): { gx: number; gz: number } {
  const eps = 0.15;
  const gx = (pondSignedDistance(x + eps, z) - pondSignedDistance(x - eps, z)) / (2 * eps);
  const gz = (pondSignedDistance(x, z + eps) - pondSignedDistance(x, z - eps)) / (2 * eps);
  const len = Math.hypot(gx, gz) || 1;
  return { gx: gx / len, gz: gz / len };
}

/**
 * Spawns a natural school of 8-12 koi inside safe deep-water zones,
 * mixing Kohaku (red-white), Yamabuki (golden), and Utsuri (white-black).
 */
export function createKoiSchool(
  count: number,
  seed = 70811,
  obstacles: ObstacleCircle[] = DEFAULT_KOI_OBSTACLES,
): KoiAgent[] {
  const rng = mulberry32(seed);
  const speciesCycle: KoiSpecies[] = [
    'kohaku',
    'kohaku',
    'yamabuki',
    'utsuri',
    'kohaku',
    'yamabuki',
    'kohaku',
    'utsuri',
    'yamabuki',
    'kohaku',
    'utsuri',
    'kohaku',
  ];

  // Primary open foreground pool (clearly visible above UI dock) + left channel arm
  const spawnCenters = [
    { x: 1.15, z: 2.85, rx: 1.45, rz: 0.95 },
    { x: 2.15, z: 3.15, rx: 1.05, rz: 0.85 },
    { x: 0.45, z: 3.35, rx: 0.95, rz: 0.85 },
    { x: -3.65, z: -0.25, rx: 0.95, rz: 0.95 },
  ];

  const agents: KoiAgent[] = [];
  let attempts = 0;

  while (agents.length < count && attempts < count * 60) {
    attempts++;
    const center = spawnCenters[agents.length % spawnCenters.length];
    const x = center.x + seededRange(rng, -center.rx, center.rx);
    const z = center.z + seededRange(rng, -center.rz, center.rz);
    if (pondSignedDistance(x, z) > -0.44) continue;

    let blocked = false;
    for (const obs of obstacles) {
      if (Math.hypot(x - obs.x, z - obs.z) < obs.radius + 0.25) {
        blocked = true;
        break;
      }
    }
    if (!blocked) {
      for (const other of agents) {
        if (Math.hypot(x - other.x, z - other.z) < 0.45) {
          blocked = true;
          break;
        }
      }
    }
    if (blocked) continue;

    const heading = seededRange(rng, 0, Math.PI * 2);
    const baseSpeed = seededRange(rng, 0.24, 0.42);
    const size = seededRange(rng, 0.42, 0.62);
    const depthOffset = seededRange(rng, 0.06, 0.13);
    const bedY = groundHeightAt(x, z);
    const y = Math.max(bedY + 0.10, WATER_LEVEL - depthOffset);

    agents.push({
      id: agents.length,
      x,
      y,
      z,
      vx: Math.cos(heading) * baseSpeed,
      vz: Math.sin(heading) * baseSpeed,
      heading,
      baseSpeed,
      size,
      species: speciesCycle[agents.length % speciesCycle.length],
      phase: seededRange(rng, 0, Math.PI * 2),
      swimFreq: seededRange(rng, 4.2, 5.6),
      wanderAngle: seededRange(rng, 0, Math.PI * 2),
    });
  }

  return agents;
}

/**
 * Advances the koi school with smooth boids-like steering, natural wandering,
 * shoreline containment, and bridge pier / rock obstacle avoidance.
 */
export function stepKoiSchool(
  agents: KoiAgent[],
  dtRaw: number,
  elapsed: number,
  obstacles: ObstacleCircle[] = DEFAULT_KOI_OBSTACLES,
): void {
  const dt = Math.min(0.05, Math.max(0.001, dtRaw));

  for (let i = 0; i < agents.length; i++) {
    const k = agents[i];
    let steerX = 0;
    let steerZ = 0;

    // 1. Boids separation + gentle cohesion/alignment with nearby koi
    let alignX = 0;
    let alignZ = 0;
    let cohX = 0;
    let cohZ = 0;
    let neighbors = 0;

    for (let j = 0; j < agents.length; j++) {
      if (i === j) continue;
      const o = agents[j];
      const dx = k.x - o.x;
      const dz = k.z - o.z;
      const dist = Math.hypot(dx, dz);

      const sepDist = 0.68;
      if (dist > 1e-4 && dist < sepDist) {
        const push = (sepDist - dist) / sepDist;
        steerX += (dx / dist) * push * 2.1;
        steerZ += (dz / dist) * push * 2.1;
      }

      if (dist < 2.4) {
        alignX += o.vx;
        alignZ += o.vz;
        cohX += o.x;
        cohZ += o.z;
        neighbors++;
      }
    }

    if (neighbors > 0) {
      steerX += (alignX / neighbors - k.vx) * 0.25;
      steerZ += (alignZ / neighbors - k.vz) * 0.25;
      steerX += (cohX / neighbors - k.x) * 0.14;
      steerZ += (cohZ / neighbors - k.z) * 0.14;
    }

    // 2. Smooth wandering curve
    k.wanderAngle += Math.sin(elapsed * 0.65 + k.phase) * dt * 1.45;
    steerX += Math.cos(k.heading + Math.sin(k.wanderAngle) * 0.65) * 0.45;
    steerZ += Math.sin(k.heading + Math.sin(k.wanderAngle) * 0.65) * 0.45;

    // 3. Obstacle avoidance (bridge piers & shoreline rocks)
    for (let oIdx = 0; oIdx < obstacles.length; oIdx++) {
      const obs = obstacles[oIdx];
      const dx = k.x - obs.x;
      const dz = k.z - obs.z;
      const dist = Math.hypot(dx, dz);
      const avoidRadius = obs.radius + 0.48;
      if (dist < avoidRadius && dist > 1e-4) {
        const strength = Math.pow((avoidRadius - dist) / avoidRadius, 1.4) * 5.2;
        steerX += (dx / dist) * strength;
        steerZ += (dz / dist) * strength;
      }
    }

    // 4. Pond basin shoreline containment (keep in water deeper than pondDist < -0.34)
    const pDist = pondSignedDistance(k.x, k.z);
    if (pDist > -0.45) {
      const { gx, gz } = pondGradient(k.x, k.z);
      const wallForce = Math.max(0, (pDist + 0.45) / 0.25) * 3.8;
      // Push inward along negative gradient
      steerX -= gx * wallForce;
      steerZ -= gz * wallForce;
    }

    // Integrate velocity smoothly with capped turning speed
    const desiredVx = k.vx + steerX * dt;
    const desiredVz = k.vz + steerZ * dt;
    const spd = Math.hypot(desiredVx, desiredVz) || 1;
    const targetSpeed = k.baseSpeed * (0.85 + 0.22 * Math.sin(elapsed * 0.9 + k.phase));
    const nx = desiredVx / spd;
    const nz = desiredVz / spd;

    const targetHeading = Math.atan2(nz, nx);
    let deltaAngle = targetHeading - k.heading;
    while (deltaAngle > Math.PI) deltaAngle -= Math.PI * 2;
    while (deltaAngle < -Math.PI) deltaAngle += Math.PI * 2;

    const maxTurn = 1.9 * dt;
    k.heading += Math.max(-maxTurn, Math.min(maxTurn, deltaAngle));
    k.vx = Math.cos(k.heading) * targetSpeed;
    k.vz = Math.sin(k.heading) * targetSpeed;

    const nextX = k.x + k.vx * dt;
    const nextZ = k.z + k.vz * dt;

    // Hard safety guard so koi never clip onto dry shore or inside a bridge pier
    let blocked = pondSignedDistance(nextX, nextZ) > -0.26;
    if (!blocked) {
      for (const obs of obstacles) {
        if (Math.hypot(nextX - obs.x, nextZ - obs.z) < obs.radius + 0.14) {
          blocked = true;
          break;
        }
      }
    }

    if (blocked) {
      k.heading += Math.PI * 0.55;
      k.vx = Math.cos(k.heading) * targetSpeed * 0.7;
      k.vz = Math.sin(k.heading) * targetSpeed * 0.7;
    } else {
      k.x = nextX;
      k.z = nextZ;
    }

    const bedY = groundHeightAt(k.x, k.z);
    const targetY = Math.max(
      bedY + 0.10,
      WATER_LEVEL - 0.085 + Math.sin(elapsed * 1.1 + k.phase) * 0.02,
    );
    k.y = k.y + (targetY - k.y) * Math.min(1, dt * 3.0);
  }
}
