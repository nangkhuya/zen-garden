import * as THREE from 'three';
import { BRIDGE_ENDPOINTS, BRIDGE_PIER_OBSTACLES } from './koiMath';
import { mulberry32, seededRange } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import { groundHeightAt } from './terrainMath';

export interface BridgeRig {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Small arched wooden plank bridge (taiko-bashi / soribashi) spanning the narrow pond waist.
 * Features weathered cedar planks with tiny gaps, per-plank color variation, curved stringers,
 * submerged timber piers, and simple square handrail posts.
 */
export function createBridgeRig(textures: ProceduralTexturePack): BridgeRig {
  const group = new THREE.Group();
  group.name = 'WoodenArchedBridge';

  const startX = BRIDGE_ENDPOINTS.start.x;
  const startZ = BRIDGE_ENDPOINTS.start.z;
  const endX = BRIDGE_ENDPOINTS.end.x;
  const endZ = BRIDGE_ENDPOINTS.end.z;

  const startY = groundHeightAt(startX, startZ) - 0.015;
  const endY = groundHeightAt(endX, endZ) - 0.015;

  const dx = endX - startX;
  const dz = endZ - startZ;
  const spanLen = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, dz); // local +Z points from start -> end

  const bridgeWidth = 1.06;
  const archHeight = 0.34;

  const bridgeRoot = new THREE.Group();
  bridgeRoot.position.set((startX + endX) * 0.5, 0, (startZ + endZ) * 0.5);
  bridgeRoot.rotation.y = yaw;
  group.add(bridgeRoot);

  const deckYAtT = (t: number): number => {
    const base = startY + (endY - startY) * t;
    const arch = Math.sin(t * Math.PI) * archHeight;
    return base + arch;
  };
  const deckSlopeAtT = (t: number): number => {
    const dBase = endY - startY;
    const dArch = Math.cos(t * Math.PI) * Math.PI * archHeight;
    return Math.atan2(dBase + dArch, spanLen);
  };

  const applyWoodWeathering = (mat: THREE.MeshStandardMaterial) => {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWoodWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          vec4 wWp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wWp = instanceMatrix * wWp;
          #endif
          vWoodWorldPos = (modelMatrix * wWp).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec3 vWoodWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float wStreak = sin(vWoodWorldPos.x * 16.0 + vWoodWorldPos.z * 14.0) * 0.5 + 0.5;
          float dampBase = 1.0 - smoothstep(-0.05, 0.24, vWoodWorldPos.y);
          float mossPatina = smoothstep(0.55, 0.92, sin(vWoodWorldPos.x * 7.2 - vWoodWorldPos.z * 6.5) * 0.5 + 0.5) * 0.22;
          diffuseColor.rgb *= mix(0.88 + wStreak * 0.2, 0.48, dampBase);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.24, 0.12), mossPatina);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          float wRough = sin(vWoodWorldPos.x * 19.0 + vWoodWorldPos.z * 17.0) * 0.5 + 0.5;
          float wDamp = 1.0 - smoothstep(-0.05, 0.22, vWoodWorldPos.y);
          roughnessFactor = mix(mix(0.74, 0.94, wRough), 0.44, wDamp);`,
        );
    };
  };

  const plankMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.026,
    roughness: 0.86,
    metalness: 0.02,
    envMapIntensity: 0.18,
  });
  applyWoodWeathering(plankMat);

  const timberMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x6e5946),
    map: textures.woodAlbedo,
    bumpMap: textures.woodBump,
    bumpScale: 0.028,
    roughness: 0.88,
    metalness: 0.02,
    envMapIntensity: 0.16,
  });
  applyWoodWeathering(timberMat);

  const disposables: Array<{ dispose: () => void }> = [plankMat, timberMat];

  // 1. Individual deck planks with tiny gaps, subtle wear jitter, and per-plank color variation
  const plankCount = 20;
  const plankLen = (spanLen / plankCount) * 0.86;
  const plankGeom = new THREE.BoxGeometry(bridgeWidth, 0.044, plankLen, 4, 1, 2);
  disposables.push(plankGeom);

  const plankMesh = new THREE.InstancedMesh(plankGeom, plankMat, plankCount);
  plankMesh.castShadow = true;
  plankMesh.receiveShadow = true;
  plankMesh.userData.surfaceType = 'floor';

  const rng = mulberry32(31415);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  for (let i = 0; i < plankCount; i++) {
    const t = (i + 0.5) / plankCount;
    const zLocal = (t - 0.5) * spanLen;
    const yLocal = deckYAtT(t) + seededRange(rng, -0.004, 0.004);
    const slope = deckSlopeAtT(t);

    dummy.position.set(seededRange(rng, -0.008, 0.008), yLocal, zLocal);
    dummy.rotation.set(
      -slope + seededRange(rng, -0.012, 0.012),
      seededRange(rng, -0.015, 0.015),
      seededRange(rng, -0.014, 0.014),
    );
    dummy.scale.set(seededRange(rng, 0.985, 1.015), seededRange(rng, 0.92, 1.06), 1.0);
    dummy.updateMatrix();
    plankMesh.setMatrixAt(i, dummy.matrix);

    // Per-plank weathered wood variation (warm silver-cedar to dark damp oak)
    col.setHex(0x9a826c).offsetHSL(
      seededRange(rng, -0.02, 0.025),
      seededRange(rng, -0.08, 0.04),
      seededRange(rng, -0.14, 0.10),
    );
    plankMesh.setColorAt(i, col);
  }
  plankMesh.instanceMatrix.needsUpdate = true;
  if (plankMesh.instanceColor) plankMesh.instanceColor.needsUpdate = true;
  plankMesh.computeBoundingSphere();
  bridgeRoot.add(plankMesh);

  // 2. Two curved longitudinal stringer beams under the planks
  const beamSegs = 18;
  const beamGeom = new THREE.BoxGeometry(0.085, 0.11, (spanLen / beamSegs) * 1.06);
  disposables.push(beamGeom);
  const beamMesh = new THREE.InstancedMesh(beamGeom, timberMat, beamSegs * 2);
  beamMesh.castShadow = true;
  beamMesh.receiveShadow = true;

  let bIdx = 0;
  for (const side of [-1, 1]) {
    const xBeam = side * (bridgeWidth * 0.36);
    for (let s = 0; s < beamSegs; s++) {
      const t = (s + 0.5) / beamSegs;
      const zLocal = (t - 0.5) * spanLen;
      const yLocal = deckYAtT(t) - 0.072;
      const slope = deckSlopeAtT(t);
      dummy.position.set(xBeam, yLocal, zLocal);
      dummy.rotation.set(-slope, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      beamMesh.setMatrixAt(bIdx++, dummy.matrix);
    }
  }
  beamMesh.instanceMatrix.needsUpdate = true;
  beamMesh.computeBoundingSphere();
  bridgeRoot.add(beamMesh);

  // 3. Low curb edge rails + simple square handrail posts & curved top rail
  const postT = [0.06, 0.35, 0.65, 0.94];
  const postHeight = 0.44;
  const postGeom = new THREE.BoxGeometry(0.065, postHeight, 0.065);
  const capGeom = new THREE.BoxGeometry(0.082, 0.028, 0.082);
  disposables.push(postGeom, capGeom);

  const postMesh = new THREE.InstancedMesh(postGeom, timberMat, postT.length * 2);
  const capMesh = new THREE.InstancedMesh(capGeom, timberMat, postT.length * 2);
  postMesh.castShadow = true;
  postMesh.receiveShadow = true;
  capMesh.castShadow = true;

  let pIdx = 0;
  for (const side of [-1, 1]) {
    const xPost = side * (bridgeWidth * 0.48);
    for (let i = 0; i < postT.length; i++) {
      const t = postT[i];
      const zLocal = (t - 0.5) * spanLen;
      const yDeck = deckYAtT(t);

      dummy.position.set(xPost, yDeck + postHeight * 0.46, zLocal);
      dummy.rotation.set(
        seededRange(rng, -0.02, 0.02),
        seededRange(rng, -0.04, 0.04),
        seededRange(rng, -0.02, 0.02),
      );
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postMesh.setMatrixAt(pIdx, dummy.matrix);

      dummy.position.set(xPost, yDeck + postHeight * 0.94, zLocal);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      capMesh.setMatrixAt(pIdx, dummy.matrix);
      pIdx++;
    }
  }
  postMesh.instanceMatrix.needsUpdate = true;
  capMesh.instanceMatrix.needsUpdate = true;
  postMesh.computeBoundingSphere();
  capMesh.computeBoundingSphere();
  bridgeRoot.add(postMesh, capMesh);

  // Curved handrail bars linking the posts (t from 0.06 to 0.94)
  const railSegs = 12;
  const railSpan = spanLen * 0.88;
  const railGeom = new THREE.BoxGeometry(0.046, 0.036, (railSpan / railSegs) * 1.08);
  disposables.push(railGeom);
  const railMesh = new THREE.InstancedMesh(railGeom, timberMat, railSegs * 2);
  railMesh.castShadow = true;
  railMesh.receiveShadow = true;

  let rIdx = 0;
  for (const side of [-1, 1]) {
    const xRail = side * (bridgeWidth * 0.48);
    for (let s = 0; s < railSegs; s++) {
      const t = 0.06 + ((s + 0.5) / railSegs) * 0.88;
      const zLocal = (t - 0.5) * spanLen;
      const yLocal = deckYAtT(t) + postHeight * 0.84;
      const slope = deckSlopeAtT(t);
      dummy.position.set(xRail, yLocal, zLocal);
      dummy.rotation.set(-slope, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      railMesh.setMatrixAt(rIdx++, dummy.matrix);
    }
  }
  railMesh.instanceMatrix.needsUpdate = true;
  railMesh.computeBoundingSphere();
  bridgeRoot.add(railMesh);

  // 4. Submerged wooden pier pilings matching BRIDGE_PIER_OBSTACLES in world space
  const pierGeom = new THREE.CylinderGeometry(0.052, 0.058, 1.15, 8);
  disposables.push(pierGeom);
  const pierMesh = new THREE.InstancedMesh(pierGeom, timberMat, BRIDGE_PIER_OBSTACLES.length);
  pierMesh.castShadow = true;
  pierMesh.receiveShadow = true;

  for (let i = 0; i < BRIDGE_PIER_OBSTACLES.length; i++) {
    const p = BRIDGE_PIER_OBSTACLES[i];
    const bedY = groundHeightAt(p.x, p.z);
    // Project onto bridge span t
    const tProj = Math.max(
      0.15,
      Math.min(0.85, ((p.x - startX) * dx + (p.z - startZ) * dz) / (spanLen * spanLen)),
    );
    const deckUnder = deckYAtT(tProj) - 0.06;
    const h = Math.max(0.4, deckUnder - (bedY - 0.15));
    dummy.position.set(p.x, bedY - 0.15 + h * 0.5, p.z);
    dummy.rotation.set(seededRange(rng, -0.02, 0.02), 0, seededRange(rng, -0.02, 0.02));
    dummy.scale.set(1, h / 1.15, 1);
    dummy.updateMatrix();
    pierMesh.setMatrixAt(i, dummy.matrix);
  }
  pierMesh.instanceMatrix.needsUpdate = true;
  pierMesh.computeBoundingSphere();
  group.add(pierMesh);

  // 5. Timber/stone abutment sills anchoring both bridge ends firmly into the mossy bank
  const abutGeom = new THREE.BoxGeometry(bridgeWidth + 0.14, 0.26, 0.24);
  disposables.push(abutGeom);
  const abutMesh = new THREE.InstancedMesh(abutGeom, timberMat, 2);
  abutMesh.castShadow = true;
  abutMesh.receiveShadow = true;
  for (let i = 0; i < 2; i++) {
    const t = i === 0 ? 0.01 : 0.99;
    const zLocal = (t - 0.5) * spanLen;
    const yLocal = deckYAtT(t) - 0.11;
    dummy.position.set(0, yLocal, zLocal);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    abutMesh.setMatrixAt(i, dummy.matrix);
  }
  abutMesh.instanceMatrix.needsUpdate = true;
  abutMesh.computeBoundingSphere();
  bridgeRoot.add(abutMesh);

  return {
    group,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}
