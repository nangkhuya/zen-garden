import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import type { LightingState } from './lightingMath';

export interface AtmosphereRig {
  sky: Sky;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  fog: THREE.FogExp2;
  godRaysGroup: THREE.Group;
  mistMesh: THREE.Mesh;
  applyLighting: (
    state: LightingState,
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    forceEnvUpdate: boolean,
  ) => void;
  updateAnimation: (elapsed: number, windStrength: number, godRayStrength: number) => void;
  setShadowQuality: (size: number, enabled: boolean) => void;
  setGodRayCount: (count: number) => void;
  dispose: () => void;
}

function createGodRayMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
      uStrength: { value: 0.7 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uColor;
      uniform float uStrength;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;

      float gHash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
      }
      float gNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x),
          mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        float edgeX = sin(vUv.x * 3.14159265);
        edgeX = pow(max(0.0, edgeX), 2.0);
        float edgeY = smoothstep(0.0, 0.32, vUv.y) * smoothstep(1.0, 0.12, vUv.y);

        float drift = uTime * (0.04 + uWind * 0.06);
        float streakA = gNoise(vec2(vUv.x * 5.5 + drift, vUv.y * 1.2));
        float streakB = gNoise(vec2(vUv.x * 11.0 - drift * 0.6, vUv.y * 2.0));
        float beams = 0.45 + 0.55 * (streakA * 0.62 + streakB * 0.38);

        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        float viewFade = pow(abs(dot(normalize(vWorldNormal), viewDir)), 0.75);

        float alpha = edgeX * edgeY * beams * viewFade * uStrength * 0.135;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

function createHeightMistMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWind: { value: 0.55 },
      uColor: { value: new THREE.Color(0.76, 0.58, 0.40) },
      uOpacity: { value: 0.18 },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uWind;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float mHash(vec2 p) {
        return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453);
      }
      float mNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x),
          mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 flow = vec2(uTime * (0.04 + uWind * 0.08), uTime * 0.015);
        float n1 = mNoise(vWorldPos.xz * 0.14 + flow);
        float n2 = mNoise(vWorldPos.xz * 0.31 - flow * 0.5);
        float mist = smoothstep(0.28, 0.84, n1 * 0.65 + n2 * 0.35);

        float distFromCenter = length(vUv - 0.5) * 2.0;
        float radialFade = 1.0 - smoothstep(0.35, 0.98, distFromCenter);
        float camDist = length(cameraPosition - vWorldPos);
        float nearFade = smoothstep(3.5, 11.0, camDist);

        float alpha = mist * radialFade * nearFade * uOpacity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
  });
}

export function createAtmosphereRig(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  initialGodRayCount: number,
  shadowsEnabled: boolean,
  shadowMapSize: number,
): AtmosphereRig {
  const sky = new Sky();
  sky.scale.setScalar(4500);
  scene.add(sky);

  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(4500);
  envScene.add(envSky);
  const pmremGenerator = new THREE.PMREMGenerator(renderer);
  pmremGenerator.compileCubemapShader();
  let currentEnvTarget: THREE.WebGLRenderTarget | null = null;
  let lastEnvUpdateMs = -Infinity;

  const sunLight = new THREE.DirectionalLight(0xffb868, 2.75);
  sunLight.castShadow = shadowsEnabled;
  sunLight.shadow.mapSize.width = shadowMapSize;
  sunLight.shadow.mapSize.height = shadowMapSize;
  const d = 16;
  sunLight.shadow.camera.left = -d;
  sunLight.shadow.camera.right = d;
  sunLight.shadow.camera.top = d;
  sunLight.shadow.camera.bottom = -d;
  sunLight.shadow.camera.near = 1.0;
  sunLight.shadow.camera.far = 75;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.025;
  sunLight.shadow.radius = 3.5;
  scene.add(sunLight);
  scene.add(sunLight.target);
  sunLight.target.position.set(-0.5, 0, 1.0);

  const hemiLight = new THREE.HemisphereLight(0x6182bd, 0x2e2617, 0.68);
  hemiLight.position.set(0, 30, 0);
  scene.add(hemiLight);

  const fog = new THREE.FogExp2(0xc28f5c, 0.019);
  scene.fog = fog;

  const godRaysGroup = new THREE.Group();
  godRaysGroup.name = 'GodRays';
  const godRayGeom = new THREE.PlaneGeometry(8.5, 16.0);
  const godRayMat = createGodRayMaterial();
  const rayOffsets = [
    { x: 3.4, y: 4.0, z: -5.2, rotY: -0.22, scale: 1.05 },
    { x: 6.2, y: 4.3, z: -3.0, rotY: -0.34, scale: 1.15 },
    { x: 0.6, y: 3.9, z: -6.5, rotY: -0.15, scale: 0.95 },
    { x: 8.6, y: 4.6, z: -6.2, rotY: -0.4, scale: 1.12 },
    { x: -1.8, y: 3.8, z: -7.2, rotY: -0.1, scale: 0.9 },
    { x: 4.8, y: 4.7, z: -8.6, rotY: -0.26, scale: 1.25 },
    { x: 2.0, y: 4.1, z: -3.2, rotY: -0.28, scale: 0.85 },
  ];

  const buildGodRays = (count: number) => {
    while (godRaysGroup.children.length > 0) {
      godRaysGroup.remove(godRaysGroup.children[0]);
    }
    const clamped = Math.min(count, rayOffsets.length);
    for (let i = 0; i < clamped; i++) {
      const cfg = rayOffsets[i];
      const beam = new THREE.Mesh(godRayGeom, godRayMat);
      beam.position.set(cfg.x, cfg.y, cfg.z);
      beam.rotation.y = cfg.rotY;
      beam.scale.set(cfg.scale, 1.0, 1.0);
      beam.renderOrder = 4;
      godRaysGroup.add(beam);
    }
  };
  buildGodRays(initialGodRayCount);
  scene.add(godRaysGroup);

  const mistGeom = new THREE.PlaneGeometry(42, 42);
  mistGeom.rotateX(-Math.PI / 2);
  const mistMat = createHeightMistMaterial();
  const mistMesh = new THREE.Mesh(mistGeom, mistMat);
  mistMesh.position.set(-0.5, 0.55, -3.5);
  mistMesh.renderOrder = 3;
  mistMesh.name = 'HeightHaze';
  scene.add(mistMesh);

  const sunVec = new THREE.Vector3();

  const applyLighting = (
    state: LightingState,
    r: THREE.WebGLRenderer,
    targetScene: THREE.Scene,
    forceEnvUpdate: boolean,
  ) => {
    sunVec.set(state.sunDirection.x, state.sunDirection.y, state.sunDirection.z).normalize();

    const applySkyUniforms = (skyObj: Sky) => {
      const u = skyObj.material.uniforms;
      u.turbidity.value = state.turbidity;
      u.rayleigh.value = state.rayleigh;
      u.mieCoefficient.value = state.mieCoefficient;
      u.mieDirectionalG.value = state.mieDirectionalG;
      u.sunPosition.value.copy(sunVec);
    };
    applySkyUniforms(sky);
    applySkyUniforms(envSky);

    sunLight.position.copy(sunVec).multiplyScalar(32);
    sunLight.color.setRGB(state.sunColor[0], state.sunColor[1], state.sunColor[2]);
    sunLight.intensity = state.sunIntensity;

    hemiLight.color.setRGB(state.hemiSkyColor[0], state.hemiSkyColor[1], state.hemiSkyColor[2]);
    hemiLight.groundColor.setRGB(
      state.hemiGroundColor[0],
      state.hemiGroundColor[1],
      state.hemiGroundColor[2],
    );
    hemiLight.intensity = state.hemiIntensity;

    fog.color.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    fog.density = state.fogDensity;

    r.toneMappingExposure = state.exposure;

    godRayMat.uniforms.uColor.value.setRGB(
      state.sunColor[0],
      Math.min(1, state.sunColor[1] * 1.05),
      Math.min(1, state.sunColor[2] * 1.08),
    );
    godRayMat.uniforms.uStrength.value = state.godRayStrength;

    mistMat.uniforms.uColor.value.setRGB(state.fogColor[0], state.fogColor[1], state.fogColor[2]);
    mistMat.uniforms.uOpacity.value = 0.08 + state.godRayStrength * 0.16;

    const tiltZ = Math.atan2(sunVec.x, Math.max(0.15, sunVec.y)) * 0.55;
    const tiltX = Math.atan2(-sunVec.z, Math.max(0.15, sunVec.y)) * 0.45;
    for (const child of godRaysGroup.children) {
      child.rotation.z = -tiltZ;
      child.rotation.x = tiltX;
    }

    const now = performance.now();
    if (forceEnvUpdate || now - lastEnvUpdateMs > 120) {
      lastEnvUpdateMs = now;
      const nextTarget = pmremGenerator.fromScene(envScene, 0.02);
      targetScene.environment = nextTarget.texture;
      if (currentEnvTarget) currentEnvTarget.dispose();
      currentEnvTarget = nextTarget;
    }
  };

  return {
    sky,
    sunLight,
    hemiLight,
    fog,
    godRaysGroup,
    mistMesh,
    applyLighting,
    updateAnimation: (elapsed: number, windStrength: number, godRayStrength: number) => {
      godRayMat.uniforms.uTime.value = elapsed;
      godRayMat.uniforms.uWind.value = windStrength;
      godRayMat.uniforms.uStrength.value = godRayStrength;
      mistMat.uniforms.uTime.value = elapsed;
      mistMat.uniforms.uWind.value = windStrength;
    },
    setShadowQuality: (size: number, enabled: boolean) => {
      sunLight.castShadow = enabled;
      if (sunLight.shadow.mapSize.width !== size) {
        sunLight.shadow.mapSize.set(size, size);
        if (sunLight.shadow.map) {
          sunLight.shadow.map.dispose();
          sunLight.shadow.map = null;
        }
      }
    },
    setGodRayCount: (count: number) => {
      buildGodRays(count);
    },
    dispose: () => {
      if (currentEnvTarget) currentEnvTarget.dispose();
      pmremGenerator.dispose();
      sky.geometry.dispose();
      (sky.material as THREE.Material).dispose();
      envSky.geometry.dispose();
      (envSky.material as THREE.Material).dispose();
      godRayGeom.dispose();
      godRayMat.dispose();
      mistGeom.dispose();
      mistMat.dispose();
    },
  };
}
