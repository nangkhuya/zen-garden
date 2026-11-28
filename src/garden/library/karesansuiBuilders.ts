import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm2D, fbm3D, seededRange } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { ObjectBuildParams } from './catalogTypes';
import {
  acquireVariantGeometries,
  applyNaturalAgingShader,
  attachGroupLifecycle,
} from './proceduralBuilders';

type RakePattern = 'concentric' | 'parallel' | 'waves';

const rakeNormalCache = new Map<RakePattern, THREE.CanvasTexture>();

function getRakeNormalTexture(pattern: RakePattern): THREE.CanvasTexture {
  const existing = rakeNormalCache.get(pattern);
  if (existing) return existing;

  const size = 512;
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let groove = 0;
      if (pattern === 'parallel') {
        const wobble = Math.sin(u * Math.PI * 2) * 0.012;
        groove = Math.sin((v + wobble) * Math.PI * 44) * 0.5 + 0.5;
      } else if (pattern === 'waves') {
        const wave = Math.sin(u * Math.PI * 6) * 0.055;
        groove = Math.sin((v + wave) * Math.PI * 40) * 0.5 + 0.5;
      } else {
        // Concentric rings around two focal stone points + subtle outer straight border transition
        const d1 = Math.hypot(u - 0.38, v - 0.45);
        const d2 = Math.hypot(u - 0.67, v - 0.56);
        const dMin = Math.min(d1, d2 * 1.1);
        const ringMask = Math.max(0, Math.min(1, 1 - (dMin - 0.22) / 0.22));
        const ringG = Math.sin(dMin * Math.PI * 46) * 0.5 + 0.5;
        const lineG = Math.sin(v * Math.PI * 42) * 0.5 + 0.5;
        groove = lineG * (1 - ringMask) + ringG * ringMask;
      }
      const grain = (fbm2D(u * 64, v * 64, 2) * 0.5 + 0.5) * 0.14;
      height[y * size + x] = groove * 0.86 + grain;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const strength = 2.6;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      const len = Math.hypot(dx, dy, 1) || 1;
      const nx = -dx / len;
      const ny = -dy / len;
      const nz = 1 / len;
      const idx = (y * size + x) * 4;
      img.data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  rakeNormalCache.set(pattern, tex);
  return tex;
}

// ============================================================================
// 1. RAKED GRAVEL PATCH — Karesansui Dry Gravel Bed (枯山水砂紋)
//    Variants: 0 = concentric around stones, 1 = parallel lines, 2 = waves
// ============================================================================
export function buildRakedGravelPatch(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const patterns: RakePattern[] = ['concentric', 'parallel', 'waves'];
  const pattern = patterns[variant];
  const cacheKey = `raked-gravel:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1120 + variant * 41.3;
    const raw = new THREE.CylinderGeometry(1.18, 1.24, 0.045, 36, 2);
    const pos = raw.attributes.position;
    const uv = raw.attributes.uv;

    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const polyMod =
        variant === 1
          ? 1 + 0.08 * Math.cos(ang * 4) + 0.05 * Math.sin(ang * 2 + 0.5)
          : 1 + 0.14 * Math.sin(ang * 3 + vSeed) + 0.08 * Math.cos(ang * 5 - 1.1);
      const n = fbm2D(x * 1.4 + vSeed, z * 1.4 - vSeed, 2) * 0.06;
      x *= polyMod + n;
      z *= (variant === 1 ? 0.82 : 0.9) * (polyMod + n);
      // Taper outer rim down softly into ground
      if (y > 0) {
        const edgeFade = Math.max(0, 1 - Math.pow(r / 1.22, 3));
        y = 0.028 * edgeFade + 0.008;
      } else {
        y = 0.0;
      }
      pos.setXYZ(i, x, y, z);
      uv.setXY(i, x / 2.4 + 0.5, z / 2.2 + 0.5);
    }
    const gravelBed = mergeVertices(raw, 1e-4);
    raw.dispose();
    gravelBed.computeVertexNormals();

    // Two embedded focal rocks for variant 0 (concentric rings)
    const rockA = new THREE.IcosahedronGeometry(0.18, 2);
    const rPosA = rockA.attributes.position;
    for (let i = 0; i < rPosA.count; i++) {
      const rx = rPosA.getX(i) * 1.25;
      const ry = rPosA.getY(i) * 0.92;
      const rz = rPosA.getZ(i) * 0.95;
      const dn = 1 + fbm3D(rx * 5 + 3, ry * 5, rz * 5 - 2, 3) * 0.28;
      rPosA.setXYZ(i, rx * dn, ry * dn, rz * dn);
    }
    rockA.computeVertexNormals();
    rockA.translate(-0.28, 0.12, -0.10);

    const rockB = new THREE.IcosahedronGeometry(0.13, 2);
    const rPosB = rockB.attributes.position;
    for (let i = 0; i < rPosB.count; i++) {
      const rx = rPosB.getX(i) * 1.3;
      const ry = rPosB.getY(i) * 0.65;
      const rz = rPosB.getZ(i) * 1.1;
      const dn = 1 + fbm3D(rx * 5 - 4, ry * 5, rz * 5 + 6, 3) * 0.25;
      rPosB.setXYZ(i, rx * dn, ry * dn, rz * dn);
    }
    rockB.computeVertexNormals();
    rockB.translate(0.39, 0.08, 0.13);

    return [gravelBed, rockA, rockB];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const rakeNormal = getRakeNormalTexture(pattern);

  const gravelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xcbc6b9).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.gravelAlbedo,
    normalMap: rakeNormal,
    normalScale: new THREE.Vector2(1.15, 1.15),
    bumpMap: textures.gravelBump,
    bumpScale: 0.012,
    roughness: 0.88,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });
  applyNaturalAgingShader(gravelMat, textures, agingUniform, {
    mossBias: 0.42,
    dampHeight: 0.025,
  });

  const gravelMesh = new THREE.Mesh(geometries[0], gravelMat);
  gravelMesh.receiveShadow = true;
  group.add(gravelMesh);

  const disposables: Array<{ dispose: () => void }> = [gravelMat];

  if (variant === 0) {
    const stoneMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(0x787971),
      map: textures.stoneAlbedo,
      bumpMap: textures.stoneBump,
      bumpScale: 0.028,
      roughness: 0.9,
      metalness: 0.03,
      envMapIntensity: 0.18,
    });
    applyNaturalAgingShader(stoneMat, textures, agingUniform, {
      mossBias: 1.0,
      dampHeight: 0.14,
    });
    disposables.push(stoneMat);

    const r1 = new THREE.Mesh(geometries[1], stoneMat);
    r1.castShadow = true;
    r1.receiveShadow = true;
    const r2 = new THREE.Mesh(geometries[2], stoneMat);
    r2.castShadow = true;
    r2.receiveShadow = true;
    group.add(r1, r2);
  }

  attachGroupLifecycle(group, agingUniform, disposables, release, cacheKey);
  return group;
}

// ============================================================================
// 2. CRANE / TURTLE ISLAND — 2–4 m Mound with Rocks & Small Pine (鶴島・亀島)
// ============================================================================
export function buildCraneTurtleIsland(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `tsurukame-island:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1240 + variant * 61.7;

    // 0: Irregular earthen/mossy island mound (~2.8 m x 2.2 m)
    const moundRaw = new THREE.CylinderGeometry(0.92, 1.38, 0.48, 28, 5);
    const mPos = moundRaw.attributes.position;
    for (let i = 0; i < mPos.count; i++) {
      let x = mPos.getX(i);
      let y = mPos.getY(i);
      let z = mPos.getZ(i);
      const ang = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      const lobe =
        1 +
        0.18 * Math.sin(ang * 2 + variant * 1.1) +
        0.1 * Math.cos(ang * 3 - vSeed);
      const n = fbm2D(x * 1.1 + vSeed, z * 1.1 - vSeed, 3);
      x *= lobe * 1.12;
      z *= lobe * 0.92;
      if (y > -0.18) {
        const crown = Math.max(0, 1 - Math.pow(r / 1.4, 1.8));
        y = crown * 0.44 + n * 0.08;
      } else {
        y = 0;
      }
      mPos.setXYZ(i, x, y, z);
    }
    const mound = mergeVertices(moundRaw, 1e-4);
    moundRaw.dispose();
    mound.computeBoundingBox();
    if (mound.boundingBox) mound.translate(0, -mound.boundingBox.min.y, 0);
    mound.computeVertexNormals();

    // 1 & 2: Auspicious Island Rocks (Crane upright vs Turtle carapace)
    const rockA = new THREE.IcosahedronGeometry(0.32, 2);
    const rAPos = rockA.attributes.position;
    for (let i = 0; i < rAPos.count; i++) {
      let x = rAPos.getX(i) * (variant === 1 ? 1.4 : 0.82);
      let y = rAPos.getY(i) * (variant === 1 ? 0.85 : 1.72);
      let z = rAPos.getZ(i) * (variant === 1 ? 1.1 : 0.78);
      const dn = 1 + fbm3D(x * 3.5 + vSeed, y * 3.2, z * 3.5, 3) * 0.28;
      x *= dn;
      y *= dn;
      z *= dn;
      rAPos.setXYZ(i, x, y, z);
    }
    rockA.computeVertexNormals();
    rockA.translate(variant === 1 ? -0.15 : -0.45, 0.56, 0.12);

    const rockB = new THREE.IcosahedronGeometry(0.24, 2);
    const rBPos = rockB.attributes.position;
    for (let i = 0; i < rBPos.count; i++) {
      const x = rBPos.getX(i) * 1.45;
      const y = rBPos.getY(i) * 0.68;
      const z = rBPos.getZ(i) * 0.95;
      const dn = 1 + fbm3D(x * 4 - vSeed, y * 4, z * 4, 2) * 0.26;
      rBPos.setXYZ(i, x * dn, y * dn, z * dn);
    }
    rockB.computeVertexNormals();
    rockB.translate(0.55, 0.34, 0.38);

    // 3: Sculpted small gnarled Japanese black pine trunk (TubeGeometry)
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.18, 0.34, -0.08),
      new THREE.Vector3(0.08, 0.72, -0.14),
      new THREE.Vector3(0.26, 1.08, -0.02),
      new THREE.Vector3(0.12, 1.38, 0.14),
    ]);
    const trunk = new THREE.TubeGeometry(trunkCurve, 14, 0.058, 7, false);
    const tPos = trunk.attributes.position;
    for (let i = 0; i < tPos.count; i++) {
      const ty = tPos.getY(i);
      const taper = Math.max(0.35, 1.25 - (ty - 0.34) * 0.72);
      const cx = tPos.getX(i);
      const cz = tPos.getZ(i);
      tPos.setXYZ(i, 0.16 + (cx - 0.16) * taper, ty, (cz) * taper);
    }
    trunk.computeVertexNormals();

    // 4: 3 Layered irregular pine needle cloud pads
    const padCoords: Array<[number, number, number, number]> = [
      [0.10, 1.46, 0.16, 0.42],
      [-0.22, 1.18, -0.06, 0.34],
      [0.42, 1.10, 0.04, 0.32],
    ];
    const padGeoms: THREE.BufferGeometry[] = [];
    for (let p = 0; p < padCoords.length; p++) {
      const [px, py, pz, pr] = padCoords[p];
      const pad = new THREE.IcosahedronGeometry(pr, 2);
      const pPos = pad.attributes.position;
      for (let i = 0; i < pPos.count; i++) {
        const x = pPos.getX(i) * 1.35;
        const y = pPos.getY(i) * 0.46;
        const z = pPos.getZ(i) * 1.15;
        const n = 1 + fbm3D(x * 5 + p * 9, y * 6, z * 5, 2) * 0.25;
        pPos.setXYZ(i, x * n + px, y * n + py, z * n + pz);
      }
      pad.computeVertexNormals();
      padGeoms.push(pad);
    }

    return [mound, rockA, rockB, trunk, ...padGeoms];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const moundMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5d7238).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.032,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(moundMat, textures, agingUniform, {
    mossBias: 1.0,
    dampHeight: 0.2,
    waterlineWetBand: true,
  });

  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x7c7b72).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.032,
    roughness: 0.89,
    metalness: 0.03,
    envMapIntensity: 0.18,
  });
  applyNaturalAgingShader(rockMat, textures, agingUniform, {
    mossBias: 1.1,
    dampHeight: 0.25,
    waterlineWetBand: true,
  });

  const barkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x5c4b40),
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.04,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const pineMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x2d4a26).offsetHSL(seededRange(rng, -0.02, 0.02), 0, seededRange(rng, -0.04, 0.04)),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.035,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.18,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.93, 1.07),
    seededRange(rng, 0.93, 1.07),
    seededRange(rng, 0.93, 1.07),
  );
  group.add(body);

  const moundMesh = new THREE.Mesh(geometries[0], moundMat);
  moundMesh.castShadow = true;
  moundMesh.receiveShadow = true;
  const rAMesh = new THREE.Mesh(geometries[1], rockMat);
  rAMesh.castShadow = true;
  rAMesh.receiveShadow = true;
  const rBMesh = new THREE.Mesh(geometries[2], rockMat);
  rBMesh.castShadow = true;
  rBMesh.receiveShadow = true;
  const trunkMesh = new THREE.Mesh(geometries[3], barkMat);
  trunkMesh.castShadow = true;
  trunkMesh.receiveShadow = true;
  body.add(moundMesh, rAMesh, rBMesh, trunkMesh);

  for (let i = 4; i < geometries.length; i++) {
    const padMesh = new THREE.Mesh(geometries[i], pineMat);
    padMesh.castShadow = true;
    padMesh.receiveShadow = true;
    body.add(padMesh);
  }

  attachGroupLifecycle(
    group,
    agingUniform,
    [moundMat, rockMat, barkMat, pineMat],
    release,
    cacheKey,
  );
  return group;
}
