import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeLanternLightFactor } from '../lightingMath';
import { fbm3D, mulberry32, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import { getPlantSeasonState } from '../seasonMath';
import type { ObjectBuildParams } from './catalogTypes';
import { applyPlantWindShader, attachBotanicalLifecycle, type PlantShaderUniforms } from './plantShaderUtils';

interface CachedGeomEntry {
  geometries: THREE.BufferGeometry[];
  refCount: number;
}

const geometryVariantCache = new Map<string, CachedGeomEntry>();

export function acquireVariantGeometries(
  cacheKey: string,
  factory: () => THREE.BufferGeometry[],
): { geometries: THREE.BufferGeometry[]; release: () => void } {
  let entry = geometryVariantCache.get(cacheKey);
  if (!entry) {
    entry = { geometries: factory(), refCount: 0 };
    geometryVariantCache.set(cacheKey, entry);
  }
  entry.refCount += 1;

  let released = false;
  return {
    geometries: entry.geometries,
    release: () => {
      if (released) return;
      released = true;
      const cur = geometryVariantCache.get(cacheKey);
      if (!cur) return;
      cur.refCount -= 1;
      if (cur.refCount <= 0) {
        for (const g of cur.geometries) g.dispose();
        geometryVariantCache.delete(cacheKey);
      }
    },
  };
}

export function clearAllVariantGeometryCache(): void {
  for (const entry of geometryVariantCache.values()) {
    for (const g of entry.geometries) g.dispose();
  }
  geometryVariantCache.clear();
}

/**
 * Injects world-normal moss growth, damp base weathering, and organic surface breakup
 * driven dynamically by `uAging` (0..1).
 */
export function applyNaturalAgingShader(
  mat: THREE.MeshStandardMaterial,
  textures: ProceduralTexturePack,
  agingUniform: { value: number },
  options?: {
    mossBias?: number;
    dampHeight?: number;
    mossColorHex?: number;
    waterlineWetBand?: boolean;
  },
): void {
  const mossBias = options?.mossBias ?? 1.0;
  const dampHeight = options?.dampHeight ?? 0.35;
  const mossTint = new THREE.Color(options?.mossColorHex ?? 0x4f6d2c);
  const hasWaterlineWet = options?.waterlineWetBand ? 1.0 : 0.0;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAging = agingUniform;
    shader.uniforms.uMossTex = { value: textures.mossAlbedo };
    shader.uniforms.uMossTint = { value: mossTint };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLibLocalPos;
        varying vec3 vLibWorldPos;
        varying vec3 vLibWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vLibLocalPos = position;
        vec4 libWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          libWp = instanceMatrix * libWp;
        #endif
        libWp = modelMatrix * libWp;
        vLibWorldPos = libWp.xyz;
        vec3 libWn = objectNormal;
        #ifdef USE_INSTANCING
          libWn = mat3(instanceMatrix) * libWn;
        #endif
        vLibWorldNormal = normalize(mat3(modelMatrix) * libWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uAging;
        uniform sampler2D uMossTex;
        uniform vec3 uMossTint;
        varying vec3 vLibLocalPos;
        varying vec3 vLibWorldPos;
        varying vec3 vLibWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float agingK = clamp(uAging, 0.0, 1.0);
        float nMacro = sin(vLibWorldPos.x * 7.5 + vLibWorldPos.z * 6.3) * 0.5 + 0.5;
        float nMicro = sin(vLibWorldPos.x * 23.0 - vLibWorldPos.y * 17.0 + vLibWorldPos.z * 19.0) * 0.5 + 0.5;
        float noisePatch = nMacro * 0.62 + nMicro * 0.38;

        // Upward-facing moss + damp base creeping upward as aging increases
        float upDot = clamp(vLibWorldNormal.y, 0.0, 1.0);
        float topMoss = smoothstep(0.30, 0.78, upDot) * smoothstep(0.62 - agingK * 0.45, 0.92 - agingK * 0.32, noisePatch);
        float baseDamp = (1.0 - smoothstep(0.0, ${dampHeight.toFixed(2)}, max(0.0, vLibLocalPos.y))) * (0.25 + agingK * 0.65);

        vec3 mossSample = texture2D(uMossTex, vLibWorldPos.xz * 1.45).rgb * (0.75 + uMossTint * 0.65);
        float mossMix = clamp((topMoss * ${mossBias.toFixed(2)} + baseDamp * 0.45) * (0.15 + agingK * 0.95), 0.0, 0.90);
        diffuseColor.rgb *= 1.0 - baseDamp * 0.24;
        diffuseColor.rgb = mix(diffuseColor.rgb, mossSample, mossMix);

        // Darker glossy wet band near pond waterline (world Y <= ~0.16)
        float waterlineWet = ${hasWaterlineWet.toFixed(1)} * (1.0 - smoothstep(-0.04, 0.16, vLibWorldPos.y));
        diffuseColor.rgb *= mix(1.0, 0.44, waterlineWet);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rVar = sin(vLibWorldPos.x * 16.0 + vLibWorldPos.z * 14.0) * 0.07;
        float wWetR = ${hasWaterlineWet.toFixed(1)} * (1.0 - smoothstep(-0.04, 0.16, vLibWorldPos.y));
        roughnessFactor = mix(
          clamp(roughnessFactor + rVar + clamp(uAging, 0.0, 1.0) * 0.06, 0.25, 0.98),
          0.26,
          wWetR * 0.85
        );`,
      );
  };
}

export function displaceStoneGeometry(
  raw: THREE.BufferGeometry,
  seed: number,
  amp: number,
  freq = 5.5,
  yScale = 0.6,
): THREE.BufferGeometry {
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm3D(x * freq + seed, y * freq - seed * 0.4, z * freq + seed * 0.7, 3);
    pos.setXYZ(i, x + n * amp, y + n * amp * yScale, z + n * amp);
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function createHaloSpriteTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255, 224, 165, 0.9)');
  grad.addColorStop(0.32, 'rgba(255, 168, 72, 0.35)');
  grad.addColorStop(1, 'rgba(255, 120, 30, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function safeMergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i]) normalized[i].dispose();
  }
  return merged;
}

let sharedHaloTex: THREE.CanvasTexture | null = null;
export function getHaloTexture(): THREE.CanvasTexture {
  if (!sharedHaloTex) sharedHaloTex = createHaloSpriteTexture();
  return sharedHaloTex;
}

export function attachGroupLifecycle(
  group: THREE.Group,
  agingUniform: { value: number },
  disposables: Array<{ dispose: () => void }>,
  releaseGeoms: () => void,
  cacheKey: string,
): void {
  group.userData.cacheKey = cacheKey;
  group.userData.setAging = (aging: number) => {
    agingUniform.value = Math.max(0, Math.min(1, aging));
  };
  group.userData.disposeAsset = () => {
    for (const d of disposables) d.dispose();
    releaseGeoms();
  };
}

// ============================================================================
// 1. KASUGA STONE LANTERN (春日灯籠)
// ============================================================================
export function buildKasugaLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `kasuga-toro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 110 + variant * 37.3;
    const shaftScale = variant === 1 ? 1.08 : variant === 2 ? 0.94 : 1.0;

    // 0: Hexagonal lower base plinth (kiso)
    const kisoRaw = new THREE.CylinderGeometry(0.28, 0.34, 0.19, 6, 2);
    const kiso = displaceStoneGeometry(kisoRaw, vSeed + 1.1, 0.014, 6.2);

    // 1: Tapered cylindrical pillar (sao) with carved center band (fushi)
    const saoRaw = new THREE.CylinderGeometry(0.105, 0.132, 0.68 * shaftScale, 12, 6);
    const sPos = saoRaw.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const y = sPos.getY(i);
      const z = sPos.getZ(i);
      const ringBump = Math.exp(-Math.pow((y - 0.03) / 0.045, 2)) * 0.022;
      const r = Math.hypot(x, z);
      const scaleR = r > 1e-4 ? (r + ringBump) / r : 1;
      sPos.setXYZ(i, x * scaleR, y, z * scaleR);
    }
    const sao = displaceStoneGeometry(saoRaw, vSeed + 2.4, 0.009, 7.5);

    // 2: Carved hexagonal middle platform (chudai)
    const chudaiRaw = new THREE.CylinderGeometry(0.24, 0.15, 0.14, 6, 2);
    const chudai = displaceStoneGeometry(chudaiRaw, vSeed + 3.7, 0.011, 7.0);

    // 3: Firebox corner pillars (hibukuro frame - 6 slender carved stone posts)
    const cornerPosts: THREE.BufferGeometry[] = [];
    for (let p = 0; p < 6; p++) {
      const ang = (p / 6) * Math.PI * 2;
      const post = new THREE.CylinderGeometry(0.026, 0.028, 0.27, 6, 2);
      post.translate(Math.cos(ang) * 0.135, 0, Math.sin(ang) * 0.135);
      cornerPosts.push(post);
    }
    const ringBot = new THREE.CylinderGeometry(0.165, 0.165, 0.04, 6, 1);
    ringBot.translate(0, -0.125, 0);
    const ringTop = new THREE.CylinderGeometry(0.17, 0.165, 0.04, 6, 1);
    ringTop.translate(0, 0.125, 0);
    cornerPosts.push(ringBot, ringTop);
    const hibukuroMerged = mergeGeometries(cornerPosts, false);
    for (const cp of cornerPosts) cp.dispose();
    const hibukuro = displaceStoneGeometry(hibukuroMerged, vSeed + 4.9, 0.005, 9.0);

    // 4: Curved hexagonal roof (kasa) with upturned eaves
    const kasaRaw = new THREE.ConeGeometry(0.35, 0.25, 6, 4);
    const kPos = kasaRaw.attributes.position;
    for (let i = 0; i < kPos.count; i++) {
      const x = kPos.getX(i);
      const y = kPos.getY(i);
      const z = kPos.getZ(i);
      const rNorm = Math.min(1, Math.hypot(x, z) / 0.35);
      const curve = -Math.sin(rNorm * Math.PI) * 0.04 + Math.pow(rNorm, 2.7) * 0.055;
      kPos.setY(i, y + curve);
    }
    const kasa = displaceStoneGeometry(kasaRaw, vSeed + 6.2, 0.009, 6.8, 0.45);

    // 5: Sacred lotus-bud finial (hoju + ukebana)
    const hojuProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.085, 0.02),
      new THREE.Vector2(0.055, 0.05),
      new THREE.Vector2(0.068, 0.10),
      new THREE.Vector2(0.042, 0.16),
      new THREE.Vector2(0.0, 0.205),
    ];
    const hoju = new THREE.LatheGeometry(hojuProfile, 10);
    hoju.computeVertexNormals();

    // 6: Inner flame core
    const flame = new THREE.SphereGeometry(0.068, 10, 8);

    return [kiso, sao, chudai, hibukuro, kasa, hoju, flame];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const toneShift = seededRange(rng, -0.05, 0.05);
  const stoneColor = new THREE.Color(
    variant === 1 ? 0x8f8b80 : variant === 2 ? 0xa19b8e : 0x979388,
  ).offsetHSL(0, 0, toneShift);

  const stoneMat = new THREE.MeshStandardMaterial({
    color: stoneColor,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.024,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 1.05, dampHeight: 0.4 });

  const flameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffdfa8),
    emissive: new THREE.Color(0xff9936),
    emissiveIntensity: 3.1,
    roughness: 0.35,
    metalness: 0.0,
  });

  const haloMat = new THREE.SpriteMaterial({
    map: getHaloTexture(),
    color: new THREE.Color(0xffaa4f),
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });

  const shaftScale = variant === 1 ? 1.08 : variant === 2 ? 0.94 : 1.0;
  const shaftH = 0.68 * shaftScale;
  const yKiso = 0.095;
  const ySao = 0.19 + shaftH * 0.5 - 0.015;
  const yChudai = 0.19 + shaftH + 0.055;
  const yFire = yChudai + 0.195;
  const yKasa = yFire + 0.22;
  const yHoju = yKasa + 0.08;

  const [kisoG, saoG, chudaiG, hibuG, kasaG, hojuG, flameG] = geometries;
  const parts: Array<[THREE.BufferGeometry, number, number]> = [
    [kisoG, yKiso, 0],
    [saoG, ySao, seededRange(rng, -0.04, 0.04)],
    [chudaiG, yChudai, seededRange(rng, -0.05, 0.05)],
    [hibuG, yFire, 0],
    [kasaG, yKasa, seededRange(rng, -0.03, 0.03)],
    [hojuG, yHoju, 0],
  ];

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.93, 1.07),
    seededRange(rng, 0.94, 1.07),
    seededRange(rng, 0.93, 1.07),
  );
  group.add(body);

  for (const [g, py, ry] of parts) {
    const m = new THREE.Mesh(g, stoneMat);
    m.position.y = py;
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  const flameMesh = new THREE.Mesh(flameG, flameMat);
  flameMesh.position.y = yFire - 0.01;
  body.add(flameMesh);

  const halo = new THREE.Sprite(haloMat);
  halo.position.y = yFire - 0.01;
  halo.scale.set(0.62, 0.62, 0.62);
  body.add(halo);

  // Per-instance natural scale & flicker phase
  const phase = seededRange(rng, 0, Math.PI * 2);
  group.userData.updateAnimation = (
    elapsed: number,
    timeOfDay: number,
    lightFactor?: number,
  ) => {
    const lf = lightFactor ?? computeLanternLightFactor(timeOfDay, 'auto');
    if (lf <= 0.01) {
      flameMat.emissiveIntensity = 0;
      halo.visible = false;
      return;
    }
    halo.visible = true;
    const flicker =
      1.0 +
      Math.sin(elapsed * 5.2 + phase) * 0.06 +
      Math.sin(elapsed * 12.1 + phase * 1.7) * 0.035;
    flameMat.emissiveIntensity = 3.1 * lf * flicker;
    haloMat.opacity = Math.min(0.85, 0.44 * lf * flicker);
  };

  attachGroupLifecycle(group, agingUniform, [stoneMat, flameMat, haloMat], release, cacheKey);
  return group;
}

// ============================================================================
// 2. TOBI-ISHI STEPPING STONE (飛び石)
// ============================================================================
export function buildTobiIshiStone(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const cacheKey = `tobi-ishi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 210 + variant * 43.1;
    const raw = new THREE.CylinderGeometry(0.25, 0.28, 0.12, 16, 2);
    const pos = raw.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const angle = Math.atan2(z, x);
      // Asymmetric natural river/split stone contour
      const lobe =
        1 +
        0.18 * Math.sin(angle * 2 + variant * 1.4) +
        0.1 * Math.cos(angle * 3 - variant * 0.9);
      const n = fbm3D(x * 4.5 + vSeed, y * 4.5, z * 4.5 - vSeed, 3);
      const topFlatten = y > 0.02 ? 0.055 + n * 0.012 : y + n * 0.015;
      const aspectX = variant % 2 === 0 ? 1.15 : 0.94;
      const aspectZ = variant % 2 === 0 ? 0.86 : 1.12;
      pos.setXYZ(i, x * lobe * aspectX + n * 0.025, topFlatten, z * lobe * aspectZ + n * 0.025);
    }
    const welded = mergeVertices(raw, 1e-4);
    raw.dispose();
    welded.computeVertexNormals();
    return [welded];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const stoneTint = new THREE.Color(
    variant === 1 ? 0x77766e : variant === 2 ? 0x878379 : 0x7f7e75,
  ).offsetHSL(0, 0, seededRange(rng, -0.05, 0.05));

  const mat = new THREE.MeshStandardMaterial({
    color: stoneTint,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, { mossBias: 0.72, dampHeight: 0.1 });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.position.y = 0.055;
  mesh.scale.set(seededRange(rng, 0.92, 1.08), seededRange(rng, 0.9, 1.1), seededRange(rng, 0.92, 1.08));
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 3. MOSSY BOULDER (景石 / Đá tảng phủ rêu)
// ============================================================================
export function buildMossyBoulder(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(5, Math.floor(params.variant || 0)));
  const cacheKey = `mossy-boulder:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 310 + variant * 51.7;
    const raw = new THREE.IcosahedronGeometry(0.42, 3);
    const pos = raw.attributes.position;
    const sx = [1.24, 0.96, 1.15, 1.05, 1.32, 0.88][variant];
    const sy = [0.74, 0.92, 0.65, 0.82, 0.58, 1.04][variant];
    const sz = [0.92, 1.18, 0.98, 0.88, 1.06, 0.94][variant];

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i) * sx;
      let y = pos.getY(i) * sy;
      let z = pos.getZ(i) * sz;
      const n1 = fbm3D(x * 2.4 + vSeed, y * 2.4 - vSeed * 0.3, z * 2.4 + vSeed * 0.5, 4);
      const ridge = Math.abs(fbm3D(x * 4.2 - vSeed, y * 4.2, z * 4.2 + vSeed, 2));
      const disp = 1 + n1 * 0.34 - ridge * 0.12;
      x *= disp;
      y *= disp;
      z *= disp;
      // Flatten underside slightly so boulder rests naturally in ground
      if (y < -0.14) y = -0.14 + (y + 0.14) * 0.25;
      pos.setXYZ(i, x, y, z);
    }
    const welded = mergeVertices(raw, 1e-4);
    raw.dispose();
    welded.computeBoundingBox();
    const minY = welded.boundingBox ? welded.boundingBox.min.y : -0.25;
    welded.translate(0, -minY, 0);
    welded.computeVertexNormals();
    return [welded];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const palette = [0x64625a, 0x5c5b53, 0x6b675d, 0x545958, 0x716a5e, 0x4e524e];
  const col = new THREE.Color(palette[variant]).offsetHSL(
    0,
    0,
    seededRange(rng, -0.05, 0.05),
  );

  const mat = new THREE.MeshStandardMaterial({
    color: col,
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.036,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 1.25,
    dampHeight: 0.25,
    waterlineWetBand: true,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.92, 1.09),
    seededRange(rng, 0.9, 1.1),
    seededRange(rng, 0.92, 1.09),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 4. WOODEN BENCH (縁台 / Ghế gỗ ngoài vườn)
// ============================================================================
export function buildWoodenBench(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `wooden-bench:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const parts: THREE.BufferGeometry[] = [];
    const len = 1.46;
    const depth = 0.44;
    const seatY = 0.41;

    // 4 slightly cambered individual top slats with micro-gaps
    const slatCount = 4;
    const slatD = 0.095;
    const gap = 0.015;
    const totalW = slatCount * slatD + (slatCount - 1) * gap;
    for (let s = 0; s < slatCount; s++) {
      const g = new THREE.BoxGeometry(len, 0.036, slatD, 8, 1, 2);
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i);
        const py = pos.getY(i);
        const pz = pos.getZ(i);
        const warp = fbm3D(px * 2.5 + s * 3.1, py * 3.0, pz * 4.0 + variant * 5, 2) * 0.004;
        const crown = Math.cos((px / len) * Math.PI) * 0.004;
        pos.setY(i, py + warp + crown);
      }
      g.computeVertexNormals();
      const sz = -totalW * 0.5 + slatD * 0.5 + s * (slatD + gap);
      g.translate(0, seatY - 0.018, sz);
      parts.push(g);
    }

    // 2 under-seat crossbearers & 4 subtly splayed mortised legs
    for (const sideX of [-0.52, 0.52]) {
      const apron = new THREE.BoxGeometry(0.065, 0.055, depth - 0.04);
      apron.translate(sideX, seatY - 0.055, 0);
      parts.push(apron);

      const stretcher = new THREE.BoxGeometry(0.04, 0.04, depth - 0.08);
      stretcher.translate(sideX, 0.14, 0);
      parts.push(stretcher);

      for (const sideZ of [-0.16, 0.16]) {
        const leg = new THREE.BoxGeometry(0.058, seatY - 0.03, 0.058, 1, 3, 1);
        leg.rotateZ(sideX > 0 ? -0.05 : 0.05);
        leg.rotateX(sideZ > 0 ? 0.04 : -0.04);
        leg.translate(sideX, (seatY - 0.03) * 0.5, sideZ);
        parts.push(leg);
      }
    }

    // Central longitudinal tie bar under bench
    const centerBar = new THREE.BoxGeometry(1.06, 0.038, 0.045);
    centerBar.translate(0, 0.14, 0);
    parts.push(centerBar);

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    merged.computeBoundingBox();
    if (merged.boundingBox) {
      merged.translate(0, -merged.boundingBox.min.y, 0);
    }
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const woodPalette = [0x6e543e, 0x7e766b, 0x43352b];
  const baseCol = new THREE.Color(woodPalette[variant]).offsetHSL(
    0,
    0,
    seededRange(rng, -0.04, 0.04),
  );

  const mat = new THREE.MeshStandardMaterial({
    color: baseCol,
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 0.55,
    dampHeight: 0.16,
    mossColorHex: 0x576d35,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 5. GARDEN FERN (羊歯 / Bụi dương xỉ - Scatter & Single)
// ============================================================================
export function createFernClumpGeometryForLibrary(variant = 0): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  const count = variant === 1 ? 7 : 5;
  for (let f = 0; f < count; f++) {
    const plane = new THREE.PlaneGeometry(0.32, 0.56, 2, 5);
    const pos = plane.attributes.position;
    const tilt = 0.54 + (f % 2) * 0.18;
    const lenMul = variant === 2 ? 1.12 : 1.0;

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i) + 0.28;
      const t = Math.max(0, Math.min(1, y / 0.56));
      const zArc = Math.pow(t, 1.45) * 0.36 * lenMul;
      const yArc = Math.sin(t * Math.PI * 0.62) * 0.28 * tilt * lenMul;
      const vCup = Math.abs(x) * 0.14;
      pos.setXYZ(i, x, yArc + vCup, zArc);
    }

    plane.rotateY((f / count) * Math.PI * 2 + variant * 0.45);
    plane.computeVertexNormals();
    fronds.push(plane);
  }
  const merged = mergeGeometries(fronds, false);
  for (const fr of fronds) fr.dispose();
  return merged;
}

export function createFernScatterMaterial(textures: ProceduralTexturePack): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x9cb96e),
    map: textures.fernFrondMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
}

export function buildGardenFern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `garden-fern:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => [
    createFernClumpGeometryForLibrary(variant),
  ]);

  const group = new THREE.Group();
  const windUniforms: PlantShaderUniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
  };
  const greenTint = new THREE.Color(
    variant === 1 ? 0x8fb05b : variant === 2 ? 0x7e9d4f : 0x9ab868,
  ).offsetHSL(seededRange(rng, -0.03, 0.02), seededRange(rng, -0.05, 0.05), seededRange(rng, -0.06, 0.06));

  const mat = new THREE.MeshStandardMaterial({
    color: greenTint,
    map: textures.fernFrondMap,
    alphaTest: 0.34,
    side: THREE.DoubleSide,
    roughness: 0.72,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyPlantWindShader(mat, windUniforms, {
    swayAmp: 0.022,
    swayFreq: 1.5,
    heightBase: 0.01,
    heightScale: 1.4,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.9, 1.12),
    seededRange(rng, 0.85, 1.15),
    seededRange(rng, 0.9, 1.12),
  );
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
      const state = getPlantSeasonState('garden-fern', nextSeason);
      mat.color.setHex(state.leafPalette[0]);
    },
  });
  return group;
}

// ============================================================================
// 6. TSUKUBAI WATER BASIN (蹲踞 / Bồn đá rửa tay Tsukubai)
// ============================================================================
export function buildTsukubaiBasin(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `tsukubai-basin:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 510 + variant * 29.4;

    // 0: Carved hollowed stone basin (chozubachi) using Lathe + fBm displacement
    const basinProfile = [
      new THREE.Vector2(0.0, 0.0),
      new THREE.Vector2(0.18, 0.0),
      new THREE.Vector2(0.27, 0.14),
      new THREE.Vector2(0.28, 0.28),
      new THREE.Vector2(0.24, 0.37),
      new THREE.Vector2(0.165, 0.38),
      new THREE.Vector2(0.145, 0.26),
      new THREE.Vector2(0.0, 0.24),
    ];
    const rawBasin = new THREE.LatheGeometry(basinProfile, 18);
    const bPos = rawBasin.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const y = bPos.getY(i);
      const z = bPos.getZ(i);
      const r = Math.hypot(x, z);
      // Keep inner water bowl rounded while roughing outer boulder facets
      const outerWeight = r > 0.17 ? 1.0 : 0.2;
      const n = fbm3D(x * 4.5 + vSeed, y * 4.5, z * 4.5 - vSeed, 3) * 0.036 * outerWeight;
      bPos.setXYZ(i, x + n, y + n * 0.4, z + n);
    }
    const basin = mergeVertices(rawBasin, 1e-4);
    rawBasin.dispose();
    basin.computeVertexNormals();

    // 1: Dark glossy water disc inside bowl
    const waterDisc = new THREE.CircleGeometry(0.152, 18);
    waterDisc.rotateX(-Math.PI / 2);

    // 2: Bamboo spout assembly (vertical post + angled horizontal kakei pipe + black twine knot)
    const bambooParts: THREE.BufferGeometry[] = [];
    const post = new THREE.CylinderGeometry(0.028, 0.032, 0.50, 10, 2);
    post.translate(0, 0.25, -0.29);
    bambooParts.push(post);

    const spout = new THREE.CylinderGeometry(0.019, 0.021, 0.34, 10, 1);
    spout.rotateX(Math.PI / 2 + 0.18);
    spout.translate(0, 0.43, -0.16);
    bambooParts.push(spout);

    // Bamboo ladle (hishaku) resting horizontally across stone rim
    const ladleCup = new THREE.CylinderGeometry(0.028, 0.026, 0.055, 10, 1);
    ladleCup.translate(-0.08, 0.405, 0.09);
    bambooParts.push(ladleCup);

    const ladleHandle = new THREE.CylinderGeometry(0.006, 0.007, 0.38, 6, 1);
    ladleHandle.rotateZ(Math.PI / 2);
    ladleHandle.rotateY(-0.35);
    ladleHandle.translate(0.08, 0.40, 0.02);
    bambooParts.push(ladleHandle);

    const bambooMerged = mergeGeometries(bambooParts, false);
    for (const bp of bambooParts) bp.dispose();
    bambooMerged.computeVertexNormals();

    // 3: Drainage river pebbles (umi) scattered at front base
    const pebParts: THREE.BufferGeometry[] = [];
    const pebOffsets: Array<[number, number, number]> = [
      [-0.22, 0.24, 0.06],
      [-0.08, 0.29, 0.055],
      [0.10, 0.28, 0.065],
      [0.24, 0.22, 0.05],
      [0.02, 0.33, 0.048],
    ];
    for (let i = 0; i < pebOffsets.length; i++) {
      const [px, pz, pr] = pebOffsets[i];
      const pRaw = new THREE.IcosahedronGeometry(pr, 1);
      pRaw.scale(1.2, 0.55, 0.95);
      pRaw.rotateY(i * 1.1 + variant);
      pRaw.translate(px, pr * 0.42, pz);
      pebParts.push(pRaw);
    }
    const pebbles = mergeGeometries(pebParts, false);
    for (const pp of pebParts) pp.dispose();
    pebbles.computeVertexNormals();

    return [basin, waterDisc, bambooMerged, pebbles];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x6f6c62 : 0x7a786e).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 1.15, dampHeight: 0.22 });

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x16383b),
    roughness: 0.06,
    metalness: 0.05,
    clearcoat: 0.9,
    clearcoatRoughness: 0.06,
    envMapIntensity: 0.85,
  });

  const bambooMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x877b47 : 0x6c7c40),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.012,
    roughness: 0.52,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const pebbleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3b4042),
    map: textures.stoneAlbedo,
    roughness: 0.42, // damp drainage stones gleam slightly
    metalness: 0.04,
    envMapIntensity: 0.3,
  });

  const [basinG, waterG, bambooG, pebblesG] = geometries;

  const basinMesh = new THREE.Mesh(basinG, stoneMat);
  basinMesh.castShadow = true;
  basinMesh.receiveShadow = true;

  const waterMesh = new THREE.Mesh(waterG, waterMat);
  waterMesh.position.y = 0.325;
  waterMesh.receiveShadow = true;

  const bambooMesh = new THREE.Mesh(bambooG, bambooMat);
  bambooMesh.castShadow = true;
  bambooMesh.receiveShadow = true;

  const pebblesMesh = new THREE.Mesh(pebblesG, pebbleMat);
  pebblesMesh.castShadow = true;
  pebblesMesh.receiveShadow = true;

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.92, 1.08),
    seededRange(rng, 0.93, 1.07),
    seededRange(rng, 0.92, 1.08),
  );
  body.add(basinMesh, waterMesh, bambooMesh, pebblesMesh);
  group.add(body);

  attachGroupLifecycle(
    group,
    agingUniform,
    [stoneMat, waterMat, bambooMat, pebbleMat],
    release,
    cacheKey,
  );
  return group;
}
