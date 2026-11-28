import * as THREE from 'three';
import { mulberry32, seededRange } from './noise';
import { WATER_LEVEL, groundHeightAt, pondSignedDistance } from './terrainMath';
import type { GardenSeason } from './types';

export interface PetalsRig {
  group: THREE.Group;
  rebuild: (fallenCount: number, airCount: number) => void;
  setVisible: (visible: boolean) => void;
  setSeason: (season: GardenSeason) => void;
  update: (elapsed: number, windStrength: number, sunDir: THREE.Vector3, sunColor: THREE.Color) => void;
  dispose: () => void;
}

/**
 * Tiny cupped sakura petal geometry (single organic notched oval).
 */
function createSinglePetalGeometry(): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(0.028, 0.036, 2, 2);
  geom.rotateX(-Math.PI / 2);
  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x / 0.014, z / 0.018);
    pos.setY(i, r * r * 0.0035);
  }
  geom.computeVertexNormals();
  return geom;
}

const PETAL_PALETTE = [
  new THREE.Color(0xfceef2),
  new THREE.Color(0xf9d3de),
  new THREE.Color(0xf5c0cf),
  new THREE.Color(0xfff7f6),
];

function populateFallenPetals(mesh: THREE.InstancedMesh, count: number): void {
  const rng = mulberry32(95127);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const scatterFoci = [
    { x: -3.4, z: 0.4, rx: 3.4, rz: 3.2 },
    { x: 2.6, z: 0.2, rx: 3.2, rz: 3.2 },
    { x: -0.6, z: 2.4, rx: 3.6, rz: 3.8 },
    { x: -2.4, z: 5.2, rx: 2.2, rz: 1.8 },
    { x: 4.1, z: 1.5, rx: 2.0, rz: 1.8 },
  ];

  for (let i = 0; i < count; i++) {
    const focus = scatterFoci[i % scatterFoci.length];
    const ang = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.65);
    const x = focus.x + Math.cos(ang) * focus.rx * rad;
    const z = focus.z + Math.sin(ang) * focus.rz * rad;

    const pondDist = pondSignedDistance(x, z);
    const onWater = pondDist < -0.02;
    const groundY = groundHeightAt(x, z);
    const y = onWater ? WATER_LEVEL + 0.005 : groundY + 0.008;

    dummy.position.set(x, y, z);
    dummy.rotation.set(
      onWater ? 0 : seededRange(rng, -0.18, 0.18),
      rng() * Math.PI * 2,
      onWater ? 0 : seededRange(rng, -0.18, 0.18),
    );
    const s = seededRange(rng, 0.72, 1.32);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    const baseCol = PETAL_PALETTE[Math.floor(rng() * PETAL_PALETTE.length)];
    color.copy(baseCol).offsetHSL(seededRange(rng, -0.01, 0.01), 0, seededRange(rng, -0.04, 0.03));
    mesh.setColorAt(i, color);
  }

  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

function populateAirPetals(
  mesh: THREE.InstancedMesh,
  count: number,
  seedAttrOut: Float32Array,
): void {
  const rng = mulberry32(61409);
  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Spawn beneath and between the two sakura canopies
  const canopyZones = [
    { x: -4.2, z: 0.4, rx: 3.4, rz: 3.2 },
    { x: 3.2, z: -0.6, rx: 3.2, rz: 3.2 },
    { x: -0.4, z: 1.2, rx: 4.5, rz: 4.2 },
  ];

  for (let i = 0; i < count; i++) {
    const zone = canopyZones[i % canopyZones.length];
    const ang = rng() * Math.PI * 2;
    const rad = Math.pow(rng(), 0.7);
    const x = zone.x + Math.cos(ang) * zone.rx * rad;
    const z = zone.z + Math.sin(ang) * zone.rz * rad;
    const y = seededRange(rng, 0.4, 4.9);

    dummy.position.set(x, y, z);
    dummy.rotation.set(seededRange(rng, -0.7, 0.7), rng() * Math.PI * 2, seededRange(rng, -0.7, 0.7));
    const s = seededRange(rng, 0.78, 1.32);
    dummy.scale.set(s, s, s);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    const baseCol = PETAL_PALETTE[Math.floor(rng() * PETAL_PALETTE.length)];
    color.copy(baseCol).offsetHSL(seededRange(rng, -0.01, 0.01), 0, seededRange(rng, -0.03, 0.04));
    mesh.setColorAt(i, color);

    // (phase, fallSpeed, flutterRadius, tumbleSpeed)
    seedAttrOut[i * 4 + 0] = seededRange(rng, 0, Math.PI * 2);
    seedAttrOut[i * 4 + 1] = seededRange(rng, 0.22, 0.42);
    seedAttrOut[i * 4 + 2] = seededRange(rng, 0.16, 0.36);
    seedAttrOut[i * 4 + 3] = seededRange(rng, 1.1, 2.5);
  }

  mesh.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();
}

export function createPetalsRig(initialFallenCount: number, initialAirCount: number): PetalsRig {
  const group = new THREE.Group();
  group.name = 'SakuraPetals';

  const fallenGeometry = createSinglePetalGeometry();
  const airGeometry = createSinglePetalGeometry();

  const uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
    uWaterLevel: { value: WATER_LEVEL },
    uSunDirection: { value: new THREE.Vector3(0.4, 0.2, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
  };

  // Resting ground petals & bobbing water petals
  const fallenMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.58,
    metalness: 0.0,
    envMapIntensity: 0.2,
  });

  fallenMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform float uWaterLevel;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 pOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          pOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float isFloating = 1.0 - smoothstep(0.008, 0.025, abs(pOrigin.y - uWaterLevel));
        float drift = sin(uTime * 0.72 + pOrigin.x * 2.1 + pOrigin.z * 1.7) * (0.014 + uWindStrength * 0.032);
        float bob = sin(uTime * 1.6 + pOrigin.x * 3.1 - pOrigin.z * 2.4) * (0.0025 + uWindStrength * 0.003);
        transformed.x += drift * isFloating;
        transformed.z += cos(uTime * 0.62 + pOrigin.z * 1.9) * (0.012 + uWindStrength * 0.025) * isFloating;
        transformed.y += bob * isFloating;`,
      );
  };

  // Airborne drifting sakura petals
  const airMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    side: THREE.DoubleSide,
    roughness: 0.52,
    metalness: 0.0,
    envMapIntensity: 0.24,
  });

  airMaterial.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aPetalMotion;
        uniform float uTime;
        uniform float uWindStrength;
        varying vec3 vAirPetalWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vec3 aOrigin = vec3(0.0);
        #ifdef USE_INSTANCING
          aOrigin = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float ph = aPetalMotion.x;
        float fallSpeed = aPetalMotion.y * (0.8 + uWindStrength * 0.32);
        float swirlRad = aPetalMotion.z * (0.65 + uWindStrength * 1.15);
        float tumble = uTime * aPetalMotion.w + ph;

        // Seamless vertical cycling from canopy (4.9m) down to ground (0.12m)
        float span = 4.78;
        float wrappedY = mod(aOrigin.y - uTime * fallSpeed - 0.12, span) + 0.12;
        float dy = wrappedY - aOrigin.y;

        // Gentle 3D tumble rotation of the petal quad
        float ct = cos(tumble);
        float st = sin(tumble);
        vec3 rotP = vec3(
          transformed.x * ct - transformed.y * st,
          transformed.x * st + transformed.y * ct,
          transformed.z
        );

        float windDriftX = sin(uTime * 0.65 + ph) * swirlRad + sin(uTime * 0.22 + aOrigin.z * 0.4) * uWindStrength * 0.7;
        float windDriftZ = cos(uTime * 0.58 + ph * 1.3) * swirlRad + cos(uTime * 0.19 + aOrigin.x * 0.4) * uWindStrength * 0.45;
        transformed = rotP + vec3(windDriftX, dy, windDriftZ);`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 pWp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          pWp = instanceMatrix * pWp;
        #endif
        vAirPetalWorldPos = (modelMatrix * pWp).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        varying vec3 vAirPetalWorldPos;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 pViewDir = normalize(cameraPosition - vAirPetalWorldPos);
        float pFwd = pow(clamp(dot(-pViewDir, uSunDirection), 0.0, 1.0), 2.2);
        outgoingLight += diffuseColor.rgb * uSunColor * (0.62 * pFwd);
        #include <opaque_fragment>`,
      );
  };

  let fallenMesh: THREE.InstancedMesh;
  let airMesh: THREE.InstancedMesh;
  let airMotionAttr: THREE.InstancedBufferAttribute;
  let maxFallenCount = initialFallenCount;
  let maxAirCount = initialAirCount;
  let userVisible = true;
  let currentSeason: GardenSeason = 'spring';

  const applySeasonToPetals = (season: GardenSeason) => {
    currentSeason = season;
    const activeInSeason = season === 'spring' || season === 'autumn';
    group.visible = userVisible && activeInSeason;
    if (!activeInSeason || !fallenMesh || !airMesh) return;

    const palette =
      season === 'spring'
        ? [0xfceef2, 0xf9d3de, 0xf5c0cf, 0xfff7f6]
        : [0xc63522, 0xdd6824, 0xd99b2c, 0xa8281c];

    const fTarget = season === 'spring' ? maxFallenCount : Math.floor(maxFallenCount * 0.52);
    const aTarget = season === 'spring' ? maxAirCount : Math.floor(maxAirCount * 0.45);
    fallenMesh.count = Math.min(maxFallenCount, fTarget);
    airMesh.count = Math.min(maxAirCount, aTarget);

    const rng = mulberry32(95127);
    const col = new THREE.Color();
    for (let i = 0; i < fallenMesh.count; i++) {
      col
        .setHex(palette[Math.floor(rng() * palette.length)])
        .offsetHSL(seededRange(rng, -0.015, 0.015), 0, seededRange(rng, -0.04, 0.03));
      fallenMesh.setColorAt(i, col);
    }
    if (fallenMesh.instanceColor) fallenMesh.instanceColor.needsUpdate = true;

    for (let i = 0; i < airMesh.count; i++) {
      col
        .setHex(palette[Math.floor(rng() * palette.length)])
        .offsetHSL(seededRange(rng, -0.015, 0.015), 0, seededRange(rng, -0.03, 0.04));
      airMesh.setColorAt(i, col);
    }
    if (airMesh.instanceColor) airMesh.instanceColor.needsUpdate = true;
  };

  const buildMeshes = (fCount: number, aCount: number) => {
    maxFallenCount = fCount;
    maxAirCount = aCount;
    fallenMesh = new THREE.InstancedMesh(fallenGeometry, fallenMaterial, fCount);
    fallenMesh.castShadow = false;
    fallenMesh.receiveShadow = true;
    populateFallenPetals(fallenMesh, fCount);

    const motionData = new Float32Array(aCount * 4);
    airMotionAttr = new THREE.InstancedBufferAttribute(motionData, 4);
    airGeometry.setAttribute('aPetalMotion', airMotionAttr);

    airMesh = new THREE.InstancedMesh(airGeometry, airMaterial, aCount);
    airMesh.castShadow = false;
    airMesh.receiveShadow = false;
    // Airborne petals move vertically in shader across [0.12, 4.9], keep generous bounding sphere
    populateAirPetals(airMesh, aCount, motionData);
    airMotionAttr.needsUpdate = true;
    airMesh.frustumCulled = false;

    group.add(fallenMesh, airMesh);
    applySeasonToPetals(currentSeason);
  };

  buildMeshes(initialFallenCount, initialAirCount);

  return {
    group,
    rebuild: (fallenCount: number, airCount: number) => {
      group.remove(fallenMesh, airMesh);
      fallenMesh.dispose();
      airMesh.dispose();
      buildMeshes(fallenCount, airCount);
    },
    setVisible: (visible: boolean) => {
      userVisible = visible;
      group.visible = userVisible && (currentSeason === 'spring' || currentSeason === 'autumn');
    },
    setSeason: (season: GardenSeason) => {
      applySeasonToPetals(season);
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
      group.remove(fallenMesh, airMesh);
      fallenMesh.dispose();
      airMesh.dispose();
      fallenGeometry.dispose();
      airGeometry.dispose();
      fallenMaterial.dispose();
      airMaterial.dispose();
    },
  };
}
