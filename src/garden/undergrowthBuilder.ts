import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import { groundHeightAt } from './terrainMath';
import type { GardenSeason, QualityConfig } from './types';
import {
  generateClusteredPlants,
  generateOrganicTreeSkeleton,
  type BlossomAnchor,
  type BranchSegment,
} from './vegetationMath';

export interface UndergrowthRig {
  group: THREE.Group;
  rebuild: (cfg: QualityConfig) => void;
  setSeason: (season: GardenSeason) => void;
  update: (elapsed: number, windStrength: number, sunDir: THREE.Vector3, sunColor: THREE.Color) => void;
  dispose: () => void;
}

/**
 * Multi-frond arched fern clump geometry (5 curved ribbons radiating organically).
 */
function createFernClumpGeometry(): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  const frondAngles = [0.0, 1.28, 2.52, 3.85, 5.05];

  for (let f = 0; f < frondAngles.length; f++) {
    const plane = new THREE.PlaneGeometry(0.32, 0.56, 2, 5);
    const pos = plane.attributes.position;
    const tilt = 0.58 + (f % 2) * 0.16;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 0.28; // 0 at base -> 0.56 at tip
      const t = Math.max(0, Math.min(1, y / 0.56));
      // Arch gracefully outward and droop slightly at tip
      const zArc = Math.pow(t, 1.45) * 0.36;
      const yArc = Math.sin(t * Math.PI * 0.62) * 0.28 * tilt;
      // Slight V-fold along central stem
      const vCup = Math.abs(x) * 0.14;
      pos.setXYZ(i, x, yArc + vCup, zArc);
    }

    plane.rotateY(frondAngles[f]);
    plane.computeVertexNormals();
    fronds.push(plane);
  }

  const merged = mergeGeometries(fronds, false);
  for (const fr of fronds) fr.dispose();
  return merged;
}

/**
 * Crossed foliage cluster card for azalea bushes, pines, and Japanese maples.
 */
function createFoliageCardGeometry(width: number, height: number): THREE.BufferGeometry {
  const a = new THREE.PlaneGeometry(width, height);
  const b = new THREE.PlaneGeometry(width, height);
  a.rotateX(0.32);
  b.rotateY(Math.PI * 0.45);
  b.rotateX(-0.26);
  const merged = mergeGeometries([a, b], false);
  a.dispose();
  b.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Curved multi-blade grass tuft geometry (no flat single quads).
 */
function createGrassTuftGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const rng = mulberry32(33901);

  for (let b = 0; b < 7; b++) {
    const g = new THREE.PlaneGeometry(0.026, 0.26, 1, 3);
    const pos = g.attributes.position;
    const lean = seededRange(rng, 0.04, 0.12);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 0.13; // 0 -> 0.26
      const t = Math.max(0, Math.min(1, y / 0.26));
      // Taper width toward blade tip
      pos.setX(i, x * (1 - t * 0.85));
      pos.setY(i, y);
      pos.setZ(i, t * t * lean);
    }
    const ang = (b / 7) * Math.PI * 2 + seededRange(rng, -0.3, 0.3);
    const rOff = seededRange(rng, 0.01, 0.055);
    g.rotateY(ang);
    g.translate(Math.cos(ang) * rOff, 0, Math.sin(ang) * rOff);
    g.computeVertexNormals();
    blades.push(g);
  }

  const merged = mergeGeometries(blades, false);
  for (const bl of blades) bl.dispose();
  return merged;
}

/**
 * Low organic moss tuft cushion tucked around rock & bank edges (never large floating discs).
 */
function createMossPatchGeometry(): THREE.BufferGeometry {
  const raw = new THREE.SphereGeometry(0.13, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm3D(x * 6.5 + 4.1, y * 6.5, z * 6.5 - 2.9, 2) * 0.32;
    pos.setXYZ(i, x * (1.15 + n), y * (0.38 + n * 0.28), z * (1.1 + n));
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function buildWoodyTreeGeometry(branches: BranchSegment[], seedOffset: number): THREE.BufferGeometry {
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
    const radialSegs = seg.level === 0 ? 7 : 5;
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

      const radius = Math.max(0.01, seg.startRadius + (seg.endRadius - seg.startRadius) * t);
      for (let s = 0; s <= radialSegs; s++) {
        const u = s / radialSegs;
        const a = u * Math.PI * 2;
        const warp = 1 + Math.sin(a * 3 + t * 5 + seedOffset + bIdx) * 0.1;
        const dx = (normal.x * Math.cos(a) + binormal.x * Math.sin(a)) * radius * warp;
        const dy = (normal.y * Math.cos(a) + binormal.y * Math.sin(a)) * radius * warp;
        const dz = (normal.z * Math.cos(a) + binormal.z * Math.sin(a)) * radius * warp;
        positions.push(pCur.x + dx, pCur.y + dy, pCur.z + dz);
        uvs.push(u, t * 2.0);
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

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

export function createUndergrowthRig(
  textures: ProceduralTexturePack,
  initialConfig: QualityConfig,
): UndergrowthRig {
  const group = new THREE.Group();
  group.name = 'GardenUndergrowth';

  const uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
    uSunDirection: { value: new THREE.Vector3(0.4, 0.2, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
  };

  const applySwayAndBacklight = (
    mat: THREE.MeshStandardMaterial,
    swayAmpBase: number,
    backlightStrength: number,
    aerialStrength = 0.2,
  ) => {
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uWindStrength;
          varying vec3 vVegWorldPos;
          varying vec3 vVegWorldNormal;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vec3 vegOrigin = vec3(0.0);
          #ifdef USE_INSTANCING
            vegOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #endif
          float ph = vegOrigin.x * 0.9 + vegOrigin.z * 0.7 + uTime * (1.3 + uWindStrength * 0.85);
          float hWeight = clamp(transformed.y * 2.2, 0.0, 1.2);
          float amp = (${swayAmpBase.toFixed(4)} + uWindStrength * ${(swayAmpBase * 1.9).toFixed(4)}) * hWeight;
          transformed.x += sin(ph) * amp;
          transformed.z += cos(ph * 0.84 + 0.8) * amp * 0.7;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 vWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            vWp = instanceMatrix * vWp;
          #endif
          vWp = modelMatrix * vWp;
          vVegWorldPos = vWp.xyz;
          vec3 vWn = objectNormal;
          #ifdef USE_INSTANCING
            vWn = mat3(instanceMatrix) * vWn;
          #endif
          vVegWorldNormal = normalize(mat3(modelMatrix) * vWn);`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDirection;
          uniform vec3 uSunColor;
          varying vec3 vVegWorldPos;
          varying vec3 vVegWorldNormal;`,
        )
        .replace(
          '#include <opaque_fragment>',
          `vec3 vDir = normalize(cameraPosition - vVegWorldPos);
          float fwd = pow(clamp(dot(-vDir, uSunDirection), 0.0, 1.0), 2.3);
          float rim = pow(1.0 - abs(dot(normalize(vVegWorldNormal), vDir)), 2.2);
          outgoingLight += diffuseColor.rgb * uSunColor * (${backlightStrength.toFixed(2)} * (fwd * 0.72 + rim * (0.28 + 0.55 * fwd)));
          float camDist = length(cameraPosition - vVegWorldPos);
          float aerial = smoothstep(8.5, 24.0, camDist) * ${aerialStrength.toFixed(2)};
          vec3 distantMist = mix(vec3(0.42, 0.49, 0.58), uSunColor * 0.55 + vec3(0.24, 0.29, 0.36), 0.35);
          outgoingLight = mix(outgoingLight, distantMist, aerial);
          #include <opaque_fragment>`,
        );
    };
  };

  // --- Shared Geometries & Materials ---
  const fernGeom = createFernClumpGeometry();
  const fernMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.fernFrondMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applySwayAndBacklight(fernMat, 0.014, 0.48, 0.14);

  const azaleaLeafGeom = createFoliageCardGeometry(0.48, 0.42);
  const azaleaLeafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.32,
    side: THREE.DoubleSide,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  applySwayAndBacklight(azaleaLeafMat, 0.008, 0.2);

  const azaleaFlowerGeom = createFoliageCardGeometry(0.24, 0.21);
  const azaleaFlowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.azaleaFlowerMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applySwayAndBacklight(azaleaFlowerMat, 0.009, 0.38);

  const grassGeom = createGrassTuftGeometry();
  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
    envMapIntensity: 0.14,
  });
  applySwayAndBacklight(grassMat, 0.018, 0.32);

  const mossPatchGeom = createMossPatchGeometry();
  const mossPatchMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.025,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  // --- Sculptural Background Pines & Maples (matching reference edges) ---
  const secondaryTreesBarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6d6158),
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.035,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  secondaryTreesBarkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunColor = uniforms.uSunColor;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vSecBarkWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vSecBarkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunColor;
        varying vec3 vSecBarkWorldPos;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `float secDist = length(cameraPosition - vSecBarkWorldPos);
        float secAerial = smoothstep(8.5, 24.0, secDist) * 0.38;
        vec3 secMist = mix(vec3(0.42, 0.49, 0.58), uSunColor * 0.5 + vec3(0.24, 0.29, 0.36), 0.32);
        outgoingLight = mix(outgoingLight, secMist, secAerial);
        #include <opaque_fragment>`,
      );
  };

  const pineSpecs = [
    { rootX: 5.3, rootZ: -2.6, leanX: -0.34, leanZ: 0.18, trunkHeight: 1.55, baseRadius: 0.18, seed: 3101, maxDepth: 2 },
    { rootX: -6.8, rootZ: -3.8, leanX: 0.26, leanZ: 0.16, trunkHeight: 1.75, baseRadius: 0.20, seed: 3102, maxDepth: 2 },
    { rootX: -9.5, rootZ: -7.5, leanX: 0.18, leanZ: 0.12, trunkHeight: 2.3, baseRadius: 0.24, seed: 3103, maxDepth: 2 },
    { rootX: -4.2, rootZ: -9.8, leanX: 0.12, leanZ: 0.1, trunkHeight: 2.5, baseRadius: 0.24, seed: 3104, maxDepth: 2 },
    { rootX: 0.8, rootZ: -10.8, leanX: -0.1, leanZ: 0.1, trunkHeight: 2.6, baseRadius: 0.25, seed: 3105, maxDepth: 2 },
    { rootX: 6.4, rootZ: -9.2, leanX: -0.22, leanZ: 0.14, trunkHeight: 2.4, baseRadius: 0.24, seed: 3106, maxDepth: 2 },
  ];
  const mapleSpecs = [
    { rootX: 4.5, rootZ: -4.2, leanX: -0.28, leanZ: 0.15, trunkHeight: 2.0, baseRadius: 0.15, seed: 4101, maxDepth: 2 },
    { rootX: -3.9, rootZ: -5.4, leanX: 0.24, leanZ: 0.12, trunkHeight: 1.9, baseRadius: 0.14, seed: 4102, maxDepth: 2 },
    { rootX: 2.2, rootZ: -6.5, leanX: -0.18, leanZ: 0.1, trunkHeight: 2.15, baseRadius: 0.15, seed: 4103, maxDepth: 2 },
    { rootX: -7.2, rootZ: -8.2, leanX: 0.22, leanZ: 0.08, trunkHeight: 2.35, baseRadius: 0.17, seed: 4104, maxDepth: 2 },
    { rootX: -1.6, rootZ: -9.6, leanX: 0.15, leanZ: 0.08, trunkHeight: 2.45, baseRadius: 0.17, seed: 4105, maxDepth: 2 },
    { rootX: 4.2, rootZ: -8.6, leanX: -0.2, leanZ: 0.1, trunkHeight: 2.25, baseRadius: 0.16, seed: 4106, maxDepth: 2 },
  ];

  const pineAnchors: BlossomAnchor[] = [];
  const mapleAnchors: BlossomAnchor[] = [];
  const treeGeoms: THREE.BufferGeometry[] = [];
  const treeMeshes: THREE.Mesh[] = [];

  for (const spec of pineSpecs) {
    const sk = generateOrganicTreeSkeleton(spec);
    pineAnchors.push(...sk.blossomAnchors);
    const g = buildWoodyTreeGeometry(sk.branches, spec.seed);
    treeGeoms.push(g);
    const m = new THREE.Mesh(g, secondaryTreesBarkMat);
    m.castShadow = true;
    m.receiveShadow = true;
    treeMeshes.push(m);
    group.add(m);
  }
  for (const spec of mapleSpecs) {
    const sk = generateOrganicTreeSkeleton(spec);
    mapleAnchors.push(...sk.blossomAnchors);
    const g = buildWoodyTreeGeometry(sk.branches, spec.seed);
    treeGeoms.push(g);
    const m = new THREE.Mesh(g, secondaryTreesBarkMat);
    m.castShadow = true;
    m.receiveShadow = true;
    treeMeshes.push(m);
    group.add(m);
  }

  const treeFoliageGeom = createFoliageCardGeometry(0.68, 0.52);
  const treeFoliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.30,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applySwayAndBacklight(treeFoliageMat, 0.012, 0.52, 0.42);

  const pineCardCount = 380;
  const pineFoliageMesh = new THREE.InstancedMesh(treeFoliageGeom, treeFoliageMat, pineCardCount);
  pineFoliageMesh.castShadow = false;
  pineFoliageMesh.receiveShadow = true;

  const mapleCardCount = 400;
  const mapleFoliageMesh = new THREE.InstancedMesh(treeFoliageGeom, treeFoliageMat, mapleCardCount);
  mapleFoliageMesh.castShadow = false;
  mapleFoliageMesh.receiveShadow = true;

  {
    const rng = mulberry32(84219);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // Pine cloud pads (deep evergreen)
    for (let i = 0; i < pineCardCount; i++) {
      const a = pineAnchors[i % pineAnchors.length];
      dummy.position.set(
        a.x + seededRange(rng, -0.68, 0.68),
        a.y + seededRange(rng, -0.16, 0.28),
        a.z + seededRange(rng, -0.68, 0.68),
      );
      dummy.rotation.set(seededRange(rng, -0.25, 0.25), seededRange(rng, 0, Math.PI * 2), seededRange(rng, -0.25, 0.25));
      const s = seededRange(rng, 0.85, 1.45);
      dummy.scale.set(s * 1.35, s * 0.7, s * 1.35);
      dummy.updateMatrix();
      pineFoliageMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(0x21391d).offsetHSL(seededRange(rng, -0.02, 0.02), seededRange(rng, -0.05, 0.05), seededRange(rng, -0.04, 0.06));
      pineFoliageMesh.setColorAt(i, color);
    }
    pineFoliageMesh.count = pineCardCount;
    pineFoliageMesh.instanceMatrix.needsUpdate = true;
    if (pineFoliageMesh.instanceColor) pineFoliageMesh.instanceColor.needsUpdate = true;
    pineFoliageMesh.computeBoundingSphere();
    group.add(pineFoliageMesh);

    // Japanese maple foliage (matrices fixed, seasonal colors updated on season change)
    for (let i = 0; i < mapleCardCount; i++) {
      const a = mapleAnchors[i % mapleAnchors.length];
      dummy.position.set(
        a.x + seededRange(rng, -0.55, 0.55),
        a.y + seededRange(rng, -0.25, 0.35),
        a.z + seededRange(rng, -0.55, 0.55),
      );
      dummy.rotation.set(seededRange(rng, -0.45, 0.45), seededRange(rng, 0, Math.PI * 2), seededRange(rng, -0.45, 0.45));
      const s = seededRange(rng, 0.7, 1.28);
      dummy.scale.set(s, s * seededRange(rng, 0.85, 1.1), s);
      dummy.updateMatrix();
      mapleFoliageMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(0x709934).offsetHSL(seededRange(rng, -0.03, 0.02), seededRange(rng, -0.05, 0.06), seededRange(rng, -0.06, 0.08));
      mapleFoliageMesh.setColorAt(i, color);
    }
    mapleFoliageMesh.count = mapleCardCount;
    mapleFoliageMesh.instanceMatrix.needsUpdate = true;
    if (mapleFoliageMesh.instanceColor) mapleFoliageMesh.instanceColor.needsUpdate = true;
    mapleFoliageMesh.computeBoundingSphere();
    group.add(mapleFoliageMesh);
  }

  // --- Dynamic Quality-Scaled Undergrowth Meshes ---
  let fernMesh: THREE.InstancedMesh;
  let azaleaLeafMesh: THREE.InstancedMesh;
  let azaleaFlowerMesh: THREE.InstancedMesh;
  let grassMesh: THREE.InstancedMesh;
  let mossPatchMesh: THREE.InstancedMesh;

  const populateDynamicUndergrowth = (cfg: QualityConfig) => {
    const rng = mulberry32(60123);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    // 1. Ferns clustered in damp shaded shoreline & boulder pockets
    const fernSamples = generateClusteredPlants({
      seed: 12001,
      targetCount: cfg.fernCount,
      minSpacing: 0.22,
      clusterCenters: [
        { x: -1.9, z: 4.35, radius: 1.55 }, // foreground-left pond rim
        { x: 3.7, z: 4.15, radius: 1.45 },  // foreground-right pond rim
        { x: -3.5, z: 1.95, radius: 1.65 }, // left-mid bank
        { x: 3.9, z: 2.3, radius: 1.45 },   // right-mid bank behind karesansui
        { x: -5.4, z: -1.3, radius: 1.7 },  // far-left bank
        { x: -1.6, z: -2.8, radius: 1.8 },  // mid-back shade
      ],
      pondDistRange: [0.05, 2.4],
      avoidGravel: true,
    });

    fernMesh = new THREE.InstancedMesh(fernGeom, fernMat, Math.max(1, fernSamples.length));
    fernMesh.castShadow = true;
    fernMesh.receiveShadow = true;
    for (let i = 0; i < fernSamples.length; i++) {
      const s = fernSamples[i];
      dummy.position.set(s.x, s.y - 0.02, s.z);
      dummy.rotation.set(seededRange(rng, -0.08, 0.08), s.rotY, seededRange(rng, -0.08, 0.08));
      dummy.scale.set(s.scale, s.scale * seededRange(rng, 0.82, 1.16), s.scale);
      dummy.updateMatrix();
      fernMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(0x8aa862).offsetHSL(seededRange(rng, -0.03, 0.02), seededRange(rng, -0.06, 0.06), seededRange(rng, -0.1, 0.08));
      fernMesh.setColorAt(i, color);
    }
    fernMesh.count = fernSamples.length;
    fernMesh.instanceMatrix.needsUpdate = true;
    if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
    fernMesh.computeBoundingSphere();

    // 2. Azalea Shrubs (clustered leaf mounds + pink/white flower clusters)
    const azaleaCenters = [
      { x: -4.4, z: 0.45, radius: 1.55 },
      { x: -5.8, z: -1.8, radius: 1.7 },
      { x: 4.5, z: -0.65, radius: 1.45 },
      { x: 3.4, z: -3.2, radius: 1.6 },
      { x: -2.4, z: -4.8, radius: 1.65 },
      { x: 1.6, z: -5.1, radius: 1.5 },
    ];
    const azaleaSamples = generateClusteredPlants({
      seed: 22002,
      targetCount: cfg.azaleaClusterCount,
      minSpacing: 0.14,
      clusterCenters: azaleaCenters,
      pondDistRange: [0.35, 6.5],
      avoidGravel: true,
    });

    azaleaLeafMesh = new THREE.InstancedMesh(azaleaLeafGeom, azaleaLeafMat, Math.max(1, azaleaSamples.length));
    azaleaLeafMesh.castShadow = true;
    azaleaLeafMesh.receiveShadow = true;

    const flowerCount = Math.max(1, Math.floor(azaleaSamples.length * 0.58));
    azaleaFlowerMesh = new THREE.InstancedMesh(azaleaFlowerGeom, azaleaFlowerMat, flowerCount);
    azaleaFlowerMesh.castShadow = false;
    azaleaFlowerMesh.receiveShadow = true;

    const azaleaPetalPalette = [
      new THREE.Color(0xe66e8b), // coral-sakura pink
      new THREE.Color(0xd14c6c), // deep rose azalea
      new THREE.Color(0xf09db2), // soft blush pink
      new THREE.Color(0xf7efe9), // white azalea
    ];

    let fIdx = 0;
    for (let i = 0; i < azaleaSamples.length; i++) {
      const s = azaleaSamples[i];
      const moundHeight = seededRange(rng, 0.12, 0.44) * s.scale;
      dummy.position.set(s.x, s.y + moundHeight, s.z);
      dummy.rotation.set(seededRange(rng, -0.35, 0.35), s.rotY, seededRange(rng, -0.35, 0.35));
      dummy.scale.set(s.scale * 0.95, s.scale * 0.85, s.scale * 0.95);
      dummy.updateMatrix();
      azaleaLeafMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(0x284321).offsetHSL(seededRange(rng, -0.02, 0.02), seededRange(rng, -0.05, 0.05), seededRange(rng, -0.06, 0.06));
      azaleaLeafMesh.setColorAt(i, color);

      if (i % 2 === 0 && fIdx < flowerCount) {
        dummy.position.set(
          s.x + seededRange(rng, -0.08, 0.08),
          s.y + moundHeight + seededRange(rng, 0.08, 0.22),
          s.z + seededRange(rng, -0.08, 0.08),
        );
        dummy.rotation.set(seededRange(rng, -0.45, 0.45), rng() * Math.PI * 2, seededRange(rng, -0.45, 0.45));
        const fs = s.scale * seededRange(rng, 0.72, 1.15);
        dummy.scale.set(fs, fs, fs);
        dummy.updateMatrix();
        azaleaFlowerMesh.setMatrixAt(fIdx, dummy.matrix);

        // Group clusters subtly by color (some white patches, some rose-pink patches)
        const baseFlower = azaleaPetalPalette[
          s.tintMix > 0.76 ? 3 : Math.floor(s.tintMix * 3.8) % 3
        ];
        color.copy(baseFlower).offsetHSL(seededRange(rng, -0.02, 0.02), seededRange(rng, -0.04, 0.04), seededRange(rng, -0.05, 0.05));
        azaleaFlowerMesh.setColorAt(fIdx, color);
        fIdx++;
      }
    }
    azaleaLeafMesh.count = azaleaSamples.length;
    azaleaLeafMesh.instanceMatrix.needsUpdate = true;
    if (azaleaLeafMesh.instanceColor) azaleaLeafMesh.instanceColor.needsUpdate = true;
    azaleaLeafMesh.computeBoundingSphere();

    azaleaFlowerMesh.count = fIdx;
    azaleaFlowerMesh.instanceMatrix.needsUpdate = true;
    if (azaleaFlowerMesh.instanceColor) azaleaFlowerMesh.instanceColor.needsUpdate = true;
    azaleaFlowerMesh.computeBoundingSphere();

    // 3. Grass tufts at borders, pond banks, and stone bases
    const grassSamples = generateClusteredPlants({
      seed: 33003,
      targetCount: cfg.grassTuftCount,
      minSpacing: 0.15,
      clusterCenters: [
        { x: -0.9, z: 5.0, radius: 1.7 },
        { x: 3.1, z: 4.8, radius: 1.6 },
        { x: -3.2, z: 3.0, radius: 1.8 },
        { x: 3.5, z: 2.8, radius: 1.6 },
        { x: -1.4, z: -1.2, radius: 2.3 },
        { x: 1.5, z: -2.2, radius: 2.2 },
        { x: -3.8, z: -3.8, radius: 2.2 },
      ],
      pondDistRange: [0.02, 4.5],
      avoidGravel: true,
    });

    grassMesh = new THREE.InstancedMesh(grassGeom, grassMat, Math.max(1, grassSamples.length));
    grassMesh.castShadow = false;
    grassMesh.receiveShadow = true;
    for (let i = 0; i < grassSamples.length; i++) {
      const s = grassSamples[i];
      dummy.position.set(s.x, s.y - 0.015, s.z);
      dummy.rotation.set(seededRange(rng, -0.2, 0.2), s.rotY, seededRange(rng, -0.2, 0.2));
      const baseW = s.scale * seededRange(rng, 0.72, 1.24);
      const baseH = s.scale * seededRange(rng, 0.58, 1.35);
      dummy.scale.set(baseW, baseH, baseW);
      dummy.updateMatrix();
      grassMesh.setMatrixAt(i, dummy.matrix);
      color
        .setHex(i % 3 === 0 ? 0x557331 : 0x46642a)
        .offsetHSL(seededRange(rng, -0.04, 0.03), seededRange(rng, -0.08, 0.07), seededRange(rng, -0.09, 0.1));
      grassMesh.setColorAt(i, color);
    }
    grassMesh.count = grassSamples.length;
    grassMesh.instanceMatrix.needsUpdate = true;
    if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    grassMesh.computeBoundingSphere();

    // 4. Small moss tufts embedded around bank edges (subtle, never flat discs)
    const mossSamples = generateClusteredPlants({
      seed: 44004,
      targetCount: cfg.mossPatchCount,
      minSpacing: 0.22,
      clusterCenters: [
        { x: 0.2, z: 5.2, radius: 1.4 },
        { x: -1.1, z: 3.4, radius: 1.4 },
        { x: -3.6, z: -1.8, radius: 2.0 },
        { x: 3.6, z: -0.9, radius: 1.8 },
      ],
      pondDistRange: [0.06, 3.2],
      avoidGravel: true,
    });

    mossPatchMesh = new THREE.InstancedMesh(mossPatchGeom, mossPatchMat, Math.max(1, mossSamples.length));
    mossPatchMesh.castShadow = false;
    mossPatchMesh.receiveShadow = true;
    for (let i = 0; i < mossSamples.length; i++) {
      const s = mossSamples[i];
      dummy.position.set(s.x, groundHeightAt(s.x, s.z) - 0.028, s.z);
      dummy.rotation.set(0, s.rotY, 0);
      dummy.scale.set(s.scale * 0.9, s.scale * 0.65, s.scale * 0.9);
      dummy.updateMatrix();
      mossPatchMesh.setMatrixAt(i, dummy.matrix);
      color.setHex(0x76984a).offsetHSL(seededRange(rng, -0.02, 0.02), seededRange(rng, -0.05, 0.05), seededRange(rng, -0.07, 0.06));
      mossPatchMesh.setColorAt(i, color);
    }
    mossPatchMesh.count = mossSamples.length;
    mossPatchMesh.instanceMatrix.needsUpdate = true;
    if (mossPatchMesh.instanceColor) mossPatchMesh.instanceColor.needsUpdate = true;
    mossPatchMesh.computeBoundingSphere();

    group.add(fernMesh, azaleaLeafMesh, azaleaFlowerMesh, grassMesh, mossPatchMesh);
  };

  let currentSeason: GardenSeason = 'spring';

  const applySeasonToUndergrowth = (season: GardenSeason) => {
    currentSeason = season;
    const color = new THREE.Color();

    // 1. Japanese maples: green (spring/summer) -> vivid scarlet/crimson (autumn) -> leafless (winter)
    if (season === 'winter') {
      mapleFoliageMesh.visible = false;
    } else {
      mapleFoliageMesh.visible = true;
      const maplePalette =
        season === 'spring'
          ? [0x709934, 0x82ab42, 0x628c2f]
          : season === 'summer'
            ? [0x3d682a, 0x4b7934, 0x325923]
            : [0xc62d21, 0xde4f22, 0xa81f1b, 0xe48324];
      const mRng = mulberry32(91147);
      for (let i = 0; i < mapleCardCount; i++) {
        const hex = maplePalette[Math.floor(mRng() * maplePalette.length)];
        color
          .setHex(hex)
          .offsetHSL(
            seededRange(mRng, -0.025, 0.025),
            seededRange(mRng, -0.05, 0.05),
            seededRange(mRng, -0.06, 0.06),
          );
        mapleFoliageMesh.setColorAt(i, color);
      }
      if (mapleFoliageMesh.instanceColor) mapleFoliageMesh.instanceColor.needsUpdate = true;
    }

    // 2. Azaleas: spring blossoms only; foliage remains evergreen
    if (azaleaFlowerMesh) {
      azaleaFlowerMesh.visible = season === 'spring';
    }
    if (azaleaLeafMesh) {
      const aRng = mulberry32(92147);
      const baseHex = season === 'winter' ? 0x20371c : season === 'autumn' ? 0x2b4621 : 0x284321;
      for (let i = 0; i < azaleaLeafMesh.count; i++) {
        color
          .setHex(baseHex)
          .offsetHSL(
            seededRange(aRng, -0.02, 0.02),
            seededRange(aRng, -0.05, 0.05),
            seededRange(aRng, -0.06, 0.06),
          );
        azaleaLeafMesh.setColorAt(i, color);
      }
      if (azaleaLeafMesh.instanceColor) azaleaLeafMesh.instanceColor.needsUpdate = true;
    }

    // 3. Ferns, grass tufts, and moss cushions shift softly with season
    if (fernMesh) {
      const fRng = mulberry32(93147);
      const fernHex =
        season === 'spring'
          ? 0x8aa862
          : season === 'summer'
            ? 0x6f9648
            : season === 'autumn'
              ? 0x8e8842
              : 0x686436;
      for (let i = 0; i < fernMesh.count; i++) {
        color
          .setHex(fernHex)
          .offsetHSL(
            seededRange(fRng, -0.03, 0.02),
            seededRange(fRng, -0.05, 0.05),
            seededRange(fRng, -0.08, 0.07),
          );
        fernMesh.setColorAt(i, color);
      }
      if (fernMesh.instanceColor) fernMesh.instanceColor.needsUpdate = true;
    }

    if (grassMesh) {
      const gRng = mulberry32(94147);
      const gHexA =
        season === 'spring'
          ? 0x557331
          : season === 'summer'
            ? 0x456529
            : season === 'autumn'
              ? 0x8b813c
              : 0x7a6d43;
      const gHexB =
        season === 'spring'
          ? 0x46642a
          : season === 'summer'
            ? 0x3b5823
            : season === 'autumn'
              ? 0x766c34
              : 0x6a5e3b;
      for (let i = 0; i < grassMesh.count; i++) {
        color
          .setHex(i % 3 === 0 ? gHexA : gHexB)
          .offsetHSL(
            seededRange(gRng, -0.03, 0.03),
            seededRange(gRng, -0.06, 0.06),
            seededRange(gRng, -0.08, 0.08),
          );
        grassMesh.setColorAt(i, color);
      }
      if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
    }

    if (mossPatchMesh) {
      const mpRng = mulberry32(95147);
      const mpHex =
        season === 'spring'
          ? 0x76984a
          : season === 'summer'
            ? 0x62853e
            : season === 'autumn'
              ? 0x6c843d
              : 0x566f37;
      for (let i = 0; i < mossPatchMesh.count; i++) {
        color
          .setHex(mpHex)
          .offsetHSL(
            seededRange(mpRng, -0.02, 0.02),
            seededRange(mpRng, -0.05, 0.05),
            seededRange(mpRng, -0.06, 0.06),
          );
        mossPatchMesh.setColorAt(i, color);
      }
      if (mossPatchMesh.instanceColor) mossPatchMesh.instanceColor.needsUpdate = true;
    }
  };

  populateDynamicUndergrowth(initialConfig);
  applySeasonToUndergrowth(currentSeason);

  return {
    group,
    rebuild: (cfg: QualityConfig) => {
      group.remove(fernMesh, azaleaLeafMesh, azaleaFlowerMesh, grassMesh, mossPatchMesh);
      fernMesh.dispose();
      azaleaLeafMesh.dispose();
      azaleaFlowerMesh.dispose();
      grassMesh.dispose();
      mossPatchMesh.dispose();
      populateDynamicUndergrowth(cfg);
      applySeasonToUndergrowth(currentSeason);
    },
    setSeason: (season: GardenSeason) => {
      applySeasonToUndergrowth(season);
    },
    update: (
      elapsed: number,
      windStrength: number,
      sunDir: THREE.Vector3,
      sunColor: THREE.Color,
    ) => {
      uniforms.uTime.value = elapsed;
      uniforms.uWindStrength.value = windStrength;
      uniforms.uSunDirection.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunColor);
    },
    dispose: () => {
      fernMesh.dispose();
      azaleaLeafMesh.dispose();
      azaleaFlowerMesh.dispose();
      grassMesh.dispose();
      mossPatchMesh.dispose();
      pineFoliageMesh.dispose();
      mapleFoliageMesh.dispose();
      for (const m of treeMeshes) {
        group.remove(m);
      }
      for (const g of treeGeoms) g.dispose();
      fernGeom.dispose();
      fernMat.dispose();
      azaleaLeafGeom.dispose();
      azaleaLeafMat.dispose();
      azaleaFlowerGeom.dispose();
      azaleaFlowerMat.dispose();
      grassGeom.dispose();
      grassMat.dispose();
      mossPatchGeom.dispose();
      mossPatchMat.dispose();
      secondaryTreesBarkMat.dispose();
      treeFoliageGeom.dispose();
      treeFoliageMat.dispose();
    },
  };
}
