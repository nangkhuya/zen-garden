import * as THREE from 'three';
import { fbm3D, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
  displaceStoneGeometry,
  safeMergeGeometries,
} from './proceduralBuilders';

// ============================================================================
// 1. KOSHIKAKE MACHIAI — Roofed Waiting Bench Arbor (腰掛待合)
// ============================================================================
export function buildKoshikakeMachiai(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `koshikake-machiai:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 4100 + variant * 29.1;
    const w = 2.28;
    const d = 1.06;
    const postH = 1.98;

    // 0: Foundation stone pads (tsukaishi) + front stepping shoe-stone (kutsu-nugi)
    const stoneParts: THREE.BufferGeometry[] = [];
    for (const sx of [-w * 0.44, w * 0.44]) {
      for (const sz of [-d * 0.36, d * 0.36]) {
        const pad = new THREE.CylinderGeometry(0.11, 0.14, 0.10, 7);
        pad.translate(sx, 0.04, sz);
        stoneParts.push(pad);
      }
    }
    const stepStone = new THREE.BoxGeometry(0.76, 0.12, 0.36);
    stepStone.translate(0, 0.05, d * 0.46);
    stoneParts.push(stepStone);
    const stones = displaceStoneGeometry(safeMergeGeometries(stoneParts), vSeed + 1, 0.009, 6.0);
    for (const g of stoneParts) g.dispose();

    // 1: Cedar posts, bench planks, rear slat/plaster backing frame, rafters
    const woodParts: THREE.BufferGeometry[] = [];
    for (const sx of [-w * 0.44, w * 0.44]) {
      const backP = new THREE.CylinderGeometry(0.05, 0.056, postH, 8);
      backP.translate(sx, postH * 0.5 + 0.04, -d * 0.36);
      const frontP = new THREE.CylinderGeometry(0.048, 0.054, postH - 0.18, 8);
      frontP.translate(sx, (postH - 0.18) * 0.5 + 0.04, d * 0.36);
      const tieBeam = new THREE.BoxGeometry(0.065, 0.075, d * 0.9);
      tieBeam.translate(sx, postH - 0.24, 0);
      woodParts.push(backP, frontP, tieBeam);
    }

    // Top beams + rafters
    const frontBeam = new THREE.BoxGeometry(w + 0.18, 0.08, 0.08);
    frontBeam.translate(0, postH - 0.16, d * 0.36);
    const backBeam = new THREE.BoxGeometry(w + 0.18, 0.08, 0.08);
    backBeam.translate(0, postH + 0.02, -d * 0.36);
    woodParts.push(frontBeam, backBeam);

    // Waiting bench seat slats (2 broad cambered hinoki planks at y = 0.43 m)
    for (const sz of [-0.05, 0.17]) {
      const seat = new THREE.BoxGeometry(w - 0.18, 0.042, 0.20);
      seat.translate(0, 0.42, sz);
      woodParts.push(seat);
    }
    for (const sx of [-w * 0.35, 0, w * 0.35]) {
      const leg = new THREE.BoxGeometry(0.055, 0.36, 0.36);
      leg.translate(sx, 0.22, 0.06);
      woodParts.push(leg);
    }

    // Rear lower wooden wainscot slats
    const backWall = new THREE.BoxGeometry(w - 0.16, 1.38, 0.036);
    backWall.translate(0, 0.78, -d * 0.36);
    woodParts.push(backWall);

    const timber = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    // 2: Sloped overhanging cedar-bark / tile roof
    const roofW = w + 0.65;
    const roofD = d + 0.75;
    const roof = new THREE.BoxGeometry(roofW, 0.055, roofD, 10, 1, 8);
    const rPos = roof.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const ry = rPos.getY(i);
      const rz = rPos.getZ(i);
      const t = (rz + roofD * 0.5) / roofD;
      const xN = Math.abs(rx) / (roofW * 0.5);
      rPos.setY(i, ry - Math.sin(t * Math.PI) * 0.04 + Math.pow(xN, 2.2) * 0.025);
    }
    roof.computeVertexNormals();
    roof.rotateX(0.26);
    roof.translate(0, postH + 0.04, 0.04);

    return [stones, timber, roof];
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
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 0.9, dampHeight: 0.14 });

  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x574333 : 0x735941).offsetHSL(
      0,
      0,
      seededRange(rng, -0.03, 0.03),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    roughness: 0.82,
  });
  applyNaturalAgingShader(woodMat, textures, agingUniform, {
    mossBias: 0.55,
    dampHeight: 0.22,
    mossColorHex: 0x566c33,
  });

  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x4c5158 : 0x4b4135),
    map: variant === 1 ? textures.roofTileAlbedo : textures.woodAlbedo,
    bumpMap: variant === 1 ? textures.roofTileBump : textures.woodBump,
    bumpScale: 0.03,
    roughness: 0.84,
    metalness: variant === 1 ? 0.06 : 0.02,
  });
  applyNaturalAgingShader(roofMat, textures, agingUniform, { mossBias: 0.9, dampHeight: 0.15 });

  disposables.push(stoneMat, woodMat, roofMat);

  const mats = [stoneMat, woodMat, roofMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 2. AZUMAYA PAVILION — Four-pillar open garden pavilion (四阿)
// ============================================================================
export function buildAzumayaPavilion(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `azumaya-pavilion:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 4200 + variant * 31.4;
    const span = 2.45;
    const postH = 2.15;
    const hs = span * 0.5 - 0.16;

    // 0: 4 corner foundation stones + entry step stone
    const stoneParts: THREE.BufferGeometry[] = [];
    for (const sx of [-hs, hs]) {
      for (const sz of [-hs, hs]) {
        const pad = new THREE.CylinderGeometry(0.13, 0.17, 0.14, 7);
        pad.translate(sx, 0.05, sz);
        stoneParts.push(pad);
      }
    }
    const step = new THREE.BoxGeometry(0.85, 0.14, 0.38);
    step.translate(0, 0.06, span * 0.5 + 0.12);
    stoneParts.push(step);
    const stones = displaceStoneGeometry(safeMergeGeometries(stoneParts), vSeed + 1, 0.01, 5.5);
    for (const g of stoneParts) g.dispose();

    // 1: Raised timber deck + 4 corner posts + top plate beams + perimeter benches
    const woodParts: THREE.BufferGeometry[] = [];
    const deck = new THREE.BoxGeometry(span, 0.09, span);
    deck.translate(0, 0.24, 0);
    woodParts.push(deck);

    for (const sx of [-hs, hs]) {
      for (const sz of [-hs, hs]) {
        const post = new THREE.CylinderGeometry(0.062, 0.068, postH, 9);
        post.translate(sx, 0.24 + postH * 0.5, sz);
        woodParts.push(post);
      }
    }
    for (const sz of [-hs, hs]) {
      const beamX = new THREE.BoxGeometry(span + 0.12, 0.095, 0.095);
      beamX.translate(0, postH + 0.12, sz);
      woodParts.push(beamX);
    }
    for (const sx of [-hs, hs]) {
      const beamZ = new THREE.BoxGeometry(0.095, 0.095, span + 0.12);
      beamZ.translate(sx, postH + 0.12, 0);
      woodParts.push(beamZ);
    }

    // Perimeter seating bench inside rear and left edges
    const rearBench = new THREE.BoxGeometry(span - 0.36, 0.045, 0.38);
    rearBench.translate(0, 0.56, -hs + 0.2);
    const leftBench = new THREE.BoxGeometry(0.38, 0.045, span - 0.55);
    leftBench.translate(-hs + 0.2, 0.56, 0.12);
    woodParts.push(rearBench, leftBench);

    const timber = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    // 2: Sweeping 4-sided pyramid hipped roof (hogyo-zukuri) with upturned corners
    const roofRaw = new THREE.ConeGeometry((span + 1.05) * 0.72, 0.92, 4, 6);
    roofRaw.rotateY(Math.PI / 4);
    const rPos = roofRaw.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const rx = rPos.getX(i);
      const ry = rPos.getY(i);
      const rz = rPos.getZ(i);
      const rNorm = Math.min(1, Math.hypot(rx, rz) / ((span + 1.05) * 0.65));
      const sag = -Math.sin(rNorm * Math.PI) * 0.13 + Math.pow(Math.max(0, rNorm), 2.5) * 0.15;
      rPos.setY(i, ry + sag);
    }
    roofRaw.computeVertexNormals();
    roofRaw.translate(0, postH + 0.52, 0);

    // 3: Bronze roban-hoju crown finial
    const finial = new THREE.CylinderGeometry(0.03, 0.11, 0.22, 8);
    finial.translate(0, postH + 1.02, 0);

    return [stones, timber, roofRaw, finial];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x838076),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.022,
    roughness: 0.9,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x4b392b : 0x674f3a).offsetHSL(
      0,
      0,
      seededRange(rng, -0.03, 0.03),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.022,
    roughness: 0.82,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x4b5057 : 0x4d4338),
    map: variant === 1 ? textures.roofTileAlbedo : textures.woodAlbedo,
    bumpMap: variant === 1 ? textures.roofTileBump : textures.woodBump,
    bumpScale: 0.035,
    roughness: 0.8,
    side: THREE.DoubleSide,
  });
  applyNaturalAgingShader(roofMat, textures, agingUniform, { mossBias: 0.95, dampHeight: 0.2 });
  const bronzeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x454d41),
    roughness: 0.4,
    metalness: 0.78,
  });
  disposables.push(stoneMat, woodMat, roofMat, bronzeMat);

  const mats = [stoneMat, woodMat, roofMat, bronzeMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 3. STONE BENCH — Carved split-granite garden bench (石ベンチ)
// ============================================================================
export function buildStoneBench(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `stone-bench:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 4300 + variant * 23.8;
    const len = variant === 1 ? 1.56 : 1.36;

    const topRaw = new THREE.BoxGeometry(len, 0.11, 0.42, 10, 2, 4);
    const tPos = topRaw.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const x = tPos.getX(i);
      const y = tPos.getY(i);
      const z = tPos.getZ(i);
      // Keep top seating surface cleanly dressed while roughing front/back split sides
      const sideMask = Math.abs(z) > 0.16 ? 1.0 : 0.2;
      const n = fbm3D(x * 4.2 + vSeed, y * 5, z * 4.2 - vSeed, 3) * 0.022 * sideMask;
      tPos.setXYZ(i, x + n * 0.5, y > 0.02 ? y + n * 0.15 : y + n * 0.4, z + n);
    }
    const top = displaceStoneGeometry(topRaw, vSeed + 1, 0.004, 8.0, 0.35);
    top.translate(0, 0.37, 0);

    const legParts: THREE.BufferGeometry[] = [];
    for (const sx of [-len * 0.34, len * 0.34]) {
      const leg = new THREE.BoxGeometry(0.18, 0.34, 0.34, 3, 2, 3);
      leg.translate(sx, 0.17, 0);
      legParts.push(leg);
    }
    const legs = displaceStoneGeometry(safeMergeGeometries(legParts), vSeed + 2, 0.012, 6.2);
    for (const g of legParts) g.dispose();

    return [top, legs];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x7b7970 : 0x8e8a80).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.88,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, { mossBias: 0.92, dampHeight: 0.18 });
  disposables.push(mat);

  for (const g of geometries) {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    group.add(m);
  }

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 4. WOODEN ENGAWA MODULE — Modular veranda deck on foundation stones (縁側)
// ============================================================================
export function buildWoodenEngawaModule(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `wooden-engawa:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const w = 1.82;
    const d = 0.92;
    const h = 0.38;

    const stoneParts: THREE.BufferGeometry[] = [];
    for (const sx of [-w * 0.4, w * 0.4]) {
      for (const sz of [-d * 0.36, d * 0.36]) {
        const pad = new THREE.CylinderGeometry(0.085, 0.11, 0.09, 6);
        pad.translate(sx, 0.035, sz);
        stoneParts.push(pad);
      }
    }
    const stones = displaceStoneGeometry(safeMergeGeometries(stoneParts), 4410 + variant, 0.007, 6.5);
    for (const g of stoneParts) g.dispose();

    const woodParts: THREE.BufferGeometry[] = [];
    // Individual veranda floorboards (6 parallel cedar boards with micro-gaps)
    const plankCount = 6;
    const plankD = (d - 0.08) / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const pz = -d * 0.5 + 0.04 + plankD * (i + 0.5);
      const plank = new THREE.BoxGeometry(w, 0.034, plankD * 0.94);
      plank.translate(0, h - 0.017, pz);
      woodParts.push(plank);
    }
    // Under-joists + 4 short posts + front fascia
    for (const sx of [-w * 0.4, 0, w * 0.4]) {
      const joist = new THREE.BoxGeometry(0.065, 0.075, d - 0.06);
      joist.translate(sx, h - 0.07, 0);
      woodParts.push(joist);
    }
    for (const sx of [-w * 0.4, w * 0.4]) {
      for (const sz of [-d * 0.36, d * 0.36]) {
        const leg = new THREE.BoxGeometry(0.075, h - 0.08, 0.075);
        leg.translate(sx, (h - 0.08) * 0.5 + 0.04, sz);
        woodParts.push(leg);
      }
    }
    const timber = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    return [stones, timber];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x827f75),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.02,
    roughness: 0.9,
  });
  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x6f5843 : variant === 2 ? 0x564334 : 0x7f654b).offsetHSL(
      0,
      0,
      seededRange(rng, -0.03, 0.03),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.02,
    roughness: 0.78,
  });
  applyNaturalAgingShader(woodMat, textures, agingUniform, {
    mossBias: 0.45,
    dampHeight: 0.14,
    mossColorHex: 0x576d35,
  });
  disposables.push(stoneMat, woodMat);

  const [stoneG, woodG] = geometries;
  const sM = new THREE.Mesh(stoneG, stoneMat);
  const wM = new THREE.Mesh(woodG, woodMat);
  sM.castShadow = true;
  sM.receiveShadow = true;
  wM.castShadow = true;
  wM.receiveShadow = true;
  wM.userData.surfaceType = 'floor';
  group.add(sM, wM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 5. CHIRIANA PIT — Dust pit with fresh green leaves & bamboo chopsticks (塵穴)
// ============================================================================
export function buildChirianaPit(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `chiriana-pit:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 4500 + variant * 19.2;
    // 0: Recessed stone-lined ring rim
    const ringParts: THREE.BufferGeometry[] = [];
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const st = new THREE.IcosahedronGeometry(0.068, 1);
      st.scale(1.15, 0.65, 0.9);
      st.rotateY(a);
      st.translate(Math.cos(a) * 0.19, 0.025, Math.sin(a) * 0.19);
      ringParts.push(st);
    }
    const rim = displaceStoneGeometry(safeMergeGeometries(ringParts), vSeed + 1, 0.006, 8.0);
    for (const g of ringParts) g.dispose();

    // 1: Dark recessed earth floor inside pit
    const earth = new THREE.CircleGeometry(0.18, 14);
    earth.rotateX(-Math.PI / 2);
    earth.translate(0, 0.008, 0);

    // 2: 3 fresh green camellia/maple leaves inside pit
    const leafParts: THREE.BufferGeometry[] = [];
    const leafCoords: Array<[number, number, number]> = [
      [-0.04, 0.014, 0.02],
      [0.05, 0.017, -0.03],
      [-0.01, 0.02, -0.05],
    ];
    for (let i = 0; i < leafCoords.length; i++) {
      const [lx, ly, lz] = leafCoords[i];
      const leaf = new THREE.CircleGeometry(0.036, 7);
      leaf.scale(1.35, 0.72, 1.0);
      leaf.rotateX(-Math.PI / 2 + 0.08 * (i - 1));
      leaf.rotateY(i * 1.4 + variant);
      leaf.translate(lx, ly, lz);
      leafParts.push(leaf);
    }
    const leaves = safeMergeGeometries(leafParts);
    for (const g of leafParts) g.dispose();

    // 3: Pair of bamboo chiri-bashi tongs resting cleanly on the rim
    const stickParts: THREE.BufferGeometry[] = [];
    for (const offset of [-0.014, 0.014]) {
      const stick = new THREE.CylinderGeometry(0.004, 0.006, 0.34, 6);
      stick.rotateZ(Math.PI / 2);
      stick.rotateY(0.18 + offset * 2.0);
      stick.translate(0.05, 0.058, 0.12 + offset);
      stickParts.push(stick);
    }
    const sticks = safeMergeGeometries(stickParts);
    for (const g of stickParts) g.dispose();

    return [rim, earth, leaves, sticks];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x76746b),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.022,
    roughness: 0.88,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 1.0, dampHeight: 0.1 });

  const earthMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x28211b),
    bumpMap: textures.earthBump,
    roughness: 0.96,
  });
  const leafMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x638f41),
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  const bambooMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x899457),
    roughness: 0.55,
  });
  disposables.push(stoneMat, earthMat, leafMat, bambooMat);

  const mats = [stoneMat, earthMat, leafMat, bambooMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = idx !== 1;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 6. SEKIMORI-ISHI — Boundary stone tied with black rope (関守石)
// ============================================================================
export function buildSekimoriIshi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `sekimori-ishi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const stone = displaceStoneGeometry(
      new THREE.IcosahedronGeometry(0.115, 2),
      4610 + variant * 13,
      0.012,
      7.0,
    );
    stone.scale(1.12, 0.82, 0.96);
    stone.translate(0, 0.09, 0);

    // Crosswise black palm-fiber rope (shuro-nawa) & top square knot
    const ropeParts: THREE.BufferGeometry[] = [];
    const loopX = new THREE.TorusGeometry(0.112, 0.0085, 6, 18);
    loopX.scale(1.14, 0.85, 1.0);
    loopX.translate(0, 0.092, 0);
    ropeParts.push(loopX);

    const loopZ = new THREE.TorusGeometry(0.105, 0.0085, 6, 18);
    loopZ.rotateY(Math.PI / 2);
    loopZ.scale(1.0, 0.85, 1.02);
    loopZ.translate(0, 0.092, 0);
    ropeParts.push(loopZ);

    const knot = new THREE.SphereGeometry(0.018, 7, 6);
    knot.scale(1.2, 0.75, 1.2);
    knot.translate(0, 0.186, 0);
    ropeParts.push(knot);

    const ropes = safeMergeGeometries(ropeParts);
    for (const g of ropeParts) g.dispose();
    return [stone, ropes];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x5c605e : 0x6f6e67).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.02,
    roughness: 0.72,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 0.65, dampHeight: 0.08 });
  const ropeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x181715),
    roughness: 0.95,
  });
  disposables.push(stoneMat, ropeMat);

  const [stoneG, ropeG] = geometries;
  const sM = new THREE.Mesh(stoneG, stoneMat);
  const rM = new THREE.Mesh(ropeG, ropeMat);
  sM.castShadow = true;
  sM.receiveShadow = true;
  rM.castShadow = true;
  group.add(sM, rM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 7. BAMBOO BROOM — Garden twig broom (竹箒 Takebōki)
// ============================================================================
export function buildBambooBroom(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `bamboo-broom:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const handle = new THREE.CylinderGeometry(0.013, 0.016, 1.05, 8);
    handle.translate(0, 0.88, 0);

    const twigParts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      const spread = 0.08 + (i % 3) * 0.025;
      const twig = new THREE.CylinderGeometry(0.005, 0.009, 0.56, 5);
      twig.rotateZ(Math.cos(a) * 0.22);
      twig.rotateX(Math.sin(a) * 0.22);
      twig.translate(Math.cos(a) * spread * 0.45, 0.26, Math.sin(a) * spread * 0.45);
      twigParts.push(twig);
    }
    const twigs = safeMergeGeometries(twigParts);
    for (const g of twigParts) g.dispose();

    const tieParts: THREE.BufferGeometry[] = [];
    for (const ty of [0.34, 0.44, 0.52]) {
      const ring = new THREE.TorusGeometry(0.036 - (ty - 0.34) * 0.08, 0.007, 5, 10);
      ring.rotateX(Math.PI / 2);
      ring.translate(0, ty, 0);
      tieParts.push(ring);
    }
    const ties = safeMergeGeometries(tieParts);
    for (const g of tieParts) g.dispose();

    return [handle, twigs, ties];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const handleMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x9a8c57),
    map: textures.woodAlbedo,
    roughness: 0.58,
  });
  const twigMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6d5836),
    roughness: 0.88,
  });
  const tieMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x1b1916),
    roughness: 0.94,
  });
  disposables.push(handleMat, twigMat, tieMat);

  const tiltHolder = new THREE.Group();
  // Slight natural standing/resting angle
  tiltHolder.rotation.z = variant === 1 ? 0.14 : 0.08;
  group.add(tiltHolder);

  const mats = [handleMat, twigMat, tieMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = true;
    m.receiveShadow = true;
    tiltHolder.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 8. WOODEN BUCKET — Hinoki coopered water bucket (手桶 Teoke)
// ============================================================================
export function buildWoodenBucket(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `wooden-bucket:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const woodParts: THREE.BufferGeometry[] = [];
    // Bucket body wall (hollowed Lathe)
    const profile = [
      new THREE.Vector2(0.0, 0.02),
      new THREE.Vector2(0.115, 0.02),
      new THREE.Vector2(0.135, 0.24),
      new THREE.Vector2(0.122, 0.24),
      new THREE.Vector2(0.105, 0.045),
      new THREE.Vector2(0.0, 0.045),
    ];
    woodParts.push(new THREE.LatheGeometry(profile, 16));

    // Upright handle ears + overhead crossbar handle
    for (const sx of [-0.128, 0.128]) {
      const ear = new THREE.BoxGeometry(0.018, 0.18, 0.036);
      ear.translate(sx, 0.30, 0);
      woodParts.push(ear);
    }
    const bar = new THREE.CylinderGeometry(0.012, 0.012, 0.28, 7);
    bar.rotateZ(Math.PI / 2);
    bar.translate(0, 0.37, 0);
    woodParts.push(bar);

    const wood = safeMergeGeometries(woodParts);
    for (const g of woodParts) g.dispose();

    // Copper/bamboo binding hoops
    const hoopParts: THREE.BufferGeometry[] = [];
    for (const [hy, hr] of [
      [0.075, 0.122],
      [0.185, 0.132],
    ]) {
      const hoop = new THREE.TorusGeometry(hr, 0.006, 6, 18);
      hoop.rotateX(Math.PI / 2);
      hoop.translate(0, hy, 0);
      hoopParts.push(hoop);
    }
    const hoops = safeMergeGeometries(hoopParts);
    for (const g of hoopParts) g.dispose();

    const water = new THREE.CircleGeometry(0.112, 16);
    water.rotateX(-Math.PI / 2);
    water.translate(0, 0.19, 0);

    return [wood, hoops, water];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const woodMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x9b7e5a : 0xb5966d).offsetHSL(
      0,
      0,
      seededRange(rng, -0.03, 0.03),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.015,
    roughness: 0.72,
  });
  const hoopMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x5c683d : 0x8b5a3c),
    roughness: 0.38,
    metalness: variant === 2 ? 0.05 : 0.72,
  });
  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x1b4244),
    roughness: 0.06,
    clearcoat: 0.9,
  });
  disposables.push(woodMat, hoopMat, waterMat);

  const mats = [woodMat, hoopMat, waterMat];
  geometries.forEach((g, idx) => {
    const m = new THREE.Mesh(g, mats[idx]);
    m.castShadow = idx !== 2;
    m.receiveShadow = true;
    group.add(m);
  });

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 9. HISHAKU LADLE — Shaved bamboo water ladle on rest stone (柄杓)
// ============================================================================
export function buildHishakuLadle(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `hishaku-ladle:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    // 0: Small flat rest stone pad so ladle doesn't get lost in moss
    const pad = displaceStoneGeometry(
      new THREE.CylinderGeometry(0.11, 0.13, 0.04, 8),
      4720 + variant * 11,
      0.005,
      8.0,
    );
    pad.translate(-0.08, 0.02, 0);

    // 1: Bamboo cup & slender tapered handle
    const bambooParts: THREE.BufferGeometry[] = [];
    const cup = new THREE.CylinderGeometry(0.032, 0.030, 0.065, 12);
    cup.translate(-0.12, 0.072, 0);
    bambooParts.push(cup);

    const handle = new THREE.CylinderGeometry(0.0055, 0.007, 0.42, 6);
    handle.rotateZ(Math.PI / 2 - 0.12);
    handle.translate(0.08, 0.048, 0);
    bambooParts.push(handle);

    const ladle = safeMergeGeometries(bambooParts);
    for (const g of bambooParts) g.dispose();

    return [pad, ladle];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const disposables: Array<{ dispose: () => void }> = [];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x7c7a71),
    map: textures.stoneAlbedo,
    roughness: 0.88,
  });
  const bambooMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x8b9454 : 0xa5945d).offsetHSL(
      0,
      0,
      seededRange(rng, -0.03, 0.03),
    ),
    map: textures.woodAlbedo,
    roughness: 0.52,
  });
  disposables.push(stoneMat, bambooMat);

  const [padG, ladleG] = geometries;
  const pM = new THREE.Mesh(padG, stoneMat);
  const lM = new THREE.Mesh(ladleG, bambooMat);
  pM.castShadow = true;
  pM.receiveShadow = true;
  lM.castShadow = true;
  lM.receiveShadow = true;
  group.add(pM, lM);

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}
