import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
} from './proceduralBuilders';

function sculptAngularStone(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
  detail = 3,
  taperTop = 0.28,
  flattenBase = true,
): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(0.5, detail);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * rx;
    let y = pos.getY(i) * ry;
    let z = pos.getZ(i) * rz;

    const hNorm = Math.max(0, Math.min(1, y / Math.max(0.05, ry) + 0.5));
    const taper = 1 - hNorm * taperTop;
    x *= taper;
    z *= taper;

    const n = fbm3D(x * 2.6 + seed, y * 2.1 - seed * 0.4, z * 2.6 + seed * 0.7, 4);
    const strata = Math.sin(y * 11.0 + x * 4.5 + seed) * 0.05;
    const ridge = Math.abs(fbm3D(x * 5.2 - seed, y * 4.0, z * 5.2 + seed, 2)) * 0.14;
    const factor = 1 + n * 0.34 + strata - ridge;

    x *= factor;
    y *= 1 + n * 0.16;
    z *= factor;

    if (flattenBase && y < -ry * 0.36) {
      y = -ry * 0.36 + (y + ry * 0.36) * 0.2;
    }
    pos.setXYZ(i, x, y, z);
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeBoundingBox();
  if (welded.boundingBox) {
    welded.translate(0, -welded.boundingBox.min.y, 0);
  }
  welded.computeVertexNormals();
  return welded;
}

// ============================================================================
// 1. TATEISHI — Upright Vertical Stone (立石, h 0.6–1.8 m, mossy base)
// ============================================================================
export function buildTateishiStone(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const cacheKey = `tateishi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 610 + variant * 39.2;
    const height = [1.18, 1.46, 0.92, 1.32][variant];
    const widthX = [0.46, 0.42, 0.48, 0.38][variant];
    const widthZ = [0.38, 0.36, 0.42, 0.44][variant];
    const main = sculptAngularStone(widthX, height, widthZ, vSeed, 3, 0.38, true);

    // Subtle secondary basal rock shoulder for grounded stability
    const shoulder = sculptAngularStone(
      widthX * 0.72,
      height * 0.34,
      widthZ * 0.74,
      vSeed + 17.5,
      2,
      0.22,
      true,
    );
    shoulder.translate(widthX * 0.34, 0, widthZ * 0.18);

    const merged = mergeGeometries([main, shoulder], false);
    main.dispose();
    shoulder.dispose();
    merged.computeBoundingBox();
    if (merged.boundingBox) merged.translate(0, -merged.boundingBox.min.y, 0);
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const tonePalette = [0x87847a, 0x7c7a71, 0x928c80, 0x737673];
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(tonePalette[variant]).offsetHSL(
      0,
      0,
      seededRange(rng, -0.05, 0.05),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.036,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 0.85,
    dampHeight: 0.48,
    mossColorHex: 0x456628,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.92, 1.08),
    seededRange(rng, 0.9, 1.12),
    seededRange(rng, 0.92, 1.08),
  );
  mesh.rotation.set(
    seededRange(rng, -0.06, 0.06),
    0,
    seededRange(rng, -0.07, 0.07),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 2. FUSHIISHI — Flat Lying Stone (伏石, w 0.8–1.5 m)
// ============================================================================
export function buildFushiishiStone(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const cacheKey = `fushiishi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 650 + variant * 44.7;
    const rx = [1.18, 1.38, 0.96, 1.28][variant];
    const ry = [0.34, 0.28, 0.38, 0.32][variant];
    const rz = [0.76, 0.68, 0.84, 0.72][variant];
    const stone = sculptAngularStone(rx, ry, rz, vSeed, 3, 0.14, true);
    return [stone];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color([0x8a867c, 0x7d7c73, 0x948d80, 0x747672][variant]).offsetHSL(
      0,
      0,
      seededRange(rng, -0.05, 0.05),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.032,
    roughness: 0.89,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, {
    mossBias: 1.15,
    dampHeight: 0.18,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.92, 1.09),
    seededRange(rng, 0.9, 1.08),
    seededRange(rng, 0.92, 1.09),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 3. SANZON-SEKI — Asymmetric Triad Rock Group (三尊石)
// ============================================================================
export function buildSanzonSeki(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `sanzon-seki:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 710 + variant * 53.3;
    const mirror = variant === 1 ? -1 : 1;

    // 0: Tall central stone (Chuozon / Buddha stone)
    const center = sculptAngularStone(0.56, 1.28, 0.48, vSeed + 1.1, 3, 0.34, true);
    center.rotateZ(mirror * 0.06);
    center.translate(-0.08 * mirror, 0, -0.14);

    // 1: Medium flanking stone (left/right attendant, broader and lower)
    const flankA = sculptAngularStone(0.62, 0.68, 0.50, vSeed + 7.4, 3, 0.24, true);
    flankA.rotateY(0.45 * mirror);
    flankA.rotateZ(-0.14 * mirror);
    flankA.translate(-0.66 * mirror, 0, 0.16);

    // 2: Lower reclining companion stone (opposite side, asymmetric balance)
    const flankB = sculptAngularStone(0.74, 0.44, 0.56, vSeed + 15.9, 3, 0.16, true);
    flankB.rotateY(-0.55 * mirror);
    flankB.translate(0.62 * mirror, 0, 0.26);

    // 3: Subtle mossy soil collar uniting the triad base
    const moundRaw = new THREE.CylinderGeometry(1.18, 1.32, 0.12, 18, 2);
    const mPos = moundRaw.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      const mx = mPos.getX(i);
      const my = mPos.getY(i);
      const mz = mPos.getZ(i);
      const r = Math.hypot(mx, mz);
      const n = fbm3D(mx * 1.8 + vSeed, 0, mz * 1.8 - vSeed, 2);
      const dome = my > 0 ? Math.max(0, (1 - r / 1.32) * 0.08) + n * 0.025 : -0.06;
      mPos.setXYZ(i, mx * (1 + n * 0.12), dome, mz * (0.85 + n * 0.12));
    }
    const mound = mergeVertices(moundRaw, 1e-4);
    moundRaw.dispose();
    mound.computeBoundingBox();
    if (mound.boundingBox) mound.translate(0, -mound.boundingBox.min.y, 0);
    mound.computeVertexNormals();

    return [center, flankA, flankB, mound];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x858278 : 0x7e7f77).offsetHSL(
      0,
      0,
      seededRange(rng, -0.05, 0.05),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.036,
    roughness: 0.9,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(matSafe(stoneMat), textures, agingUniform, {
    mossBias: 1.05,
    dampHeight: 0.34,
  });

  const mossSoilMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4b5c30).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.024,
    roughness: 0.93,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.92, 1.08),
    seededRange(rng, 0.92, 1.08),
    seededRange(rng, 0.92, 1.08),
  );
  group.add(body);

  for (let i = 0; i < 3; i++) {
    const m = new THREE.Mesh(geometries[i], stoneMat);
    m.castShadow = true;
    m.receiveShadow = true;
    body.add(m);
  }
  const soilMesh = new THREE.Mesh(geometries[3], mossSoilMat);
  soilMesh.receiveShadow = true;
  body.add(soilMesh);

  attachGroupLifecycle(group, agingUniform, [stoneMat, mossSoilMat], release, cacheKey);
  return group;
}

function matSafe(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  return m;
}

// ============================================================================
// 4. RIVER PEBBLES — Scatter Cluster (玉砂利 / Sỏi suối)
// ============================================================================
export function buildRiverPebbles(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `river-pebbles:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vRng = mulberry32(810 + variant * 71);
    const parts: THREE.BufferGeometry[] = [];
    const pebblePalette = [
      new THREE.Color(0x8c9092),
      new THREE.Color(0x6d7276),
      new THREE.Color(0xa0988b),
      new THREE.Color(0x5c6165),
      new THREE.Color(0x8e9288),
    ];

    const count = 5;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + seededRange(vRng, -0.4, 0.4);
      const dist = i === 0 ? 0.02 : seededRange(vRng, 0.07, 0.16);
      const r = seededRange(vRng, 0.032, 0.058);
      const g = new THREE.IcosahedronGeometry(r, 1);
      g.scale(
        seededRange(vRng, 1.0, 1.38),
        seededRange(vRng, 0.44, 0.62),
        seededRange(vRng, 0.85, 1.15),
      );
      g.rotateY(seededRange(vRng, 0, Math.PI * 2));
      g.translate(Math.cos(ang) * dist, r * 0.25, Math.sin(ang) * dist);

      const pCol = pebblePalette[i % pebblePalette.length];
      const countVerts = g.attributes.position.count;
      const colors = new Float32Array(countVerts * 3);
      for (let v = 0; v < countVerts; v++) {
        colors[v * 3] = pCol.r;
        colors[v * 3 + 1] = pCol.g;
        colors[v * 3 + 2] = pCol.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      parts.push(g);
    }

    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    merged.computeBoundingBox();
    if (merged.boundingBox) merged.translate(0, -merged.boundingBox.min.y, 0);
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xe5e3dd).offsetHSL(0, 0, seededRange(rng, -0.05, 0.05)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.015,
    vertexColors: true,
    roughness: 0.56,
    metalness: 0.04,
    envMapIntensity: 0.25,
  });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.9, 1.12),
    seededRange(rng, 0.9, 1.12),
    seededRange(rng, 0.9, 1.12),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 5. TOBI-ISHI PATH — Winding Stepping Stone Sequence (飛び石の小径)
//    0.3–0.5 m wide stones, top 3–6 cm above ground, irregular spacing & offsets
// ============================================================================
export function buildTobiIshiPath(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const topHeightCm =
    typeof params.topHeightCm === 'number'
      ? Math.max(3, Math.min(6, params.topHeightCm))
      : 4.5;
  const cacheKey = `tobi-ishi-path:v${variant}:h${Math.round(topHeightCm * 10)}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vRng = mulberry32(910 + variant * 83);
    const stones: THREE.BufferGeometry[] = [];
    const stoneCount = 8;
    const totalSpan = 3.6;
    const targetTopY = topHeightCm * 0.01; // 0.03 - 0.06 m above ground

    for (let i = 0; i < stoneCount; i++) {
      const baseT = i / (stoneCount - 1) - 0.5;
      const z = baseT * totalSpan + seededRange(vRng, -0.06, 0.06);
      // Curved organic path (S-curve / gentle arc, never a straight line)
      const curveX =
        variant === 0
          ? Math.sin(baseT * Math.PI * 1.45) * 0.34
          : variant === 1
            ? (baseT * baseT - 0.15) * 0.95
            : variant === 2
              ? -(baseT * baseT - 0.15) * 0.95
              : Math.sin(baseT * Math.PI * 2.0) * 0.26;
      const x = curveX + (i % 2 === 0 ? 0.09 : -0.09) + seededRange(vRng, -0.05, 0.05);

      const radius = seededRange(vRng, 0.16, 0.24); // 0.32–0.48 m wide
      const raw = new THREE.CylinderGeometry(radius * 0.92, radius * 1.04, 0.09, 14, 2);
      const pos = raw.attributes.position;
      const sSeed = 920 + i * 19.7 + variant * 31;
      for (let v = 0; v < pos.count; v++) {
        const vx = pos.getX(v);
        const vy = pos.getY(v);
        const vz = pos.getZ(v);
        const ang = Math.atan2(vz, vx);
        const lobe =
          1 +
          0.16 * Math.sin(ang * 2 + i * 1.3) +
          0.09 * Math.cos(ang * 3 - variant * 0.8);
        const n = fbm3D(vx * 5.0 + sSeed, vy * 4.0, vz * 5.0 - sSeed, 2);
        const topY = vy > 0.01 ? 0.045 + n * 0.008 : vy + n * 0.01;
        pos.setXYZ(
          v,
          vx * lobe * seededRange(vRng, 0.94, 1.06) + n * 0.015,
          topY,
          vz * lobe + n * 0.015,
        );
      }
      const welded = mergeVertices(raw, 1e-4);
      raw.dispose();
      welded.computeBoundingBox();
      if (welded.boundingBox) {
        // Position stone so top sits 3–6 cm above y=0 (rest of thickness settles cleanly into earth)
        const maxY = welded.boundingBox.max.y;
        welded.translate(x, targetTopY - maxY + 0.035, z);
      }
      welded.rotateY(seededRange(vRng, -0.5, 0.5));
      stones.push(welded);
    }

    const merged = mergeGeometries(stones, false);
    for (const s of stones) s.dispose();
    merged.computeBoundingBox();
    if (merged.boundingBox && merged.boundingBox.min.y < 0) {
      merged.translate(0, -merged.boundingBox.min.y, 0);
    }
    merged.computeVertexNormals();
    return [merged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color([0x7f7d74, 0x747269, 0x868176, 0x6f7069][variant]).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(mat, textures, agingUniform, { mossBias: 0.82, dampHeight: 0.08 });

  const mesh = new THREE.Mesh(geometries[0], mat);
  mesh.scale.set(
    seededRange(rng, 0.95, 1.05),
    1,
    seededRange(rng, 0.95, 1.05),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);

  attachGroupLifecycle(group, agingUniform, [mat], release, cacheKey);
  return group;
}

// ============================================================================
// 6. NOBEDAN — Patterned Paving of Cut + Natural Stones (延段)
// ============================================================================
export function buildNobedanPath(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const cacheKey = `nobedan-path:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vRng = mulberry32(1040 + variant * 67);
    const cutSlabs: THREE.BufferGeometry[] = [];
    const naturalStones: THREE.BufferGeometry[] = [];

    const totalLen = 3.2;
    const rows = 9;
    const pathOffsetX = (t: number) =>
      variant === 0
        ? Math.sin(t * Math.PI * 1.1) * 0.24
        : variant === 1
          ? (t * t - 0.1) * 0.55
          : variant === 2
            ? -(t * t - 0.1) * 0.55
            : Math.sin(t * Math.PI * 1.6) * 0.18;

    for (let r = 0; r < rows; r++) {
      const t = r / (rows - 1) - 0.5;
      const cz = t * totalLen;
      const cx = pathOffsetX(t);
      const yaw =
        variant === 0
          ? Math.cos(t * Math.PI * 1.1) * 0.2
          : variant === 1
            ? t * 0.35
            : variant === 2
              ? -t * 0.35
              : 0.08;

      if (r % 3 === 0) {
        // Large dressed cut rectangular stone slab (kirishi)
        const w = seededRange(vRng, 0.56, 0.72);
        const d = seededRange(vRng, 0.28, 0.36);
        const slab = new THREE.BoxGeometry(w, 0.055, d, 4, 1, 2);
        const pos = slab.attributes.position;
        for (let i = 0; i < pos.count; i++) {
          const n = fbm3D(pos.getX(i) * 8 + r, pos.getY(i) * 6, pos.getZ(i) * 8, 2) * 0.008;
          pos.setXYZ(i, pos.getX(i) + n, pos.getY(i) + n * 0.5, pos.getZ(i) + n);
        }
        slab.rotateY(yaw + seededRange(vRng, -0.08, 0.08));
        slab.translate(cx + seededRange(vRng, -0.05, 0.05), 0.032, cz);
        cutSlabs.push(slab);
      } else {
        // Asymmetric cluster of 2–3 natural irregular stones interlocking with cut slabs
        const subCount = 2 + (r % 2);
        for (let s = 0; s < subCount; s++) {
          const sx = cx + ((s / (subCount - 1 || 1)) - 0.5) * 0.44 + seededRange(vRng, -0.04, 0.04);
          const sz = cz + seededRange(vRng, -0.05, 0.05);
          const rad = seededRange(vRng, 0.11, 0.16);
          const nat = new THREE.CylinderGeometry(rad * 0.9, rad * 1.05, 0.06, 10, 1);
          const pos = nat.attributes.position;
          for (let i = 0; i < pos.count; i++) {
            const vx = pos.getX(i);
            const vz = pos.getZ(i);
            const ang = Math.atan2(vz, vx);
            const warp = 1 + 0.16 * Math.sin(ang * 2 + s + r);
            pos.setX(i, vx * warp);
            pos.setZ(i, vz * (2.0 - warp * 0.95));
          }
          nat.rotateY(seededRange(vRng, 0, Math.PI));
          nat.translate(sx, 0.03, sz);
          naturalStones.push(nat);
        }
      }
    }

    const cutMerged = mergeGeometries(cutSlabs, false);
    const natMerged = mergeGeometries(naturalStones, false);
    for (const c of cutSlabs) c.dispose();
    for (const n of naturalStones) n.dispose();
    cutMerged.computeVertexNormals();
    natMerged.computeVertexNormals();

    // Subtle earthen mortar bed underneath paving stones
    const bed = new THREE.BoxGeometry(0.82, 0.025, totalLen + 0.35, 6, 1, 16);
    const bPos = bed.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const bz = bPos.getZ(i);
      const t = bz / totalLen;
      bPos.setX(i, bPos.getX(i) + pathOffsetX(t));
    }
    bed.translate(0, 0.012, 0);
    bed.computeVertexNormals();

    return [cutMerged, natMerged, bed];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const cutMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x8c8a82).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.018,
    roughness: 0.84,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(cutMat, textures, agingUniform, { mossBias: 0.72, dampHeight: 0.08 });

  const natMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x64655f).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(natMat, textures, agingUniform, { mossBias: 0.9, dampHeight: 0.08 });

  const jointMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x4b5732),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.02,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.12,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.95, 1.05),
    1,
    seededRange(rng, 0.95, 1.05),
  );
  group.add(body);

  const cutMesh = new THREE.Mesh(geometries[0], cutMat);
  cutMesh.castShadow = true;
  cutMesh.receiveShadow = true;
  const natMesh = new THREE.Mesh(geometries[1], natMat);
  natMesh.castShadow = true;
  natMesh.receiveShadow = true;
  const bedMesh = new THREE.Mesh(geometries[2], jointMat);
  bedMesh.receiveShadow = true;
  body.add(bedMesh, cutMesh, natMesh);

  attachGroupLifecycle(group, agingUniform, [cutMat, natMat, jointMat], release, cacheKey);
  return group;
}
