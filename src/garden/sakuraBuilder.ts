import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { fbm3D, mulberry32, seededRange } from './noise';
import type { ProceduralTexturePack } from './proceduralTextures';
import type { GardenSeason } from './types';
import { generateOrganicTreeSkeleton, type BlossomAnchor, type BranchSegment } from './vegetationMath';

export interface SakuraRig {
  group: THREE.Group;
  rebuild: (blossomCount: number) => void;
  setSeason: (season: GardenSeason) => void;
  update: (elapsed: number, windStrength: number, sunDir: THREE.Vector3, sunColor: THREE.Color) => void;
  dispose: () => void;
}

function buildBranchSegmentGeometry(seg: BranchSegment, seedOffset: number): THREE.BufferGeometry {
  const pts = seg.points;
  const radialSegs = seg.level === 0 ? 10 : seg.level === 1 ? 7 : 5;
  const ringCount = pts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const upFallback = new THREE.Vector3(0, 1, 0);
  const altFallback = new THREE.Vector3(1, 0, 0);
  const tangent = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const binormal = new THREE.Vector3();
  const pCur = new THREE.Vector3();
  const pPrev = new THREE.Vector3();
  const pNext = new THREE.Vector3();

  for (let r = 0; r < ringCount; r++) {
    const t = r / Math.max(1, ringCount - 1);
    pCur.set(pts[r].x, pts[r].y, pts[r].z);

    if (r === 0) {
      pNext.set(pts[1].x, pts[1].y, pts[1].z);
      tangent.subVectors(pNext, pCur).normalize();
    } else if (r === ringCount - 1) {
      pPrev.set(pts[r - 1].x, pts[r - 1].y, pts[r - 1].z);
      tangent.subVectors(pCur, pPrev).normalize();
    } else {
      pPrev.set(pts[r - 1].x, pts[r - 1].y, pts[r - 1].z);
      pNext.set(pts[r + 1].x, pts[r + 1].y, pts[r + 1].z);
      tangent.subVectors(pNext, pPrev).normalize();
    }

    const ref = Math.abs(tangent.y) < 0.9 ? upFallback : altFallback;
    normal.crossVectors(tangent, ref).normalize();
    binormal.crossVectors(tangent, normal).normalize();

    let baseR = seg.startRadius + (seg.endRadius - seg.startRadius) * t;
    // Root buttress flare near trunk base
    if (seg.level === 0 && t < 0.35) {
      const flare = Math.pow(1 - t / 0.35, 2.0) * 0.48;
      baseR *= 1 + flare;
    }

    for (let s = 0; s <= radialSegs; s++) {
      const u = s / radialSegs;
      const angle = u * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const dirX = normal.x * cosA + binormal.x * sinA;
      const dirY = normal.y * cosA + binormal.y * sinA;
      const dirZ = normal.z * cosA + binormal.z * sinA;

      const rootFlute =
        seg.level === 0 && t < 0.42
          ? Math.sin(angle * 5 + seedOffset) * 0.14 * (1 - t / 0.42)
          : 0;
      const barkWarp =
        fbm3D(
          (pCur.x + dirX * baseR) * 2.2 + seedOffset,
          (pCur.y + dirY * baseR) * 2.2,
          (pCur.z + dirZ * baseR) * 2.2,
          2,
        ) * 0.16;

      const radius = Math.max(0.006, baseR * (1 + rootFlute + barkWarp));
      positions.push(pCur.x + dirX * radius, pCur.y + dirY * radius, pCur.z + dirZ * radius);
      uvs.push(u * 2.0, t * (seg.level === 0 ? 4.5 : 2.5));
    }
  }

  const stride = radialSegs + 1;
  for (let r = 0; r < ringCount - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = r * stride + s;
      const b = (r + 1) * stride + s;
      const c = (r + 1) * stride + (s + 1);
      const d = r * stride + (s + 1);
      indices.push(a, b, d);
      indices.push(b, c, d);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  return geom;
}

function buildTreeMeshGeometry(branches: BranchSegment[], seedOffset: number): THREE.BufferGeometry {
  const parts = branches.map((b, idx) => buildBranchSegmentGeometry(b, seedOffset + idx * 0.37));
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

/**
 * Crossed 3-plane blossom cluster card so canopy clouds look soft and volumetric from any angle.
 */
function buildCrossedBlossomClusterGeometry(): THREE.BufferGeometry {
  const planes: THREE.BufferGeometry[] = [];
  const angles: Array<[number, number, number]> = [
    [0.12, 0.0, 0.08],
    [-0.22, Math.PI * 0.36, -0.14],
    [0.24, -Math.PI * 0.34, 0.18],
  ];

  for (const [rx, ry, rz] of angles) {
    const p = new THREE.PlaneGeometry(0.50, 0.50);
    p.rotateX(rx);
    p.rotateY(ry);
    p.rotateZ(rz);
    planes.push(p);
  }

  const merged = mergeGeometries(planes, false);
  for (const p of planes) p.dispose();
  merged.computeVertexNormals();
  return merged;
}

function populateBlossoms(
  mesh: THREE.InstancedMesh,
  anchors: BlossomAnchor[],
  totalCount: number,
): void {
  const rng = mulberry32(77315);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Soft spring sakura petal palette: pure blush white to warm inner pink
  const palette = [
    new THREE.Color(0xfceef1), // bright sakura ivory-blush
    new THREE.Color(0xf9d8e1), // classic soft sakura pink
    new THREE.Color(0xf5c2d1), // deeper blush pink
    new THREE.Color(0xfff7f6), // sunlit petal white
    new THREE.Color(0xf3ccd7), // muted rose-blush
  ];

  const weightSum = anchors.reduce((acc, a) => acc + a.density, 0) || 1;
  let placed = 0;

  for (let i = 0; i < totalCount; i++) {
    // Pick anchor weighted by density
    let rPick = rng() * weightSum;
    let anchor = anchors[0];
    for (let a = 0; a < anchors.length; a++) {
      rPick -= anchors[a].density;
      if (rPick <= 0) {
        anchor = anchors[a];
        break;
      }
    }

    // Organic ellipsoidal cluster spread around twig anchor
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(2 * rng() - 1);
    const rad = Math.pow(rng(), 0.56) * (0.64 * anchor.scale);
    const ox = Math.sin(phi) * Math.cos(theta) * rad * 1.38;
    const oy = Math.cos(phi) * rad * 0.62;
    const oz = Math.sin(phi) * Math.sin(theta) * rad * 1.25;

    dummy.position.set(anchor.x + ox, anchor.y + oy, anchor.z + oz);
    dummy.rotation.set(
      seededRange(rng, -0.65, 0.65),
      seededRange(rng, 0, Math.PI * 2),
      seededRange(rng, -0.65, 0.65),
    );
    const s = seededRange(rng, 0.7, 1.3) * (0.86 + anchor.scale * 0.22);
    dummy.scale.set(s, s * seededRange(rng, 0.85, 1.1), s);
    dummy.updateMatrix();
    mesh.setMatrixAt(placed, dummy.matrix);

    const baseCol = palette[Math.floor(rng() * palette.length)];
    color.copy(baseCol).offsetHSL(
      seededRange(rng, -0.015, 0.015),
      seededRange(rng, -0.04, 0.04),
      seededRange(rng, -0.05, 0.04),
    );
    mesh.setColorAt(placed, color);
    placed++;
  }

  mesh.count = placed;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export function createSakuraRig(
  textures: ProceduralTexturePack,
  initialBlossomCount: number,
): SakuraRig {
  const group = new THREE.Group();
  group.name = 'SakuraTrees';

  // Left & Right large gnarled cherry trees on dry banks arching over the garden
  const leftTree = generateOrganicTreeSkeleton({
    rootX: -5.55,
    rootZ: 1.05,
    leanX: 0.74,
    leanZ: -0.24,
    trunkHeight: 2.35,
    baseRadius: 0.34,
    seed: 1001,
    maxDepth: 3,
  });
  const rightTree = generateOrganicTreeSkeleton({
    rootX: 4.15,
    rootZ: -1.15,
    leanX: -0.68,
    leanZ: 0.14,
    trunkHeight: 2.22,
    baseRadius: 0.32,
    seed: 2002,
    maxDepth: 3,
  });

  const leftGeom = buildTreeMeshGeometry(leftTree.branches, 11.3);
  const rightGeom = buildTreeMeshGeometry(rightTree.branches, 29.7);

  const barkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x8c7b72),
    map: textures.barkAlbedo,
    bumpMap: textures.barkBump,
    bumpScale: 0.05,
    roughness: 0.9,
    metalness: 0.0,
    envMapIntensity: 0.16,
  });

  // World-space micro-variation on cherry bark (lichen flecks, crevice moss, varied roughness)
  barkMat.onBeforeCompile = (shader) => {
    shader.uniforms.uMossTex = { value: textures.mossAlbedo };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBarkWorldPos;
        varying vec3 vBarkWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vBarkWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vBarkWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uMossTex;
        varying vec3 vBarkWorldPos;
        varying vec3 vBarkWorldNormal;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        float bNoise = sin(vBarkWorldPos.x * 7.3 + vBarkWorldPos.y * 5.1) * sin(vBarkWorldPos.z * 6.9 - vBarkWorldPos.y * 3.7);
        float lichen = smoothstep(0.32, 0.85, bNoise * 0.5 + 0.5) * smoothstep(-0.1, 0.65, vBarkWorldNormal.y);
        vec3 mossTint = texture2D(uMossTex, vBarkWorldPos.xz * 1.4).rgb;
        diffuseColor.rgb *= 0.88 + 0.24 * (sin(vBarkWorldPos.y * 14.0 + bNoise * 3.0) * 0.5 + 0.5);
        diffuseColor.rgb = mix(diffuseColor.rgb, mossTint * 0.95, lichen * 0.42);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rBreak = sin(vBarkWorldPos.y * 18.0 + vBarkWorldPos.x * 11.0) * 0.5 + 0.5;
        roughnessFactor = mix(0.78, 0.96, rBreak);`,
      );
  };

  const leftMesh = new THREE.Mesh(leftGeom, barkMat);
  leftMesh.castShadow = true;
  leftMesh.receiveShadow = true;
  const rightMesh = new THREE.Mesh(rightGeom, barkMat);
  rightMesh.castShadow = true;
  rightMesh.receiveShadow = true;
  group.add(leftMesh, rightMesh);

  const allAnchors = [...leftTree.blossomAnchors, ...rightTree.blossomAnchors];
  const clusterGeom = buildCrossedBlossomClusterGeometry();

  const uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
    uSunDirection: { value: new THREE.Vector3(0.4, 0.2, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
  };

  const blossomMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.sakuraBlossomMap,
    alphaTest: 0.22,
    side: THREE.DoubleSide,
    roughness: 0.65,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  blossomMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vBlossomWorldPos;
        varying vec3 vBlossomWorldNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 instOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          instOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float heightFactor = clamp((instOrigin.y - 1.5) * 0.24, 0.15, 1.0);
        float swayPhase = instOrigin.x * 0.85 + instOrigin.z * 0.65 + uTime * (1.25 + uWindStrength * 0.8);
        float swayAmp = (0.018 + uWindStrength * 0.048) * heightFactor * (0.45 + abs(transformed.y) * 1.4);
        transformed.x += sin(swayPhase) * swayAmp;
        transformed.z += cos(swayPhase * 0.82 + 1.1) * swayAmp * 0.75;
        transformed.y += sin(swayPhase * 1.4) * swayAmp * 0.25;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 bWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          bWp = instanceMatrix * bWp;
        #endif
        bWp = modelMatrix * bWp;
        vBlossomWorldPos = bWp.xyz;

        vec3 bWn = objectNormal;
        #ifdef USE_INSTANCING
          bWn = mat3(instanceMatrix) * bWn;
        #endif
        vBlossomWorldNormal = normalize(mat3(modelMatrix) * bWn);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        varying vec3 vBlossomWorldPos;
        varying vec3 vBlossomWorldNormal;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `// Backlit petal translucency + warm golden-hour rim light
        vec3 bViewDir = normalize(cameraPosition - vBlossomWorldPos);
        float forwardScatter = pow(clamp(dot(-bViewDir, uSunDirection), 0.0, 1.0), 2.2);
        float wrapLight = clamp(dot(vBlossomWorldNormal, uSunDirection) * 0.5 + 0.5, 0.0, 1.0);
        float rimGlow = pow(1.0 - abs(dot(vBlossomWorldNormal, bViewDir)), 2.0) * (0.35 + 0.65 * wrapLight);
        vec3 scatterTint = diffuseColor.rgb * uSunColor * (0.28 * wrapLight + 0.72 * forwardScatter + 0.42 * rimGlow);
        outgoingLight += scatterTint;
        #include <opaque_fragment>`,
      );
  };

  let blossomMesh: THREE.InstancedMesh;
  let currentCount = initialBlossomCount;
  let currentSeason: GardenSeason = 'spring';

  const applySeasonToSakura = (season: GardenSeason) => {
    currentSeason = season;
    if (!blossomMesh) return;

    if (season === 'winter') {
      blossomMesh.visible = false;
      return;
    }

    blossomMesh.visible = true;
    const targetMap =
      season === 'spring' ? textures.sakuraBlossomMap : textures.foliageClusterMap;
    if (blossomMat.map !== targetMap) {
      blossomMat.map = targetMap;
      blossomMat.needsUpdate = true;
    }

    const activeCount =
      season === 'spring'
        ? currentCount
        : season === 'summer'
          ? Math.floor(currentCount * 0.85)
          : Math.floor(currentCount * 0.7);
    blossomMesh.count = Math.min(currentCount, activeCount);

    const palette =
      season === 'spring'
        ? [0xfceef1, 0xf9d8e1, 0xf5c2d1, 0xfff7f6, 0xf3ccd7]
        : season === 'summer'
          ? [0x3d682a, 0x4b7934, 0x345b23, 0x57863d]
          : [0xb45c2a, 0xc97b34, 0x9c4822, 0xd8993b];

    const rng = mulberry32(99103);
    const color = new THREE.Color();
    for (let i = 0; i < blossomMesh.count; i++) {
      const hex = palette[Math.floor(rng() * palette.length)];
      color.setHex(hex).offsetHSL(
        seededRange(rng, -0.015, 0.015),
        seededRange(rng, -0.04, 0.04),
        seededRange(rng, -0.05, 0.04),
      );
      blossomMesh.setColorAt(i, color);
    }
    if (blossomMesh.instanceColor) blossomMesh.instanceColor.needsUpdate = true;
  };

  const buildBlossoms = (count: number) => {
    currentCount = count;
    blossomMesh = new THREE.InstancedMesh(clusterGeom, blossomMat, count);
    blossomMesh.castShadow = false;
    blossomMesh.receiveShadow = true;
    populateBlossoms(blossomMesh, allAnchors, count);
    group.add(blossomMesh);
    applySeasonToSakura(currentSeason);
  };

  buildBlossoms(initialBlossomCount);

  return {
    group,
    rebuild: (blossomCount: number) => {
      group.remove(blossomMesh);
      blossomMesh.dispose();
      buildBlossoms(blossomCount);
    },
    setSeason: (season: GardenSeason) => {
      applySeasonToSakura(season);
    },
    update: (
      elapsed: number,
      windStrength: number,
      sunDir: THREE.Vector3,
      sunColor: THREE.Color,
    ) => {
      uniforms.uTime.value = elapsed;
      uniforms.uWindStrength.value = windStrength;
      uniforms.uSunDirection.value.copy(sunDir);
      uniforms.uSunColor.value.copy(sunColor);
    },
    dispose: () => {
      leftGeom.dispose();
      rightGeom.dispose();
      clusterGeom.dispose();
      barkMat.dispose();
      blossomMat.dispose();
      blossomMesh.dispose();
    },
  };
}
