import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange, simplex2D } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import {
  WATER_LEVEL,
  gravelZoneMask,
  groundHeightAt,
  pondSignedDistance,
} from './terrainMath';

export interface RocksRig {
  group: THREE.Group;
  rebuild: (pebbleCount: number, shoreRockCount: number) => void;
  dispose: () => void;
}

/**
 * Multi-octave noise-displaced IcosahedronGeometry welded via mergeVertices()
 * so irregular Japanese garden boulders keep sharp crags AND smooth organic shading.
 */
function createDisplacedIcosahedronBoulder(
  radius: number,
  detail: number,
  seed: number,
  aspect: [number, number, number],
): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(radius, detail);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    // Multi-octave 3D fBm ridges & weathered facets evaluated purely on direction so seams weld cleanly
    const oct1 = fbm3D(nx * 1.65 + seed, ny * 1.9 - seed * 0.4, nz * 1.65 + seed * 0.6, 4);
    const oct2 = fbm3D(nx * 4.4 - seed * 0.7, ny * 4.4 + seed * 0.2, nz * 4.4 + seed * 1.1, 3) * 0.24;
    const flattenBottom = ny < -0.18 ? 0.68 : 1.0;
    const disp = 1.0 + oct1 * 0.36 + oct2 * 0.16;

    pos.setXYZ(
      i,
      x * disp * aspect[0],
      y * disp * aspect[1] * flattenBottom,
      z * disp * aspect[2],
    );
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function createRiverPebbleGeometry(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(0.068, 2);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const warp = fbm3D((x / len) * 2.2 + 2.1, (y / len) * 2.8 - 1.4, (z / len) * 2.2 + 4.3, 2) * 0.14;
    pos.setXYZ(i, x * (1.14 + warp), y * (0.52 + warp * 0.45), z * (0.94 + warp));
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function populatePebbles(mesh: THREE.InstancedMesh, count: number): void {
  const rng = mulberry32(88421);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const palette = [
    new THREE.Color(0x111717),
    new THREE.Color(0x1c1a15),
    new THREE.Color(0x0f1415),
    new THREE.Color(0x242019),
    new THREE.Color(0x161e1b),
  ];

  let placed = 0;
  let attempts = 0;
  while (placed < count && attempts < count * 14) {
    attempts++;
    const x = seededRange(rng, -8.0, 5.4);
    const z = seededRange(rng, -4.6, 6.6);
    const pondDist = pondSignedDistance(x, z);
    if (pondDist > -0.22) continue;

    const cluster = simplex2D(x * 0.9 + 4.1, z * 0.9 - 2.7);
    if (cluster < -0.28 && rng() > 0.35) continue;

    const y = groundHeightAt(x, z);
    const scaleBase = seededRange(rng, 0.7, 1.3);
    dummy.position.set(x, y + 0.01 * scaleBase, z);
    dummy.rotation.set(
      seededRange(rng, -0.22, 0.22),
      seededRange(rng, 0, Math.PI * 2),
      seededRange(rng, -0.22, 0.22),
    );
    dummy.scale.set(
      scaleBase * seededRange(rng, 0.85, 1.25),
      scaleBase * seededRange(rng, 0.75, 1.15),
      scaleBase * seededRange(rng, 0.85, 1.25),
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    const baseCol = palette[Math.floor(rng() * palette.length)];
    color.copy(baseCol).offsetHSL(seededRange(rng, -0.02, 0.02), 0, seededRange(rng, -0.05, 0.06));
    mesh.setColorAt(placed, color);
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function populateShoreRocks(meshes: THREE.InstancedMesh[], totalCount: number): void {
  const rng = mulberry32(31907);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Focal karesansui dark stones + organic shoreline rock clusters matching the reference
  const anchors: Array<{ x: number; z: number; s: number; dark?: boolean; variant: number }> = [
    // Left karesansui focal rocks (2 dark rocks)
    { x: -2.85, z: 5.55, s: 1.15, dark: true, variant: 0 },
    { x: -1.95, z: 5.85, s: 0.74, dark: true, variant: 2 },
    // Right karesansui focal rock
    { x: 4.45, z: 1.45, s: 0.96, dark: true, variant: 0 },
    // Shoreline clusters
    { x: 0.15, z: 5.15, s: 1.24, variant: 1 },
    { x: 3.35, z: 4.95, s: 1.04, variant: 2 },
    { x: -0.95, z: 3.45, s: 1.12, variant: 1 },
    { x: -2.65, z: 2.35, s: 1.25, variant: 0 },
    { x: 3.45, z: 3.1, s: 1.1, variant: 2 },
  ];

  const counts = [0, 0, 0];

  const pushInstance = (
    variantIdx: number,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    sx: number,
    sy: number,
    sz: number,
    hexColor: number,
  ) => {
    const mesh = meshes[variantIdx];
    const idx = counts[variantIdx];
    if (idx >= mesh.instanceMatrix.count) return;
    dummy.position.set(x, y, z);
    dummy.rotation.set(rx, ry, rz);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);
    color.setHex(hexColor).offsetHSL(
      seededRange(rng, -0.02, 0.02),
      seededRange(rng, -0.03, 0.04),
      seededRange(rng, -0.08, 0.06),
    );
    mesh.setColorAt(idx, color);
    counts[variantIdx]++;
  };

  for (const a of anchors) {
    const y = groundHeightAt(a.x, a.z);
    pushInstance(
      a.variant,
      a.x,
      y - 0.16 * a.s,
      a.z,
      seededRange(rng, -0.15, 0.15),
      seededRange(rng, 0, Math.PI * 2),
      seededRange(rng, -0.15, 0.15),
      a.s * seededRange(rng, 0.92, 1.18),
      a.s * seededRange(rng, 0.78, 1.05),
      a.s * seededRange(rng, 0.92, 1.18),
      a.dark ? 0x3b3d3a : 0x6b685f,
    );
  }

  let placed = anchors.length;
  let attempts = 0;
  while (placed < totalCount && attempts < totalCount * 30) {
    attempts++;
    const x = seededRange(rng, -9.5, 7.5);
    const z = seededRange(rng, -6.5, 7.2);
    const pondDist = pondSignedDistance(x, z);
    const gravel = gravelZoneMask(x, z);

    const onShore = pondDist > -0.2 && pondDist < 1.15;
    const onMossBank = pondDist >= 1.15 && pondDist < 3.8 && gravel < 0.2 && rng() < 0.24;
    if (!onShore && !onMossBank) continue;

    const clumpNoise = simplex2D(x * 0.75 - 3.3, z * 0.75 + 5.1);
    if (clumpNoise < -0.15 && rng() > 0.25) continue;

    const y = groundHeightAt(x, z);
    const scaleBase = seededRange(rng, 0.7, 1.3);
    const variant = placed % 3;
    pushInstance(
      variant,
      x,
      y - 0.17 * scaleBase,
      z,
      seededRange(rng, -0.22, 0.22),
      seededRange(rng, 0, Math.PI * 2),
      seededRange(rng, -0.22, 0.22),
      scaleBase * seededRange(rng, 0.85, 1.3),
      scaleBase * seededRange(rng, 0.65, 1.05),
      scaleBase * seededRange(rng, 0.85, 1.28),
      0x68655c,
    );
    placed++;
  }

  for (let v = 0; v < meshes.length; v++) {
    meshes[v].count = counts[v];
    meshes[v].instanceMatrix.needsUpdate = true;
    const instCol = meshes[v].instanceColor;
    if (instCol) instCol.needsUpdate = true;
    meshes[v].computeBoundingSphere();
  }
}

export function createRocksRig(
  textures: ProceduralTexturePack,
  pebbleCount: number,
  shoreRockCount: number,
): RocksRig {
  const group = new THREE.Group();
  group.name = 'GardenRocksAndPebbles';

  const pebbleGeom = createRiverPebbleGeometry();
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.014,
    roughness: 0.72,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });

  // 3 distinct multi-octave noise-displaced icosahedron boulder variants
  const rockGeoms = [
    createDisplacedIcosahedronBoulder(0.42, 3, 13.7, [1.05, 0.82, 0.96]), // balanced weathered boulder
    createDisplacedIcosahedronBoulder(0.42, 3, 41.2, [1.22, 0.64, 1.02]), // broad low bank rock (fuse-ishi)
    createDisplacedIcosahedronBoulder(0.42, 3, 79.5, [0.92, 1.06, 0.88]), // upright leaning rock (tate-ishi)
  ];

  const rockMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.036,
    roughness: 0.9,
    metalness: 0.01,
    envMapIntensity: 0.22,
  });

  rockMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMossTex = { value: textures.mossAlbedo };
    shader.uniforms.uWaterLevel = { value: WATER_LEVEL };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 rWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          rWp = instanceMatrix * rWp;
        #endif
        rWp = modelMatrix * rWp;
        vRockWorldPos = rWp.xyz;

        vec3 rWn = objectNormal;
        #ifdef USE_INSTANCING
          rWn = mat3(instanceMatrix) * rWn;
        #endif
        vRockWorldNormal = normalize(mat3(modelMatrix) * rWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMossTex;
        uniform float uWaterLevel;
        varying vec3 vRockWorldPos;
        varying vec3 vRockWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float upDot = clamp(vRockWorldNormal.y, 0.0, 1.0);
        float rMottle = sin(vRockWorldPos.x * 4.7 + vRockWorldPos.z * 5.3) * cos(vRockWorldPos.y * 6.1 - vRockWorldPos.x * 2.9);
        float fineSpeck = fract(sin(dot(floor(vRockWorldPos * 38.0), vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        diffuseColor.rgb *= 0.88 + 0.16 * (rMottle * 0.5 + 0.5) + (fineSpeck - 0.5) * 0.08;
        float mossMask = smoothstep(0.36, 0.78, upDot + rMottle * 0.12) * smoothstep(uWaterLevel + 0.04, uWaterLevel + 0.24, vRockWorldPos.y);
        vec3 mossSample = texture2D(uMossTex, vRockWorldPos.xz * 0.72).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, mossSample * 1.05, mossMask * 0.84);
        // Darker wet band at the waterline
        float wetMask = 1.0 - smoothstep(uWaterLevel - 0.04, uWaterLevel + 0.16, vRockWorldPos.y);
        diffuseColor.rgb *= mix(1.0, 0.44, wetMask);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rWet = 1.0 - smoothstep(uWaterLevel - 0.04, uWaterLevel + 0.16, vRockWorldPos.y);
        float rVar = sin(vRockWorldPos.x * 13.0 + vRockWorldPos.z * 11.0) * 0.5 + 0.5;
        roughnessFactor = mix(mix(0.76, 0.96, rVar), 0.36, rWet);`,
      );
  };

  let pebbleMesh: THREE.InstancedMesh;
  let rockMeshes: THREE.InstancedMesh[] = [];

  const buildMeshes = (pCount: number, rCount: number) => {
    pebbleMesh = new THREE.InstancedMesh(pebbleGeom, pebbleMat, pCount);
    pebbleMesh.receiveShadow = true;
    pebbleMesh.castShadow = false;
    populatePebbles(pebbleMesh, pCount);

    const perVariantCap = Math.ceil(rCount / 3) + 6;
    rockMeshes = rockGeoms.map((geom) => {
      const m = new THREE.InstancedMesh(geom, rockMat, perVariantCap);
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData.surfaceType = 'surface';
      return m;
    });
    populateShoreRocks(rockMeshes, rCount);

    group.add(pebbleMesh, ...rockMeshes);
  };

  buildMeshes(pebbleCount, shoreRockCount);

  return {
    group,
    rebuild: (pCount: number, rCount: number) => {
      group.remove(pebbleMesh, ...rockMeshes);
      pebbleMesh.dispose();
      for (const m of rockMeshes) m.dispose();
      buildMeshes(pCount, rCount);
    },
    dispose: () => {
      pebbleMesh.dispose();
      for (const m of rockMeshes) m.dispose();
      pebbleGeom.dispose();
      for (const g of rockGeoms) g.dispose();
      pebbleMat.dispose();
      rockMat.dispose();
    },
  };
}
