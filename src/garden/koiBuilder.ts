import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createKoiSchool, stepKoiSchool, type KoiAgent, type KoiSpecies } from './koiMath';
import type { ProceduralTexturePack } from './proceduralTextures';

export interface KoiRig {
  group: THREE.Group;
  rebuild: (count: number) => void;
  update: (dt: number, elapsed: number) => void;
  dispose: () => void;
}

/**
 * Builds a smooth tapered 3D koi geometry oriented with snout at +Z (+0.5)
 * and forked tail fin extending toward -Z (-0.76).
 * UV.y runs 0 (snout) -> 1 (tail) to match createKoiSkinTexture.
 */
function createKoiGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // 1. Lofted organic fish torso (snout -> caudal peduncle)
  const zRings = 22;
  const radSegs = 14;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= zRings; r++) {
    const t = r / zRings; // 0 = snout (+0.48), 1 = tail base (-0.48)
    const z = 0.48 - t * 0.96;

    // Classic graceful carp silhouette: rounded snout, plump shoulders at t~0.28, slender tail
    let rx: number;
    let ry: number;
    if (t < 0.28) {
      const u = t / 0.28;
      const profile = Math.pow(Math.sin(u * Math.PI * 0.5), 0.72);
      rx = 0.012 + profile * 0.115;
      ry = 0.012 + profile * 0.105;
    } else {
      const u = (t - 0.28) / 0.72;
      const taper = Math.pow(1 - u, 1.25);
      rx = 0.014 + taper * 0.113;
      ry = 0.022 + taper * 0.095;
    }

    // Slight natural dorsal arch
    const yCenter = Math.sin(t * Math.PI) * 0.016;

    for (let s = 0; s <= radSegs; s++) {
      const u = s / radSegs;
      // Rotate angle so u = 0.5 is top dorsal ridge (+Y)
      const angle = (u - 0.5) * Math.PI * 2;
      const px = Math.sin(angle) * rx;
      const py = Math.cos(angle) * ry + yCenter;
      positions.push(px, py, z);
      uvs.push(u, t * 0.88);
    }
  }

  const stride = radSegs + 1;
  for (let r = 0; r < zRings; r++) {
    for (let s = 0; s < radSegs; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const bodyGeom = new THREE.BufferGeometry();
  bodyGeom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bodyGeom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  bodyGeom.setIndex(indices);
  bodyGeom.computeVertexNormals();
  parts.push(bodyGeom);

  // 2. Sweeping forked caudal tail fin (thin curved vertical fan at z = -0.46 to -0.76)
  const tailGeom = new THREE.PlaneGeometry(0.28, 0.26, 4, 4);
  tailGeom.rotateY(Math.PI / 2);
  const tPos = tailGeom.attributes.position;
  const tUv = tailGeom.attributes.uv;
  for (let i = 0; i < tPos.count; i++) {
    const y = tPos.getY(i); // -0.13 .. +0.13
    const z = tPos.getZ(i); // -0.14 .. +0.14
    const tailT = Math.max(0, Math.min(1, (0.14 - z) / 0.28)); // 0 at attach -> 1 at tip
    const flare = 0.28 + tailT * 1.15;
    // Fork notch at trailing edge center
    const notch = (1 - Math.min(1, Math.abs(y) / 0.13)) * tailT * 0.08;
    tPos.setXYZ(i, Math.sin(y * 9.0) * 0.012 * tailT, y * flare, -0.45 - tailT * 0.29 + notch);
    tUv.setXY(i, 0.5, 0.88 + tailT * 0.1);
  }
  tailGeom.computeVertexNormals();
  parts.push(tailGeom);

  // 3. Paired swept pectoral fins (curved side fans near t ~ 0.26)
  for (const side of [-1, 1]) {
    const pec = new THREE.PlaneGeometry(0.15, 0.11, 3, 2);
    pec.rotateX(-Math.PI / 2);
    const pPos = pec.attributes.position;
    const pUv = pec.attributes.uv;
    for (let i = 0; i < pPos.count; i++) {
      const px = pPos.getX(i); // -0.075 .. +0.075
      const pz = pPos.getZ(i); // -0.055 .. +0.055
      const span = Math.max(0, Math.min(1, (px + 0.075) / 0.15));
      const worldX = side * (0.08 + span * 0.15);
      const worldY = -0.045 - span * 0.025 + Math.sin(span * Math.PI) * 0.012;
      const worldZ = 0.19 - span * 0.11 + pz * (0.45 + span * 0.65);
      pPos.setXYZ(i, worldX, worldY, worldZ);
      pUv.setXY(i, 0.5, 0.92);
    }
    pec.computeVertexNormals();
    parts.push(pec);
  }

  // 4. Slender dorsal crest fin along spine
  const dorsal = new THREE.PlaneGeometry(0.32, 0.09, 5, 2);
  dorsal.rotateY(Math.PI / 2);
  const dPos = dorsal.attributes.position;
  const dUv = dorsal.attributes.uv;
  for (let i = 0; i < dPos.count; i++) {
    const dy = dPos.getY(i);
    const dz = dPos.getZ(i);
    const hNorm = Math.max(0, Math.min(1, (dy + 0.045) / 0.09));
    const zNorm = (0.16 - dz) / 0.32;
    dPos.setXYZ(i, Math.sin(zNorm * Math.PI) * 0.008 * hNorm, 0.085 + hNorm * 0.065 * Math.sin(zNorm * Math.PI * 0.9), dz - 0.02);
    dUv.setXY(i, 0.5, 0.45);
  }
  dorsal.computeVertexNormals();
  parts.push(dorsal);

  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

export function createKoiRig(
  textures: ProceduralTexturePack,
  initialCount: number,
): KoiRig {
  const group = new THREE.Group();
  group.name = 'KoiFishSchool';

  const koiGeom = createKoiGeometry();
  const koiGeomFlipped = koiGeom.clone();
  {
    const uvAttr = koiGeomFlipped.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uvAttr.count; i++) {
      uvAttr.setX(i, 1.0 - uvAttr.getX(i));
    }
    uvAttr.needsUpdate = true;
  }

  const makeKoiMaterial = (map: THREE.Texture, tintHex: number) => {
    const uniforms = {
      uTime: { value: 0 },
      uPhase: { value: 0 },
      uSwimFreq: { value: 4.8 },
    };
    const mat = new THREE.MeshPhysicalMaterial({
      color: tintHex,
      map,
      roughness: 0.24,
      metalness: 0.05,
      clearcoat: 0.7,
      clearcoatRoughness: 0.18,
      side: THREE.DoubleSide,
      envMapIntensity: 0.38,
    });

    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          uniform float uPhase;
          uniform float uSwimFreq;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          // Smooth sinusoidal traveling wave from snout (+0.48) to tail (-0.76)
          float tailFactor = clamp((0.46 - transformed.z) / 1.22, 0.0, 1.0);
          float amp = pow(tailFactor, 1.55) * 0.15;
          float wave = sin(transformed.z * 7.2 + uTime * uSwimFreq + uPhase);
          transformed.x += wave * amp;`,
        );
    };

    return { mat, uniforms };
  };

  const speciesTemplates: Record<KoiSpecies, THREE.Texture> = {
    kohaku: textures.koiKohakuMap,
    yamabuki: textures.koiYamabukiMap,
    utsuri: textures.koiUtsuriMap,
  };

  interface KoiEntry {
    agent: KoiAgent;
    mesh: THREE.Mesh;
    mat: THREE.MeshPhysicalMaterial;
    uniforms: { uTime: { value: number }; uPhase: { value: number }; uSwimFreq: { value: number } };
  }

  let agents: KoiAgent[] = [];
  let entries: KoiEntry[] = [];

  const fishTints = [0xffffff, 0xfff3ea, 0xf4f7fa, 0xfef8ed, 0xfaeef0];

  const buildSchool = (count: number) => {
    const clampedCount = Math.max(8, Math.min(12, count));
    agents = createKoiSchool(clampedCount, 70811);
    entries = [];

    agents.forEach((agent, idx) => {
      const tint = fishTints[idx % fishTints.length];
      const { mat, uniforms } = makeKoiMaterial(speciesTemplates[agent.species], tint);
      uniforms.uPhase.value = agent.phase;
      uniforms.uSwimFreq.value = agent.swimFreq;

      const mesh = new THREE.Mesh(idx % 2 === 1 ? koiGeomFlipped : koiGeom, mat);
      mesh.position.set(agent.x, agent.y, agent.z);
      mesh.scale.setScalar(agent.size);
      // Geometry faces +Z; agent heading 0 points along +X -> yaw = atan2(vx, vz)
      mesh.rotation.y = Math.atan2(agent.vx, agent.vz);
      mesh.castShadow = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = 1; // Render cleanly beneath semi-transparent water surface (renderOrder = 2)
      group.add(mesh);

      entries.push({ agent, mesh, mat, uniforms });
    });
  };

  buildSchool(initialCount);

  return {
    group,
    rebuild: (count: number) => {
      for (const e of entries) {
        group.remove(e.mesh);
        e.mat.dispose();
      }
      buildSchool(count);
    },
    update: (dt: number, elapsed: number) => {
      stepKoiSchool(agents, dt, elapsed);
      for (const e of entries) {
        const a = e.agent;
        e.mesh.position.set(a.x, a.y, a.z);
        const targetYaw = Math.atan2(a.vx, a.vz);
        e.mesh.rotation.y = targetYaw;
        // Subtle body pitch/roll with gentle swimming rhythm
        e.mesh.rotation.z = Math.sin(elapsed * a.swimFreq + a.phase) * 0.04;
        e.uniforms.uTime.value = elapsed;
      }
    },
    dispose: () => {
      for (const e of entries) {
        group.remove(e.mesh);
        e.mat.dispose();
      }
      koiGeom.dispose();
      koiGeomFlipped.dispose();
    },
  };
}
