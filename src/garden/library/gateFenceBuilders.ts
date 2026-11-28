import * as THREE from 'three';
import { seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
  displaceStoneGeometry,
  safeMergeGeometries,
} from './proceduralBuilders';

function makeCedarMat(
  textures: ProceduralTexturePack,
  agingUniform: { value: number },
  hex: number,
  rng: () => number,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 0.65,
    dampHeight: 0.24,
    mossColorHex: 0x526b32,
  });
  return mat;
}

function makeBambooMat(
  textures: ProceduralTexturePack,
  agingUniform: { value: number },
  hex: number,
  rng: () => number,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(hex).offsetHSL(0, 0, seededRange(rng, -0.03, 0.03)),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.012,
    roughness: 0.56,
    metalness: 0.02,
    envMapIntensity: 0.22,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 0.45,
    dampHeight: 0.18,
    mossColorHex: 0x4f682f,
  });
  return mat;
}

function makeRopeMat(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x1f1c19),
    roughness: 0.94,
    metalness: 0.0,
  });
}

function quantizeLenKey(len: number | undefined, fallback: number): number {
  const v = typeof len === 'number' && Number.isFinite(len) ? len : fallback;
  return Math.round(v * 20) / 20;
}

// ============================================================================
// 1. CHŪMON GATE — Roofed Middle Tea-Garden Gate (中門)
// ============================================================================
export function buildChumonGate(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `chumon-gate:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 3100 + variant * 23.5;
    const span = variant === 1 ? 1.52 : 1.38;
    const postH = 1.96;

    // 0: Stone footing pads (tsukaishi)
    const stoneParts: THREE.BufferGeometry[] = [];
    for (const sx of [-span * 0.5, span * 0.5]) {
      const pad = new THREE.CylinderGeometry(0.11, 0.14, 0.12, 7, 1);
      pad.translate(sx, 0.04, 0);
      stoneParts.push(pad);
    }
    const footing = displaceStoneGeometry(safeMergeGeometries(stoneParts), vSeed + 1, 0.008, 6.5);
    for (const g of stoneParts) g.dispose();

    // 1: Cedar posts, top lintels (kabuki/nuki), rafters & lattice double-leaf door
    const woodParts: THREE.BufferGeometry[] = [];
    for (const sx of [-span * 0.5, span * 0.5]) {
      const post = new THREE.CylinderGeometry(0.058, 0.064, postH, 10, 2);
      post.translate(sx, postH * 0.5 + 0.05, 0);
      woodParts.push(post);
    }
    const lintel = new THREE.BoxGeometry(span + 0.55, 0.09, 0.11);
    lintel.translate(0, postH - 0.12, 0);
    const sill = new THREE.BoxGeometry(span - 0.06, 0.055, 0.075);
    sill.translate(0, 0.08, 0);
    woodParts.push(lintel, sill);

    // Subtle slightly-ajar twin wooden lattice gate leaves
    const leafW = span * 0.45;
    for (const side of [-1, 1] as const) {
      const pivotX = side * (span * 0.48);
      const angle = side === -1 ? 0.12 : -0.08;
      const leafParts: THREE.BufferGeometry[] = [];
      const frameL = new THREE.BoxGeometry(0.038, 1.36, 0.036);
      frameL.translate(0, 0.78, 0);
      const frameR = new THREE.BoxGeometry(0.038, 1.36, 0.036);
      frameR.translate(-side * leafW, 0.78, 0);
      const railTop = new THREE.BoxGeometry(leafW, 0.045, 0.034);
      railTop.translate(-side * leafW * 0.5, 1.44, 0);
      const railBot = new THREE.BoxGeometry(leafW, 0.06, 0.034);
      railBot.translate(-side * leafW * 0.5, 0.14, 0);
      const panelBot = new THREE.BoxGeometry(leafW - 0.04, 0.42, 0.018);
      panelBot.translate(-side * leafW * 0.5, 0.35, 0);
      leafParts.push(frameL, frameR, railTop, railBot, panelBot);

      for (let b = 1; b <= 4; b++) {
        const slat = new THREE.BoxGeometry(0.018, 0.86, 0.016);
        slat.translate(-side * (leafW * (b / 5)), 0.99, 0);
        leafParts.push(slat);
      }
      const leaf = safeMergeGeometries(leafParts);
      for (const g of leafParts) g.dispose();
      leaf.rotateY(angle);
      leaf.translate(pivotX, 0, 0);
      woodParts.push(leaf);
    }
    const timber = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    // 2: Curved gable shingle/tile roof slopes + ridge beam
    const roofW = span + 0.88;
    const slopeD = 0.74;
    const roofParts: THREE.BufferGeometry[] = [];
    for (const dir of [-1, 1] as const) {
      const slope = new THREE.BoxGeometry(roofW, 0.048, slopeD, 10, 1, 6);
      const pos = slope.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        const t = (z + slopeD * 0.5) / slopeD;
        const xNorm = Math.abs(x) / (roofW * 0.5);
        pos.setY(i, y - Math.sin(t * Math.PI) * 0.035 + Math.pow(xNorm, 2.2) * 0.03);
      }
      slope.computeVertexNormals();
      slope.rotateX(dir * 0.46);
      slope.translate(0, postH + 0.14, dir * 0.31);
      roofParts.push(slope);
    }
    const ridge = new THREE.BoxGeometry(roofW + 0.08, 0.085, 0.12);
    ridge.translate(0, postH + 0.31, 0);
    roofParts.push(ridge);

    const roof = safeMergeGeometries(roofParts);
    for (const g of roofParts) g.dispose();

    return [footing, timber, roof];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x838076),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.02,
    roughness: 0.9,
  });
  const woodMat = makeCedarMat(textures, agingUniform, variant === 2 ? 0x453528 : 0x5c4633, rng);
  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x4d5157 : 0x4b4238),
    map: variant === 1 ? textures.roofTileAlbedo : textures.woodAlbedo,
    bumpMap: variant === 1 ? textures.roofTileBump : textures.woodBump,
    bumpScale: 0.03,
    roughness: 0.82,
    metalness: variant === 1 ? 0.06 : 0.02,
  });
  applyNaturalAgingShader(roofMat, textures, agingUniform, { mossBias: 0.95, dampHeight: 0.2 });

  disposables.push(stoneMat, woodMat, roofMat);

  const [footG, timberG, roofG] = geometries;
  const mats = [stoneMat, woodMat, roofMat];
  [footG, timberG, roofG].forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 2. SHIORIDO GATE — Bamboo & brushwood wicket gate (枝折戸)
// ============================================================================
export function buildShioridoGate(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `shiorido-gate:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const span = 1.06;
    const postH = 1.24;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    // Two hinge posts extending slightly below y=0
    for (const sx of [-span * 0.5, span * 0.5]) {
      const post = new THREE.CylinderGeometry(0.038, 0.042, postH + 0.1, 8, 2);
      post.translate(sx, (postH - 0.1) * 0.5, 0);
      bambooParts.push(post);
    }

    // Swinging wicket panel (slightly ajar by 12 degrees)
    const leafParts: THREE.BufferGeometry[] = [];
    const leafRopeParts: THREE.BufferGeometry[] = [];
    const gateW = span - 0.1;
    const stileL = new THREE.CylinderGeometry(0.022, 0.024, 1.02, 7);
    stileL.translate(0.02, 0.56, 0);
    const stileR = new THREE.CylinderGeometry(0.022, 0.024, 1.02, 7);
    stileR.translate(gateW, 0.56, 0);
    const topRail = new THREE.CylinderGeometry(0.02, 0.02, gateW + 0.04, 7);
    topRail.rotateZ(Math.PI / 2);
    topRail.translate(gateW * 0.5 + 0.01, 1.01, 0);
    const botRail = new THREE.CylinderGeometry(0.02, 0.02, gateW + 0.04, 7);
    botRail.rotateZ(Math.PI / 2);
    botRail.translate(gateW * 0.5 + 0.01, 0.15, 0);
    const diag = new THREE.CylinderGeometry(0.015, 0.016, 1.15, 6);
    diag.rotateZ(Math.PI / 4);
    diag.translate(gateW * 0.5, 0.58, 0.012);
    leafParts.push(stileL, stileR, topRail, botRail, diag);

    // Split bamboo / brushwood vertical slats
    const count = 9;
    for (let i = 1; i < count; i++) {
      const tx = (i / count) * gateW;
      const slat = new THREE.CylinderGeometry(0.011, 0.013, 0.92, 6);
      slat.translate(tx, 0.56, 0.008);
      leafParts.push(slat);

      for (const ry of [0.15, 1.01]) {
        const knot = new THREE.TorusGeometry(0.022, 0.005, 5, 8);
        knot.translate(tx, ry, 0.004);
        leafRopeParts.push(knot);
      }
    }

    const leafGeom = safeMergeGeometries(leafParts);
    for (const g of leafParts) g.dispose();
    leafGeom.rotateY(0.22);
    leafGeom.translate(-span * 0.5 + 0.03, 0, 0);
    bambooParts.push(leafGeom);

    const leafRopes = safeMergeGeometries(leafRopeParts);
    for (const g of leafRopeParts) g.dispose();
    leafRopes.rotateY(0.22);
    leafRopes.translate(-span * 0.5 + 0.03, 0, 0);
    ropeParts.push(leafRopes);

    return [safeMergeGeometries(bambooParts), safeMergeGeometries(ropeParts)];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x8b7e51 : variant === 2 ? 0x675b3e : 0x7c7448,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  rM.castShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 3. BAMBOO GATE — Simple double-rail bamboo gate (竹門)
// ============================================================================
export function buildBambooGate(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `bamboo-gate:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const span = 1.18;
    const postH = 1.46;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    for (const sx of [-span * 0.5, span * 0.5]) {
      const post = new THREE.CylinderGeometry(0.044, 0.048, postH + 0.12, 8);
      post.translate(sx, (postH - 0.12) * 0.5, 0);
      bambooParts.push(post);
    }
    const overhead = new THREE.CylinderGeometry(0.036, 0.036, span + 0.34, 8);
    overhead.rotateZ(Math.PI / 2);
    overhead.translate(0, postH - 0.06, 0);
    bambooParts.push(overhead);

    // Gate panel rails & vertical culms
    const gateW = span - 0.1;
    for (const ry of [0.18, 0.62, 1.04]) {
      const rail = new THREE.CylinderGeometry(0.019, 0.019, gateW, 7);
      rail.rotateZ(Math.PI / 2);
      rail.translate(0, ry, 0);
      bambooParts.push(rail);
    }
    const culms = 7;
    for (let i = 0; i < culms; i++) {
      const cx = -gateW * 0.44 + (i / (culms - 1)) * (gateW * 0.88);
      const culm = new THREE.CylinderGeometry(0.014, 0.015, 0.98, 7);
      culm.translate(cx, 0.61, 0.015);
      bambooParts.push(culm);

      for (const ry of [0.18, 0.62, 1.04]) {
        const tie = new THREE.TorusGeometry(0.022, 0.005, 5, 8);
        tie.translate(cx, ry, 0.008);
        ropeParts.push(tie);
      }
    }

    const bMerged = safeMergeGeometries(bambooParts);
    const rMerged = safeMergeGeometries(ropeParts);
    for (const g of bambooParts) g.dispose();
    for (const g of ropeParts) g.dispose();
    return [bMerged, rMerged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x6f7e43 : 0x8d8052,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 4. YOTSUME-GAKI — Open 4-eye bamboo lattice fence (四ツ目垣, snapEnds + terrain)
// ============================================================================
export function buildYotsumeGakiFence(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const len = quantizeLenKey(params.lengthM, variant === 1 ? 2.4 : 1.8);
  const cacheKey = `yotsume-gaki:v${variant}:L${len.toFixed(2)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const height = 1.08;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    // End posts extending -0.14m below ground so sloped terrain shows zero gaps
    for (const sx of [-len * 0.5 + 0.035, len * 0.5 - 0.035]) {
      const post = new THREE.CylinderGeometry(0.034, 0.038, height + 0.16, 8);
      post.translate(sx, (height - 0.14) * 0.5, 0);
      bambooParts.push(post);
    }

    const railYs = [0.22, 0.56, 0.9];
    for (const ry of railYs) {
      const rail = new THREE.CylinderGeometry(0.019, 0.019, len - 0.04, 7);
      rail.rotateZ(Math.PI / 2);
      rail.translate(0, ry, 0.016);
      bambooParts.push(rail);
    }

    const vCount = Math.max(4, Math.round(len / 0.28));
    for (let i = 1; i < vCount; i++) {
      const vx = -len * 0.5 + (i / vCount) * len;
      const vPole = new THREE.CylinderGeometry(0.014, 0.015, height - 0.06, 6);
      vPole.translate(vx, height * 0.5 - 0.02, -0.008);
      bambooParts.push(vPole);

      for (const ry of railYs) {
        const tie = new THREE.TorusGeometry(0.022, 0.005, 5, 8);
        tie.translate(vx, ry, 0.006);
        ropeParts.push(tie);
      }
    }

    const bG = safeMergeGeometries(bambooParts);
    const rG = safeMergeGeometries(ropeParts);
    for (const g of bambooParts) g.dispose();
    for (const g of ropeParts) g.dispose();
    return [bG, rG];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x6f7f44 : variant === 2 ? 0x706346 : 0x8e8054,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 5. KENNINJI-GAKI — Solid split-bamboo screen fence (建仁寺垣)
// ============================================================================
export function buildKenninjiGakiFence(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const len = quantizeLenKey(params.lengthM, variant === 1 ? 2.4 : 1.8);
  const cacheKey = `kenninji-gaki:v${variant}:L${len.toFixed(2)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const height = 1.62;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    for (const sx of [-len * 0.5 + 0.04, len * 0.5 - 0.04]) {
      const post = new THREE.CylinderGeometry(0.042, 0.046, height + 0.18, 8);
      post.translate(sx, (height - 0.14) * 0.5, -0.025);
      bambooParts.push(post);
    }

    // Solid wall of vertical split-bamboo slats (extending -0.10m below ground)
    const slatW = 0.068;
    const count = Math.max(8, Math.floor((len - 0.08) / slatW));
    const actualStep = (len - 0.08) / count;
    for (let i = 0; i < count; i++) {
      const sx = -len * 0.5 + 0.04 + actualStep * (i + 0.5);
      const slat = new THREE.BoxGeometry(actualStep * 0.94, height + 0.08, 0.022);
      slat.translate(sx, (height - 0.08) * 0.5, 0.008);
      bambooParts.push(slat);
    }

    // Top bamboo coping cap (tamabuchi) & 3 horizontal half-round binding rails (dobuchi)
    const cap = new THREE.CylinderGeometry(0.036, 0.036, len, 8);
    cap.rotateZ(Math.PI / 2);
    cap.translate(0, height - 0.01, 0);
    bambooParts.push(cap);

    const railYs = [0.3, 0.82, 1.32];
    for (const ry of railYs) {
      const rail = new THREE.CylinderGeometry(0.022, 0.022, len - 0.02, 7);
      rail.rotateZ(Math.PI / 2);
      rail.translate(0, ry, 0.024);
      bambooParts.push(rail);

      const tieCount = Math.max(3, Math.round(len / 0.42));
      for (let t = 0; t < tieCount; t++) {
        const tx = -len * 0.44 + (t / Math.max(1, tieCount - 1)) * (len * 0.88);
        const knot = new THREE.TorusGeometry(0.026, 0.006, 5, 8);
        knot.translate(tx, ry, 0.014);
        ropeParts.push(knot);
      }
    }

    const bG = safeMergeGeometries(bambooParts);
    const rG = safeMergeGeometries(ropeParts);
    for (const g of bambooParts) g.dispose();
    for (const g of ropeParts) g.dispose();
    return [bG, rG];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x766c45 : variant === 2 ? 0x67753f : 0x8e8156,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 6. SODE-GAKI — Decorative sleeve fence (袖垣)
// ============================================================================
export function buildSodeGakiFence(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const len = quantizeLenKey(params.lengthM, 1.0);
  const cacheKey = `sode-gaki:v${variant}:L${len.toFixed(2)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const height = 1.56;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    for (const sx of [-len * 0.5 + 0.035, len * 0.5 - 0.035]) {
      const post = new THREE.CylinderGeometry(0.034, 0.038, height + 0.14, 8);
      post.translate(sx, (height - 0.12) * 0.5, 0);
      bambooParts.push(post);
    }

    // Gently arched bamboo top coping (or slanted variant)
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-len * 0.5 + 0.02, height - 0.04, 0),
      new THREE.Vector3(0, height + (variant === 1 ? 0.06 : 0.03), 0),
      new THREE.Vector3(len * 0.5 - 0.02, height - (variant === 2 ? 0.16 : 0.04), 0),
    ]);
    bambooParts.push(new THREE.TubeGeometry(curve, 12, 0.03, 7, false));

    // Lower solid woven bamboo skirt (y = 0..0.95)
    const slatCount = Math.max(6, Math.floor((len - 0.08) / 0.065));
    const step = (len - 0.08) / slatCount;
    for (let i = 0; i < slatCount; i++) {
      const sx = -len * 0.5 + 0.04 + step * (i + 0.5);
      const slat = new THREE.BoxGeometry(step * 0.92, 1.04, 0.02);
      slat.translate(sx, 0.45, 0);
      bambooParts.push(slat);
    }

    // Upper open bamboo lattice window (y = 0.98..1.48)
    for (const ry of [0.98, 1.24, 1.46]) {
      const bar = new THREE.CylinderGeometry(0.014, 0.014, len - 0.06, 6);
      bar.rotateZ(Math.PI / 2);
      bar.translate(0, ry, 0.012);
      bambooParts.push(bar);
    }
    const diagCount = 4;
    for (let i = 1; i < diagCount; i++) {
      const dx = -len * 0.5 + (i / diagCount) * len;
      const v = new THREE.CylinderGeometry(0.011, 0.011, 0.5, 6);
      v.translate(dx, 1.23, 0);
      bambooParts.push(v);

      const tie = new THREE.TorusGeometry(0.019, 0.005, 5, 8);
      tie.translate(dx, 0.98, 0.006);
      ropeParts.push(tie);
    }

    const bG = safeMergeGeometries(bambooParts);
    const rG = safeMergeGeometries(ropeParts);
    for (const g of bambooParts) g.dispose();
    for (const g of ropeParts) g.dispose();
    return [bG, rG];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x675b3d : 0x877a4d,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 7. KINKAKUJI-GAKI — Low bamboo border fence (金閣寺垣)
// ============================================================================
export function buildKinkakujiGakiFence(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const len = quantizeLenKey(params.lengthM, variant === 1 ? 2.4 : 1.8);
  const cacheKey = `kinkakuji-gaki:v${variant}:L${len.toFixed(2)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const height = 0.68;
    const bambooParts: THREE.BufferGeometry[] = [];
    const ropeParts: THREE.BufferGeometry[] = [];

    for (const sx of [-len * 0.5 + 0.035, len * 0.5 - 0.035]) {
      const post = new THREE.CylinderGeometry(0.034, 0.038, height + 0.14, 8);
      post.translate(sx, (height - 0.12) * 0.5, 0);
      bambooParts.push(post);
    }

    // Thick top bamboo coping pole + central tie rail
    const topCap = new THREE.CylinderGeometry(0.034, 0.034, len, 8);
    topCap.rotateZ(Math.PI / 2);
    topCap.translate(0, height - 0.02, 0);
    bambooParts.push(topCap);

    const midRail = new THREE.CylinderGeometry(0.017, 0.017, len - 0.04, 7);
    midRail.rotateZ(Math.PI / 2);
    midRail.translate(0, 0.32, 0.018);
    bambooParts.push(midRail);

    // Tightly spaced vertical half-bamboo slats extending -0.10m below ground
    const count = Math.max(8, Math.floor((len - 0.08) / 0.068));
    const step = (len - 0.08) / count;
    for (let i = 0; i < count; i++) {
      const sx = -len * 0.5 + 0.04 + step * (i + 0.5);
      const slat = new THREE.BoxGeometry(step * 0.92, height + 0.08, 0.02);
      slat.translate(sx, (height - 0.1) * 0.5, 0);
      bambooParts.push(slat);
    }

    const ties = Math.max(3, Math.round(len / 0.36));
    for (let t = 0; t < ties; t++) {
      const tx = -len * 0.42 + (t / Math.max(1, ties - 1)) * (len * 0.84);
      const knot = new THREE.TorusGeometry(0.022, 0.005, 5, 8);
      knot.translate(tx, 0.32, 0.01);
      ropeParts.push(knot);
    }

    const bG = safeMergeGeometries(bambooParts);
    const rG = safeMergeGeometries(ropeParts);
    for (const g of bambooParts) g.dispose();
    for (const g of ropeParts) g.dispose();
    return [bG, rG];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const bambooMat = makeBambooMat(
    textures,
    agingUniform,
    variant === 1 ? 0x6f7c43 : 0x8d8155,
    rng,
  );
  const ropeMat = makeRopeMat();
  disposables.push(bambooMat, ropeMat);

  const [bG, rG] = geometries;
  const bM = new THREE.Mesh(bG, bambooMat);
  const rM = new THREE.Mesh(rG, ropeMat);
  bM.castShadow = true;
  bM.receiveShadow = true;
  group.add(bM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 8. TSUIJIBEI WALL — Earthen wall with ceramic tiled roof (築地塀)
// ============================================================================
export function buildTsuijibeiWall(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const len = quantizeLenKey(params.lengthM, variant === 1 ? 2.6 : 2.0);
  const cacheKey = `tsuijibei-wall:v${variant}:L${len.toFixed(2)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const height = 1.78;
    // 0: Stone foundation plinth extending -0.16m below ground
    const plinth = displaceStoneGeometry(
      new THREE.BoxGeometry(len, 0.42, 0.34, 4, 2, 2),
      3500 + variant * 17,
      0.01,
      5.0,
    );
    plinth.translate(0, 0.05, 0);

    // 1: Rammed-earth plaster wall body with subtle white/sand horizontal stripes
    const wall = new THREE.BoxGeometry(len - 0.02, height - 0.44, 0.25);
    wall.translate(0, 0.26 + (height - 0.44) * 0.5, 0);

    // 2: Curved ceramic kawara tiled roof capping
    const roofParts: THREE.BufferGeometry[] = [];
    for (const dir of [-1, 1] as const) {
      const slope = new THREE.BoxGeometry(len + 0.08, 0.055, 0.34, 8, 1, 4);
      slope.rotateX(dir * 0.42);
      slope.translate(0, height - 0.02, dir * 0.14);
      roofParts.push(slope);
    }
    const ridge = new THREE.BoxGeometry(len + 0.1, 0.08, 0.10);
    ridge.translate(0, height + 0.06, 0);
    roofParts.push(ridge);

    const roof = safeMergeGeometries(roofParts);
    for (const g of roofParts) g.dispose();

    // 3: Timber wall beam & post trim
    const woodParts: THREE.BufferGeometry[] = [];
    for (const sx of [-len * 0.5 + 0.04, len * 0.5 - 0.04]) {
      const post = new THREE.BoxGeometry(0.07, height - 0.3, 0.28);
      post.translate(sx, 0.26 + (height - 0.3) * 0.5, 0);
      woodParts.push(post);
    }
    const sillBeam = new THREE.BoxGeometry(len, 0.06, 0.29);
    sillBeam.translate(0, 0.27, 0);
    woodParts.push(sillBeam);
    const wood = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    return [plinth, wall, roof, wood];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x7c7970),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.024,
    roughness: 0.9,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 1.0, dampHeight: 0.25 });

  const plasterCol = variant === 1 ? 0xb4a487 : variant === 2 ? 0xa19175 : 0xc0b398;
  const plasterMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(plasterCol).offsetHSL(0, 0, seededRange(rng, -0.03, 0.03)),
    bumpMap: textures.earthBump,
    bumpScale: 0.02,
    roughness: 0.92,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4c5158),
    map: textures.roofTileAlbedo,
    bumpMap: textures.roofTileBump,
    bumpScale: 0.035,
    roughness: 0.78,
    metalness: 0.08,
  });
  applyNaturalAgingShader(roofMat, textures, agingUniform, { mossBias: 0.85, dampHeight: 0.15 });

  const woodMat = makeCedarMat(textures, agingUniform, 0x3b2d23, rng);
  disposables.push(stoneMat, plasterMat, roofMat, woodMat);

  const mats = [stoneMat, plasterMat, roofMat, woodMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}
