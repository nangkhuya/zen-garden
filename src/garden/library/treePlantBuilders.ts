import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32, seededRange } from '../noise';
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
  createBambooCulmGeometry,
  createCrossedClusterGeometry,
  createHangingGarlandGeometry,
  createNiwakiPadClusterGeometry,
  generateLocalTreeSkeleton,
  recolorInstancedMesh,
  type LocalTreeAnchor,
  type LocalTreeProfile,
  type PlantShaderUniforms,
} from './plantShaderUtils';

function createBarkMaterial(
  textures: ProceduralTexturePack,
  colorHex: number,
  agingUniform: { value: number },
  mossBias = 0.55,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(colorHex),
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.045,
    roughness: 0.89,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias,
    dampHeight: 0.42,
    mossColorHex: 0x4d6c2c,
  });
  return mat;
}

function createHeartLeafClusterGeometry(): THREE.BufferGeometry {
  // 4 radiating heart-shaped pointed Ficus religiosa leaf blades per instance
  const blades: THREE.BufferGeometry[] = [];
  const angles = [0, 1.55, 3.18, 4.72];
  for (let i = 0; i < angles.length; i++) {
    const g = new THREE.PlaneGeometry(0.18, 0.24, 2, 3);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const y = pos.getY(k) + 0.12; // 0 -> 0.24
      const t = Math.max(0, Math.min(1, y / 0.24));
      // Broad heart base tapering to characteristic drip-tip point
      const widthCurve = t < 0.28 ? Math.sin((t / 0.28) * Math.PI * 0.5) : Math.pow(Math.max(0, 1 - (t - 0.28) / 0.72), 1.35);
      const cup = Math.abs(x) * 0.16 - t * t * 0.025;
      pos.setXYZ(k, x * (0.35 + widthCurve * 0.85), cup, y);
    }
    g.rotateX(-0.22 + (i % 2) * 0.18);
    g.rotateY(angles[i]);
    g.computeVertexNormals();
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  return merged;
}

function createGinkgoFanClusterGeometry(): THREE.BufferGeometry {
  const fans: THREE.BufferGeometry[] = [];
  const angles = [0, 1.3, 2.6, 3.9, 5.15];
  for (let i = 0; i < angles.length; i++) {
    const g = new THREE.PlaneGeometry(0.22, 0.19, 2, 2);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const y = pos.getY(k) + 0.095; // 0 -> 0.19
      const t = Math.max(0, Math.min(1, y / 0.19));
      // Narrow petiole flare into wide notched ginkgo fan
      const flare = 0.22 + t * 0.95;
      const notch = t > 0.75 && Math.abs(x) < 0.03 ? -0.025 : 0;
      pos.setXYZ(k, x * flare, Math.sin(t * Math.PI) * 0.02, y + notch);
    }
    g.rotateX(-0.25 + (i % 2) * 0.2);
    g.rotateY(angles[i]);
    g.computeVertexNormals();
    fans.push(g);
  }
  const merged = mergeGeometries(fans, false);
  for (const f of fans) f.dispose();
  return merged;
}

function createBambooLeafSprayGeometry(): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const angles = [0, 1.15, 2.35, 3.65, 4.95];
  for (let i = 0; i < angles.length; i++) {
    const g = new THREE.PlaneGeometry(0.065, 0.34, 1, 3);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k);
      const y = pos.getY(k) + 0.17;
      const t = Math.max(0, Math.min(1, y / 0.34));
      const wScale = Math.sin(Math.pow(t, 0.75) * Math.PI);
      const droop = -Math.pow(t, 1.8) * 0.09;
      pos.setXYZ(k, x * wScale, droop + t * 0.04, y);
    }
    g.rotateX(-0.18 + (i % 2) * 0.12);
    g.rotateY(angles[i]);
    g.computeVertexNormals();
    blades.push(g);
  }
  const merged = mergeGeometries(blades, false);
  for (const b of blades) b.dispose();
  return merged;
}

function createWisteriaRacemeGeometry(): THREE.BufferGeometry {
  // Cascading tapered cluster of crossed diamond flower tiers
  const tiers: THREE.BufferGeometry[] = [];
  for (let tier = 0; tier < 4; tier++) {
    const t = tier / 3;
    const rad = 0.085 * (1 - t * 0.58);
    const h = 0.14;
    const cone = new THREE.ConeGeometry(rad, h, 5, 1);
    cone.rotateX(Math.PI);
    cone.translate(
      Math.sin(tier * 1.9) * 0.012,
      -0.06 - tier * 0.11,
      Math.cos(tier * 1.9) * 0.012,
    );
    tiers.push(cone);
  }
  const merged = safeMergeGeometries(tiers);
  for (const t of tiers) t.dispose();
  merged.computeVertexNormals();
  return merged;
}

function populateAnchorsInstancedMesh(
  mesh: THREE.InstancedMesh,
  anchors: LocalTreeAnchor[],
  count: number,
  seed: number,
  options: {
    spreadXZ: number;
    spreadY: number;
    scaleMin: number;
    scaleMax: number;
    droopOnly?: boolean;
    verticalCurtain?: boolean;
    flattenPad?: boolean;
  },
): void {
  const rng = mulberry32(seed);
  const dummy = new THREE.Object3D();
  const pool =
    options.droopOnly && anchors.some((a) => a.droop)
      ? anchors.filter((a) => a.droop)
      : anchors;
  const srcAnchors = pool.length > 0 ? pool : anchors;
  const weightSum = srcAnchors.reduce((acc, a) => acc + a.density, 0) || 1;

  for (let i = 0; i < count; i++) {
    let pick = rng() * weightSum;
    let a = srcAnchors[0];
    for (let k = 0; k < srcAnchors.length; k++) {
      pick -= srcAnchors[k].density;
      if (pick <= 0) {
        a = srcAnchors[k];
        break;
      }
    }

    const theta = rng() * Math.PI * 2;
    const r = Math.pow(rng(), 0.6) * options.spreadXZ * a.scale;
    const ox = Math.cos(theta) * r;
    const oz = Math.sin(theta) * r;
    const oy = options.verticalCurtain
      ? seededRange(rng, -0.18, 0.08)
      : seededRange(rng, -options.spreadY, options.spreadY) * a.scale;

    dummy.position.set(a.x + ox, Math.max(0.28, a.y + oy), a.z + oz);

    if (options.verticalCurtain) {
      dummy.rotation.set(
        seededRange(rng, -0.1, 0.1),
        rng() * Math.PI * 2,
        seededRange(rng, -0.1, 0.1),
      );
    } else if (options.flattenPad) {
      dummy.rotation.set(
        seededRange(rng, -0.16, 0.16),
        rng() * Math.PI * 2,
        seededRange(rng, -0.16, 0.16),
      );
    } else {
      dummy.rotation.set(
        seededRange(rng, -0.55, 0.55),
        rng() * Math.PI * 2,
        seededRange(rng, -0.55, 0.55),
      );
    }

    const s = seededRange(rng, options.scaleMin, options.scaleMax) * (0.85 + a.scale * 0.2);
    dummy.scale.set(
      options.flattenPad ? s * 1.28 : s,
      options.flattenPad ? s * 0.62 : s * seededRange(rng, 0.88, 1.15),
      options.flattenPad ? s * 1.28 : s,
    );
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  }

  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingBox();
  mesh.computeBoundingSphere();
}

function buildSeasonalFloweringTree(
  speciesId: string,
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
  config: {
    profile: LocalTreeProfile;
    barkColor: number;
    mossBias?: number;
    clusterCount: number;
    clusterSize: number;
    spreadXZ: number;
    spreadY: number;
    verticalCurtain?: boolean;
    curtainLen?: number;
    flutedButtress?: boolean;
    customLeafGeom?: () => THREE.BufferGeometry;
    flattenPad?: boolean;
    swayAmp?: number;
  },
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `${speciesId}:v${variant}`;

  const anchorHolder: { anchors: LocalTreeAnchor[] } = { anchors: [] };
  const variantSeed = 4100 + speciesId.length * 97 + variant * 313;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const sk = generateLocalTreeSkeleton(
      {
        ...config.profile,
        leanX: config.profile.leanX + (variant === 1 ? -0.18 : variant === 2 ? 0.14 : 0),
        leanZ: config.profile.leanZ + (variant === 2 ? -0.15 : 0.08),
      },
      variantSeed,
    );
    anchorHolder.anchors = sk.anchors;
    const barkGeom = buildBranchesMergedGeometry(
      sk.branches,
      variantSeed * 0.13,
      config.flutedButtress,
    );
    const cardGeom = config.customLeafGeom
      ? config.customLeafGeom()
      : config.verticalCurtain
        ? createHangingGarlandGeometry(config.clusterSize * 0.58, config.curtainLen ?? 1.05)
        : config.flattenPad
          ? createNiwakiPadClusterGeometry(config.clusterSize, config.clusterSize * 0.52)
          : createCrossedClusterGeometry(config.clusterSize, config.clusterSize);
    return [barkGeom, cardGeom];
  });

  // Always derive deterministic anchors matching variantSeed even on cache hit
  const anchors =
    anchorHolder.anchors.length > 0
      ? anchorHolder.anchors
      : generateLocalTreeSkeleton(
          {
            ...config.profile,
            leanX: config.profile.leanX + (variant === 1 ? -0.18 : variant === 2 ? 0.14 : 0),
            leanZ: config.profile.leanZ + (variant === 2 ? -0.15 : 0.08),
          },
          variantSeed,
        ).anchors;

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const barkMat = createBarkMaterial(
    textures,
    config.barkColor,
    agingUniform,
    config.mossBias ?? 0.55,
  );
  const barkMesh = new THREE.Mesh(geometries[0], barkMat);
  barkMesh.castShadow = true;
  barkMesh.receiveShadow = true;
  group.add(barkMesh);

  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const useTex = !config.customLeafGeom && !config.verticalCurtain;
  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    ...(useTex ? { map: textures.foliageClusterMap, alphaTest: 0.26 } : {}),
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyPlantWindShader(canopyMat, windUniforms, {
    swayAmp: config.swayAmp ?? (config.verticalCurtain ? 0.055 : 0.028),
    swayFreq: config.verticalCurtain ? 1.55 : 1.35,
    heightBase: 0.45,
    heightScale: 0.52,
  });

  const maxCount = config.clusterCount;
  const canopyMesh = new THREE.InstancedMesh(geometries[1], canopyMat, maxCount);
  canopyMesh.castShadow = false;
  canopyMesh.receiveShadow = true;

  populateAnchorsInstancedMesh(canopyMesh, anchors, maxCount, params.seed + 17, {
    spreadXZ: config.spreadXZ,
    spreadY: config.spreadY,
    scaleMin: 0.72,
    scaleMax: 1.32,
    droopOnly: config.verticalCurtain,
    verticalCurtain: config.verticalCurtain,
    flattenPad: config.flattenPad,
  });
  group.add(canopyMesh);

  // Per-instance natural scale variation ±8%
  group.scale.set(
    seededRange(rng, 0.94, 1.07),
    seededRange(rng, 0.94, 1.07),
    seededRange(rng, 0.94, 1.07),
  );

  const applySeason = (nextSeason: GardenSeason) => {
    const state = getPlantSeasonState(speciesId, nextSeason);
    const hasFlowers = state.flowerDensity > 0 && state.flowerPalette.length > 0;
    const density = hasFlowers ? state.flowerDensity : state.leafDensity;

    if (density <= 0.01) {
      canopyMesh.visible = false;
      return;
    }

    canopyMesh.visible = true;
    canopyMesh.count = Math.max(1, Math.min(maxCount, Math.round(maxCount * density)));

    if (useTex) {
      const targetMap = state.useBlossomTexture
        ? textures.sakuraBlossomMap
        : textures.foliageClusterMap;
      if (canopyMat.map !== targetMap) {
        canopyMat.map = targetMap;
        canopyMat.needsUpdate = true;
      }
    }

    const palette = hasFlowers ? state.flowerPalette : state.leafPalette;
    recolorInstancedMesh(canopyMesh, palette, params.seed + 91 + variant * 17);
  };

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [canopyMesh],
    materials: [barkMat, canopyMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: applySeason,
  });

  group.userData.setAging = (nextAging: number) => {
    agingUniform.value = nextAging;
  };

  return group;
}

// ============================================================================
// 1. SAKURA YAEZAKURA (八重桜 / Anh đào kép)
// ============================================================================
export function buildSakuraYaezakura(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('sakura-yaezakura', rng, params, textures, {
    profile: {
      trunkHeight: 1.42,
      baseRadius: 0.21,
      leanX: 0.24,
      leanZ: -0.1,
      maxDepth: 3,
      crookedness: 1.0,
      spread: 0.72,
      upwardBias: 0.65,
      droopFactor: 0.14,
    },
    barkColor: 0x7e6d64,
    clusterCount: 165,
    clusterSize: 0.52,
    spreadXZ: 0.52,
    spreadY: 0.34,
    swayAmp: 0.032,
  });
}

// ============================================================================
// 2. SAKURA SHIDAREZAKURA (枝垂れ桜 / Anh đào rủ)
// ============================================================================
export function buildSakuraShidarezakura(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('sakura-shidarezakura', rng, params, textures, {
    profile: {
      trunkHeight: 1.65,
      baseRadius: 0.2,
      leanX: 0.18,
      leanZ: 0.12,
      maxDepth: 3,
      crookedness: 0.92,
      spread: 0.68,
      upwardBias: 0.52,
      droopFactor: 0.95,
    },
    barkColor: 0x77665e,
    clusterCount: 155,
    clusterSize: 0.44,
    spreadXZ: 0.48,
    spreadY: 0.38,
    verticalCurtain: true,
    curtainLen: 1.08,
    swayAmp: 0.048,
  });
}

// ============================================================================
// 3. SAKURA SOMEI-YOSHINO (染井吉野 / Anh đào Somei-Yoshino)
// ============================================================================
export function buildSakuraSomeiYoshino(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('sakura-somei-yoshino', rng, params, textures, {
    profile: {
      trunkHeight: 1.52,
      baseRadius: 0.22,
      leanX: -0.22,
      leanZ: 0.14,
      maxDepth: 3,
      crookedness: 0.95,
      spread: 0.82,
      upwardBias: 0.58,
      droopFactor: 0.18,
    },
    barkColor: 0x827268,
    clusterCount: 155,
    clusterSize: 0.5,
    spreadXZ: 0.56,
    spreadY: 0.32,
    swayAmp: 0.03,
  });
}

// ============================================================================
// 4. UME PLUM TREE (梅 / Cây mai mơ Nhật)
// ============================================================================
export function buildUmePlum(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('ume-plum', rng, params, textures, {
    profile: {
      trunkHeight: 1.08,
      baseRadius: 0.15,
      leanX: 0.3,
      leanZ: -0.18,
      maxDepth: 3,
      crookedness: 1.38,
      spread: 0.68,
      upwardBias: 0.72,
      droopFactor: 0.08,
    },
    barkColor: 0x4f433d,
    mossBias: 0.72,
    clusterCount: 115,
    clusterSize: 0.38,
    spreadXZ: 0.38,
    spreadY: 0.26,
    swayAmp: 0.025,
  });
}

// ============================================================================
// 5. MOMIJI JAPANESE MAPLE (紅葉 / Cây phong Nhật)
// ============================================================================
export function buildMomijiMaple(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('momiji-maple', rng, params, textures, {
    profile: {
      trunkHeight: 1.28,
      baseRadius: 0.12,
      leanX: 0.16,
      leanZ: 0.12,
      maxDepth: 3,
      crookedness: 0.82,
      spread: 0.78,
      upwardBias: 0.44,
      droopFactor: 0.12,
      multiStemCount: 2,
      childCountBase: 3,
    },
    barkColor: 0x6f655c,
    mossBias: 0.52,
    clusterCount: 150,
    clusterSize: 0.44,
    spreadXZ: 0.48,
    spreadY: 0.26,
    swayAmp: 0.036,
  });
}

// ============================================================================
// 6. MATSU NIWAKI PINE (松 / Cây thông Niwaki tỉa mây)
// ============================================================================
export function buildMatsuPine(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('matsu-pine', rng, params, textures, {
    profile: {
      trunkHeight: 1.36,
      baseRadius: 0.18,
      leanX: 0.38,
      leanZ: -0.14,
      maxDepth: 2,
      crookedness: 1.25,
      spread: 0.88,
      upwardBias: 0.25,
      droopFactor: 0.0,
      niwakiPads: true,
      childCountBase: 4,
    },
    barkColor: 0x6e5344,
    mossBias: 0.45,
    clusterCount: 110,
    clusterSize: 0.52,
    spreadXZ: 0.44,
    spreadY: 0.11,
    flattenPad: true,
    swayAmp: 0.016,
  });
}

// ============================================================================
// 7. GINKGO TREE (銀杏 / Cây bạch quả)
// ============================================================================
export function buildGinkgoTree(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('ginkgo-tree', rng, params, textures, {
    profile: {
      trunkHeight: 1.85,
      baseRadius: 0.2,
      leanX: 0.08,
      leanZ: 0.06,
      maxDepth: 3,
      crookedness: 0.62,
      spread: 0.58,
      upwardBias: 0.92,
      droopFactor: 0.05,
    },
    barkColor: 0x7b7163,
    mossBias: 0.48,
    clusterCount: 145,
    clusterSize: 0.38,
    spreadXZ: 0.42,
    spreadY: 0.34,
    customLeafGeom: createGinkgoFanClusterGeometry,
    swayAmp: 0.034,
  });
}

// ============================================================================
// 8. WEEPING WILLOW (柳 / Cây liễu rủ)
// ============================================================================
export function buildWeepingWillow(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('weeping-willow', rng, params, textures, {
    profile: {
      trunkHeight: 1.56,
      baseRadius: 0.22,
      leanX: -0.18,
      leanZ: 0.14,
      maxDepth: 3,
      crookedness: 0.85,
      spread: 0.78,
      upwardBias: 0.54,
      droopFactor: 1.15,
    },
    barkColor: 0x5c5347,
    mossBias: 0.65,
    clusterCount: 165,
    clusterSize: 0.34,
    spreadXZ: 0.52,
    spreadY: 0.36,
    verticalCurtain: true,
    curtainLen: 1.28,
    swayAmp: 0.068,
  });
}

// ============================================================================
// 9. BAMBOO CLUMP (竹株 / Bụi trúc cảnh)
// ============================================================================
export function buildBambooClump(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `bamboo-clump:v${variant}`;
  const culmAnchors: LocalTreeAnchor[] = [];
  const culmSeedBase = 6200 + variant * 191;

  const culmCount = 9;
  const rngCulm = mulberry32(culmSeedBase);
  const culmSpecs: Array<{
    x: number;
    z: number;
    h: number;
    r: number;
    leanX: number;
    leanZ: number;
  }> = [];
  for (let i = 0; i < culmCount; i++) {
    const ang = (i / culmCount) * Math.PI * 2 + seededRange(rngCulm, -0.35, 0.35);
    const dist = i === 0 ? 0.04 : seededRange(rngCulm, 0.12, 0.38);
    const h = seededRange(rngCulm, 2.35, 3.45);
    const leanX = Math.cos(ang) * seededRange(rngCulm, 0.03, 0.11);
    const leanZ = Math.sin(ang) * seededRange(rngCulm, 0.03, 0.11);
    culmSpecs.push({
      x: Math.cos(ang) * dist,
      z: Math.sin(ang) * dist,
      h,
      r: seededRange(rngCulm, 0.022, 0.034),
      leanX,
      leanZ,
    });
    for (let k = 0; k < 4; k++) {
      const ft = 0.52 + k * 0.15;
      culmAnchors.push({
        x: Math.cos(ang) * dist + leanX * ft * 1.4,
        y: h * ft,
        z: Math.sin(ang) * dist + leanZ * ft * 1.4,
        scale: seededRange(rngCulm, 0.78, 1.18),
        density: 1.0,
        level: 2,
      });
    }
  }

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < culmSpecs.length; i++) {
      const c = culmSpecs[i];
      const g = createBambooCulmGeometry(c.h, c.r, culmSeedBase + i * 17, 10);
      g.rotateZ(-c.leanX);
      g.rotateX(c.leanZ);
      g.translate(c.x, -0.02, c.z);
      parts.push(g);
    }
    const mergedCulms = safeMergeGeometries(parts);
    for (const p of parts) p.dispose();
    mergedCulms.computeVertexNormals();

    const sprayGeom = createBambooLeafSprayGeometry();
    return [mergedCulms, sprayGeom];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  const culmMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x557e36),
    map: textures.woodAlbedo,
    roughness: 0.58,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  applyPlantWindShader(culmMat, windUniforms, {
    swayAmp: 0.032,
    swayFreq: 1.4,
    heightBase: 0.2,
    heightScale: 0.45,
  });

  const culmMesh = new THREE.Mesh(geometries[0], culmMat);
  culmMesh.castShadow = true;
  culmMesh.receiveShadow = true;
  group.add(culmMesh);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.048,
    swayFreq: 1.75,
    heightBase: 0.3,
    heightScale: 0.48,
  });

  const leafCount = 96;
  const leafMesh = new THREE.InstancedMesh(geometries[1], leafMat, leafCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;
  populateAnchorsInstancedMesh(leafMesh, culmAnchors, leafCount, params.seed + 31, {
    spreadXZ: 0.32,
    spreadY: 0.22,
    scaleMin: 0.8,
    scaleMax: 1.35,
  });
  group.add(leafMesh);

  group.scale.set(
    seededRange(rng, 0.94, 1.08),
    seededRange(rng, 0.92, 1.12),
    seededRange(rng, 0.94, 1.08),
  );

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh],
    materials: [culmMat, leafMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('bamboo-clump', nextSeason);
      culmMat.color.setHex(nextSeason === 'winter' ? 0x45682e : 0x557e36);
      recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 77);
    },
  });

  return group;
}

// ============================================================================
// 10. BAMBOO GROVE SCATTER PROTOTYPE (竹林 / Rừng trúc cọ rải)
// ============================================================================
export function buildBambooGroveScatter(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `bamboo-grove:v${variant}`;
  const seedBase = 7311 + variant * 89;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const parts: THREE.BufferGeometry[] = [];
    const subRng = mulberry32(seedBase);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + seededRange(subRng, -0.4, 0.4);
      const dist = seededRange(subRng, 0.06, 0.18);
      const h = seededRange(subRng, 2.1, 3.0);
      const culm = createBambooCulmGeometry(h, 0.025, seedBase + i * 13, 8);
      culm.rotateZ(-Math.cos(ang) * 0.06);
      culm.rotateX(Math.sin(ang) * 0.06);
      culm.translate(Math.cos(ang) * dist, -0.02, Math.sin(ang) * dist);
      parts.push(culm);

      // Crown foliage spray cards at top 35%
      for (let k = 0; k < 2; k++) {
        const spray = createBambooLeafSprayGeometry();
        spray.scale(1.2, 1.15, 1.2);
        spray.rotateY(k * 1.9 + ang);
        spray.translate(
          Math.cos(ang) * (dist + 0.08),
          h * (0.68 + k * 0.2),
          Math.sin(ang) * (dist + 0.08),
        );
        parts.push(spray);
      }
    }
    const merged = safeMergeGeometries(parts);
    for (const p of parts) p.dispose();
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x58863c),
    map: textures.woodAlbedo,
    side: THREE.DoubleSide,
    roughness: 0.64,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyPlantWindShader(mat, windUniforms, {
    swayAmp: 0.044,
    swayFreq: 1.5,
    heightBase: 0.2,
    heightScale: 0.45,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.setScalar(seededRange(rng, 0.92, 1.08));
  mesh.castShadow = true;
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
      const state = getPlantSeasonState('bamboo-grove', nextSeason);
      mat.color.setHex(state.leafPalette[0]);
    },
  });

  return group;
}

// ============================================================================
// 11. BODHI TREE (菩提樹 / Cây bồ đề - Sacred Ficus religiosa)
// ============================================================================
export function buildBodhiTree(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  return buildSeasonalFloweringTree('bodhi-tree', rng, params, textures, {
    profile: {
      trunkHeight: 1.68,
      baseRadius: 0.26,
      leanX: 0.14,
      leanZ: -0.08,
      maxDepth: 3,
      crookedness: 0.78,
      spread: 0.88,
      upwardBias: 0.55,
      droopFactor: 0.15,
      childCountBase: 4,
    },
    barkColor: 0x9b9286, // characteristic pale ash-grey Ficus religiosa bark
    mossBias: 0.62,
    clusterCount: 165,
    clusterSize: 0.45,
    spreadXZ: 0.58,
    spreadY: 0.34,
    flutedButtress: true,
    customLeafGeom: createHeartLeafClusterGeometry,
    swayAmp: 0.036,
  });
}

// ============================================================================
// 12. WISTERIA ON WOODEN TRELLIS (藤棚 / Giàn hoa tử đằng)
// ============================================================================
export function buildWisteriaTrellis(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const season: GardenSeason = params.season ?? 'spring';
  const cacheKey = `wisteria-trellis:v${variant}`;

  const w = 2.45;
  const d = 1.95;
  const h = 2.22;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    // 0: Timber pergola frame (4 posts + 2 main tie beams + 7 overhead lattice rafters)
    const woodParts: THREE.BufferGeometry[] = [];
    const postCoords: Array<[number, number]> = [
      [-w * 0.44, -d * 0.42],
      [w * 0.44, -d * 0.42],
      [-w * 0.44, d * 0.42],
      [w * 0.44, d * 0.42],
    ];
    for (const [px, pz] of postCoords) {
      const post = new THREE.BoxGeometry(0.11, h, 0.11);
      post.translate(px, h * 0.5 + 0.04, pz);
      woodParts.push(post);
    }
    // Two lengthwise outer girders
    for (const pz of [-d * 0.42, d * 0.42]) {
      const girder = new THREE.BoxGeometry(w + 0.24, 0.11, 0.09);
      girder.translate(0, h + 0.03, pz);
      woodParts.push(girder);
    }
    // Cross rafters overhanging slightly
    for (let r = 0; r < 7; r++) {
      const rx = -w * 0.46 + (r / 6) * (w * 0.92);
      const rafter = new THREE.BoxGeometry(0.06, 0.08, d + 0.34);
      rafter.translate(rx, h + 0.11, 0);
      woodParts.push(rafter);
    }
    // 4 short corner knee-braces
    for (const [px, pz] of postCoords) {
      const brace = new THREE.BoxGeometry(0.055, 0.42, 0.055);
      brace.rotateZ(px < 0 ? -0.78 : 0.78);
      brace.translate(px + (px < 0 ? 0.16 : -0.16), h - 0.12, pz);
      woodParts.push(brace);
    }
    const mergedWood = safeMergeGeometries(woodParts);
    for (const wp of woodParts) wp.dispose();
    mergedWood.computeVertexNormals();

    // 1: Stone footing plinths under posts
    const stoneParts: THREE.BufferGeometry[] = [];
    for (const [px, pz] of postCoords) {
      const st = new THREE.CylinderGeometry(0.1, 0.13, 0.1, 7);
      st.translate(px, 0.04, pz);
      stoneParts.push(st);
    }
    const mergedStone = safeMergeGeometries(stoneParts);
    for (const sp of stoneParts) sp.dispose();
    mergedStone.computeVertexNormals();

    // 2: Twisted climbing woody wisteria vine climbing rear-left post across trellis roof
    const vineCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.42, 0, -d * 0.4),
      new THREE.Vector3(-w * 0.38, 0.75, -d * 0.35),
      new THREE.Vector3(-w * 0.45, 1.55, -d * 0.46),
      new THREE.Vector3(-w * 0.32, h + 0.09, -d * 0.34),
      new THREE.Vector3(0.05, h + 0.14, -d * 0.05),
      new THREE.Vector3(w * 0.36, h + 0.12, d * 0.25),
    ]);
    const vineMain = new THREE.TubeGeometry(vineCurve, 22, 0.045, 7, false);
    const vineCurve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-w * 0.32, h + 0.09, -d * 0.34),
      new THREE.Vector3(-w * 0.15, h + 0.13, d * 0.22),
      new THREE.Vector3(w * 0.28, h + 0.11, -d * 0.18),
    ]);
    const vineBranch = new THREE.TubeGeometry(vineCurve2, 14, 0.028, 6, false);
    const mergedVine = safeMergeGeometries([vineMain, vineBranch]);
    vineMain.dispose();
    vineBranch.dispose();
    mergedVine.computeVertexNormals();

    // 3: Foliage cluster card + 4: Hanging wisteria flower raceme geometry
    const leafCard = createCrossedClusterGeometry(0.46, 0.36);
    const racemeGeom = createWisteriaRacemeGeometry();

    return [mergedWood, mergedStone, mergedVine, leafCard, racemeGeom];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6d503a),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(woodMat, textures, agingUniform, {
    mossBias: 0.45,
    dampHeight: 0.25,
    mossColorHex: 0x526b32,
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x7e796e),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.03,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.14,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, {
    mossBias: 0.75,
    dampHeight: 0.12,
  });

  const vineMat = createBarkMaterial(textures, 0x5e4d41, agingUniform, 0.45);

  const woodMesh = new THREE.Mesh(geometries[0], woodMat);
  woodMesh.castShadow = true;
  woodMesh.receiveShadow = true;
  const stoneMesh = new THREE.Mesh(geometries[1], stoneMat);
  stoneMesh.castShadow = true;
  stoneMesh.receiveShadow = true;
  const vineMesh = new THREE.Mesh(geometries[2], vineMat);
  vineMesh.castShadow = true;
  vineMesh.receiveShadow = true;
  group.add(woodMesh, stoneMesh, vineMesh);

  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };

  // Roof foliage canopy InstancedMesh
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.foliageClusterMap,
    alphaTest: 0.28,
    side: THREE.DoubleSide,
    roughness: 0.7,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });
  applyPlantWindShader(leafMat, windUniforms, {
    swayAmp: 0.022,
    swayFreq: 1.45,
    heightBase: h - 0.1,
    heightScale: 1.2,
  });

  const leafCount = 95;
  const leafMesh = new THREE.InstancedMesh(geometries[3], leafMat, leafCount);
  leafMesh.castShadow = false;
  leafMesh.receiveShadow = true;

  const racemeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });
  applyPlantWindShader(racemeMat, windUniforms, {
    swayAmp: 0.048,
    swayFreq: 1.65,
    heightBase: h + 0.15,
    heightScale: 1.0,
  });

  const racemeCount = 68;
  const racemeMesh = new THREE.InstancedMesh(geometries[4], racemeMat, racemeCount);
  racemeMesh.castShadow = false;
  racemeMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const popRng = mulberry32(params.seed + 503);

  for (let i = 0; i < leafCount; i++) {
    const px = seededRange(popRng, -w * 0.48, w * 0.48);
    const pz = seededRange(popRng, -d * 0.46, d * 0.46);
    dummy.position.set(px, h + seededRange(popRng, 0.06, 0.24), pz);
    dummy.rotation.set(
      seededRange(popRng, -0.35, 0.35),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.35, 0.35),
    );
    const s = seededRange(popRng, 0.75, 1.28);
    dummy.scale.set(s * 1.15, s * 0.75, s * 1.15);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(i, dummy.matrix);
  }
  leafMesh.count = leafCount;
  leafMesh.instanceMatrix.needsUpdate = true;
  leafMesh.computeBoundingBox();
  leafMesh.computeBoundingSphere();

  for (let i = 0; i < racemeCount; i++) {
    const px = seededRange(popRng, -w * 0.44, w * 0.44);
    const pz = seededRange(popRng, -d * 0.42, d * 0.42);
    dummy.position.set(px, h + 0.06, pz);
    dummy.rotation.set(
      seededRange(popRng, -0.08, 0.08),
      popRng() * Math.PI * 2,
      seededRange(popRng, -0.08, 0.08),
    );
    const s = seededRange(popRng, 0.72, 1.35);
    dummy.scale.set(s * 0.92, s * seededRange(popRng, 0.85, 1.45), s * 0.92);
    dummy.updateMatrix();
    racemeMesh.setMatrixAt(i, dummy.matrix);
  }
  racemeMesh.count = racemeCount;
  racemeMesh.instanceMatrix.needsUpdate = true;
  racemeMesh.computeBoundingBox();
  racemeMesh.computeBoundingSphere();

  group.add(leafMesh, racemeMesh);

  group.scale.setScalar(seededRange(rng, 0.95, 1.05));

  attachBotanicalLifecycle(group, {
    windUniforms: [windUniforms],
    instancedMeshes: [leafMesh, racemeMesh],
    materials: [woodMat, stoneMat, vineMat, leafMat, racemeMat],
    ownedGeometries: [],
    releaseCached: release,
    initialSeason: season,
    onSeasonChange: (nextSeason) => {
      const state = getPlantSeasonState('wisteria-trellis', nextSeason);
      if (state.leafDensity <= 0.01) {
        leafMesh.visible = false;
      } else {
        leafMesh.visible = true;
        leafMesh.count = Math.max(1, Math.round(leafCount * state.leafDensity));
        recolorInstancedMesh(leafMesh, state.leafPalette, params.seed + 19);
      }

      if (state.flowerDensity <= 0.01) {
        racemeMesh.visible = false;
      } else {
        racemeMesh.visible = true;
        racemeMesh.count = Math.max(1, Math.round(racemeCount * state.flowerDensity));
        recolorInstancedMesh(racemeMesh, state.flowerPalette, params.seed + 41);
      }
    },
  });

  group.userData.setAging = (nextAging: number) => {
    agingUniform.value = nextAging;
  };

  return group;
}
