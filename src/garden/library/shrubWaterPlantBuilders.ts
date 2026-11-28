import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import { getPlantSeasonState } from '../seasonMath';
import type { GardenSeason } from '../types';
import type { ObjectBuildParams } from './catalogTypes';
import {
  applyNaturalAgingShader,
  acquireVariantGeometries,
  safeMergeGeometries,
} from './proceduralBuilders';
import {
  applyPlantWindShader,
  attachBotanicalLifecycle,
  buildBranchesMergedGeometry,
  createCrossedClusterGeometry,
  createNiwakiPadClusterGeometry,
  generateLocalTreeSkeleton,
  recolorInstancedMesh,
  type PlantShaderUniforms,
} from './plantShaderUtils';

// ============================================================================
// SHRUBS & GROUND COVER
// ============================================================================

function createArchedBladeGeometry(
  width: number,
  length: number,
  archOut: number,
  droopDown: number,
): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(width, length, 1, 5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + length * 0.5;
    const t = Math.max(0, Math.min(1, y / length));
    const taper = 1 - Math.pow(t, 1.5) * 0.86;
    const zPos = Math.pow(t, 1.3) * archOut;
    const yPos = Math.sin(t * Math.PI * 0.65) * (length * 0.68) - Math.pow(t, 2.2) * droopDown;
    pos.setXYZ(i, x * taper, yPos, zPos);
  }
  g.computeVertexNormals();
  return g;
}

function createHostaLeafGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.18, 0.34, 4, 5);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i) + 0.17;
    const t = Math.max(0, Math.min(1, y / 0.34));
    // Narrow petiole -> broad ribbed ovate blade -> pointed tip
    const widthCurve =
      t < 0.25
        ? 0.24 + (t / 0.25) * 0.76
        : Math.sin(Math.pow((t - 0.25) / 0.75, 0.82) * Math.PI * 0.5 + Math.PI * 0.5);
    const ribWave = Math.sin((x / 0.09) * Math.PI * 3) * 0.004 * (1 - Math.abs(t - 0.5));
    const cup = Math.abs(x) * 0.18 + ribWave;
    const zPos = Math.pow(t, 1.25) * 0.24;
    const yPos = Math.sin(t * Math.PI * 0.62) * 0.19 - Math.pow(t, 2.4) * 0.06;
    pos.setXYZ(i, x * Math.max(0.12, widthCurve), yPos + cup, zPos);
  }
  g.computeVertexNormals();
  return g;
}

// 1. KARIKOMI AZALEA (刈込躑躅 / Bụi đỗ quyên cắt tỉa)
export function buildKarikomiAzalea(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `karikomi-azalea:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const raw = new THREE.SphereGeometry(0.46, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
    const pos = raw.attributes.position;
    const vSeed = 310 + variant * 37.5;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n = fbm3D(x * 3.8 + vSeed, y * 3.8, z * 3.8 - vSeed, 2) * 0.14;
      pos.setXYZ(i, x * (1.16 + n), y * (0.76 + n * 0.4), z * (1.02 + n));
    }
    const core = mergeVertices(raw, 1e-4);
    raw.dispose();
    core.computeVertexNormals();

    const leafCard = createCrossedClusterGeometry(0.28, 0.24);
    const flowerCard = createCrossedClusterGeometry(0.17, 0.15);
    return [core, leafCard, flowerCard];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const coreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x20381b),
    map: textures.mossAlbedo,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const coreMesh = new THREE.Mesh(geometries[0], coreMat);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  group.add(coreMesh);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.75,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.012,
    swayFreq: 1.4,
    heightBase: 0.06,
    heightScale: 1.0,
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.azaleaFlowerMap,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    roughness: 0.66,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(flowerMat, windUniforms, {
    swayAmp: 0.014,
    swayFreq: 1.5,
    heightBase: 0.08,
    heightScale: 1.0,
  });

  const leafCount = 72;
  const flowerCount = 46;
  const leafMesh = new THREE.InstancedMesh(geometries[1], leafMat, leafCount);
  const flowerMesh = new THREE.InstancedMesh(geometries[2], flowerMat, flowerCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 109);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < leafCount; i++) {
    const theta = popRng() * Math.PI * 2;
    const phi = seededRange(popRng, 0.05, Math.PI * 0.46);
    const r = seededRange(popRng, 0.36, 0.46);
    dummy.position.set(
      Math.sin(phi) * Math.cos(theta) * r * 1.15,
      Math.cos(phi) * r * 0.74,
      Math.sin(phi) * Math.sin(theta) * r * 1.02,
    );
    dummy.rotation.set(
      seededRange(popRng, -0.4, 0.4),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.4, 0.4),
    );
    const s = seededRange(popRng, 0.78, 1.24);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < flowerCount; i++) {
    const theta = popRng() * Math.PI * 2;
    const phi = seededRange(popRng, 0.06, Math.PI * 0.42);
    const r = seededRange(popRng, 0.42, 0.51);
    dummy.position.set(
      Math.sin(phi) * Math.cos(theta) * r * 1.15,
      Math.cos(phi) * r * 0.76,
      Math.sin(phi) * Math.sin(theta) * r * 1.02,
    );
    dummy.rotation.set(
      seededRange(popRng, -0.4, 0.4),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.4, 0.4),
    );
    const s = seededRange(popRng, 0.75, 1.25);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  flowerMesh.computeBoundingBox();
  flowerMesh.computeBoundingSphere();

  group.add(leafMesh, flowerMesh);
  group.scale.set(
    seededRange(rng, 0.9, 1.12),
    seededRange(rng, 0.88, 1.1),
    seededRange(rng, 0.9, 1.12),
  );

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, flowerMesh],
    materials: [coreMat, leafMat, flowerMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('karikomi-azalea', nextSeason);
      coreMat.color.setHex(state.leafPalette[0]);
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 31);
      if (state.flowerDensity <= 0.01) {
        flowerMesh.visible = false;
      } else {
        flowerMesh.visible = true;
        flowerMesh.count = Math.max(1, Math.round(flowerCount * state.flowerDensity));
        const flPal =
          variant === 2 ? [0xf8f0ea, 0xf6dce3] : state.flowerPalette;
        recolorInstancedMesh(flowerMesh, flPal, params.seed + 53);
      }
    },
  });

  return group;
}

// 2. CAMELLIA SHRUB (椿 / Bụi hoa trà Nhật - blooms winter & spring)
export function buildCamelliaShrub(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `camellia-shrub:v${variant}`;
  const vSeed = 3400 + variant * 113;

  const profile = {
    trunkHeight: 0.62,
    baseRadius: 0.055,
    leanX: 0.08,
    leanZ: -0.06,
    maxDepth: 2,
    crookedness: 0.72,
    spread: 0.68,
    upwardBias: 0.65,
    droopFactor: 0.05,
    multiStemCount: 3,
    childCountBase: 3,
  };

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const sk = generateLocalTreeSkeleton(profile, vSeed);
    const stemGeom = buildBranchesMergedGeometry(sk.branches, vSeed * 0.17);
    const leafCard = createCrossedClusterGeometry(0.28, 0.25);

    // Sculpted cupped multi-layer camellia bloom
    const petals: THREE.BufferGeometry[] = [];
    for (let ring = 0; ring < 2; ring++) {
      const n = ring === 0 ? 6 : 5;
      const rad = ring === 0 ? 0.042 : 0.024;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * Math.PI * 2 + ring * 0.4;
        const p = new THREE.SphereGeometry(0.032 * (1 - ring * 0.28), 6, 4);
        p.scale(1.15, 0.42, 0.88);
        p.rotateX(ring === 0 ? 0.45 : 0.8);
        p.rotateY(ang);
        p.translate(Math.cos(ang) * rad, ring * 0.015, Math.sin(ang) * rad);
        petals.push(p);
      }
    }
    const bloomGeom = safeMergeGeometries(petals);
    for (const p of petals) p.dispose();
    bloomGeom.computeVertexNormals();
    return [stemGeom, leafCard, bloomGeom];
  });

  const anchors = generateLocalTreeSkeleton(profile, vSeed).anchors;
  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const stemMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5d5246),
    map: textures.barkAlbedo,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  const stemMesh = new THREE.Mesh(geometries[0], stemMat);
  stemMesh.castShadow = true;
  stemMesh.receiveShadow = true;
  group.add(stemMesh);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.44, // glossy camellia leaves
    metalness: 0.04,
    envMapIntensity: 0.28,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.018,
    swayFreq: 1.4,
    heightBase: 0.12,
    heightScale: 0.85,
  });

  const bloomMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.55,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  applyPlantWindShader(bloomMat, windUniforms, {
    swayAmp: 0.018,
    swayFreq: 1.4,
    heightBase: 0.12,
    heightScale: 0.85,
  });

  const leafCount = 92;
  const bloomCount = 26;
  const leafMesh = new THREE.InstancedMesh(geometries[1], leafMat, leafCount);
  const bloomMesh = new THREE.InstancedMesh(geometries[2], bloomMat, bloomCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  bloomMesh.castShadow = false;
  bloomMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 221);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < leafCount; i++) {
    const a = anchors[i % anchors.length];
    dummy.position.set(
      a.x + seededRange(popRng, -0.22, 0.22),
      Math.max(0.18, a.y + seededRange(popRng, -0.14, 0.18)),
      a.z + seededRange(popRng, -0.22, 0.22),
    );
    dummy.rotation.set(
      seededRange(popRng, -0.5, 0.5),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.5, 0.5),
    );
    dummy.scale.setScalar(seededRange(popRng, 0.78, 1.24));
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < bloomCount; i++) {
    const a = anchors[(i * 2) % anchors.length];
    dummy.position.set(
      a.x + seededRange(popRng, -0.18, 0.18),
      Math.max(0.24, a.y + seededRange(popRng, -0.08, 0.16)),
      a.z + seededRange(popRng, -0.18, 0.18),
    );
    dummy.rotation.set(
      seededRange(popRng, -0.35, 0.35),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.35, 0.35),
    );
    dummy.scale.setScalar(seededRange(popRng, 0.85, 1.22));
    dummy.updateMatrix();
    bloomMesh.setMatrixAt(i, dummy.matrix);
  }
  bloomMesh.count = bloomCount;
  bloomMesh.instanceMatrix.needsUpdate = true;
  bloomMesh.computeBoundingBox();
  bloomMesh.computeBoundingSphere();

  group.add(leafMesh, bloomMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.08));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, bloomMesh],
    materials: [stemMat, leafMat, bloomMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('camellia-shrub', nextSeason);
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 17);
      if (state.flowerDensity <= 0.01) {
        bloomMesh.visible = false;
      } else {
        bloomMesh.visible = true;
        bloomMesh.count = Math.max(1, Math.round(bloomCount * state.flowerDensity));
        const pal =
          variant === 2 ? [0xf8eef0, 0xf2d9df] : state.flowerPalette;
        recolorInstancedMesh(bloomMesh, pal, params.seed + 61);
      }
    },
  });

  return group;
}

// 3. HYDRANGEA SHRUB (紫陽花 / Bụi cẩm tú cầu Ajisai - summer bloom)
export function buildHydrangeaShrub(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `hydrangea-shrub:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    // Low woody cane core
    const canes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const ang = (i / 6) * Math.PI * 2 + variant * 0.4;
      const cane = new THREE.CylinderGeometry(0.012, 0.018, 0.56, 5);
      cane.rotateZ(0.22);
      cane.rotateY(ang);
      cane.translate(Math.cos(ang) * 0.08, 0.25, Math.sin(ang) * 0.08);
      canes.push(cane);
    }
    const mergedCanes = safeMergeGeometries(canes);
    for (const c of canes) c.dispose();
    mergedCanes.computeVertexNormals();

    const leafCard = createCrossedClusterGeometry(0.32, 0.28);

    // Sculpted corymb flower globe made from clustered floret puffs
    const florets: THREE.BufferGeometry[] = [];
    const flRng = mulberry32(4100 + variant * 29);
    for (let f = 0; f < 9; f++) {
      const theta = (f / 9) * Math.PI * 2 + seededRange(flRng, -0.2, 0.2);
      const phi = f < 3 ? 0.35 : 0.85;
      const s = new THREE.DodecahedronGeometry(0.044, 0);
      s.scale(1.0, 0.82, 1.0);
      s.translate(
        Math.sin(phi) * Math.cos(theta) * 0.055,
        Math.cos(phi) * 0.048,
        Math.sin(phi) * Math.sin(theta) * 0.055,
      );
      florets.push(s);
    }
    const corymbGeom = safeMergeGeometries(florets);
    for (const fl of florets) fl.dispose();
    corymbGeom.computeVertexNormals();

    return [mergedCanes, leafCard, corymbGeom];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const caneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5e5346),
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const caneMesh = new THREE.Mesh(geometries[0], caneMat);
  caneMesh.castShadow = true;
  caneMesh.receiveShadow = true;
  group.add(caneMesh);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.018,
    swayFreq: 1.35,
    heightBase: 0.08,
    heightScale: 0.9,
  });

  const corymbMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyPlantWindShader(corymbMat, windUniforms, {
    swayAmp: 0.024,
    swayFreq: 1.45,
    heightBase: 0.1,
    heightScale: 0.95,
  });

  const leafCount = 68;
  const flowerCount = 18;
  const leafMesh = new THREE.InstancedMesh(geometries[1], leafMat, leafCount);
  const flowerMesh = new THREE.InstancedMesh(geometries[2], corymbMat, flowerCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  flowerMesh.castShadow = true;
  flowerMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 317);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < leafCount; i++) {
    const ang = popRng() * Math.PI * 2;
    const r = seededRange(popRng, 0.08, 0.44);
    dummy.position.set(
      Math.cos(ang) * r,
      seededRange(popRng, 0.16, 0.66),
      Math.sin(ang) * r,
    );
    dummy.rotation.set(
      seededRange(popRng, -0.45, 0.45),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.45, 0.45),
    );
    dummy.scale.setScalar(seededRange(popRng, 0.78, 1.25));
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < flowerCount; i++) {
    const ang = (i / flowerCount) * Math.PI * 2 + seededRange(popRng, -0.35, 0.35);
    const r = i < 4 ? seededRange(popRng, 0.04, 0.16) : seededRange(popRng, 0.2, 0.44);
    dummy.position.set(
      Math.cos(ang) * r,
      seededRange(popRng, 0.42, 0.78),
      Math.sin(ang) * r,
    );
    dummy.rotation.set(
      seededRange(popRng, -0.25, 0.25),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.25, 0.25),
    );
    dummy.scale.setScalar(seededRange(popRng, 0.82, 1.25));
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  flowerMesh.computeBoundingBox();
  flowerMesh.computeBoundingSphere();

  group.add(leafMesh, flowerMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.1));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, flowerMesh],
    materials: [caneMat, leafMat, corymbMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('hydrangea-shrub', nextSeason);
      leafMesh.visible = state.leafDensity > 0.05;
      leafMesh.count = Math.max(1, Math.round(leafCount * state.leafDensity));
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 19);

      if (state.flowerDensity <= 0.02) {
        flowerMesh.visible = false;
      } else {
        flowerMesh.visible = true;
        flowerMesh.count = Math.max(1, Math.round(flowerCount * state.flowerDensity));
        recolorInstancedMesh(flowerMesh, state.flowerPalette, params.seed + 71);
      }
    },
  });

  return group;
}

// 4. NANDINA SHRUB (南天 / Bụi nam thiên trúc - red berries in autumn/winter)
export function buildNandinaShrub(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `nandina-shrub:v${variant}`;

  const caneTips: Array<[number, number, number]> = [];
  const cRng = mulberry32(5100 + variant * 73);
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2 + seededRange(cRng, -0.25, 0.25);
    const r = seededRange(cRng, 0.06, 0.22);
    const h = seededRange(cRng, 0.72, 1.24);
    caneTips.push([Math.cos(ang) * r, h, Math.sin(ang) * r]);
  }

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const canes: THREE.BufferGeometry[] = [];
    for (let i = 0; i < caneTips.length; i++) {
      const [tx, ty, tz] = caneTips[i];
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tx * 0.25, 0, tz * 0.25),
        new THREE.Vector3(tx * 0.65, ty * 0.55, tz * 0.65),
        new THREE.Vector3(tx, ty, tz),
      ]);
      canes.push(new THREE.TubeGeometry(curve, 8, 0.011, 5, false));
    }
    const mergedCanes = safeMergeGeometries(canes);
    for (const c of canes) c.dispose();
    mergedCanes.computeVertexNormals();

    const leafSpray = createCrossedClusterGeometry(0.28, 0.22);

    // Hanging panicle of small spherical nandina berries
    const berries: THREE.BufferGeometry[] = [];
    const bRng = mulberry32(5200 + variant * 19);
    for (let b = 0; b < 9; b++) {
      const s = new THREE.IcosahedronGeometry(0.014, 0);
      s.translate(
        seededRange(bRng, -0.032, 0.032),
        -b * 0.018,
        seededRange(bRng, -0.032, 0.032),
      );
      berries.push(s);
    }
    const berryClusterGeom = safeMergeGeometries(berries);
    for (const b of berries) b.dispose();
    berryClusterGeom.computeVertexNormals();

    return [mergedCanes, leafSpray, berryClusterGeom];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const caneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x635545),
    roughness: 0.84,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyPlantWindShader(caneMat, windUniforms, {
    swayAmp: 0.018,
    swayFreq: 1.5,
    heightBase: 0.1,
    heightScale: 0.8,
  });
  const caneMesh = new THREE.Mesh(geometries[0], caneMat);
  caneMesh.castShadow = true;
  caneMesh.receiveShadow = true;
  group.add(caneMesh);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.66,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.025,
    swayFreq: 1.55,
    heightBase: 0.15,
    heightScale: 0.85,
  });

  const berryMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.35,
    metalness: 0.04,
    envMapIntensity: 0.3,
  });
  applyPlantWindShader(berryMat, windUniforms, {
    swayAmp: 0.028,
    swayFreq: 1.65,
    heightBase: 0.15,
    heightScale: 0.85,
  });

  const leafCount = 72;
  const berryCount = 14;
  const leafMesh = new THREE.InstancedMesh(geometries[1], leafMat, leafCount);
  const berryMesh = new THREE.InstancedMesh(geometries[2], berryMat, berryCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  berryMesh.castShadow = false;
  berryMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 419);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < leafCount; i++) {
    const tip = caneTips[i % caneTips.length];
    const hFrac = seededRange(popRng, 0.5, 1.02);
    dummy.position.set(
      tip[0] * hFrac + seededRange(popRng, -0.14, 0.14),
      tip[1] * hFrac + seededRange(popRng, -0.06, 0.08),
      tip[2] * hFrac + seededRange(popRng, -0.14, 0.14),
    );
    dummy.rotation.set(
      seededRange(popRng, -0.35, 0.35),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.35, 0.35),
    );
    dummy.scale.setScalar(seededRange(popRng, 0.72, 1.2));
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < berryCount; i++) {
    const tip = caneTips[i % caneTips.length];
    dummy.position.set(
      tip[0] + seededRange(popRng, -0.08, 0.08),
      tip[1] + seededRange(popRng, -0.04, 0.05),
      tip[2] + seededRange(popRng, -0.08, 0.08),
    );
    dummy.rotation.set(0, popRng() * Math.PI * 2, 0);
    dummy.scale.setScalar(seededRange(popRng, 0.85, 1.25));
    dummy.updateMatrix();
    berryMesh.setMatrixAt(i, dummy.matrix);
  }
  berryMesh.count = berryCount;
  berryMesh.instanceMatrix.needsUpdate = true;
  berryMesh.computeBoundingBox();
  berryMesh.computeBoundingSphere();

  group.add(leafMesh, berryMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.08));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, berryMesh],
    materials: [caneMat, leafMat, berryMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('nandina-shrub', nextSeason);
      leafMesh.count = Math.max(1, Math.round(leafCount * state.leafDensity));
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 11);

      if (state.flowerDensity <= 0.02) {
        berryMesh.visible = false;
      } else {
        berryMesh.visible = true;
        berryMesh.count = Math.max(1, Math.round(berryCount * state.flowerDensity));
        recolorInstancedMesh(berryMesh, state.flowerPalette, params.seed + 29);
      }
    },
  });

  return group;
}

// 5. HOSTA CLUMP (擬宝珠 / Bụi ngọc trâm Gibōshi)
export function buildHostaClump(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `hosta-clump:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => [
    createHostaLeafGeometry(),
  ]);

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyPlantWindShader(mat, windUniforms, {
    swayAmp: 0.016,
    swayFreq: 1.4,
    heightBase: 0.02,
    heightScale: 1.5,
  });

  const leafCount = 18;
  const leafMesh = new THREE.InstancedMesh(geometries[0], mat, leafCount);
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 601);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < leafCount; i++) {
    const tier = i < 6 ? 0 : 1;
    const ang = (i / (tier === 0 ? 6 : 12)) * Math.PI * 2 + seededRange(popRng, -0.25, 0.25);
    dummy.position.set(
      Math.cos(ang) * (tier === 0 ? 0.02 : 0.045),
      0.01,
      Math.sin(ang) * (tier === 0 ? 0.02 : 0.045),
    );
    dummy.rotation.set(
      tier === 0 ? seededRange(popRng, -0.35, -0.15) : seededRange(popRng, 0.05, 0.28),
      ang,
      seededRange(popRng, -0.12, 0.12),
    );
    const s = (tier === 0 ? 0.85 : 1.08) * seededRange(popRng, 0.88, 1.15);
    dummy.scale.setScalar(s);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  group.add(leafMesh);
  group.scale.setScalar(seededRange(rng, 0.9, 1.12));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh],
    materials: [mat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('hosta-clump', nextSeason);
      leafMesh.visible = state.leafDensity > 0.1;
      leafMesh.count = Math.max(1, Math.round(leafCount * state.leafDensity));
      const pal =
        variant === 1 && nextSeason !== 'autumn'
          ? [0x76a256, 0x99bd6e, 0x5c8a42]
          : state.leafPalette;
      recolorInstancedMesh(leafMesh, pal, params.seed + 13);
    },
  });

  return group;
}

// 6. HAKONE GRASS (風知草 / Cỏ suối vàng Hakone)
export function buildHakoneGrass(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `hakone-grass:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => [
    createArchedBladeGeometry(0.032, 0.42, 0.28, 0.18),
  ]);

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(mat, windUniforms, {
    swayAmp: 0.036,
    swayFreq: 1.7,
    heightBase: 0.02,
    heightScale: 1.6,
  });

  const bladeCount = 34;
  const bladeMesh = new THREE.InstancedMesh(geometries[0], mat, bladeCount);
  bladeMesh.castShadow = false;
  bladeMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 709);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2 + seededRange(popRng, -0.35, 0.35);
    const r = seededRange(popRng, 0.01, 0.09);
    dummy.position.set(Math.cos(ang) * r, 0, Math.sin(ang) * r);
    dummy.rotation.set(
      seededRange(popRng, -0.15, 0.25),
      ang,
      seededRange(popRng, -0.15, 0.15),
    );
    const s = seededRange(popRng, 0.78, 1.26);
    dummy.scale.set(s, s * seededRange(popRng, 0.85, 1.18), s);
    dummy.updateMatrix();
    bladeMesh.setMatrixAt(i, dummy.matrix);
  }
  bladeMesh.count = bladeCount;
  bladeMesh.instanceMatrix.needsUpdate = true;
  bladeMesh.computeBoundingBox();
  bladeMesh.computeBoundingSphere();

  group.add(bladeMesh);
  group.scale.setScalar(seededRange(rng, 0.9, 1.12));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [bladeMesh],
    materials: [mat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('hakone-grass', nextSeason);
      bladeMesh.count = Math.max(4, Math.round(bladeCount * state.leafDensity));
      recolorInstancedMesh(bladeMesh, state.leafPalette, params.seed + 43);
    },
  });

  return group;
}

// 7. MOSS PATCH SCATTER (苔面 / Thảm rêu xanh)
export function buildMossPatchScatter(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `moss-patch:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const pillows: THREE.BufferGeometry[] = [];
    const pRng = mulberry32(8100 + variant * 41);
    for (let p = 0; p < 3; p++) {
      const r = p === 0 ? 0.18 : seededRange(pRng, 0.11, 0.15);
      const raw = new THREE.SphereGeometry(r, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.54);
      const pos = raw.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const n = fbm3D(x * 7.5 + variant * 4.3 + p, y * 7.5, z * 7.5, 2) * 0.25;
        pos.setXYZ(i, x * (1.2 + n), y * (0.42 + n * 0.28), z * (1.1 + n));
      }
      const welded = mergeVertices(raw, 1e-4);
      raw.dispose();
      if (p > 0) {
        const a = p * 2.1 + variant * 0.7;
        welded.translate(Math.cos(a) * 0.14, 0, Math.sin(a) * 0.14);
      }
      pillows.push(welded);
    }
    const merged = safeMergeGeometries(pillows);
    for (const pl of pillows) pl.dispose();
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6d9344),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.028,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.setScalar(seededRange(rng, 0.9, 1.12));
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachBotanicalLifecycle(group, {
    windUniforms: [],
    instancedMeshes: [],
    materials: [mat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: params.season ?? 'spring',
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('moss-patch', nextSeason);
      mat.color.setHex(state.leafPalette[0]);
    },
  });

  return group;
}

// 8. SHORT GRASS TUFTS SCATTER (下草 / Khóm cỏ ngắn)
export function buildShortGrassTuftsScatter(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `short-grass-tufts:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const blades: THREE.BufferGeometry[] = [];
    const bRng = mulberry32(8400 + variant * 59);
    const count = 9;
    for (let b = 0; b < count; b++) {
      const g = createArchedBladeGeometry(
        0.024,
        seededRange(bRng, 0.2, 0.31),
        seededRange(bRng, 0.05, 0.13),
        0.03,
      );
      const ang = (b / count) * Math.PI * 2 + seededRange(bRng, -0.35, 0.35);
      const rOff = seededRange(bRng, 0.01, 0.055);
      g.rotateY(ang);
      g.translate(Math.cos(ang) * rOff, 0, Math.sin(ang) * rOff);
      blades.push(g);
    }
    const merged = mergeGeometries(blades, false);
    for (const bl of blades) bl.dispose();
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x567732),
    side: THREE.DoubleSide,
    roughness: 0.76,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  applyPlantWindShader(mat, windUniforms, {
    swayAmp: 0.024,
    swayFreq: 1.65,
    heightBase: 0.01,
    heightScale: 1.9,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.setScalar(seededRange(rng, 0.88, 1.14));
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [],
    materials: [mat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: params.season ?? 'spring',
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('short-grass-tufts', nextSeason);
      mat.color.setHex(state.leafPalette[0]);
    },
  });

  return group;
}

// ============================================================================
// WATER PLANTS (CÂY NƯỚC)
// ============================================================================

function createFloatingPadGeometry(radius: number, notched: boolean): THREE.BufferGeometry {
  const segs = 16;
  const g = new THREE.CircleGeometry(radius, segs, notched ? 0.16 : 0, notched ? Math.PI * 2 - 0.32 : Math.PI * 2);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const rNorm = Math.min(1, Math.hypot(x, z) / radius);
    // Subtle upturned rim & gentle radial ripple
    const rim = Math.pow(rNorm, 3.0) * 0.012;
    const wave = Math.sin(Math.atan2(z, x) * 6) * 0.002 * rNorm;
    pos.setY(i, 0.006 + rim + wave);
  }
  g.computeVertexNormals();
  return g;
}

function createOpenLotusFlowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Central golden seed pod
  const pod = new THREE.CylinderGeometry(0.026, 0.012, 0.032, 8);
  pod.translate(0, 0.02, 0);
  parts.push(pod);

  // Two concentric rings of sculpted cupped lotus petals
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 7 : 6;
    const tilt = ring === 0 ? 0.85 : 0.48;
    const rad = ring === 0 ? 0.044 : 0.03;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + ring * 0.45;
      const p = new THREE.SphereGeometry(0.026, 5, 4);
      p.scale(0.68, 1.55, 0.35);
      p.rotateX(tilt);
      p.rotateY(ang);
      p.translate(Math.cos(ang) * rad, 0.025 + ring * 0.01, Math.sin(ang) * rad);
      parts.push(p);
    }
  }

  const merged = safeMergeGeometries(parts);
  for (const pt of parts) pt.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createLotusBudGeometry(): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(0.026, 7, 6);
  g.scale(0.85, 1.75, 0.85);
  g.translate(0, 0.035, 0);
  g.computeVertexNormals();
  return g;
}

function createWaterLilyFlowerGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const center = new THREE.CylinderGeometry(0.016, 0.012, 0.016, 7);
  center.translate(0, 0.012, 0);
  parts.push(center);

  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 8 : 6;
    const tilt = ring === 0 ? 1.05 : 0.65;
    const rad = ring === 0 ? 0.036 : 0.022;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + ring * 0.38;
      const p = new THREE.ConeGeometry(0.014, 0.056, 4, 1);
      p.scale(1.0, 1.0, 0.45);
      p.rotateX(tilt);
      p.rotateY(ang);
      p.translate(Math.cos(ang) * rad, 0.018, Math.sin(ang) * rad);
      parts.push(p);
    }
  }
  const merged = safeMergeGeometries(parts);
  for (const pt of parts) pt.dispose();
  merged.computeVertexNormals();
  return merged;
}

// 9. LOTUS CLUSTER (蓮 / Khóm hoa sen Hasu - floating pads + buds + open flowers)
export function buildLotusCluster(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `lotus-cluster:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const padGeom = createFloatingPadGeometry(0.19, false);
    const stemGeom = new THREE.CylinderGeometry(0.008, 0.011, 0.54, 5);
    stemGeom.translate(0, 0.27, 0);
    const flowerGeom = createOpenLotusFlowerGeometry();
    const budGeom = createLotusBudGeometry();
    return [padGeom, stemGeom, flowerGeom, budGeom];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.56,
    metalness: 0.02,
    envMapIntensity: 0.22,
  });
  applyPlantWindShader(padMat, windUniforms, {
    swayAmp: 0.006,
    swayFreq: 1.1,
    heightBase: 0,
    heightScale: 0.3,
    waterBob: true,
    bobAmp: 0.007,
  });

  const stemMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x497635),
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyPlantWindShader(stemMat, windUniforms, {
    swayAmp: 0.024,
    swayFreq: 1.4,
    heightBase: 0,
    heightScale: 1.1,
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });
  applyPlantWindShader(flowerMat, windUniforms, {
    swayAmp: 0.024,
    swayFreq: 1.4,
    heightBase: 0,
    heightScale: 1.1,
  });

  const padCount = 9;
  const stemCount = 5;
  const flowerCount = 3;
  const budCount = 2;

  const padMesh = new THREE.InstancedMesh(geometries[0], padMat, padCount);
  const stemMesh = new THREE.InstancedMesh(geometries[1], stemMat, stemCount);
  const flowerMesh = new THREE.InstancedMesh(geometries[2], flowerMat, flowerCount);
  const budMesh = new THREE.InstancedMesh(geometries[3], flowerMat, budCount);

  for (const im of [padMesh, stemMesh, flowerMesh, budMesh]) {
    im.castShadow = false;
    im.receiveShadow = true;
  }

  const popRng = mulberry32(params.seed + 901);
  const dummy = new THREE.Object3D();

  // Floating pads gently distributed without rigid grid
  for (let i = 0; i < padCount; i++) {
    const ang = (i / padCount) * Math.PI * 2 + seededRange(popRng, -0.35, 0.35);
    const r = i === 0 ? 0.05 : seededRange(popRng, 0.18, 0.56);
    dummy.position.set(Math.cos(ang) * r, 0.002, Math.sin(ang) * r);
    dummy.rotation.set(0, popRng() * Math.PI * 2, 0);
    const s = seededRange(popRng, 0.72, 1.24);
    dummy.scale.set(s, 1, s);
    dummy.updateMatrix();
    padMesh.setMatrixAt(i, dummy.matrix);
  }
  padMesh.count = padCount;
  padMesh.instanceMatrix.needsUpdate = true;
  padMesh.computeBoundingBox();
  padMesh.computeBoundingSphere();

  // Emergent stems + open blooms + closed buds
  const bloomSpots: Array<{ x: number; y: number; z: number }> = [];
  for (let i = 0; i < stemCount; i++) {
    const ang = (i / stemCount) * Math.PI * 2 + seededRange(popRng, -0.4, 0.4);
    const r = seededRange(popRng, 0.08, 0.38);
    const hScale = seededRange(popRng, 0.68, 1.15);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    dummy.position.set(x, -0.02, z);
    dummy.rotation.set(seededRange(popRng, -0.08, 0.08), popRng() * Math.PI * 2, seededRange(popRng, -0.08, 0.08));
    dummy.scale.set(1, hScale, 1);
    dummy.updateMatrix();
    stemMesh.setMatrixAt(i, dummy.matrix);
    bloomSpots.push({ x, y: 0.52 * hScale - 0.02, z });
  }
  stemMesh.count = stemCount;
  stemMesh.instanceMatrix.needsUpdate = true;
  stemMesh.computeBoundingBox();
  stemMesh.computeBoundingSphere();

  for (let i = 0; i < flowerCount; i++) {
    const sp = bloomSpots[i % bloomSpots.length];
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(seededRange(popRng, -0.08, 0.08), popRng() * Math.PI * 2, seededRange(popRng, -0.08, 0.08));
    dummy.scale.setScalar(seededRange(popRng, 0.92, 1.22));
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  flowerMesh.computeBoundingBox();
  flowerMesh.computeBoundingSphere();

  for (let i = 0; i < budCount; i++) {
    const sp = bloomSpots[(flowerCount + i) % bloomSpots.length];
    dummy.position.set(sp.x, sp.y, sp.z);
    dummy.rotation.set(seededRange(popRng, -0.1, 0.1), popRng() * Math.PI * 2, 0);
    dummy.scale.setScalar(seededRange(popRng, 0.9, 1.15));
    dummy.updateMatrix();
    budMesh.setMatrixAt(i, dummy.matrix);
  }
  budMesh.count = budCount;
  budMesh.instanceMatrix.needsUpdate = true;
  budMesh.computeBoundingBox();
  budMesh.computeBoundingSphere();

  group.add(padMesh, stemMesh, flowerMesh, budMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.1));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [padMesh, stemMesh, flowerMesh, budMesh],
    materials: [padMat, stemMat, flowerMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('lotus-cluster', nextSeason);
      padMesh.count = Math.max(2, Math.round(padCount * state.leafDensity));
      recolorInstancedMesh(padMesh, state.leafPalette, params.seed + 17);
      stemMat.color.setHex(state.leafPalette[0]);

      if (state.flowerDensity <= 0.01) {
        stemMesh.visible = nextSeason !== 'winter';
        flowerMesh.visible = false;
        budMesh.visible = false;
      } else {
        stemMesh.visible = true;
        budMesh.visible = true;
        flowerMesh.visible = nextSeason === 'summer' || nextSeason === 'autumn';
        budMesh.count = Math.max(1, Math.round(budCount * Math.min(1, state.flowerDensity * 1.4)));
        flowerMesh.count = Math.max(1, Math.round(flowerCount * state.flowerDensity));
        const flPal = variant === 2 ? [0xfff8f7, 0xfce7ee] : state.flowerPalette;
        recolorInstancedMesh(flowerMesh, flPal, params.seed + 53);
        recolorInstancedMesh(budMesh, flPal, params.seed + 67);
      }
    },
  });

  return group;
}

// 10. WATER LILY (睡蓮 / Hoa súng Suiren - floating pads & star blossoms)
export function buildWaterLily(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `water-lily:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const padGeom = createFloatingPadGeometry(0.145, true);
    const flowerGeom = createWaterLilyFlowerGeometry();
    return [padGeom, flowerGeom];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.02,
    envMapIntensity: 0.24,
  });
  applyPlantWindShader(padMat, windUniforms, {
    swayAmp: 0.005,
    swayFreq: 1.05,
    heightBase: 0,
    heightScale: 0.25,
    waterBob: true,
    bobAmp: 0.006,
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.0,
    envMapIntensity: 0.26,
  });
  applyPlantWindShader(flowerMat, windUniforms, {
    swayAmp: 0.005,
    swayFreq: 1.05,
    heightBase: 0,
    heightScale: 0.25,
    waterBob: true,
    bobAmp: 0.006,
  });

  const padCount = 10;
  const flowerCount = 4;
  const padMesh = new THREE.InstancedMesh(geometries[0], padMat, padCount);
  const flowerMesh = new THREE.InstancedMesh(geometries[1], flowerMat, flowerCount);
  padMesh.castShadow = false;
  padMesh.receiveShadow = true;
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 971);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < padCount; i++) {
    const ang = (i / padCount) * Math.PI * 2 + seededRange(popRng, -0.3, 0.3);
    const r = i === 0 ? 0.04 : seededRange(popRng, 0.14, 0.46);
    dummy.position.set(Math.cos(ang) * r, 0.001, Math.sin(ang) * r);
    dummy.rotation.set(0, popRng() * Math.PI * 2, 0);
    const s = seededRange(popRng, 0.72, 1.28);
    dummy.scale.set(s, 1, s);
    dummy.updateMatrix();
    padMesh.setMatrixAt(i, dummy.matrix);
  }
  padMesh.count = padCount;
  padMesh.instanceMatrix.needsUpdate = true;
  padMesh.computeBoundingBox();
  padMesh.computeBoundingSphere();

  for (let i = 0; i < flowerCount; i++) {
    const ang = (i / flowerCount) * Math.PI * 2 + seededRange(popRng, -0.4, 0.4);
    const r = seededRange(popRng, 0.08, 0.32);
    dummy.position.set(Math.cos(ang) * r, 0.008, Math.sin(ang) * r);
    dummy.rotation.set(0, popRng() * Math.PI * 2, 0);
    dummy.scale.setScalar(seededRange(popRng, 0.85, 1.2));
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  flowerMesh.computeBoundingBox();
  flowerMesh.computeBoundingSphere();

  group.add(padMesh, flowerMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.1));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [padMesh, flowerMesh],
    materials: [padMat, flowerMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('water-lily', nextSeason);
      padMesh.count = Math.max(2, Math.round(padCount * state.leafDensity));
      recolorInstancedMesh(padMesh, state.leafPalette, params.seed + 23);

      if (state.flowerDensity <= 0.01) {
        flowerMesh.visible = false;
      } else {
        flowerMesh.visible = true;
        flowerMesh.count = Math.max(1, Math.round(flowerCount * state.flowerDensity));
        recolorInstancedMesh(flowerMesh, state.flowerPalette, params.seed + 47);
      }
    },
  });

  return group;
}

// 11. REEDS CLUMP (葦 / Khóm lau sậy Ashi)
export function buildReedsClump(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `reeds-clump:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const blade = createArchedBladeGeometry(0.026, 0.95, 0.24, 0.04);
    const stalk = new THREE.CylinderGeometry(0.005, 0.009, 1.05, 5);
    stalk.translate(0, 0.525, 0);
    const plume = new THREE.ConeGeometry(0.024, 0.2, 6, 1);
    plume.translate(0, 1.12, 0);
    const reedHead = safeMergeGeometries([stalk, plume]);
    stalk.dispose();
    plume.dispose();
    reedHead.computeVertexNormals();
    return [blade, reedHead];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const bladeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyPlantWindShader(bladeMat, windUniforms, {
    swayAmp: 0.052,
    swayFreq: 1.6,
    heightBase: 0.02,
    heightScale: 1.25,
  });

  const plumeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(plumeMat, windUniforms, {
    swayAmp: 0.058,
    swayFreq: 1.6,
    heightBase: 0.02,
    heightScale: 1.25,
  });

  const bladeCount = 28;
  const stalkCount = 12;
  const bladeMesh = new THREE.InstancedMesh(geometries[0], bladeMat, bladeCount);
  const stalkMesh = new THREE.InstancedMesh(geometries[1], plumeMat, stalkCount);
  bladeMesh.castShadow = false;
  bladeMesh.receiveShadow = true;
  stalkMesh.castShadow = false;
  stalkMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 1021);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < bladeCount; i++) {
    const ang = (i / bladeCount) * Math.PI * 2 + seededRange(popRng, -0.3, 0.3);
    const r = seededRange(popRng, 0.02, 0.19);
    dummy.position.set(Math.cos(ang) * r, -0.02, Math.sin(ang) * r);
    dummy.rotation.set(seededRange(popRng, -0.1, 0.14), ang, seededRange(popRng, -0.1, 0.1));
    const s = seededRange(popRng, 0.72, 1.26);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    bladeMesh.setMatrixAt(i, dummy.matrix);
  }
  bladeMesh.count = bladeCount;
  bladeMesh.instanceMatrix.needsUpdate = true;
  bladeMesh.computeBoundingBox();
  bladeMesh.computeBoundingSphere();

  for (let i = 0; i < stalkCount; i++) {
    const ang = (i / stalkCount) * Math.PI * 2 + seededRange(popRng, -0.35, 0.35);
    const r = seededRange(popRng, 0.02, 0.15);
    dummy.position.set(Math.cos(ang) * r, -0.02, Math.sin(ang) * r);
    dummy.rotation.set(
      seededRange(popRng, -0.12, 0.12),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.12, 0.12),
    );
    const s = seededRange(popRng, 0.78, 1.22);
    dummy.scale.set(1, s, 1);
    dummy.updateMatrix();
    stalkMesh.setMatrixAt(i, dummy.matrix);
  }
  stalkMesh.count = stalkCount;
  stalkMesh.instanceMatrix.needsUpdate = true;
  stalkMesh.computeBoundingBox();
  stalkMesh.computeBoundingSphere();

  group.add(bladeMesh, stalkMesh);
  group.scale.setScalar(seededRange(rng, 0.9, 1.12));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [bladeMesh, stalkMesh],
    materials: [bladeMat, plumeMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('reeds-clump', nextSeason);
      bladeMesh.count = Math.max(4, Math.round(bladeCount * state.leafDensity));
      recolorInstancedMesh(bladeMesh, state.leafPalette, params.seed + 19);
      stalkMesh.visible = state.flowerDensity > 0.05;
      stalkMesh.count = Math.max(1, Math.round(stalkCount * state.flowerDensity));
      recolorInstancedMesh(stalkMesh, state.flowerPalette, params.seed + 37);
    },
  });

  return group;
}

// 12. WATER IRIS (花菖蒲 / Diên vĩ nước Hanashōbu)
export function buildWaterIris(
  rng: () => number,
  params: ObjectBuildParams,
  _textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `water-iris:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const swordBlade = createArchedBladeGeometry(0.032, 0.66, 0.09, 0.0);

    // 3-fall Hanashōbu iris bloom
    const parts: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 3; p++) {
      const ang = (p / 3) * Math.PI * 2;
      const fall = new THREE.SphereGeometry(0.026, 5, 4);
      fall.scale(0.85, 0.25, 1.65);
      fall.rotateX(0.45);
      fall.rotateY(ang);
      fall.translate(Math.cos(ang) * 0.032, 0, Math.sin(ang) * 0.032);
      parts.push(fall);

      const standard = new THREE.ConeGeometry(0.012, 0.042, 4, 1);
      standard.rotateY(ang + 1.0);
      standard.translate(Math.cos(ang + 1.0) * 0.012, 0.025, Math.sin(ang + 1.0) * 0.012);
      parts.push(standard);
    }
    const irisFlower = safeMergeGeometries(parts);
    for (const pt of parts) pt.dispose();
    irisFlower.computeVertexNormals();

    return [swordBlade, irisFlower];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.66,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.03,
    swayFreq: 1.55,
    heightBase: 0.02,
    heightScale: 1.4,
  });

  const flowerMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  applyPlantWindShader(flowerMat, windUniforms, {
    swayAmp: 0.034,
    swayFreq: 1.55,
    heightBase: 0.02,
    heightScale: 1.4,
  });

  const leafCount = 22;
  const flowerCount = 6;
  const leafMesh = new THREE.InstancedMesh(geometries[0], leafMat, leafCount);
  const flowerMesh = new THREE.InstancedMesh(geometries[1], flowerMat, flowerCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  flowerMesh.castShadow = false;
  flowerMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 1103);
  const dummy = new THREE.Object3D();

  for (let i = 0; i < leafCount; i++) {
    const ang = (i / leafCount) * Math.PI * 2 + seededRange(popRng, -0.25, 0.25);
    const r = seededRange(popRng, 0.02, 0.14);
    dummy.position.set(Math.cos(ang) * r, -0.01, Math.sin(ang) * r);
    dummy.rotation.set(seededRange(popRng, -0.08, 0.1), ang, seededRange(popRng, -0.08, 0.08));
    dummy.scale.setScalar(seededRange(popRng, 0.78, 1.24));
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < flowerCount; i++) {
    const ang = (i / flowerCount) * Math.PI * 2 + seededRange(popRng, -0.35, 0.35);
    const r = seededRange(popRng, 0.03, 0.13);
    dummy.position.set(
      Math.cos(ang) * r,
      seededRange(popRng, 0.46, 0.68),
      Math.sin(ang) * r,
    );
    dummy.rotation.set(seededRange(popRng, -0.1, 0.1), popRng() * Math.PI * 2, 0);
    dummy.scale.setScalar(seededRange(popRng, 0.88, 1.22));
    dummy.updateMatrix();
    flowerMesh.setMatrixAt(i, dummy.matrix);
  }
  flowerMesh.count = flowerCount;
  flowerMesh.instanceMatrix.needsUpdate = true;
  flowerMesh.computeBoundingBox();
  flowerMesh.computeBoundingSphere();

  group.add(leafMesh, flowerMesh);
  group.scale.setScalar(seededRange(rng, 0.92, 1.1));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, flowerMesh],
    materials: [leafMat, flowerMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('water-iris', nextSeason);
      leafMesh.count = Math.max(4, Math.round(leafCount * state.leafDensity));
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 17);
      if (state.flowerDensity <= 0.02) {
        flowerMesh.visible = false;
      } else {
        flowerMesh.visible = true;
        flowerMesh.count = Math.max(1, Math.round(flowerCount * state.flowerDensity));
        const pal =
          variant === 2 ? [0xf6f3fa, 0x9984d9] : state.flowerPalette;
        recolorInstancedMesh(flowerMesh, pal, params.seed + 59);
      }
    },
  });

  return group;
}

// ============================================================================
// OTHER: BONSAI ON A WOODEN STAND (盆栽と花台 / Cây Bonsai trên đôn gỗ)
// ============================================================================
export function buildBonsaiStand(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const isMapleBonsai = variant === 1;
  const cacheKey = `bonsai-stand:v${variant}`;

  const profile = {
    trunkHeight: 0.24,
    baseRadius: 0.026,
    leanX: variant === 2 ? -0.35 : 0.32,
    leanZ: -0.1,
    maxDepth: 2,
    crookedness: 1.45,
    spread: 0.82,
    upwardBias: 0.35,
    droopFactor: 0.0,
    niwakiPads: !isMapleBonsai,
    childCountBase: 3,
  };
  const vSeed = 9200 + variant * 137;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    // 0: Carved rosewood Kadan display stand (top slab + apron + 4 gracefully curved legs)
    const woodParts: THREE.BufferGeometry[] = [];
    const standTop = new THREE.BoxGeometry(0.46, 0.026, 0.32);
    standTop.translate(0, 0.145, 0);
    woodParts.push(standTop);

    const apron = new THREE.BoxGeometry(0.41, 0.032, 0.27);
    apron.translate(0, 0.118, 0);
    woodParts.push(apron);

    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.BoxGeometry(0.028, 0.13, 0.028);
        leg.translate(sx * 0.19, 0.065, sz * 0.12);
        woodParts.push(leg);
      }
    }
    const standGeom = safeMergeGeometries(woodParts);
    for (const wp of woodParts) wp.dispose();
    standGeom.computeVertexNormals();

    // 1: Shallow glazed stoneware rectangular bonsai tray pot
    const potParts: THREE.BufferGeometry[] = [];
    const base = new THREE.BoxGeometry(0.28, 0.052, 0.2);
    base.translate(0, 0.186, 0);
    potParts.push(base);
    const rim = new THREE.BoxGeometry(0.305, 0.014, 0.222);
    rim.translate(0, 0.214, 0);
    potParts.push(rim);
    const potGeom = safeMergeGeometries(potParts);
    for (const pp of potParts) pp.dispose();
    potGeom.computeVertexNormals();

    // 2: Moss mound soil inside tray
    const soil = new THREE.SphereGeometry(0.11, 10, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
    soil.scale(1.18, 0.24, 0.85);
    soil.translate(0, 0.212, 0);
    soil.computeVertexNormals();

    // 3: Miniature twisted bonsai trunk + branches
    const sk = generateLocalTreeSkeleton(profile, vSeed);
    const trunkGeom = buildBranchesMergedGeometry(sk.branches, vSeed * 0.19);
    trunkGeom.translate(-0.02, 0.22, 0);

    // 4: Miniature foliage pad/cluster
    const padGeom = isMapleBonsai
      ? createCrossedClusterGeometry(0.095, 0.08)
      : createNiwakiPadClusterGeometry(0.115, 0.055);

    return [standGeom, potGeom, soil, trunkGeom, padGeom];
  });

  const anchors = generateLocalTreeSkeleton(profile, vSeed).anchors;
  const group = new THREE.Group();

  const standMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3a2419),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.012,
    roughness: 0.42,
    metalness: 0.06,
    envMapIntensity: 0.35,
  });
  const potMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x3b4852 : 0x52463d),
    roughness: 0.48,
    metalness: 0.08,
    envMapIntensity: 0.32,
  });
  const mossMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x527636),
    map: textures.mossAlbedo,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  const barkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x66564a),
    map: textures.barkAlbedo,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });

  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const padMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.26,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(padMat, windUniforms, {
    swayAmp: 0.008,
    swayFreq: 1.5,
    heightBase: 0.22,
    heightScale: 1.5,
  });

  const standMesh = new THREE.Mesh(geometries[0], standMat);
  const potMesh = new THREE.Mesh(geometries[1], potMat);
  const soilMesh = new THREE.Mesh(geometries[2], mossMat);
  const trunkMesh = new THREE.Mesh(geometries[3], barkMat);
  for (const m of [standMesh, potMesh, soilMesh, trunkMesh]) {
    m.castShadow = true;
    m.receiveShadow = true;
  }
  group.add(standMesh, potMesh, soilMesh, trunkMesh);

  const padCount = 46;
  const padMesh = new THREE.InstancedMesh(geometries[4], padMat, padCount);
  padMesh.castShadow = false;
  padMesh.receiveShadow = true;

  const popRng = mulberry32(params.seed + 1207);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < padCount; i++) {
    const a = anchors[i % anchors.length];
    dummy.position.set(
      a.x - 0.02 + seededRange(popRng, -0.065, 0.065),
      a.y + 0.22 + seededRange(popRng, -0.025, 0.03),
      a.z + seededRange(popRng, -0.065, 0.065),
    );
    dummy.rotation.set(
      seededRange(popRng, -0.2, 0.2),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.2, 0.2),
    );
    const s = seededRange(popRng, 0.75, 1.25);
    dummy.scale.set(
      isMapleBonsai ? s : s * 1.22,
      isMapleBonsai ? s : s * 0.62,
      isMapleBonsai ? s : s * 1.22,
    );
    dummy.updateMatrix();
    padMesh.setMatrixAt(i, dummy.matrix);
  }
  padMesh.count = padCount;
  padMesh.instanceMatrix.needsUpdate = true;
  padMesh.computeBoundingBox();
  padMesh.computeBoundingSphere();

  group.add(padMesh);
  group.scale.setScalar(seededRange(rng, 0.95, 1.06));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [padMesh],
    materials: [standMat, potMat, mossMat, barkMat, padMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const speciesKey = isMapleBonsai ? 'momiji-maple' : 'bonsai-stand';
      const state = getPlantSeasonState(speciesKey, nextSeason);
      if (state.leafDensity <= 0.01) {
        padMesh.visible = false;
      } else {
        padMesh.visible = true;
        padMesh.count = Math.max(1, Math.round(padCount * state.leafDensity));
        recolorInstancedMesh(padMesh, state.leafPalette, params.seed + 31);
      }
    },
  });

  return group;
}
