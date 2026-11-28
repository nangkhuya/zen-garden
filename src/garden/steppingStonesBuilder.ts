import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import { groundHeightAt } from './terrainMath';
import { generateSteppingStonePath } from './vegetationMath';

export interface SteppingStonesRig {
  group: THREE.Group;
  dispose: () => void;
}

/**
 * Creates an organic, flat-topped irregular stepping stone (tobi-ishi) geometry
 * with weathered edges and smooth welded vertex normals.
 */
function createSteppingStoneGeometry(seed: number): THREE.BufferGeometry {
  const raw = new THREE.CylinderGeometry(1.0, 1.06, 1.0, 18, 2);
  const pos = raw.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const radial = Math.hypot(x, z);
    if (radial > 1e-4) {
      const nx = x / radial;
      const nz = z / radial;
      const outlineWarp = fbm3D(nx * 1.45 + seed, y * 0.6, nz * 1.45 - seed * 0.5, 3) * 0.28;
      const chamfer = y > 0.35 ? 0.92 : 1.0;
      pos.setX(i, x * (1 + outlineWarp) * chamfer);
      pos.setZ(i, z * (1 + outlineWarp) * chamfer);
    }
    // Gentle worn top variation
    const topBump =
      y > 0.2 ? fbm3D(x * 1.8 + seed, 0.5, z * 1.8 - seed, 2) * 0.08 : 0;
    pos.setY(i, y + topBump);
  }

  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

function createJointMossGeometry(): THREE.BufferGeometry {
  const raw = new THREE.SphereGeometry(0.068, 7, 5, 0, Math.PI * 2, 0, Math.PI * 0.5);
  const pos = raw.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = fbm3D(x * 7.0 + 1.7, y * 7.0, z * 7.0 - 2.3, 2) * 0.32;
    pos.setXYZ(i, x * (1.25 + n), y * (0.4 + n * 0.25), z * (1.2 + n));
  }
  const welded = mergeVertices(raw, 1e-4);
  raw.dispose();
  welded.computeVertexNormals();
  return welded;
}

export function createSteppingStonesRig(textures: ProceduralTexturePack): SteppingStonesRig {
  const group = new THREE.Group();
  group.name = 'SteppingStonePath';

  const stones = generateSteppingStonePath(51092);
  const stoneGeoms = [
    createSteppingStoneGeometry(7.1),
    createSteppingStoneGeometry(23.4),
    createSteppingStoneGeometry(49.8),
  ];

  const stoneMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x888479),
    map: textures.stoneAlbedo,
    bumpMap: textures.stoneBump,
    bumpScale: 0.025,
    roughness: 0.88,
    metalness: 0.01,
    envMapIntensity: 0.2,
  });

  stoneMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMossTex = { value: textures.mossAlbedo };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vStoneWorldPos;
        varying vec3 vStoneWorldNormal;
        varying float vStoneLocalY;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vStoneLocalY = position.y;
        vec4 sWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          sWp = instanceMatrix * sWp;
        #endif
        sWp = modelMatrix * sWp;
        vStoneWorldPos = sWp.xyz;

        vec3 sWn = objectNormal;
        #ifdef USE_INSTANCING
          sWn = mat3(instanceMatrix) * sWn;
        #endif
        vStoneWorldNormal = normalize(mat3(modelMatrix) * sWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMossTex;
        varying vec3 vStoneWorldPos;
        varying vec3 vStoneWorldNormal;
        varying float vStoneLocalY;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Moss hugs stone sides and perimeter rim while leaving worn centers exposed
        float rimMoss = (1.0 - smoothstep(-0.1, 0.45, vStoneLocalY)) * 0.75;
        float sideMoss = (1.0 - smoothstep(0.6, 0.92, clamp(vStoneWorldNormal.y, 0.0, 1.0))) * 0.6;
        vec3 mossCol = texture2D(uMossTex, vStoneWorldPos.xz * 0.85).rgb;
        float patchMask = smoothstep(0.25, 0.72, sin(vStoneWorldPos.x * 5.2 + vStoneWorldPos.z * 4.7) * 0.5 + 0.5);
        float mBlend = clamp((rimMoss + sideMoss * 0.55) * (0.45 + patchMask * 0.55), 0.0, 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossCol * 1.05, mBlend);`,
      );
  };

  const perVariantCap = Math.ceil(stones.length / 3) + 2;
  const stoneMeshes = stoneGeoms.map((g) => {
    const m = new THREE.InstancedMesh(g, stoneMat, perVariantCap);
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  });

  const rng = mulberry32(92104);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const counts = [0, 0, 0];

  for (const s of stones) {
    const v = s.variant;
    const mesh = stoneMeshes[v];
    const idx = counts[v];
    if (idx >= perVariantCap) continue;

    dummy.position.set(s.x, s.y - s.thickness * 0.32, s.z);
    dummy.rotation.set(s.tiltX, s.rotY, s.tiltZ);
    dummy.scale.set(s.scaleX, s.thickness, s.scaleZ);
    dummy.updateMatrix();
    mesh.setMatrixAt(idx, dummy.matrix);

    color.setHex(0x888378).offsetHSL(
      seededRange(rng, -0.02, 0.02),
      seededRange(rng, -0.03, 0.03),
      seededRange(rng, -0.08, 0.08),
    );
    mesh.setColorAt(idx, color);
    counts[v]++;
  }

  for (let v = 0; v < stoneMeshes.length; v++) {
    stoneMeshes[v].count = counts[v];
    stoneMeshes[v].instanceMatrix.needsUpdate = true;
    const instCol = stoneMeshes[v].instanceColor;
    if (instCol) instCol.needsUpdate = true;
    stoneMeshes[v].computeBoundingSphere();
    group.add(stoneMeshes[v]);
  }

  // Add soft moss cushions tucked into joints between stepping stones
  const jointGeom = createJointMossGeometry();
  const jointMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffffff),
    map: textures.mossAlbedo,
    bumpMap: textures.mossBump,
    bumpScale: 0.02,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.14,
  });

  const maxJointTufts = stones.length * 4;
  const jointMossMesh = new THREE.InstancedMesh(jointGeom, jointMat, maxJointTufts);
  jointMossMesh.receiveShadow = true;
  jointMossMesh.castShadow = false;

  let mCount = 0;
  for (let i = 0; i < stones.length; i++) {
    const s = stones[i];
    for (let k = 0; k < 4 && mCount < maxJointTufts; k++) {
      const ang = (k * Math.PI) / 2 + seededRange(rng, -0.5, 0.5);
      const dist = Math.max(s.scaleX, s.scaleZ) * seededRange(rng, 0.88, 1.16);
      const mx = s.x + Math.cos(ang) * dist;
      const mz = s.z + Math.sin(ang) * dist;
      const my = groundHeightAt(mx, mz);

      dummy.position.set(mx, my - 0.012, mz);
      dummy.rotation.set(0, seededRange(rng, 0, Math.PI * 2), 0);
      const ms = seededRange(rng, 0.72, 1.32);
      dummy.scale.set(ms * seededRange(rng, 0.9, 1.25), ms * 0.75, ms * seededRange(rng, 0.9, 1.25));
      dummy.updateMatrix();
      jointMossMesh.setMatrixAt(mCount, dummy.matrix);

      color.setHex(0x88aa58).offsetHSL(
        seededRange(rng, -0.02, 0.02),
        seededRange(rng, -0.05, 0.06),
        seededRange(rng, -0.08, 0.08),
      );
      jointMossMesh.setColorAt(mCount, color);
      mCount++;
    }
  }
  jointMossMesh.count = mCount;
  jointMossMesh.instanceMatrix.needsUpdate = true;
  if (jointMossMesh.instanceColor) jointMossMesh.instanceColor.needsUpdate = true;
  jointMossMesh.computeBoundingSphere();
  group.add(jointMossMesh);

  return {
    group,
    dispose: () => {
      for (const m of stoneMeshes) m.dispose();
      for (const g of stoneGeoms) g.dispose();
      stoneMat.dispose();
      jointMossMesh.dispose();
      jointGeom.dispose();
      jointMat.dispose();
    },
  };
}
