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

function safeMergeGeometries(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(normalized, false);
  for (let i = 0; i < parts.length; i++) {
    if (normalized[i] !== parts[i]) normalized[i].dispose();
  }
  return merged;
}

// Lazy singleton WebAudio context for soft optional shishi-odoshi bamboo clack
let sharedAudioCtx: AudioContext | null = null;
function playSoftBambooClack(): void {
  try {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    if (!sharedAudioCtx) sharedAudioCtx = new Ctor();
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume().catch(() => {});
      return;
    }

    const now = sharedAudioCtx.currentTime;
    const osc = sharedAudioCtx.createOscillator();
    const osc2 = sharedAudioCtx.createOscillator();
    const gain = sharedAudioCtx.createGain();
    const filter = sharedAudioCtx.createBiquadFilter();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(590, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.09);

    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(1180, now);
    osc2.frequency.exponentialRampToValueAtTime(520, now + 0.05);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(720, now);
    filter.Q.setValueAtTime(2.6, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(sharedAudioCtx.destination);

    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.15);
    osc2.stop(now + 0.15);
  } catch {
    // Graceful silent fallback when WebAudio is blocked
  }
}

let sharedMistTexture: THREE.CanvasTexture | null = null;
function getMistSpriteTexture(): THREE.CanvasTexture {
  if (sharedMistTexture) return sharedMistTexture;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, 'rgba(232, 242, 245, 0.52)');
  grad.addColorStop(0.5, 'rgba(210, 228, 232, 0.18)');
  grad.addColorStop(1, 'rgba(200, 220, 226, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  sharedMistTexture = new THREE.CanvasTexture(c);
  sharedMistTexture.colorSpace = THREE.SRGBColorSpace;
  return sharedMistTexture;
}

// ============================================================================
// 1. KAZARI-CHOZUBACHI — Ornamental Basin near Veranda (飾り手水鉢, 0.5–0.9 m)
// ============================================================================
export function buildKazariChozubachi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `kazari-chozubachi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1320 + variant * 31.1;

    // 0: Carved ornamental cylindrical/fluted pedestal basin (height ~0.68 m)
    const profile =
      variant === 1
        ? [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.20, 0.0),
            new THREE.Vector2(0.22, 0.09),
            new THREE.Vector2(0.14, 0.16),
            new THREE.Vector2(0.16, 0.36),
            new THREE.Vector2(0.25, 0.50),
            new THREE.Vector2(0.26, 0.64),
            new THREE.Vector2(0.22, 0.69),
            new THREE.Vector2(0.155, 0.69),
            new THREE.Vector2(0.145, 0.56),
            new THREE.Vector2(0.0, 0.54),
          ]
        : [
            new THREE.Vector2(0.0, 0.0),
            new THREE.Vector2(0.22, 0.0),
            new THREE.Vector2(0.21, 0.12),
            new THREE.Vector2(0.18, 0.38),
            new THREE.Vector2(0.23, 0.58),
            new THREE.Vector2(0.21, 0.68),
            new THREE.Vector2(0.15, 0.68),
            new THREE.Vector2(0.14, 0.54),
            new THREE.Vector2(0.0, 0.52),
          ];
    const segs = variant === 2 ? 8 : 20;
    const rawBasin = new THREE.LatheGeometry(profile, segs);
    const pos = rawBasin.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const n = fbm3D(x * 7 + vSeed, y * 7, z * 7 - vSeed, 2) * (r > 0.15 ? 0.011 : 0.003);
      pos.setXYZ(i, x + n, y + n * 0.4, z + n);
    }
    const basin = mergeVertices(rawBasin, 1e-4);
    rawBasin.dispose();
    basin.computeVertexNormals();

    // 1: Front flat stepping apron stone (mae-ishi) + two side stones
    const apron = new THREE.CylinderGeometry(0.19, 0.21, 0.07, 12);
    apron.scale(1.25, 1, 0.88);
    apron.translate(0, 0.035, 0.30);

    // 2: Clear dark water disc inside carved bowl
    const water = new THREE.CircleGeometry(0.142, 18);
    water.rotateX(-Math.PI / 2);

    // 3: Bamboo ladle (hishaku) resting cleanly across top rim
    const cup = new THREE.CylinderGeometry(0.027, 0.025, 0.052, 10);
    cup.translate(-0.08, 0.715, 0.05);
    const handle = new THREE.CylinderGeometry(0.006, 0.007, 0.38, 6);
    handle.rotateZ(Math.PI / 2);
    handle.rotateY(-0.28);
    handle.translate(0.09, 0.71, 0.0);
    const ladle = mergeGeometries([cup, handle], false);
    cup.dispose();
    handle.dispose();
    ladle.computeVertexNormals();

    return [basin, apron, water, ladle];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 1 ? 0x8e8b81 : 0x7e7b72).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.022,
    roughness: 0.85,
    metalness: 0.02,
    envMapIntensity: 0.22,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, {
    mossBias: 0.78,
    dampHeight: 0.24,
  });

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x133538),
    roughness: 0.05,
    metalness: 0.06,
    clearcoat: 0.92,
    clearcoatRoughness: 0.05,
    envMapIntensity: 0.9,
  });

  const bambooMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x887948),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.012,
    roughness: 0.52,
    metalness: 0.02,
    envMapIntensity: 0.25,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
  );
  group.add(body);

  const basinM = new THREE.Mesh(geometries[0], stoneMat);
  basinM.castShadow = true;
  basinM.receiveShadow = true;
  const apronM = new THREE.Mesh(geometries[1], stoneMat);
  apronM.castShadow = true;
  apronM.receiveShadow = true;
  const waterM = new THREE.Mesh(geometries[2], waterMat);
  waterM.position.y = 0.63;
  waterM.receiveShadow = true;
  const ladleM = new THREE.Mesh(geometries[3], bambooMat);
  ladleM.castShadow = true;
  ladleM.receiveShadow = true;

  body.add(basinM, apronM, waterM, ladleM);
  attachGroupLifecycle(
    group,
    agingUniform,
    [stoneMat, waterMat, bambooMat],
    release,
    cacheKey,
  );
  return group;
}

// ============================================================================
// 2. SHISHI-ODOSHI — Animated Bamboo Deer Scarer (鹿威し)
//    Variant 0: yên tĩnh | Variant 1: có tiếng gõ tre dịu | Variant 2: tre già rêu
// ============================================================================
export function buildShishiOdoshi(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `shishi-odoshi:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    // 0: Base stone slab + wet strike anvil stone at rear
    const baseStone = new THREE.CylinderGeometry(0.24, 0.28, 0.09, 14, 2);
    const bPos = baseStone.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const y = bPos.getY(i);
      const z = bPos.getZ(i);
      const n = fbm3D(x * 7 + 4, y * 5, z * 7 - 2, 2) * 0.014;
      bPos.setXYZ(i, x * 1.15 + n, y + 0.045, z * 1.25 + n);
    }
    baseStone.computeVertexNormals();

    const anvil = new THREE.IcosahedronGeometry(0.085, 2);
    anvil.scale(1.2, 0.72, 1.0);
    anvil.translate(0, 0.11, -0.18);

    const stoneMerged = safeMergeGeometries([baseStone, anvil]);
    baseStone.dispose();
    anvil.dispose();
    stoneMerged.computeVertexNormals();

    // 1: Paired bamboo uprights + tall spout post + angled kakei filler pipe
    const supportParts: THREE.BufferGeometry[] = [];
    for (const side of [-0.075, 0.075]) {
      const post = new THREE.CylinderGeometry(0.022, 0.025, 0.44, 10);
      post.translate(side, 0.25, 0);
      supportParts.push(post);
    }
    const axle = new THREE.CylinderGeometry(0.008, 0.008, 0.19, 8);
    axle.rotateZ(Math.PI / 2);
    axle.translate(0, 0.36, 0);
    supportParts.push(axle);

    const supplyPost = new THREE.CylinderGeometry(0.024, 0.028, 0.66, 10);
    supplyPost.translate(0, 0.34, 0.25);
    supportParts.push(supplyPost);

    const spout = new THREE.CylinderGeometry(0.015, 0.017, 0.22, 10);
    spout.rotateX(Math.PI / 2 + 0.22);
    spout.translate(0, 0.58, 0.17);
    supportParts.push(spout);

    const supports = mergeGeometries(supportParts, false);
    for (const sp of supportParts) sp.dispose();
    supports.computeVertexNormals();

    // 2: Pivoted beveled bamboo rocker tube (origin at pivot axle [0, 0, 0])
    const rocker = new THREE.CylinderGeometry(0.027, 0.030, 0.46, 12, 4);
    rocker.rotateX(Math.PI / 2);
    const rPos = rocker.attributes.position;
    for (let i = 0; i < rPos.count; i++) {
      const rz = rPos.getZ(i);
      const ry = rPos.getY(i);
      // Bevel-cut front pouring mouth (+Z end)
      if (rz > 0.16 && ry > 0) {
        rPos.setZ(i, rz - ry * 1.4);
      }
    }
    rocker.translate(0, 0, -0.02);
    rocker.computeVertexNormals();

    // 3: Thin glistening trickle stream from spout into bamboo mouth
    const trickle = new THREE.CylinderGeometry(0.004, 0.006, 0.22, 6);

    return [stoneMerged, supports, rocker, trickle];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x525552),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.024,
    roughness: 0.58, // damp stone anvil sheen
    metalness: 0.04,
    envMapIntensity: 0.26,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, {
    mossBias: 0.95,
    dampHeight: 0.14,
  });

  const bambooMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(variant === 2 ? 0x7c7448 : 0x6b803f).offsetHSL(
      0,
      0,
      seededRange(rng, -0.04, 0.04),
    ),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.015,
    roughness: 0.48,
    metalness: 0.02,
    envMapIntensity: 0.24,
  });

  const waterStreamMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x9ed2d8),
    roughness: 0.08,
    metalness: 0.0,
    transparent: true,
    opacity: 0.56,
    envMapIntensity: 0.9,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
    seededRange(rng, 0.94, 1.06),
  );
  group.add(body);

  const stoneM = new THREE.Mesh(geometries[0], stoneMat);
  stoneM.castShadow = true;
  stoneM.receiveShadow = true;
  const supM = new THREE.Mesh(geometries[1], bambooMat);
  supM.castShadow = true;
  supM.receiveShadow = true;

  const rockerM = new THREE.Mesh(geometries[2], bambooMat);
  rockerM.position.set(0, 0.36, 0);
  rockerM.castShadow = true;
  rockerM.receiveShadow = true;

  const trickleM = new THREE.Mesh(geometries[3], waterStreamMat);
  trickleM.position.set(0, 0.45, 0.08);

  body.add(stoneM, supM, rockerM, trickleM);

  const phaseOffset = seededRange(rng, 0, 3.0);
  const enableAudio = variant === 1;
  let prevCycle = -1;

  group.userData.updateAnimation = (elapsed: number) => {
    const period = 6.2;
    const tTotal = elapsed + phaseOffset;
    const cycleIdx = Math.floor(tTotal / period);
    const phase = (tTotal % period) / period;

    // 0..0.72: filling, slowly tilting down toward mouth (+Z -> pitch +X)
    // 0.72..0.82: rapid tip forward (+0.58 rad) dumping water
    // 0.82..0.90: snap back (-0.36 rad) and clack on stone anvil
    // 0.90..1.00: gentle bounce settle
    let pitch = -0.34;
    if (phase < 0.72) {
      const k = phase / 0.72;
      pitch = -0.34 + Math.pow(k, 1.8) * 0.44;
      trickleM.scale.set(1, 1, 1);
      trickleM.visible = true;
    } else if (phase < 0.82) {
      const k = (phase - 0.72) / 0.1;
      pitch = 0.10 + Math.sin(k * Math.PI * 0.5) * 0.48;
      trickleM.scale.set(1.6, 1.2, 1.6);
    } else if (phase < 0.90) {
      const k = (phase - 0.82) / 0.08;
      pitch = 0.58 - k * 0.92;
      trickleM.scale.set(1, 1, 1);
    } else {
      const k = (phase - 0.90) / 0.10;
      pitch = -0.34 + Math.sin(k * Math.PI * 2) * 0.06 * (1 - k);
      if (prevCycle !== cycleIdx && k < 0.35) {
        prevCycle = cycleIdx;
        if (enableAudio) playSoftBambooClack();
      }
    }
    rockerM.rotation.x = pitch;
  };

  attachGroupLifecycle(
    group,
    agingUniform,
    [stoneMat, bambooMat, waterStreamMat],
    release,
    cacheKey,
  );
  return group;
}

// ============================================================================
// 3. SMALL WATERFALL — Tiered Rocks, Animated Water Ribbon + Mist (1–2.5 m)
// ============================================================================
export function buildSmallWaterfall(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(2, Math.floor(params.variant || 0)));
  const cacheKey = `small-waterfall:v${variant}`;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1440 + variant * 49.5;
    const rockParts: THREE.BufferGeometry[] = [];
    const specs: Array<[number, number, number, number, number, number]> = [
      // Upper cliff rocks framing spillway
      [-0.46, 0.72, -0.36, 0.36, 0.54, 0.34],
      [0.44, 0.68, -0.34, 0.35, 0.50, 0.33],
      [0.0, 0.62, -0.48, 0.44, 0.48, 0.34],
      // Mid shelf boulders
      [-0.38, 0.34, -0.06, 0.32, 0.30, 0.30],
      [0.39, 0.32, -0.03, 0.33, 0.28, 0.30],
      [0.01, 0.36, -0.18, 0.30, 0.18, 0.24],
      // Lower plunge pool perimeter rocks
      [-0.52, 0.14, 0.32, 0.28, 0.20, 0.26],
      [0.50, 0.15, 0.35, 0.26, 0.20, 0.26],
      [0.0, 0.08, 0.58, 0.48, 0.12, 0.20],
    ];

    for (let idx = 0; idx < specs.length; idx++) {
      const [px, py, pz, sx, sy, sz] = specs[idx];
      const r = new THREE.IcosahedronGeometry(1, 3);
      const pos = r.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i) * sx;
        const vy = pos.getY(i) * sy;
        const vz = pos.getZ(i) * sz;
        const n = fbm3D(vx * 3.4 + vSeed + idx, vy * 3.4, vz * 3.4 - idx, 3);
        const ridge = Math.abs(fbm3D(vx * 5.8 - idx, vy * 4.5, vz * 5.8 + vSeed, 2)) * 0.14;
        const strata = Math.sin(vy * 14.0 + vx * 4.0) * 0.04;
        const f = 1 + n * 0.28 + strata - ridge;
        pos.setXYZ(i, vx * f, vy * (1 + n * 0.16), vz * f);
      }
      r.translate(px, py, pz);
      rockParts.push(r);
    }
    const rocks = mergeVertices(safeMergeGeometries(rockParts), 1e-4);
    for (const rp of rockParts) rp.dispose();
    rocks.computeBoundingBox();
    if (rocks.boundingBox) {
      rocks.translate(0, -rocks.boundingBox.min.y, 0);
    }
    rocks.computeVertexNormals();

    // 1: Tiered cascading water ribbon spline mesh
    const ribbon = new THREE.PlaneGeometry(0.46, 1.38, 8, 22);
    const rbPos = ribbon.attributes.position;
    for (let i = 0; i < rbPos.count; i++) {
      const x = rbPos.getX(i);
      const yOld = rbPos.getY(i); // -0.69 .. +0.69
      const t = Math.max(0, Math.min(1, 1 - (yOld + 0.69) / 1.38)); // 0 top -> 1 bottom
      // Two-tier cascade curve: upper chute -> mid pool -> lower drop
      const y = 1.02 * Math.pow(Math.max(0, 1 - t), 1.15) + 0.08 + Math.sin(t * Math.PI * 3.0) * 0.032;
      const z = -0.34 + t * 0.70 + Math.sin(t * Math.PI * 2.0) * 0.05;
      const spread = 1 + t * 0.42;
      rbPos.setXYZ(i, x * spread, y, z);
    }
    ribbon.computeVertexNormals();

    // 2: Lower splash pool surface
    const pool = new THREE.CircleGeometry(0.52, 20);
    pool.rotateX(-Math.PI / 2);

    return [rocks, ribbon, pool];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };

  const rockMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x78766e).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.034,
    roughness: 0.64,
    metalness: 0.04,
    envMapIntensity: 0.24,
  });
  applyNaturalAgingShader(rockMat, textures, agingUniform, {
    mossBias: 1.2,
    dampHeight: 0.55,
    waterlineWetBand: true,
  });

  const waterTime = { value: 0 };
  const ribbonMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x8bcad2),
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughness: 0.14,
    metalness: 0.02,
    transparent: true,
    opacity: 0.74,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 0.75,
  });
  ribbonMat.onBeforeCompile = (shader) => {
    shader.uniforms.uWfTime = waterTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWfUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvWfUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float uWfTime;\nvarying vec2 vWfUv;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float scroll = vWfUv.y * 10.0 + uWfTime * 3.8;
        float streak1 = sin(vWfUv.x * 26.0 + sin(scroll * 0.7)) * 0.5 + 0.5;
        float streak2 = sin(scroll + vWfUv.x * 14.0) * 0.5 + 0.5;
        float foam = smoothstep(0.55, 0.95, streak1 * 0.55 + streak2 * 0.45);
        float bottomSplash = smoothstep(0.32, 0.0, vWfUv.y) * 0.65;
        diffuseColor.rgb = mix(vec3(0.16, 0.42, 0.46), vec3(0.88, 0.95, 0.96), clamp(foam * 0.7 + bottomSplash, 0.0, 0.92));
        float edgeAlpha = smoothstep(0.0, 0.15, vWfUv.x) * smoothstep(1.0, 0.85, vWfUv.x);
        diffuseColor.a = mix(0.45, 0.88, foam + bottomSplash * 0.4) * edgeAlpha;`,
      );
  };

  const poolMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x13383c),
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughness: 0.08,
    metalness: 0.04,
    transparent: true,
    opacity: 0.82,
    envMapIntensity: 0.85,
  });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.92, 1.08),
    seededRange(rng, 0.92, 1.1),
    seededRange(rng, 0.92, 1.08),
  );
  group.add(body);

  const rockM = new THREE.Mesh(geometries[0], rockMat);
  rockM.castShadow = true;
  rockM.receiveShadow = true;
  const ribbonM = new THREE.Mesh(geometries[1], ribbonMat);
  const poolM = new THREE.Mesh(geometries[2], poolMat);
  poolM.position.set(0, 0.075, 0.34);
  poolM.receiveShadow = true;
  body.add(rockM, ribbonM, poolM);

  // Soft rising mist sprites at plunge pool base
  const mistTex = getMistSpriteTexture();
  const mistMats: THREE.SpriteMaterial[] = [];
  const mistSprites: Array<{ sprite: THREE.Sprite; phase: number; baseX: number }> = [];
  for (let m = 0; m < 6; m++) {
    const sm = new THREE.SpriteMaterial({
      map: mistTex,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    });
    mistMats.push(sm);
    const sp = new THREE.Sprite(sm);
    const bx = ((m / 5) - 0.5) * 0.56;
    sp.position.set(bx, 0.18, 0.36);
    sp.scale.setScalar(0.38);
    body.add(sp);
    mistSprites.push({ sprite: sp, phase: m * 1.1, baseX: bx });
  }

  group.userData.updateAnimation = (elapsed: number) => {
    waterTime.value = elapsed;
    for (const item of mistSprites) {
      const life = ((elapsed * 0.42 + item.phase) % 1 + 1) % 1;
      item.sprite.position.y = 0.14 + life * 0.44;
      item.sprite.position.x = item.baseX + Math.sin(elapsed * 1.3 + item.phase) * 0.08;
      item.sprite.scale.setScalar(0.28 + life * 0.36);
      item.sprite.material.opacity = Math.sin(life * Math.PI) * 0.34;
    }
  };

  attachGroupLifecycle(
    group,
    agingUniform,
    [rockMat, ribbonMat, poolMat, ...mistMats],
    release,
    cacheKey,
  );
  return group;
}

// ============================================================================
// 4. STREAM SEGMENT — Spline Channel with Bed Pebbles & Animated Water
// ============================================================================
export function buildStreamSegment(
  rng: () => number,
  params: ObjectBuildParams,
  textures: ProceduralTexturePack,
): THREE.Group {
  const variant = Math.max(0, Math.min(3, Math.floor(params.variant || 0)));
  const cacheKey = `stream-segment:v${variant}`;

  const centerOffsetX = (t: number) =>
    variant === 0
      ? Math.sin(t * Math.PI * 1.5) * 0.38
      : variant === 1
        ? (t * t - 0.1) * 0.65
        : variant === 2
          ? -(t * t - 0.1) * 0.65
          : Math.sin(t * Math.PI * 2.0) * 0.24;

  const { geometries, release } = acquireVariantGeometries(cacheKey, () => {
    const vSeed = 1540 + variant * 37.9;
    const len = 3.2;

    // 0: Water surface ribbon along spline
    const waterRibbon = new THREE.PlaneGeometry(0.74, len, 8, 28);
    waterRibbon.rotateX(-Math.PI / 2);
    const wPos = waterRibbon.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const x = wPos.getX(i);
      const z = wPos.getZ(i);
      const t = z / len;
      wPos.setXYZ(i, x + centerOffsetX(t), 0.065, z);
    }
    waterRibbon.computeVertexNormals();

    // 1: Pebbled earthen stream bed trough
    const bed = new THREE.PlaneGeometry(1.18, len + 0.12, 12, 28);
    bed.rotateX(-Math.PI / 2);
    const bPos = bed.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const x = bPos.getX(i);
      const z = bPos.getZ(i);
      const t = z / len;
      const bankDist = Math.min(1, Math.abs(x) / 0.56);
      const y = bankDist * bankDist * 0.11;
      bPos.setXYZ(i, x + centerOffsetX(t), y, z);
    }
    bed.computeVertexNormals();

    // 2: Mossy bank border rocks + submerged rounded river pebbles on bed
    const stones: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const t = i / 15 - 0.5;
      const z = t * len;
      const cx = centerOffsetX(t);
      const side = i % 2 === 0 ? -1 : 1;
      const bx = cx + side * (0.44 + Math.sin(i * 2.3 + variant) * 0.08);
      const br = 0.12 + (i % 3) * 0.04;
      const r = new THREE.IcosahedronGeometry(br, 1);
      r.scale(1.25, 0.72, 1.05);
      r.rotateY(i * 0.9);
      r.translate(bx, 0.08, z);
      stones.push(r);
    }
    for (let p = 0; p < 22; p++) {
      const t = p / 21 - 0.5;
      const z = t * (len * 0.92);
      const cx = centerOffsetX(t) + Math.sin(p * 4.1 + vSeed) * 0.22;
      const pr = 0.035 + (p % 4) * 0.012;
      const peb = new THREE.IcosahedronGeometry(pr, 1);
      peb.scale(1.2, 0.52, 0.95);
      peb.rotateY(p * 1.4);
      peb.translate(cx, 0.025, z);
      stones.push(peb);
    }
    const stonesMerged = mergeGeometries(stones, false);
    for (const s of stones) s.dispose();
    stonesMerged.computeVertexNormals();

    return [waterRibbon, bed, stonesMerged];
  });

  const group = new THREE.Group();
  const agingUniform = { value: params.aging };
  const streamTime = { value: 0 };

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x164a4d),
    normalMap: textures.waterNormal,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughness: 0.08,
    metalness: 0.02,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    envMapIntensity: 0.85,
  });
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uStTime = streamTime;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vStUv;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvStUv = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uStTime;\nvarying vec2 vStUv;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float flow = vStUv.y * 14.0 - uStTime * 2.4;
        float r1 = sin(flow + vStUv.x * 18.0) * 0.5 + 0.5;
        float r2 = cos(flow * 1.3 - vStUv.x * 24.0) * 0.5 + 0.5;
        float glint = smoothstep(0.68, 0.98, r1 * r2);
        diffuseColor.rgb = mix(vec3(0.06, 0.22, 0.24), vec3(0.62, 0.82, 0.84), glint * 0.45);
        float feather = smoothstep(0.0, 0.18, vStUv.x) * smoothstep(1.0, 0.82, vStUv.x);
        diffuseColor.a = (0.42 + glint * 0.28) * feather;`,
      );
  };

  const bedMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3a4038),
    map: textures.pondBedAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.02,
    roughness: 0.78,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  applyNaturalAgingShader(bedMat, textures, agingUniform, { mossBias: 0.85, dampHeight: 0.12 });

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x555956).offsetHSL(0, 0, seededRange(rng, -0.04, 0.04)),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.48, // wet sheen on stream rocks & pebbles
    metalness: 0.04,
    envMapIntensity: 0.26,
  });
  applyNaturalAgingShader(stoneMat, textures, agingUniform, { mossBias: 1.0, dampHeight: 0.1 });

  const body = new THREE.Group();
  body.scale.set(
    seededRange(rng, 0.95, 1.05),
    1,
    seededRange(rng, 0.95, 1.05),
  );
  group.add(body);

  const bedM = new THREE.Mesh(geometries[1], bedMat);
  bedM.receiveShadow = true;
  const stonesM = new THREE.Mesh(geometries[2], stoneMat);
  stonesM.castShadow = true;
  stonesM.receiveShadow = true;
  const waterM = new THREE.Mesh(geometries[0], waterMat);
  waterM.receiveShadow = true;

  body.add(bedM, stonesM, waterM);
  group.userData.updateAnimation = (elapsed: number) => {
    streamTime.value = elapsed;
  };

  attachGroupLifecycle(
    group,
    agingUniform,
    [waterMat, bedMat, stoneMat],
    release,
    cacheKey,
  );
  return group;
}
