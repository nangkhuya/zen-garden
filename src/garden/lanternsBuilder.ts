import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeLanternLightFactor } from './lightingMath';
import { fbm3D } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import { groundHeightAt } from './terrainMath';
import type { LanternLightMode } from './types';

export interface LanternsRig {
  group: THREE.Group;
  update: (elapsed: number, timeOfDay: number, lanternMode?: LanternLightMode) => void;
  dispose: () => void;
}

/**
 * Adds subtle organic carved stone imperfection to a primitive geometry
 * and welds vertices cleanly for weathered granite shading.
 */
function weatherGraniteGeometry(raw: THREE.BufferGeometry, seed: number, amp = 0.018): THREE.BufferGeometry {
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm3D(x * 6.5 + seed, y * 6.5 - seed * 0.3, z * 6.5 + seed * 0.7, 3);
    pos.setXYZ(i, x + n * amp, y + n * amp * 0.55, z + n * amp);
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

/**
 * Curved hexagonal stone lantern roof (kasa) with gently upturned eaves corners.
 */
function createLanternRoofGeometry(radius: number, height: number, seed: number): THREE.BufferGeometry {
  const raw = new THREE.ConeGeometry(radius, height, 6, 3);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const rNorm = Math.min(1, r / radius);
    // Concave Japanese roof curve + upturned eaves corners
    const sag = -Math.sin(rNorm * Math.PI) * height * 0.18 + Math.pow(rNorm, 2.8) * height * 0.14;
    const n = fbm3D(x * 5.0 + seed, y * 5.0, z * 5.0 - seed, 2) * 0.012;
    pos.setXYZ(i, x + n, y + sag + n * 0.4, z + n);
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

export function createLanternsRig(textures: ProceduralTexturePack): LanternsRig {
  const group = new THREE.Group();
  group.name = 'StoneLanterns';

  const disposables: Array<{ dispose: () => void }> = [];

  const graniteMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x9a968b),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.9,
    metalness: 0.02,
    envMapIntensity: 0.2,
  });

  // Noise-based moss on upward-facing lantern caps & damp stone bases
  graniteMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMossTex = { value: textures.mossAlbedo };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vLanWorldPos;
        varying vec3 vLanWorldNormal;
        varying vec3 vLanLocalPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vLanLocalPos = position;
        vec4 lWp = modelMatrix * vec4(transformed, 1.0);
        vLanWorldPos = lWp.xyz;
        vLanWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMossTex;
        varying vec3 vLanWorldPos;
        varying vec3 vLanWorldNormal;
        varying vec3 vLanLocalPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float upDot = clamp(vLanWorldNormal.y, 0.0, 1.0);
        float noiseMask = sin(vLanWorldPos.x * 11.0 + vLanWorldPos.z * 9.0) * 0.5 + 0.5;
        float fineMask = sin(vLanWorldPos.x * 23.0 - vLanWorldPos.y * 17.0 + vLanWorldPos.z * 19.0) * 0.5 + 0.5;
        float topMoss = smoothstep(0.32, 0.78, upDot) * smoothstep(0.28, 0.78, noiseMask * 0.65 + fineMask * 0.35);
        float baseDamp = 1.0 - smoothstep(-0.15, 0.35, vLanWorldPos.y - 0.15);
        vec3 mossCol = texture2D(uMossTex, vLanWorldPos.xz * 1.4).rgb;
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol * 1.08, clamp(topMoss * 0.82 + baseDamp * 0.35, 0.0, 0.86));`,
      );
  };
  disposables.push(graniteMat);

  // Warm HDR emissive core inside firebox (triggers light UnrealBloomPass glow)
  const flameCoreMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffdca8),
    emissive: new THREE.Color(0xff9b38),
    emissiveIntensity: 3.4,
    roughness: 0.4,
    metalness: 0.0,
  });
  disposables.push(flameCoreMat);

  // Soft procedural radial halo texture so subtle warm bloom is visible on all GPUs
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hCtx = haloCanvas.getContext('2d')!;
  const hGrad = hCtx.createRadialGradient(64, 64, 4, 64, 64, 64);
  hGrad.addColorStop(0, 'rgba(255, 200, 115, 0.72)');
  hGrad.addColorStop(0.35, 'rgba(255, 148, 56, 0.30)');
  hGrad.addColorStop(1, 'rgba(255, 110, 28, 0.0)');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 128, 128);
  const haloTex = new THREE.CanvasTexture(haloCanvas);
  haloTex.colorSpace = THREE.SRGBColorSpace;
  const haloMat = new THREE.SpriteMaterial({
    map: haloTex,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0.65,
  });
  disposables.push(haloTex, haloMat);

  const lanternLights: Array<{ light: THREE.PointLight; baseIntensity: number; phase: number }> = [];
  const halos: THREE.Sprite[] = [];

  const addBoxMember = (
    parent: THREE.Group,
    geom: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    rotY = 0,
    mat: THREE.Material = graniteMat,
  ) => {
    const m = new THREE.Mesh(geom, mat);
    m.position.set(x, y, z);
    m.rotation.y = rotY;
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // --- Lantern 1: Yukimi-dōrō (low 4-legged snow-viewing lantern near far end of bridge) ---
  {
    const lx = -1.12;
    const lz = -0.58;
    const ly = groundHeightAt(lx, lz) - 0.02;
    const yukimi = new THREE.Group();
    yukimi.position.set(lx, ly, lz);
    yukimi.rotation.y = 0.25;
    group.add(yukimi);

    const legGeom = weatherGraniteGeometry(new THREE.CylinderGeometry(0.042, 0.058, 0.26, 6, 2), 11.2, 0.01);
    const chudaiGeom = weatherGraniteGeometry(new THREE.CylinderGeometry(0.22, 0.16, 0.09, 6, 2), 14.7, 0.014);
    const pillarGeom = weatherGraniteGeometry(new THREE.BoxGeometry(0.038, 0.16, 0.038, 1, 2, 1), 17.3, 0.006);
    const kasaGeom = createLanternRoofGeometry(0.36, 0.20, 21.5);
    const hojuGeom = weatherGraniteGeometry(new THREE.SphereGeometry(0.055, 8, 6), 25.1, 0.008);
    const coreGeom = new THREE.CylinderGeometry(0.068, 0.068, 0.12, 8);
    disposables.push(legGeom, chudaiGeom, pillarGeom, kasaGeom, hojuGeom, coreGeom);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const leg = addBoxMember(yukimi, legGeom, Math.cos(a) * 0.12, 0.12, Math.sin(a) * 0.12);
      leg.rotation.z = Math.cos(a) * 0.22;
      leg.rotation.x = -Math.sin(a) * 0.22;
    }
    addBoxMember(yukimi, chudaiGeom, 0, 0.25, 0);

    // Firebox pillars & warm inner glow
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addBoxMember(yukimi, pillarGeom, Math.cos(a) * 0.105, 0.37, Math.sin(a) * 0.105, a);
    }
    const core1 = new THREE.Mesh(coreGeom, flameCoreMat);
    core1.position.set(0, 0.37, 0);
    yukimi.add(core1);

    const halo1 = new THREE.Sprite(haloMat);
    halo1.position.set(0, 0.37, 0);
    halo1.scale.set(0.78, 0.78, 0.78);
    yukimi.add(halo1);
    halos.push(halo1);

    addBoxMember(yukimi, kasaGeom, 0, 0.54, 0, Math.PI / 6);
    const hoju1 = addBoxMember(yukimi, hojuGeom, 0, 0.65, 0);
    hoju1.scale.set(0.95, 1.35, 0.95);

    const pt1 = new THREE.PointLight(0xff9c3c, 1.45, 4.5, 1.8);
    pt1.position.set(0, 0.37, 0);
    yukimi.add(pt1);
    lanternLights.push({ light: pt1, baseIntensity: 1.45, phase: 0.4 });
  }

  // --- Lantern 2: Tachidōrō / Kasuga (tall pedestal granite lantern on right bank) ---
  {
    const lx = 2.28;
    const lz = -0.05;
    const ly = groundHeightAt(lx, lz) - 0.04;
    const tall = new THREE.Group();
    tall.position.set(lx, ly, lz);
    tall.rotation.y = -0.35;
    group.add(tall);

    const kisoGeom = weatherGraniteGeometry(new THREE.CylinderGeometry(0.18, 0.23, 0.14, 6, 2), 31.4, 0.015);
    const saoGeom = weatherGraniteGeometry(new THREE.CylinderGeometry(0.088, 0.102, 0.62, 8, 4), 35.8, 0.012);
    const chudaiGeom = weatherGraniteGeometry(new THREE.CylinderGeometry(0.21, 0.13, 0.11, 6, 2), 39.2, 0.014);
    const pillarGeom = weatherGraniteGeometry(new THREE.BoxGeometry(0.04, 0.19, 0.04, 1, 2, 1), 42.6, 0.006);
    const kasaGeom = createLanternRoofGeometry(0.32, 0.21, 47.1);
    const hojuGeom = weatherGraniteGeometry(new THREE.SphereGeometry(0.052, 8, 6), 51.3, 0.008);
    const coreGeom = new THREE.CylinderGeometry(0.066, 0.066, 0.14, 8);
    disposables.push(kisoGeom, saoGeom, chudaiGeom, pillarGeom, kasaGeom, hojuGeom, coreGeom);

    addBoxMember(tall, kisoGeom, 0, 0.07, 0);
    addBoxMember(tall, saoGeom, 0, 0.44, 0);
    addBoxMember(tall, chudaiGeom, 0, 0.79, 0);

    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      addBoxMember(tall, pillarGeom, Math.cos(a) * 0.105, 0.93, Math.sin(a) * 0.105, a);
    }
    const core2 = new THREE.Mesh(coreGeom, flameCoreMat);
    core2.position.set(0, 0.93, 0);
    tall.add(core2);

    const halo2 = new THREE.Sprite(haloMat);
    halo2.position.set(0, 0.93, 0);
    halo2.scale.set(0.86, 0.86, 0.86);
    tall.add(halo2);
    halos.push(halo2);

    addBoxMember(tall, kasaGeom, 0, 1.11, 0, Math.PI / 6);
    const hoju2 = addBoxMember(tall, hojuGeom, 0, 1.23, 0);
    hoju2.scale.set(0.9, 1.38, 0.9);

    const pt2 = new THREE.PointLight(0xff9c3c, 1.65, 5.2, 1.8);
    pt2.position.set(0, 0.93, 0);
    tall.add(pt2);
    lanternLights.push({ light: pt2, baseIntensity: 1.65, phase: 2.3 });
  }

  return {
    group,
    update: (elapsed: number, timeOfDay: number, lanternMode: LanternLightMode = 'auto') => {
      const lf = computeLanternLightFactor(timeOfDay, lanternMode);
      const isLit = lf > 0.01;
      for (const h of halos) h.visible = isLit;
      if (!isLit) {
        flameCoreMat.emissiveIntensity = 0;
        for (const item of lanternLights) {
          item.light.visible = false;
          item.light.intensity = 0;
        }
        return;
      }

      const flickerA = Math.sin(elapsed * 5.7) * 0.055 + Math.sin(elapsed * 13.1) * 0.03;
      flameCoreMat.emissiveIntensity = (3.2 + flickerA * 4.5) * lf;
      haloMat.opacity = Math.min(0.88, (0.52 + flickerA * 0.8) * lf);

      for (const item of lanternLights) {
        item.light.visible = true;
        const f =
          1.0 +
          Math.sin(elapsed * 6.3 + item.phase) * 0.06 +
          Math.sin(elapsed * 14.9 + item.phase * 1.7) * 0.035;
        item.light.intensity = item.baseIntensity * f * lf;
      }
    },
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
