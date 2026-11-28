import * as THREE from 'three';
import type { ProceduralTexturePack } from './proceduralTextures';
import { WATER_LEVEL, groundHeightAt } from './terrainMath';

export interface WaterRig {
  mesh: THREE.Mesh;
  rebuild: (segments: number) => void;
  update: (elapsed: number, windStrength: number, sunDir: THREE.Vector3, sunColor: THREE.Color) => void;
  dispose: () => void;
}

const WATER_CENTER_X = -1.1;
const WATER_CENTER_Z = 1.4;
const WATER_WIDTH = 22.0;
const WATER_DEPTH_SPAN = 20.0;

function buildWaterGeometry(segments: number): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(WATER_WIDTH, WATER_DEPTH_SPAN, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const depthAttr = new Float32Array(pos.count);

  for (let i = 0; i < pos.count; i++) {
    const worldX = pos.getX(i) + WATER_CENTER_X;
    const worldZ = pos.getZ(i) + WATER_CENTER_Z;
    const groundY = groundHeightAt(worldX, worldZ);
    depthAttr[i] = WATER_LEVEL - groundY;
  }

  geom.setAttribute('aDepth', new THREE.BufferAttribute(depthAttr, 1));
  return geom;
}

export function createWaterRig(
  textures: ProceduralTexturePack,
  initialSegments: number,
): WaterRig {
  const uniforms = {
    uTime: { value: 0 },
    uWindStrength: { value: 0.55 },
    uWaterNormalMap: { value: textures.waterNormal },
    uSunDirection: { value: new THREE.Vector3(0.4, 0.2, -0.88).normalize() },
    uSunColor: { value: new THREE.Color(1.0, 0.72, 0.36) },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x062326),
    roughness: 0.07,
    metalness: 0.02,
    reflectivity: 0.85,
    envMapIntensity: 0.42,
    transparent: true,
    depthWrite: false,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aDepth;
        uniform float uTime;
        uniform float uWindStrength;
        varying float vDepth;
        varying vec3 vWaterWorldPos;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vDepth = aDepth;
        vec3 wPosPre = (modelMatrix * vec4(transformed, 1.0)).xyz;
        float shoreAtten = smoothstep(0.0, 0.24, aDepth);
        float windAmp = 0.28 + uWindStrength * 0.85;
        float w1 = sin(wPosPre.x * 2.4 + wPosPre.z * 1.5 + uTime * (1.15 + uWindStrength * 0.85)) * 0.0045;
        float w2 = cos(wPosPre.x * 3.3 - wPosPre.z * 2.8 + uTime * (1.45 + uWindStrength * 1.05)) * 0.0035;
        transformed.y += (w1 + w2) * windAmp * shoreAtten;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWaterWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uWindStrength;
        uniform sampler2D uWaterNormalMap;
        uniform vec3 uSunDirection;
        uniform vec3 uSunColor;
        varying float vDepth;
        varying vec3 vWaterWorldPos;`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float rippleSpeed = 0.018 + uWindStrength * 0.04;
        vec2 rUv1 = vWaterWorldPos.xz * 0.58 + vec2(uTime * rippleSpeed, uTime * rippleSpeed * 0.62);
        vec2 rUv2 = vWaterWorldPos.xz * 1.24 + vec2(-uTime * rippleSpeed * 0.82, uTime * rippleSpeed * 1.12);
        vec2 rUv3 = vWaterWorldPos.xz * 2.65 + vec2(uTime * rippleSpeed * 1.45, -uTime * rippleSpeed * 1.18);
        vec3 nMap1 = texture2D(uWaterNormalMap, rUv1).xyz * 2.0 - 1.0;
        vec3 nMap2 = texture2D(uWaterNormalMap, rUv2).xyz * 2.0 - 1.0;
        vec3 nMap3 = texture2D(uWaterNormalMap, rUv3).xyz * 2.0 - 1.0;
        float rippleAmp = 0.095 + uWindStrength * 0.14;
        vec3 ripple = normalize(vec3(
          (nMap1.x + nMap2.x * 0.6 + nMap3.x * 0.28) * rippleAmp,
          1.0,
          (nMap1.y + nMap2.y * 0.6 + nMap3.y * 0.28) * rippleAmp
        ));
        vec3 viewRipple = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);
        normal = normalize(mix(normal, viewRipple, 0.88));`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vDepth <= -0.012) discard;
        // Rich dark clear teal absorption gradient
        float depthNorm = clamp(vDepth / 0.78, 0.0, 1.0);
        vec3 shallowTeal = vec3(0.010, 0.064, 0.068);
        vec3 deepTeal = vec3(0.004, 0.022, 0.032);
        diffuseColor.rgb = mix(shallowTeal, deepTeal, smoothstep(0.0, 1.0, depthNorm));

        float edgeFeather = smoothstep(-0.008, 0.06, vDepth);
        float depthOpacity = mix(0.24, 0.56, pow(depthNorm, 0.8));
        diffuseColor.a = edgeFeather * depthOpacity;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `vec3 wViewDir = normalize(cameraPosition - vWaterWorldPos);
        vec3 wNormal = normalize((transpose(viewMatrix) * vec4(normal, 0.0)).xyz);
        float ndotv = clamp(dot(wNormal, wViewDir), 0.0, 1.0);
        float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 4.6);

        // Subtle golden-hour sky reflection strongest at grazing angles while keeping koi clearly visible
        vec3 skyReflectTint = mix(vec3(0.18, 0.26, 0.32), uSunColor * 0.76, 0.54);
        outgoingLight = mix(outgoingLight, skyReflectTint, fresnel * 0.38);

        vec3 halfVec = normalize(uSunDirection + wViewDir);
        float spec = pow(max(dot(wNormal, halfVec), 0.0), 220.0);
        outgoingLight += uSunColor * spec * (1.1 + fresnel * 1.5);

        diffuseColor.a = clamp(diffuseColor.a + fresnel * 0.30, 0.0, 0.92) * smoothstep(-0.008, 0.05, vDepth);
        #include <opaque_fragment>`,
      );
  };

  let geometry = buildWaterGeometry(initialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(WATER_CENTER_X, WATER_LEVEL, WATER_CENTER_Z);
  mesh.receiveShadow = true;
  mesh.renderOrder = 2;
  mesh.name = 'PondWater';
  mesh.userData.surfaceType = 'water';

  return {
    mesh,
    rebuild: (segments: number) => {
      const nextGeom = buildWaterGeometry(segments);
      mesh.geometry = nextGeom;
      geometry.dispose();
      geometry = nextGeom;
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
      geometry.dispose();
      material.dispose();
    },
  };
}
