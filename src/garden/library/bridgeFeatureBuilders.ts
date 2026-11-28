import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
} from './proceduralBuilders';

// ============================================================================
// 1. ISHI-BASHI — Carved Natural Stone Slab Bridge (石橋)
// ============================================================================
export function buildIshiBashi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `ishi-bashi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1620 + variant * 33.4;
    const span = variant === 1 ? 2.65 : variant === 2 ? 1.85 : 2.25;
    const width = variant === 1 ? 0.84 : 0.78;

    // 0: Slightly cambered rough-hewn granite slab
    const raw = new THREE.BoxGeometry(width, 0.14, span, 8, 2, 18);
    const pos = raw.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = z / (span * 0.5);
      const arch = Math.cos(t * Math.PI * 0.5) * 0.085;
      const edgeRough = Math.abs(x) > width * 0.38 ? 1.0 : 0.25;
      const n = fbm3D(x * 4.5 + vSeed, y * 5, z * 3.5 - vSeed, 3) * 0.032 * edgeRough;
      pos.setXYZ(i, x + n, y + arch + 0.14 + n * 0.4, z + n * 0.5);
    }
    const slab = mergeVertices(raw, 1e-4);
    raw.dispose();
    slab.computeVertexNormals();

    // 1: Two bank abutment support stones under slab ends
    const abutParts: THREE.BufferGeometry[] = [];
    for (const endZ of [-span * 0.44, span * 0.44]) {
      const ab = new THREE.IcosahedronGeometry(0.32, 2);
      ab.scale(width * 1.45, 0.36, 0.75);
      ab.translate(0, 0.09, endZ);
      abutParts.push(ab);
    }
    const abuts = mergeGeometries(abutParts, false);
    for (const ap of abutParts) ap.dispose();
    abuts.computeBoundingBox();
    if (abuts.boundingBox && abuts.boundingBox.min.y < 0) {
      abuts.translate(0, -abuts.boundingBox.min.y, 0);
    }
    abuts.computeVertexNormals();

    return [slab, abuts];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x88857c).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.026,
    roughness: 0.87,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 0.9,
    dampHeight: 0.16,
    waterlineWetBand: true,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.96, 1.04),
    seededRange(rng, 0.95, 1.05),
    seededRange(rng, 0.96, 1.04),
  );
  group.add(body);

  for (const g of geometries) {
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 2. YATSUHASHI — Traditional Zigzag Cedar Plank Bridge (八橋)
// ============================================================================
export function buildYatsuhashi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `yatsuhashi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const plankParts: THREE.BufferGeometry[] = [];
    const postParts: THREE.BufferGeometry[] = [];
    const deckY = 0.34;
    const mirror = variant === 1 ? -1 : 1;

    // 3 staggered zigzag segments (classic 8-plank motif)
    const segs: Array<{ cx: number; cz: number; len: number; yaw: number }> = [
      { cx: -0.34 * mirror, cz: -1.05, len: 1.32, yaw: 0.32 * mirror },
      { cx: 0.24 * mirror, cz: 0.02, len: 1.36, yaw: -0.44 * mirror },
      { cx: -0.28 * mirror, cz: 1.08, len: 1.32, yaw: 0.28 * mirror },
    ];

    for (const seg of segs) {
      // Twin longitudinal planks per span with micro gap
      for (const side of [-0.15, 0.15]) {
        const plank = new THREE.BoxGeometry(0.28, 0.048, seg.len, 2, 1, 8);
        plank.translate(side, deckY, 0);
        plank.rotateY(seg.yaw);
        plank.translate(seg.cx, 0, seg.cz);
        plankParts.push(plank);
      }
      // Crossbeam + pair of timber pilings grounded at y=0
      for (const end of [-seg.len * 0.38, seg.len * 0.38]) {
        const beam = new THREE.BoxGeometry(0.64, 0.055, 0.08);
        beam.translate(0, deckY - 0.05, end);
        beam.rotateY(seg.yaw);
        beam.translate(seg.cx, 0, seg.cz);
        postParts.push(beam);

        for (const px of [-0.24, 0.24]) {
          const post = new THREE.CylinderGeometry(0.036, 0.04, deckY - 0.02, 8);
          post.translate(px, (deckY - 0.02) * 0.5, end);
          post.rotateY(seg.yaw);
          post.translate(seg.cx, 0, seg.cz);
          postParts.push(post);
        }
      }
    }

    const deck = mergeGeometries(plankParts, false);
    const frame = mergeGeometries(postParts, false);
    for (const p of plankParts) p.dispose();
    for (const f of postParts) f.dispose();
    deck.computeVertexNormals();
    frame.computeVertexNormals();
    return [deck, frame];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const plankMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x796552 : 0x876f57).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.024,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(plankMat, textures, agingUniform, {
    mossBias: 0.65,
    dampHeight: 0.14,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x524234),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.026,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(frameMat, textures, agingUniform, {
    mossBias: 0.8,
    dampHeight: 0.22,
    waterlineWetBand: true,
  });

  const deckM = new THREE.Mesh(geometries[0], plankMat);
  deckM.castShadow = true;
  deckM.receiveShadow = true;
  const frameM = new THREE.Mesh(geometries[1], frameMat);
  frameM.castShadow = true;
  frameM.receiveShadow = true;
  group.add(deckM, frameM);

  attachGroupLifecycle(group, agingUniform, [plankMat, frameMat], release, cacheKey);
  return group;
}

// ============================================================================
// 3. DOBASHI — Earthen & Moss Covered Bridge (土橋)
// ============================================================================
export function buildDobashi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `dobashi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const span = variant === 1 ? 3.2 : 2.8;
    const width = 1.02;
    const archH = 0.28;

    // 0: Timber side curbs (jifuku) & arched underside stringers + bank sills
    const timberParts: THREE.BufferGeometry[] = [];
    const segs = 14;
    for (const side of [-width * 0.46, width * 0.46]) {
      for (let s = 0; s < segs; s++) {
        const t = (s + 0.5) / segs;
        const z = (t - 0.5) * span;
        const y = 0.11 + Math.sin(t * Math.PI) * archH;
        const slope = Math.atan2(Math.cos(t * Math.PI) * Math.PI * archH, span);
        const log = new THREE.CylinderGeometry(0.055, 0.055, (span / segs) * 1.12, 8);
        log.rotateX(Math.PI / 2 - slope);
        log.translate(side, y, z);
        timberParts.push(log);
      }
    }
    for (const endZ of [-span * 0.48, span * 0.48]) {
      const sill = new THREE.BoxGeometry(width + 0.14, 0.18, 0.2);
      sill.translate(0, 0.09, endZ);
      timberParts.push(sill);
    }
    const timber = mergeGeometries(timberParts, false);
    for (const tp of timberParts) tp.dispose();
    timber.computeVertexNormals();

    // 1: Compacted earth & moss crown across arched deck
    const earthRaw = new THREE.BoxGeometry(width - 0.08, 0.14, span, 8, 2, 20);
    const pos = earthRaw.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const t = z / span + 0.5;
      const arch = Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * archH;
      const crown = Math.cos((x / width) * Math.PI) * 0.045;
      const n = fbm3D(x * 5 + variant * 11, y * 4, z * 4, 2) * 0.018;
      pos.setXYZ(i, x, y + arch + crown + 0.14 + n, z);
    }
    const earth = mergeVertices(earthRaw, 1e-4);
    earthRaw.dispose();
    earth.computeVertexNormals();

    return [timber, earth];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const timberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x554332),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(timberMat, textures, agingUniform, {
    mossBias: 0.9,
    dampHeight: 0.25,
    waterlineWetBand: true,
  });

  const earthMossMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5c6e38).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.032,
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });
  applyNaturalAgingShader(earthMossMat, textures, agingUniform, {
    mossBias: 1.35,
    dampHeight: 0.2,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.96, 1.04),
    seededRange(rng, 0.95, 1.05),
    seededRange(rng, 0.96, 1.04),
  );
  group.add(body);

  const timberM = new THREE.Mesh(geometries[0], timberMat);
  timberM.castShadow = true;
  timberM.receiveShadow = true;
  const earthM = new THREE.Mesh(geometries[1], earthMossMat);
  earthM.castShadow = true;
  earthM.receiveShadow = true;
  body.add(timberM, earthM);

  attachGroupLifecycle(group, agingUniform, [timberMat, earthMossMat], release, cacheKey);
  return group;
}

// ============================================================================
// 4. TAIKO-BASHI — Arched Wooden Drum Bridge (太鼓橋, span 2–5 m adjustable)
//    Variants cover 2.4 m / 3.2 m / 4.4 m base spans + uniform scaleRange [0.625, 1.5625]
// ============================================================================
export function buildTaikoBashi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const span = variant === 1 ? 2.4 : variant === 2 ? 4.4 : 3.2;
  const cacheKey = `taiko-bashi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const width = 1.08;
    const archH = span * 0.165;
    const deckAt = (t: number) => 0.08 + Math.sin(t * Math.PI) * archH;
    const slopeAt = (t: number) => Math.atan2(Math.cos(t * Math.PI) * Math.PI * archH, span);

    const plankParts: THREE.BufferGeometry[] = [];
    const plankCount = Math.round(span * 6.5);
    const plankD = (span / plankCount) * 0.84;
    for (let i = 0; i < plankCount; i++) {
      const t = (i + 0.5) / plankCount;
      const p = new THREE.BoxGeometry(width, 0.044, plankD, 4, 1, 1);
      p.rotateX(-slopeAt(t));
      p.translate(0, deckAt(t), (t - 0.5) * span);
      plankParts.push(p);
    }

    const frameParts: THREE.BufferGeometry[] = [];
    const segs = 16;
    for (const side of [-width * 0.36, width * 0.36]) {
      for (let s = 0; s < segs; s++) {
        const t = (s + 0.5) / segs;
        const beam = new THREE.BoxGeometry(0.08, 0.11, (span / segs) * 1.1);
        beam.rotateX(-slopeAt(t));
        beam.translate(side, deckAt(t) - 0.075, (t - 0.5) * span);
        frameParts.push(beam);
      }
    }

    // Handrail posts + curved rail + sill abutments
    const postTs = [0.05, 0.35, 0.65, 0.95];
    const railSegs = 14;
    for (const side of [-width * 0.47, width * 0.47]) {
      for (const t of postTs) {
        const py = deckAt(t);
        const post = new THREE.BoxGeometry(0.068, 0.48, 0.068);
        post.translate(side, py + 0.22, (t - 0.5) * span);
        frameParts.push(post);
      }
      for (let s = 0; s < railSegs; s++) {
        const t = 0.05 + ((s + 0.5) / railSegs) * 0.9;
        const rail = new THREE.BoxGeometry(0.052, 0.04, (span * 0.9 / railSegs) * 1.1);
        rail.rotateX(-slopeAt(t));
        rail.translate(side, deckAt(t) + 0.42, (t - 0.5) * span);
        frameParts.push(rail);
      }
    }

    for (const endT of [0.02, 0.98]) {
      const sill = new THREE.BoxGeometry(width + 0.14, 0.16, 0.22);
      sill.translate(0, 0.08, (endT - 0.5) * span);
      frameParts.push(sill);
    }

    // Bronze-capped giboshi finials on end posts
    const finialParts: THREE.BufferGeometry[] = [];
    for (const side of [-width * 0.47, width * 0.47]) {
      for (const t of [0.05, 0.95]) {
        const fin = new THREE.SphereGeometry(0.044, 10, 8);
        fin.scale(0.9, 1.35, 0.9);
        fin.translate(side, deckAt(t) + 0.49, (t - 0.5) * span);
        finialParts.push(fin);
      }
    }

    const deck = mergeGeometries(plankParts, false);
    const frame = mergeGeometries(frameParts, false);
    const finials = mergeGeometries(finialParts, false);
    for (const g of [...plankParts, ...frameParts, ...finialParts]) g.dispose();
    deck.computeVertexNormals();
    frame.computeVertexNormals();
    finials.computeVertexNormals();
    return [deck, frame, finials];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const deckMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x8e7257).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.024,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(deckMat, textures, agingUniform, {
    mossBias: 0.5,
    dampHeight: 0.18,
  });

  const frameMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5b4635),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.026,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(frameMat, textures, agingUniform, {
    mossBias: 0.65,
    dampHeight: 0.24,
    waterlineWetBand: true,
  });

  const bronzeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4b4a3a),
    roughness: 0.36,
    metalness: 0.65,
    envMapIntensity: 0.45,
  });

  const deckM = new THREE.Mesh(geometries[0], deckMat);
  deckM.castShadow = true;
  deckM.receiveShadow = true;
  const frameM = new THREE.Mesh(geometries[1], frameMat);
  frameM.castShadow = true;
  frameM.receiveShadow = true;
  const finM = new THREE.Mesh(geometries[2], bronzeMat);
  finM.castShadow = true;
  group.add(deckM, frameM, finM);

  attachGroupLifecycle(
    group,
    agingUniform,
    [deckMat, frameMat, bronzeMat],
    release,
    cacheKey,
  );
  return group;
}
