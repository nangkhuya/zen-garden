import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from '../noise';
import type { GardenSeason } from '../types';
import type { BranchSegment, Vec3Tuple } from '../vegetationMath';
import { safeMergeGeometries } from './proceduralBuilders';

export interface PlantShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
}

export interface PlantWindOptions {
  swayAmp?: number;
  swayFreq?: number;
  heightBase?: number;
  heightScale?: number;
  /** Gentle vertical sinusoidal bobbing for floating lotus/water-lily pads */
  waterBob?: boolean;
  bobAmp?: number;
}

/**
 * Injects gentle vertex-shader wind sway (and optional water-surface bobbing)
 * supporting both InstancedMesh (#ifdef USE_INSTANCING) and standard Mesh.
 */
export function applyPlantWindShader(
  mat: THREE.MeshStandardMaterial,
  uniforms: PlantShaderUniforms,
  options?: PlantWindOptions,
): void {
  const swayAmp = options?.swayAmp ?? 0.028;
  const swayFreq = options?.swayFreq ?? 1.45;
  const heightBase = options?.heightBase ?? 0.0;
  const heightScale = options?.heightScale ?? 0.65;
  const waterBob = options?.waterBob ? 1.0 : 0.0;
  const bobAmp = options?.bobAmp ?? 0.008;

  mat.userData.plantUniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 pInstOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          pInstOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float pWorldSeed = pInstOrigin.x * 1.37 + pInstOrigin.z * 1.13 + position.x * 0.7 + position.z * 0.9;
        float pPhase = pWorldSeed + uTime * (${swayFreq.toFixed(2)} + uWindStrength * 0.95);
        float pH = max(0.0, (position.y + pInstOrigin.y) - ${heightBase.toFixed(2)});
        float pWeight = clamp(pH * ${heightScale.toFixed(2)}, 0.0, 1.8);
        float pAmp = (${swayAmp.toFixed(4)} * (0.28 + uWindStrength * 1.15)) * pWeight;
        transformed.x += sin(pPhase) * pAmp;
        transformed.z += cos(pPhase * 0.83 + 0.9) * pAmp * 0.78;
        transformed.y += sin(uTime * 1.45 + pWorldSeed * 1.9) * ${bobAmp.toFixed(4)} * ${waterBob.toFixed(1)} * (0.65 + uWindStrength * 0.55);`,
      );
  };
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

export interface LocalTreeAnchor {
  x: number;
  y: number;
  z: number;
  scale: number;
  density: number;
  level: number;
  droop?: boolean;
}

export interface LocalTreeProfile {
  trunkHeight: number;
  baseRadius: number;
  leanX: number;
  leanZ: number;
  maxDepth: number;
  crookedness: number;
  spread: number;
  upwardBias: number;
  droopFactor: number;
  niwakiPads?: boolean;
  multiStemCount?: number;
  childCountBase?: number;
}

/**
 * Generates an asymmetric recursive 3D tree skeleton in local space (origin at base 0,0,0).
 * Supports crooked ume trunks, cloud-pruned niwaki pines, drooping weeping canopies, and multi-stem maples.
 */
export function generateLocalTreeSkeleton(
  profile: LocalTreeProfile,
  seed: number,
): {
  branches: BranchSegment[];
  anchors: LocalTreeAnchor[];
} {
  const rng = mulberry32(seed);
  const branches: BranchSegment[] = [];
  const anchors: LocalTreeAnchor[] = [];

  function grow(
    origin: Vec3Tuple,
    dir: Vec3Tuple,
    length: number,
    startRadius: number,
    endRadius: number,
    level: number,
  ) {
    const segCount = level === 0 ? 6 : level === 1 ? 5 : 4;
    const points: Vec3Tuple[] = [{ ...origin }];
    let curPos = { ...origin };
    let curDir = normalize3(dir);

    for (let s = 1; s <= segCount; s++) {
      const t = s / segCount;
      const twist = (level === 0 ? 0.24 : 0.38) * profile.crookedness;
      const jx = (rng() - 0.5) * twist + (level === 0 ? profile.leanX * 0.16 : 0);
      const jy =
        (rng() - 0.45) * twist * 0.48 +
        (level >= 2 ? -profile.droopFactor * 0.36 * t : profile.upwardBias * 0.08);
      const jz = (rng() - 0.5) * twist + (level === 0 ? profile.leanZ * 0.16 : 0);

      curDir = normalize3({
        x: curDir.x + jx,
        y: curDir.y + jy,
        z: curDir.z + jz,
      });

      const stepLen = length / segCount;
      curPos = {
        x: curPos.x + curDir.x * stepLen,
        y: Math.max(0.18, curPos.y + curDir.y * stepLen),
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

    const anchorMinLevel = profile.niwakiPads ? 1 : Math.min(2, profile.maxDepth);
    if (level >= anchorMinLevel) {
      if (profile.niwakiPads) {
        // Cloud-pruned niwaki pads sit cleanly at outer horizontal branch ends
        if (level === profile.maxDepth || rng() < 0.45) {
          anchors.push({
            x: curPos.x,
            y: curPos.y + 0.04,
            z: curPos.z,
            scale: seededRange(rng, 0.85, 1.35),
            density: 1.0,
            level,
          });
        }
      } else {
        const mid = points[Math.floor(points.length * 0.58)];
        anchors.push({
          x: mid.x,
          y: mid.y,
          z: mid.z,
          scale: seededRange(rng, 0.72, 1.22),
          density: level >= profile.maxDepth ? 0.9 : 0.55,
          level,
          droop: profile.droopFactor > 0.35 && level >= 2,
        });
        anchors.push({
          x: curPos.x,
          y: curPos.y,
          z: curPos.z,
          scale: seededRange(rng, 0.85, 1.35),
          density: 1.0,
          level,
          droop: profile.droopFactor > 0.35,
        });
      }
    }

    if (level >= profile.maxDepth) return;

    const childCount =
      level === 0
        ? (profile.childCountBase ?? 3)
        : level === 1
          ? rng() < 0.65
            ? 3
            : 2
          : 2;

    const upRef: Vec3Tuple =
      Math.abs(curDir.y) < 0.9 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const tangent = normalize3(cross3(curDir, upRef));
    const bitangent = normalize3(cross3(curDir, tangent));
    const baseAzimuth = rng() * Math.PI * 2;

    for (let c = 0; c < childCount; c++) {
      const spawnFraction =
        level === 0 ? seededRange(rng, 0.52, 0.97) : seededRange(rng, 0.58, 1.0);
      const idx = Math.min(
        points.length - 1,
        Math.round(spawnFraction * (points.length - 1)),
      );
      const spawnPt = points[idx];
      const parentR = startRadius + (endRadius - startRadius) * spawnFraction;

      const az =
        baseAzimuth +
        c * ((Math.PI * 2) / childCount) +
        seededRange(rng, -0.62, 0.62);
      const spread = profile.spread * seededRange(rng, 0.78, 1.22);
      const cosA = Math.cos(az);
      const sinA = Math.sin(az);

      const yTerm =
        profile.niwakiPads && level >= 1
          ? seededRange(rng, -0.08, 0.14)
          : curDir.y * (0.58 + profile.upwardBias * 0.28) +
            (tangent.y * cosA + bitangent.y * sinA) * spread * 0.42 +
            (level === 0 ? 0.15 : -profile.droopFactor * 0.22);

      const childDir = normalize3({
        x:
          curDir.x * 0.65 +
          (tangent.x * cosA + bitangent.x * sinA) * spread +
          profile.leanX * 0.22,
        y: yTerm,
        z:
          curDir.z * 0.65 +
          (tangent.z * cosA + bitangent.z * sinA) * spread +
          profile.leanZ * 0.22,
      });

      const childLen = length * seededRange(rng, 0.66, 0.86);
      const cStartR = parentR * seededRange(rng, 0.72, 0.86);
      const cEndR = Math.max(0.008, cStartR * seededRange(rng, 0.48, 0.68));
      grow(spawnPt, childDir, childLen, cStartR, cEndR, level + 1);
    }
  }

  const stems = Math.max(1, profile.multiStemCount ?? 1);
  for (let s = 0; s < stems; s++) {
    const stemAngle = (s / stems) * Math.PI * 2 + seededRange(rng, -0.4, 0.4);
    const stemTilt = stems > 1 ? seededRange(rng, 0.22, 0.42) : 0;
    const initDir = normalize3({
      x: profile.leanX * 0.35 + Math.cos(stemAngle) * stemTilt,
      y: 1.0,
      z: profile.leanZ * 0.35 + Math.sin(stemAngle) * stemTilt,
    });
    const rScale = stems > 1 ? seededRange(rng, 0.68, 1.0) : 1.0;
    const hScale = stems > 1 ? seededRange(rng, 0.78, 1.05) : 1.0;
    grow(
      {
        x: stems > 1 ? Math.cos(stemAngle) * 0.05 : 0,
        y: -0.05,
        z: stems > 1 ? Math.sin(stemAngle) * 0.05 : 0,
      },
      initDir,
      profile.trunkHeight * hScale,
      profile.baseRadius * rScale,
      profile.baseRadius * rScale * 0.5,
      0,
    );
  }

  return { branches, anchors };
}

/**
 * Converts a local BranchSegment list into one merged organic bark BufferGeometry.
 */
export function buildBranchesMergedGeometry(
  branches: BranchSegment[],
  seedOffset: number,
  flutedButtress = false,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const upFallback = new THREE.Vector3(0, 1, 0);
  const altFallback = new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pCur = new THREE.Vector3();
  const pPrev = new THREE.Vector3();
  const pNext = new THREE.Vector3();

  for (let bIdx = 0; bIdx < branches.length; bIdx++) {
    const seg = branches[bIdx];
    const pts = seg.points;
    const radialSegs = seg.level === 0 ? 8 : seg.level === 1 ? 6 : 4;
    const ringCount = pts.length;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let r = 0; r < ringCount; r++) {
      const t = r / Math.max(1, ringCount - 1);
      pCur.set(pts[r].x, pts[r].y, pts[r].z);

      if (r === 0) {
        pNext.set(pts[1].x, pts[1].y, pts[1].z);
        tangent.subVectors(pNext, pCur).normalize();
      } else if (r === ringCount - 1) {
        pPrev.set(pts[r - 1].x, pts[r - 1].y, pts[r - 1].z);
        tangent.subVectors(pCur, pPrev).normalize();
      } else {
        pPrev.set(pts[r - 1].x, pts[r - 1].y, pts[r - 1].z);
        pNext.set(pts[r + 1].x, pts[r + 1].y, pts[r + 1].z);
        tangent.subVectors(pNext, pPrev).normalize();
      }

      const ref = Math.abs(tangent.y) < 0.9 ? upFallback : altFallback;
      normal.crossVectors(tangent, ref).normalize();
      binormal.crossVectors(tangent, normal).normalize();

      let baseR = seg.startRadius + (seg.endRadius - seg.startRadius) * t;
      if (seg.level === 0 && t < 0.34) {
        const flareAmt = flutedButtress ? 0.68 : 0.38;
        baseR *= 1 + Math.pow(Math.max(0, 1 - t / 0.34), 2.0) * flareAmt;
      }

      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const a = u * Math.PI * 2;
        const cosA = Math.cos(angleSafe(a));
        const sinA = Math.sin(angleSafe(a));
        const dirX = normal.x * cosA + binormal.x * sinA;
        const dirY = normal.y * cosA + binormal.y * sinA;
        const dirZ = normal.z * cosA + binormal.z * sinA;

        const flute =
          seg.level === 0 && t < 0.38
            ? Math.sin(a * (flutedButtress ? 6 : 4) + seedOffset) *
              (flutedButtress ? 0.2 : 0.11) *
              (1 - t / 0.38)
            : 0;
        const warp =
          fbm3D(
            (pCur.x + dirX * baseR) * 2.4 + seedOffset,
            (pCur.y + dirY * baseR) * 2.4,
            (pCur.z + dirZ * baseR) * 2.4,
            2,
          ) * 0.14;

        const radius = Math.max(0.005, baseR * (1 + flute + warp));
        positions.push(
          pCur.x + dirX * radius,
          pCur.y + dirY * radius,
          pCur.z + dirZ * radius,
        );
        uvs.push(u * 2.0, t * (seg.level === 0 ? 4.0 : 2.2));
      }
    }

    const stride = radialSegs + 1;
    for (let r = 0; r < ringCount - 1; r++) {
      for (let s = 0; s < radialSegs; s++) {
        const a = r * stride + s;
        const b = (r + 1) * stride + s;
        const c = (r + 1) * stride + (s + 1);
        const d = r * stride + (s + 1);
        indices.push(a, b, d, b, c, d);
      }
    }

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(indices);
    parts.push(g);
  }

  const merged = safeMergeGeometries(parts);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function angleSafe(a: number): number {
  return Number.isFinite(a) ? a : 0;
}

/**
 * Crossed 3-plane foliage/blossom card for volumetric botanical clusters.
 */
export function createCrossedClusterGeometry(w = 0.44, h = 0.44): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  const angles: Array<[number, number, number]> = [
    [0.14, 0.0, 0.08],
    [-0.22, Math.PI * 0.36, -0.14],
    [0.24, -Math.PI * 0.34, 0.16],
  ];
  for (const [rx, ry, rz] of angles) {
    const p = new THREE.PlaneGeometry(w, h);
    p.rotateX(rx);
    p.rotateY(ry);
    p.rotateZ(rz);
    planes.push(p);
  }
  const merged = mergeGeometries(planes, false);
  for (const p of planes) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Flat horizontal-layered pad cluster for cloud-pruned niwaki pine & bonsai.
 */
export function createNiwakiPadClusterGeometry(w = 0.48, h = 0.24): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  const transforms: Array<[number, number, number, number]> = [
    [Math.PI * 0.46, 0, 0.06, 0.02],
    [Math.PI * 0.36, Math.PI * 0.35, -0.05, -0.02],
    [-Math.PI * 0.38, -Math.PI * 0.32, 0.04, 0.04],
  ];
  for (const [rx, ry, rz, dy] of transforms) {
    const p = new THREE.PlaneGeometry(w, h * 1.45);
    p.rotateX(rx);
    p.rotateY(ry);
    p.rotateZ(rz);
    p.translate(0, dy, 0);
    planes.push(p);
  }
  const merged = mergeGeometries(planes, false);
  for (const p of planes) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Tapered hanging garland / wisteria raceme / willow curtain strand geometry (origin near top).
 */
export function createHangingGarlandGeometry(w = 0.24, len = 0.95): THREE.BufferGeometry {
  const a = new THREE.PlaneGeometry(w, len, 2, 5);
  const b = new THREE.PlaneGeometry(w, len, 2, 5);
  for (const g of [a, b]) {
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      // Shift so y=0 is top attachment, y=-len is hanging tip
      const yDown = y - len * 0.5;
      const t = Math.max(0, Math.min(1, -yDown / len));
      // Taper gracefully toward bottom tip
      const taper = 1.0 - Math.pow(t, 1.35) * 0.72;
      pos.setXYZ(i, x * taper, yDown, pos.getZ(i) + Math.sin(t * Math.PI) * 0.025);
    }
    g.computeVertexNormals();
  }
  b.rotateY(Math.PI * 0.48);
  const merged = mergeGeometries([a, b], false);
  a.dispose();
  b.dispose();
  return merged;
}

/**
 * Segmented hollow-joint bamboo culm geometry with subtle natural curve.
 */
export function createBambooCulmGeometry(
  height: number,
  baseRadius: number,
  seed: number,
  segments = 9,
): THREE.BufferGeometry {
  const rings = segments * 3 + 1;
  const radial = 8;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rng = mulberry32(seed);
  const bowX = seededRange(rng, -0.14, 0.14);
  const bowZ = seededRange(rng, -0.14, 0.14);

  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1);
    const y = t * height;
    const nodePhase = (t * segments) % 1;
    const nodeRidge =
      nodePhase < 0.12 || nodePhase > 0.88 ? 1.11 : 1.0;
    const radius = baseRadius * (1 - t * 0.56) * nodeRidge;
    const cx = Math.pow(t, 1.55) * bowX;
    const cz = Math.pow(t, 1.55) * bowZ;

    for (let s = 0; s <= radial; s++) {
      const u = s / radial;
      const a = u * Math.PI * 2;
      positions.push(
        cx + Math.cos(a) * radius,
        y,
        cz + Math.sin(a) * radius,
      );
      uvs.push(u, t * segments);
    }
  }

  const stride = radial + 1;
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < radial; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return geom;
}

/**
 * Recolors an InstancedMesh deterministically using a palette & seed without changing matrices.
 */
export function recolorInstancedMesh(
  mesh: THREE.InstancedMesh,
  palette: readonly number[],
  seed: number,
  jitterH = 0.018,
  jitterS = 0.05,
  jitterL = 0.06,
): void {
  if (palette.length === 0 || mesh.count <= 0) return;
  const rng = mulberry32(seed);
  const color = new THREE.Color();
  for (let i = 0; i < mesh.count; i++) {
    const hex = palette[Math.floor(rng() * palette.length)];
    color
      .setHex(hex)
      .offsetHSL(
        seededRange(rng, -jitterH, jitterH),
        seededRange(rng, -jitterS, jitterS),
        seededRange(rng, -jitterL, jitterL),
      );
    mesh.setColorAt(i, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

export function attachBotanicalLifecycle(
  group: THREE.Group,
  options: {
    windUniforms: PlantShaderUniforms[];
    instancedMeshes: THREE.InstancedMesh[];
    materials: THREE.Material[];
    ownedGeometries: THREE.BufferGeometry[];
    releaseCached?: () => void;
    onSeasonChange: (season: GardenSeason) => void;
    initialSeason: GardenSeason;
    onAnimate?: (elapsed: number, windStrength: number) => void;
  },
): void {
  let activeSeason: GardenSeason = options.initialSeason;
  options.onSeasonChange(activeSeason);

  group.userData.applySeason = (season: GardenSeason) => {
    if (season === activeSeason) return;
    activeSeason = season;
    options.onSeasonChange(season);
  };

  group.userData.updateAnimation = (
    elapsed: number,
    _timeOfDay: number,
    _lightFactor: number,
    windStrength = 0.55,
    season?: GardenSeason,
  ) => {
    for (const u of options.windUniforms) {
      u.uTime.value = elapsed;
      u.uWindStrength.value = windStrength;
    }
    if (season && season !== activeSeason) {
      activeSeason = season;
      options.onSeasonChange(season);
    }
    options.onAnimate?.(elapsed, windStrength);
  };

  group.userData.disposeAsset = () => {
    for (const im of options.instancedMeshes) im.dispose();
    for (const m of options.materials) m.dispose();
    for (const g of options.ownedGeometries) g.dispose();
    options.releaseCached?.();
  };
}
