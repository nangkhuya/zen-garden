import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeLanternLightFactor } from '../lightingMath';
import { fbm3D, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
  displaceStoneGeometry,
  getHaloTexture,
  safeMergeGeometries,
} from './proceduralBuilders';

function makeCurvedKasa(
  radius: number,
  height: number,
  sides: number,
  seed: number,
  amp = 0.008,
): THREE.BufferGeometry {
  const raw = new THREE.ConeGeometry(radius, height, sides, 4);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rNorm = Math.min(1, Math.hypot(x, z) / Math.max(0.05, radius));
    const curve =
      -Math.sin(rNorm * Math.PI) * height * 0.16 +
      Math.pow(Math.max(0, rNorm), 2.6) * height * 0.22;
    pos.setY(i, y + curve);
  }
  return displaceStoneGeometry(raw, seed, amp, 6.5, 0.45);
}

function makeHojuFinial(scale = 1.0): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.072 * scale, 0.015 * scale),
    new THREE.Vector2(0.046 * scale, 0.04 * scale),
    new THREE.Vector2(0.058 * scale, 0.085 * scale),
    new THREE.Vector2(0.036 * scale, 0.135 * scale),
    new THREE.Vector2(0.0, 0.175 * scale),
  ];
  const g = new THREE.LatheGeometry(profile, 10);
  g.computeVertexNormals();
  return g;
}

function makeGraniteMaterial(
  textures: ProceduralTexturePack,
  agingUniform: { value: number },
  baseHex: number,
  rng: () => number,
  options?: { mossBias?: number; dampHeight?: number; waterlineWetBand?: boolean },
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex).offsetHSL(0, 0, seededRange(rng, -0.045, 0.045)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.024,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: options?.mossBias ?? 1.0,
    dampHeight: options?.dampHeight ?? 0.34,
    waterlineWetBand: options?.waterlineWetBand ?? false,
  });
  return mat;
}

function attachFlameAndHalo(
  parent: THREE.Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  haloScale: number,
  rng: () => number,
  disposables: Array<{ dispose: () => void }>,
  baseEmissive = 3.0,
  baseHaloOpacity = 0.44,
): (elapsed: number, timeOfDay: number, lightFactor?: number) => void {
  const flameG = new THREE.SphereGeometry(radius, 10, 8);
  const flameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffe0ad),
    emissive: new THREE.Color(0xff9834),
    emissiveIntensity: baseEmissive,
    roughness: 0.35,
    metalness: 0.0,
  });
  const flameMesh = new THREE.Mesh(flameG, flameMat);
  flameMesh.position.set(x, y, z);
  parent.add(flameMesh);

  const haloMat = new THREE.SpriteMaterial({
    map: getHaloTexture(),
    color: new THREE.Color(0xffa94d),
    transparent: true,
    opacity: baseHaloOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(x, y, z);
  halo.scale.setScalar(haloScale);
  parent.add(halo);

  disposables.push(flameG, flameMat, haloMat);

  const phase = seededRange(rng, 0, Math.PI * 2);
  return (elapsed: number, timeOfDay: number, lightFactor?: number) => {
    const lf = lightFactor ?? computeLanternLightFactor(timeOfDay, 'auto');
    if (lf <= 0.01) {
      flameMat.emissiveIntensity = 0;
      halo.visible = false;
      return;
    }
    halo.visible = true;
    const flicker =
      1.0 +
      Math.sin(elapsed * 5.4 + phase) * 0.06 +
      Math.sin(elapsed * 12.7 + phase * 1.6) * 0.035;
    flameMat.emissiveIntensity = baseEmissive * lf * flicker;
    haloMat.opacity = Math.min(0.86, baseHaloOpacity * lf * flicker);
  };
}

// ============================================================================
// 1. ORIBE-DŌRŌ — Buried-base tea-garden lantern (織部灯籠, ~1.2 m)
// ============================================================================
export function buildOribeLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `oribe-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2100 + variant * 31.7;
    // Buried square stone post (no wide base plinth — classic Ikekomi / Oribe)
    const shaftRaw = new THREE.BoxGeometry(0.16, 0.72, 0.16, 3, 6, 3);
    const sPos = shaftRaw.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const x = sPos.getX(i);
      const y = sPos.getY(i);
      const z = sPos.getZ(i);
      // Characteristic Oribe upper swelling collar with carved monogram relief
      const bulge = Math.exp(-Math.pow((y - 0.19) / 0.065, 2)) * 0.036;
      sPos.setXYZ(i, x + Math.sign(x || 1) * bulge, y, z + Math.sign(z || 1) * bulge);
    }
    const sao = displaceStoneGeometry(shaftRaw, vSeed + 1, 0.008, 7.2);

    const chudai = displaceStoneGeometry(
      new THREE.BoxGeometry(0.32, 0.085, 0.32, 3, 2, 3),
      vSeed + 2,
      0.009,
      6.8,
    );

    const hibuParts: THREE.BufferGeometry[] = [];
    for (const sx of [-0.095, 0.095]) {
      for (const sz of [-0.095, 0.095]) {
        const p = new THREE.BoxGeometry(0.036, 0.21, 0.036, 1, 2, 1);
        p.translate(sx, 0, sz);
        hibuParts.push(p);
      }
    }
    const botPlate = new THREE.BoxGeometry(0.24, 0.032, 0.24);
    botPlate.translate(0, -0.095, 0);
    const topPlate = new THREE.BoxGeometry(0.24, 0.032, 0.24);
    topPlate.translate(0, 0.095, 0);
    hibuParts.push(botPlate, topPlate);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 3, 0.005, 8.5);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.33, 0.21, 4, vSeed + 4, 0.008);
    kasa.rotateY(Math.PI / 4);
    const hoju = makeHojuFinial(0.86);

    return [sao, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x8e8a7f, rng, { dampHeight: 0.42 });
  disposables.push(mat);

  const [saoG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.set(seededRange(rng, 0.94, 1.06), seededRange(rng, 0.95, 1.05), seededRange(rng, 0.94, 1.06));
  group.add(body);

  const positions: Array<[THREE.BufferGeometry, number]> = [
    [saoG, 0.34],
    [chudaiG, 0.72],
    [hibuG, 0.87],
    [kasaG, 1.055],
    [hojuG, 1.125],
  ];
  for (const [g, py] of positions) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 0.87, 0, 0.056, 0.54, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 2. YUKIMI-DŌRŌ — Wide-cap snow-viewing lantern (雪見灯籠, 0.6–0.9 m)
// ============================================================================
export function buildYukimiLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `yukimi-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2160 + variant * 28.4;
    const legCount = variant === 1 ? 3 : 4;
    const legParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < legCount; i++) {
      const ang = (i / legCount) * Math.PI * 2 + (legCount === 4 ? Math.PI / 4 : 0);
      const foot = new THREE.CylinderGeometry(0.055, 0.072, 0.045, 6, 1);
      foot.translate(Math.cos(ang) * 0.21, 0.022, Math.sin(ang) * 0.21);
      legParts.push(foot);

      const leg = new THREE.CylinderGeometry(0.044, 0.058, 0.28, 7, 3);
      leg.rotateZ(Math.cos(ang) * 0.26);
      leg.rotateX(-Math.sin(ang) * 0.26);
      leg.translate(Math.cos(ang) * 0.165, 0.145, Math.sin(ang) * 0.165);
      legParts.push(leg);
    }
    const legs = displaceStoneGeometry(safeMergeGeometries(legParts), vSeed + 1, 0.008, 7.0);
    for (const g of legParts) g.dispose();

    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.25, 0.18, 0.085, 6, 2),
      vSeed + 2,
      0.01,
      6.5,
    );

    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const post = new THREE.CylinderGeometry(0.022, 0.024, 0.17, 6, 1);
      post.translate(Math.cos(a) * 0.115, 0, Math.sin(a) * 0.115);
      hibuParts.push(post);
    }
    const rBot = new THREE.CylinderGeometry(0.145, 0.145, 0.032, 6);
    rBot.translate(0, -0.075, 0);
    const rTop = new THREE.CylinderGeometry(0.15, 0.145, 0.032, 6);
    rTop.translate(0, 0.075, 0);
    hibuParts.push(rBot, rTop);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 3, 0.005, 8.5);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.42, 0.20, 6, vSeed + 4, 0.01);
    const hoju = makeHojuFinial(0.84);
    return [legs, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x959084, rng, {
    mossBias: 1.15,
    dampHeight: 0.22,
    waterlineWetBand: true,
  });
  disposables.push(mat);

  const [legsG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.94, 1.07));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number]> = [
    [legsG, 0],
    [chudaiG, 0.285],
    [hibuG, 0.41],
    [kasaG, 0.585],
    [hojuG, 0.655],
  ];
  for (const [g, py] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 0.41, 0, 0.056, 0.56, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 3. KOTOJI-DŌRŌ — Iconic two-legged bridge lantern (琴柱灯籠)
// ============================================================================
export function buildKotojiLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `kotoji-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2220 + variant * 35.1;
    // Two asymmetrical curved legs forming a koto bridge arch (one longer for water-edge slope)
    const archParts: THREE.BufferGeometry[] = [];
    const asym = variant === 1 ? 0.08 : 0.04;
    for (const side of [-1, 1] as const) {
      const h = 0.56 + (side < 0 ? asym : 0);
      const leg = new THREE.CylinderGeometry(0.068, 0.085, h, 8, 4);
      leg.rotateZ(side * 0.36);
      leg.translate(side * 0.16, h * 0.46 - (side < 0 ? asym * 0.5 : 0), 0);
      archParts.push(leg);

      const foot = new THREE.CylinderGeometry(0.095, 0.12, 0.08, 7, 1);
      foot.translate(side * 0.25, 0.04 - (side < 0 ? asym : 0), 0);
      archParts.push(foot);
    }
    const saddle = new THREE.BoxGeometry(0.28, 0.12, 0.18, 3, 2, 2);
    saddle.translate(0, 0.52, 0);
    archParts.push(saddle);

    const baseArch = displaceStoneGeometry(safeMergeGeometries(archParts), vSeed + 1, 0.011, 6.2);
    for (const g of archParts) g.dispose();
    baseArch.computeBoundingBox();
    if (baseArch.boundingBox && baseArch.boundingBox.min.y < 0) {
      baseArch.translate(0, -baseArch.boundingBox.min.y, 0);
    }

    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.24, 0.15, 0.11, 6, 2),
      vSeed + 2,
      0.01,
      6.8,
    );

    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.CylinderGeometry(0.024, 0.026, 0.21, 6, 1);
      p.translate(Math.cos(a) * 0.12, 0, Math.sin(a) * 0.12);
      hibuParts.push(p);
    }
    const b1 = new THREE.CylinderGeometry(0.15, 0.15, 0.036, 6);
    b1.translate(0, -0.095, 0);
    const b2 = new THREE.CylinderGeometry(0.155, 0.15, 0.036, 6);
    b2.translate(0, 0.095, 0);
    hibuParts.push(b1, b2);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 3, 0.005, 8.5);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.36, 0.21, 6, vSeed + 4, 0.009);
    const hoju = makeHojuFinial(0.92);
    return [baseArch, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x8f8b80, rng, {
    mossBias: 1.12,
    dampHeight: 0.35,
    waterlineWetBand: true,
  });
  disposables.push(mat);

  const [archG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.94, 1.06));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number]> = [
    [archG, 0],
    [chudaiG, 0.63],
    [hibuG, 0.785],
    [kasaG, 0.97],
    [hojuG, 1.05],
  ];
  for (const [g, py] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 0.785, 0, 0.058, 0.58, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 4. RANKEI-DŌRŌ — Curved overhanging bank lantern (蘭渓灯籠)
// ============================================================================
export function buildRankeiLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `rankei-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2280 + variant * 33.9;
    const reachZ = variant === 1 ? 0.62 : 0.54;

    // Anchor stone block on the bank
    const anchor = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.24, 0.31, 0.24, 8, 2),
      vSeed + 1,
      0.018,
      5.2,
    );

    // Sweeping cantilevered curved stone neck arching forward (+Z) over water
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0.16, -0.04),
      new THREE.Vector3(0, 0.48, 0.08),
      new THREE.Vector3(0, 0.72, reachZ * 0.55),
      new THREE.Vector3(0, 0.77, reachZ),
    ]);
    const neckRaw = new THREE.TubeGeometry(curve, 14, 0.082, 8, false);
    const neck = displaceStoneGeometry(neckRaw, vSeed + 2, 0.008, 7.2);

    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.21, 0.13, 0.10, 6, 2),
      vSeed + 3,
      0.01,
      6.8,
    );

    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.CylinderGeometry(0.022, 0.024, 0.19, 6, 1);
      p.translate(Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11);
      hibuParts.push(p);
    }
    const rBot = new THREE.CylinderGeometry(0.14, 0.14, 0.032, 6);
    rBot.translate(0, -0.085, 0);
    const rTop = new THREE.CylinderGeometry(0.145, 0.14, 0.032, 6);
    rTop.translate(0, 0.085, 0);
    hibuParts.push(rBot, rTop);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 4, 0.005, 8.5);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.32, 0.19, 6, vSeed + 5, 0.009);
    const hoju = makeHojuFinial(0.84);
    return [anchor, neck, chudai, hibukuro, kasa, hoju];
  });

  const reachZ = variant === 1 ? 0.62 : 0.54;
  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x878379, rng, {
    mossBias: 1.2,
    dampHeight: 0.36,
    waterlineWetBand: true,
  });
  disposables.push(mat);

  const [anchorG, neckG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.94, 1.06));
  group.add(body);

  const anchorM = new THREE.Mesh(anchorG, mat);
  anchorM.position.set(0, 0.11, -0.04);
  anchorM.castShadow = true;
  anchorM.receiveShadow = true;
  body.add(anchorM);

  const neckM = new THREE.Mesh(neckG, mat);
  neckM.castShadow = true;
  neckM.receiveShadow = true;
  body.add(neckM);

  const headParts: Array<[THREE.BufferGeometry, number]> = [
    [chudaiG, 0.80],
    [hibuG, 0.94],
    [kasaG, 1.11],
    [hojuG, 1.18],
  ];
  for (const [g, py] of headParts) {
    const m = new THREE.Mesh(g, mat);
    m.position.set(0, py, reachZ);
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(
    body,
    0,
    0.94,
    reachZ,
    0.055,
    0.58,
    rng,
    disposables,
  );
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 5. TSUKUBAI-DŌRŌ — Crouching tea-basin lantern (蹲踞灯籠, ≤0.5 m)
// ============================================================================
export function buildTsukubaiLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `tsukubai-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2340 + variant * 27.3;
    const kiso = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.135, 0.165, 0.075, 6, 2),
      vSeed + 1,
      0.008,
      7.5,
    );
    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.145, 0.105, 0.065, 6, 2),
      vSeed + 2,
      0.007,
      7.5,
    );

    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const p = new THREE.BoxGeometry(0.032, 0.13, 0.032);
      p.translate(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
      hibuParts.push(p);
    }
    const rB = new THREE.CylinderGeometry(0.11, 0.11, 0.026, 6);
    rB.translate(0, -0.058, 0);
    const rT = new THREE.CylinderGeometry(0.115, 0.11, 0.026, 6);
    rT.translate(0, 0.058, 0);
    hibuParts.push(rB, rT);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 3, 0.004, 9.0);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.21, 0.125, 6, vSeed + 4, 0.007);
    const hoju = makeHojuFinial(0.55);
    return [kiso, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x89867c, rng, {
    mossBias: 1.25,
    dampHeight: 0.24,
  });
  disposables.push(mat);

  const [kisoG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.93, 1.04));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number]> = [
    [kisoG, 0.038],
    [chudaiG, 0.105],
    [hibuG, 0.195],
    [kasaG, 0.315],
    [hojuG, 0.36],
  ];
  for (const [g, py] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(
    body,
    0,
    0.195,
    0,
    0.042,
    0.42,
    rng,
    disposables,
    2.6,
    0.38,
  );
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 6. NOZURA-DŌRŌ — Rough unworked natural stone lantern (野面灯籠)
// ============================================================================
export function buildNozuraLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `nozura-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2400 + variant * 41.2;
    const makeRough = (rx: number, ry: number, rz: number, seed: number) => {
      const raw = new THREE.IcosahedronGeometry(0.5, 2);
      const pos = raw.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i) * rx;
        const y = pos.getY(i) * ry;
        const z = pos.getZ(i) * rz;
        const n = fbm3D(x * 4.5 + seed, y * 4.5 - seed, z * 4.5 + seed, 3);
        pos.setXYZ(i, x * (1 + n * 0.28), y * (1 + n * 0.18), z * (1 + n * 0.28));
      }
      const w = mergeVertices(raw, 1e-4);
      raw.dispose();
      w.computeVertexNormals();
      return w;
    };

    const kiso = makeRough(0.48, 0.22, 0.44, vSeed + 1);
    const sao = makeRough(0.24, 0.56, 0.23, vSeed + 2);
    const chudai = makeRough(0.44, 0.13, 0.42, vSeed + 3);

    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.3;
      const s = makeRough(0.075, 0.21, 0.075, vSeed + 10 + i * 3);
      s.translate(Math.cos(a) * 0.115, 0, Math.sin(a) * 0.115);
      hibuParts.push(s);
    }
    const hibukuro = safeMergeGeometries(hibuParts);
    for (const g of hibuParts) g.dispose();

    const kasa = makeRough(0.66, 0.17, 0.62, vSeed + 5);
    const hoju = makeRough(0.13, 0.14, 0.12, vSeed + 6);
    return [kiso, sao, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x77756c, rng, {
    mossBias: 1.32,
    dampHeight: 0.4,
  });
  disposables.push(mat);

  const [kisoG, saoG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.94, 1.08));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number, number]> = [
    [kisoG, 0.10, 0.2],
    [saoG, 0.43, -0.15],
    [chudaiG, 0.72, 0.35],
    [hibuG, 0.87, 0.1],
    [kasaG, 1.03, -0.25],
    [hojuG, 1.15, 0.4],
  ];
  for (const [g, py, ry] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.rotation.y = ry;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 0.87, 0, 0.056, 0.56, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 7. KAKUDŌRŌ — Formal square stone lantern (角灯籠)
// ============================================================================
export function buildKakudoroLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `kakudoro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2460 + variant * 29.4;
    const kisoParts = [
      new THREE.BoxGeometry(0.48, 0.09, 0.48),
      new THREE.BoxGeometry(0.36, 0.08, 0.36),
    ];
    kisoParts[0].translate(0, 0.045, 0);
    kisoParts[1].translate(0, 0.13, 0);
    const kiso = displaceStoneGeometry(safeMergeGeometries(kisoParts), vSeed + 1, 0.006, 7.5);
    for (const g of kisoParts) g.dispose();

    const sao = displaceStoneGeometry(
      new THREE.BoxGeometry(0.18, 0.64, 0.18, 2, 4, 2),
      vSeed + 2,
      0.006,
      7.5,
    );

    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.24, 0.15, 0.12, 4, 2),
      vSeed + 3,
      0.006,
      7.2,
    );
    chudai.rotateY(Math.PI / 4);

    const hibuParts: THREE.BufferGeometry[] = [];
    for (const sx of [-0.105, 0.105]) {
      for (const sz of [-0.105, 0.105]) {
        const post = new THREE.BoxGeometry(0.036, 0.23, 0.036);
        post.translate(sx, 0, sz);
        hibuParts.push(post);
      }
    }
    const pB = new THREE.BoxGeometry(0.26, 0.032, 0.26);
    pB.translate(0, -0.105, 0);
    const pT = new THREE.BoxGeometry(0.26, 0.032, 0.26);
    pT.translate(0, 0.105, 0);
    hibuParts.push(pB, pT);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 4, 0.004, 8.8);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.36, 0.22, 4, vSeed + 5, 0.006);
    kasa.rotateY(Math.PI / 4);
    const hoju = makeHojuFinial(0.95);
    return [kiso, sao, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x99958b, rng, { dampHeight: 0.36 });
  disposables.push(mat);

  const [kisoG, saoG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.95, 1.06));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number]> = [
    [kisoG, 0],
    [saoG, 0.48],
    [chudaiG, 0.86],
    [hibuG, 1.02],
    [kasaG, 1.21],
    [hojuG, 1.29],
  ];
  for (const [g, py] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 1.02, 0, 0.06, 0.6, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 8. OKIDŌRŌ — Free-standing low stone lantern without tall shaft (置灯籠)
// ============================================================================
export function buildOkidoroLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `okidoro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2520 + variant * 25.6;
    const kiso = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.16, 0.21, 0.09, 6, 2),
      vSeed + 1,
      0.008,
      7.0,
    );
    const chudai = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.185, 0.145, 0.08, 6, 2),
      vSeed + 2,
      0.008,
      7.2,
    );
    const hibuParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const p = new THREE.CylinderGeometry(0.022, 0.024, 0.20, 6, 1);
      p.translate(Math.cos(a) * 0.11, 0, Math.sin(a) * 0.11);
      hibuParts.push(p);
    }
    const rB = new THREE.CylinderGeometry(0.138, 0.138, 0.032, 6);
    rB.translate(0, -0.09, 0);
    const rT = new THREE.CylinderGeometry(0.142, 0.138, 0.032, 6);
    rT.translate(0, 0.09, 0);
    hibuParts.push(rB, rT);
    const hibukuro = displaceStoneGeometry(safeMergeGeometries(hibuParts), vSeed + 3, 0.004, 8.8);
    for (const g of hibuParts) g.dispose();

    const kasa = makeCurvedKasa(0.29, 0.17, 6, vSeed + 4, 0.008);
    const hoju = makeHojuFinial(0.76);
    return [kiso, chudai, hibukuro, kasa, hoju];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = makeGraniteMaterial(textures, agingUniform, 0x918d82, rng, {
    mossBias: 1.05,
    dampHeight: 0.24,
  });
  disposables.push(mat);

  const [kisoG, chudaiG, hibuG, kasaG, hojuG] = geometries;
  const body = new THREE.Group();
  body.scale.setScalar(seededRange(rng, 0.94, 1.06));
  group.add(body);

  const parts: Array<[THREE.BufferGeometry, number]> = [
    [kisoG, 0.045],
    [chudaiG, 0.125],
    [hibuG, 0.25],
    [kasaG, 0.41],
    [hojuG, 0.475],
  ];
  for (const [g, py] of parts) {
    const m = new THREE.Mesh(g, mat);
    m.position.y = py;
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  group.userData.updateAnimation = attachFlameAndHalo(body, 0, 0.25, 0, 0.052, 0.5, rng, disposables);
  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 9. TSURI-DŌRŌ — Hanging patinated bronze lantern on garden bracket (釣灯籠)
// ============================================================================
export function buildTsuriDoroLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `tsuri-doro:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 2580 + variant * 21.8;
    // 0: Timber garden hanging stand (stone pad + vertical post + cantilevered cross-arm)
    const pad = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.14, 0.17, 0.10, 7, 1),
      vSeed + 1,
      0.008,
      7.0,
    );
    pad.translate(0, 0.05, -0.18);

    const woodParts: THREE.BufferGeometry[] = [];
    const post = new THREE.CylinderGeometry(0.042, 0.048, 1.72, 8, 2);
    post.translate(0, 0.91, -0.18);
    woodParts.push(post);

    const arm = new THREE.BoxGeometry(0.065, 0.065, 0.56);
    arm.translate(0, 1.70, 0.04);
    woodParts.push(arm);

    const brace = new THREE.BoxGeometry(0.045, 0.045, 0.34);
    brace.rotateX(-0.78);
    brace.translate(0, 1.56, -0.05);
    woodParts.push(brace);
    const standWood = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    // 1: Patinated bronze hexagonal lantern + chain + openwork cage + flared roof + finial
    const bronzeParts: THREE.BufferGeometry[] = [];
    const chain = new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6);
    chain.translate(0, 1.56, 0.24);
    bronzeParts.push(chain);

    const ring = new THREE.TorusGeometry(0.025, 0.007, 6, 12);
    ring.translate(0, 1.44, 0.24);
    bronzeParts.push(ring);

    const finial = makeHojuFinial(0.55);
    finial.translate(0, 1.38, 0.24);
    bronzeParts.push(finial);

    const roof = makeCurvedKasa(0.21, 0.11, 6, vSeed + 2, 0.003);
    roof.translate(0, 1.35, 0.24);
    bronzeParts.push(roof);

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const bar = new THREE.CylinderGeometry(0.009, 0.009, 0.18, 6);
      bar.translate(Math.cos(a) * 0.105, 1.21, 0.24 + Math.sin(a) * 0.105);
      bronzeParts.push(bar);
    }
    const tray = new THREE.CylinderGeometry(0.135, 0.11, 0.032, 6);
    tray.translate(0, 1.11, 0.24);
    bronzeParts.push(tray);

    const bronze = safeMergeGeometries(bronzeParts);
    for (const g of bronzeParts) g.dispose();

    // 2: Warm glowing lattice paper/silk insert cylinder
    const shade = new THREE.CylinderGeometry(0.088, 0.088, 0.16, 6);
    shade.translate(0, 1.21, 0.24);

    return [pad, standWood, bronze, shade];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = makeGraniteMaterial(textures, agingUniform, 0x828077, rng, { dampHeight: 0.15 });
  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4b3b2e),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    roughness: 0.86,
    metalness: 0.02,
  });
  const bronzePalette = [0x3d483f, 0x4b3b2f, 0x343d3b];
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(bronzePalette[variant]),
    roughness: 0.42,
    metalness: 0.78,
    envMapIntensity: 0.65,
  });
  const shadeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffe7c2),
    emissive: new THREE.Color(0xff9b38),
    emissiveIntensity: 2.2,
    roughness: 0.6,
  });

  disposables.push(stoneMat, woodMat, bronzeMat, shadeMat);

  const [padG, woodG, bronzeG, shadeG] = geometries;
  const padM = new THREE.Mesh(padG, stoneMat);
  const woodM = new THREE.Mesh(woodG, woodMat);
  const bronzeM = new THREE.Mesh(bronzeG, bronzeMat);
  const shadeM = new THREE.Mesh(shadeG, shadeMat);
  for (const m of [padM, woodM, bronzeM, shadeM]) {
    m.castShadow = m !== shadeM;
    m.receiveShadow = true;
    group.add(m);
  }

  const haloMat = new THREE.SpriteMaterial({
    map: getHaloTexture(),
    color: new THREE.Color(0xffac52),
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 1.21, 0.24);
  halo.scale.setScalar(0.55);
  group.add(halo);
  disposables.push(haloMat);

  const phase = seededRange(rng, 0, Math.PI * 2);
  group.userData.updateAnimation = (elapsed: number, timeOfDay: number, lightFactor?: number) => {
    const lf = lightFactor ?? computeLanternLightFactor(timeOfDay, 'auto');
    if (lf <= 0.01) {
      shadeMat.emissiveIntensity = 0;
      halo.visible = false;
      return;
    }
    halo.visible = true;
    const flicker = 1.0 + Math.sin(elapsed * 5.8 + phase) * 0.055;
    shadeMat.emissiveIntensity = 2.1 * lf * flicker;
    haloMat.opacity = Math.min(0.8, 0.4 * lf * flicker);
  };

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 10. ANDON LANTERN — Timber-lattice & washi floor lantern (行灯)
// ============================================================================
export function buildAndonLantern(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `andon-lantern:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const w = variant === 1 ? 0.24 : 0.28;
    const h = variant === 1 ? 0.54 : variant === 2 ? 0.44 : 0.50;
    const hw = w * 0.5;
    const frameParts: THREE.BufferGeometry[] = [];

    // 4 corner posts with short feet
    for (const sx of [-hw, hw]) {
      for (const sz of [-hw, hw]) {
        const post = new THREE.BoxGeometry(0.022, h, 0.022);
        post.translate(sx, h * 0.5, sz);
        frameParts.push(post);
      }
    }
    // Horizontal bottom & top rails + middle lattice bars
    for (const ry of [0.05, h * 0.5, h - 0.02]) {
      const r1 = new THREE.BoxGeometry(w + 0.02, 0.018, 0.018);
      r1.translate(0, ry, hw);
      const r2 = new THREE.BoxGeometry(w + 0.02, 0.018, 0.018);
      r2.translate(0, ry, -hw);
      const r3 = new THREE.BoxGeometry(0.018, 0.018, w + 0.02);
      r3.translate(hw, ry, 0);
      const r4 = new THREE.BoxGeometry(0.018, 0.018, w + 0.02);
      r4.translate(-hw, ry, 0);
      frameParts.push(r1, r2, r3, r4);
    }
    // Base tray + top carry handle bar
    const tray = new THREE.BoxGeometry(w + 0.02, 0.02, w + 0.02);
    tray.translate(0, 0.05, 0);
    frameParts.push(tray);

    const handleSide1 = new THREE.BoxGeometry(0.018, 0.11, 0.018);
    handleSide1.translate(-hw, h + 0.055, 0);
    const handleSide2 = new THREE.BoxGeometry(0.018, 0.11, 0.018);
    handleSide2.translate(hw, h + 0.055, 0);
    const handleTop = new THREE.BoxGeometry(w + 0.03, 0.02, 0.024);
    handleTop.translate(0, h + 0.11, 0);
    frameParts.push(handleSide1, handleSide2, handleTop);

    const frame = safeMergeGeometries(frameParts);
    for (const g of frameParts) g.dispose();

    const washi = new THREE.BoxGeometry(w - 0.025, h - 0.09, w - 0.025);
    washi.translate(0, h * 0.5 + 0.02, 0);
    return [frame, washi];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const woodCol = variant === 2 ? 0x3b2c22 : 0x5c4634;
  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(woodCol),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.015,
    roughness: 0.78,
    metalness: 0.02,
  });
  const washiMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xf7ead2),
    map: textures.shojiAlbedo,
    emissive: new THREE.Color(0xffb45c),
    emissiveMap: textures.shojiEmissive,
    emissiveIntensity: 2.0,
    roughness: 0.85,
  });
  disposables.push(woodMat, washiMat);

  const [frameG, washiG] = geometries;
  const frameM = new THREE.Mesh(frameG, woodMat);
  frameM.castShadow = true;
  frameM.receiveShadow = true;
  const washiM = new THREE.Mesh(washiG, washiMat);
  washiM.receiveShadow = true;
  group.add(frameM, washiM);

  const haloMat = new THREE.SpriteMaterial({
    map: getHaloTexture(),
    color: new THREE.Color(0xffb563),
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const halo = new THREE.Sprite(haloMat);
  halo.position.set(0, 0.28, 0);
  halo.scale.setScalar(0.56);
  group.add(halo);
  disposables.push(haloMat);

  const phase = seededRange(rng, 0, Math.PI * 2);
  group.userData.updateAnimation = (elapsed: number, timeOfDay: number, lightFactor?: number) => {
    const lf = lightFactor ?? computeLanternLightFactor(timeOfDay, 'auto');
    if (lf <= 0.01) {
      washiMat.emissiveIntensity = 0;
      halo.visible = false;
      return;
    }
    halo.visible = true;
    const flicker = 1.0 + Math.sin(elapsed * 4.5 + phase) * 0.04;
    washiMat.emissiveIntensity = 1.85 * lf * flicker;
    haloMat.opacity = Math.min(0.72, 0.34 * lf * flicker);
  };

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}
