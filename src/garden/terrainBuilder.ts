import * as THREE from 'three';
import type { ProceduralTexturePack } from './proceduralTextures';
import {
  TERRAIN_SIZE,
  WATER_LEVEL,
  getSurfaceWeights,
  groundHeightAt,
} from './terrainMath';

export interface TerrainRig {
  mesh: THREE.Mesh;
  rebuild: (segments: number) => void;
  updateTime: (elapsed: number) => void;
  dispose: () => void;
}

function buildTerrainGeometry(segments: number): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, segments, segments);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  const count = pos.count;
  const weightsArr = new Float32Array(count * 4);
  const shoreArr = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = groundHeightAt(x, z);
    pos.setY(i, y);

    const w = getSurfaceWeights(x, z);
    weightsArr[i * 4] = w.moss;
    weightsArr[i * 4 + 1] = w.dampEarth;
    weightsArr[i * 4 + 2] = w.gravel;
    weightsArr[i * 4 + 3] = w.pondBed;

    const wet = 1.0 - Math.min(1.0, Math.max(0.0, (y - (WATER_LEVEL + 0.02)) / 0.24));
    shoreArr[i] = y < WATER_LEVEL + 0.26 ? wet : 0.0;
  }

  geom.setAttribute('aWeights', new THREE.BufferAttribute(weightsArr, 4));
  geom.setAttribute('aShoreWet', new THREE.BufferAttribute(shoreArr, 1));
  geom.computeVertexNormals();
  return geom;
}

export function createTerrainRig(
  textures: ProceduralTexturePack,
  initialSegments: number,
): TerrainRig {
  const uniforms = {
    uTime: { value: 0 },
    uMossMap: { value: textures.mossAlbedo },
    uMossBump: { value: textures.mossBump },
    uEarthMap: { value: textures.earthAlbedo },
    uEarthBump: { value: textures.earthBump },
    uGravelMap: { value: textures.gravelAlbedo },
    uGravelBump: { value: textures.gravelBump },
    uKaresansuiNormal: { value: textures.karesansuiNormal },
    uPondBedMap: { value: textures.pondBedAlbedo },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.01,
    envMapIntensity: 0.35,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aWeights;
        attribute float aShoreWet;
        varying vec4 vWeights;
        varying float vShoreWet;
        varying vec3 vTerrainWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWeights = aWeights;
        vShoreWet = aShoreWet;
        vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform sampler2D uMossMap;
        uniform sampler2D uMossBump;
        uniform sampler2D uEarthMap;
        uniform sampler2D uEarthBump;
        uniform sampler2D uGravelMap;
        uniform sampler2D uGravelBump;
        uniform sampler2D uKaresansuiNormal;
        uniform sampler2D uPondBedMap;
        varying vec4 vWeights;
        varying float vShoreWet;
        varying vec3 vTerrainWorldPos;

        float tHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float tNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(tHash(i), tHash(i + vec2(1.0, 0.0)), u.x),
            mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        vec2 rotUv(vec2 p, float a) {
          float c = cos(a), s = sin(a);
          return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 uvMain = vTerrainWorldPos.xz * 0.72;
        vec2 uvMacro = rotUv(vTerrainWorldPos.xz * 0.24, 0.64) + vec2(0.37, 0.71);
        float macroNoise = tNoise(vTerrainWorldPos.xz * 0.42);
        float fineNoise = tNoise(vTerrainWorldPos.xz * 2.1);

        // Multi-scale rotated blend eliminates tiling seams
        vec3 mossCol = mix(
          texture2D(uMossMap, uvMain).rgb,
          texture2D(uMossMap, uvMacro).rgb,
          0.42
        );
        mossCol *= mix(vec3(0.76, 0.86, 0.72), vec3(1.12, 1.04, 0.82), macroNoise);

        vec3 earthCol = mix(
          texture2D(uEarthMap, uvMain * 0.95).rgb,
          texture2D(uEarthMap, uvMacro * 1.1).rgb,
          0.42
        );

        // Karesansui fine gravel with concentric rings around 3 focal dark rocks + flowing waves
        vec2 gravelUv = vTerrainWorldPos.xz * 1.15;
        vec3 gravelCol = texture2D(uGravelMap, gravelUv).rgb;
        vec2 pStone1 = vTerrainWorldPos.xz - vec2(-2.85, 5.55);
        vec2 pStone2 = vTerrainWorldPos.xz - vec2(-1.95, 5.85);
        vec2 pStone3 = vTerrainWorldPos.xz - vec2(4.45, 1.45);
        float dRing = min(length(pStone1), min(length(pStone2) * 1.08, length(pStone3)));
        float ringMask = 1.0 - smoothstep(0.65, 1.45, dRing);
        float ringGroove = sin(dRing * 28.0) * 0.5 + 0.5;
        float flowGroove = sin((vTerrainWorldPos.x * 0.7 + vTerrainWorldPos.z * 0.7 + sin(vTerrainWorldPos.z * 1.2) * 0.35) * 24.0) * 0.5 + 0.5;
        float rakeShadow = mix(flowGroove, ringGroove, ringMask);
        gravelCol *= mix(0.84, 1.07, rakeShadow * 0.62 + fineNoise * 0.38);

        vec3 bedCol = texture2D(uPondBedMap, uvMain * 1.05).rgb;
        float caustic = sin(vTerrainWorldPos.x * 3.8 + uTime * 0.9 + macroNoise * 3.0)
                      * cos(vTerrainWorldPos.z * 3.5 - uTime * 0.75 + fineNoise * 2.0);
        bedCol += vec3(0.02, 0.055, 0.052) * max(0.0, caustic) * smoothstep(0.0, -0.35, vTerrainWorldPos.y);
        bedCol = mix(bedCol, bedCol * vec3(0.55, 0.88, 0.90), smoothstep(-0.04, -0.55, vTerrainWorldPos.y));

        vec4 w = vWeights;
        w.x = max(0.0, w.x + (macroNoise - 0.5) * 0.20);
        w.y = max(0.0, w.y + (fineNoise - 0.5) * 0.14);
        float wSum = max(0.0001, w.x + w.y + w.z + w.w);
        w /= wSum;

        vec3 blendedAlbedo = mossCol * w.x + earthCol * w.y + gravelCol * w.z + bedCol * w.w;
        blendedAlbedo *= mix(1.0, 0.52, vShoreWet * (1.0 - w.z * 0.7));
        diffuseColor.rgb *= blendedAlbedo;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float surfRough = vWeights.x * 0.92 + vWeights.y * 0.82 + vWeights.z * 0.84 + vWeights.w * 0.74;
        roughnessFactor = mix(surfRough, 0.34, clamp(vShoreWet * 1.1, 0.0, 1.0));`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float eps = 1.0 / 512.0;
        vec2 bUv = vTerrainWorldPos.xz * 0.72;
        vec2 gUv = vTerrainWorldPos.xz * 1.15;

        float hCenter = texture2D(uMossBump, bUv).r * vWeights.x
                      + texture2D(uEarthBump, bUv).r * vWeights.y
                      + texture2D(uGravelBump, gUv).r * vWeights.z;
        float hRight  = texture2D(uMossBump, bUv + vec2(eps, 0.0)).r * vWeights.x
                      + texture2D(uEarthBump, bUv + vec2(eps, 0.0)).r * vWeights.y
                      + texture2D(uGravelBump, gUv + vec2(eps, 0.0)).r * vWeights.z;
        float hUp     = texture2D(uMossBump, bUv + vec2(0.0, eps)).r * vWeights.x
                      + texture2D(uEarthBump, bUv + vec2(0.0, eps)).r * vWeights.y
                      + texture2D(uGravelBump, gUv + vec2(0.0, eps)).r * vWeights.z;

        // Karesansui procedural normal map + concentric ring gradient around focal rocks
        vec3 kMap = texture2D(uKaresansuiNormal, vTerrainWorldPos.xz * 0.68).xyz * 2.0 - 1.0;
        vec2 rp1 = vTerrainWorldPos.xz - vec2(-2.85, 5.55);
        vec2 rp2 = vTerrainWorldPos.xz - vec2(-1.95, 5.85);
        vec2 rp3 = vTerrainWorldPos.xz - vec2(4.45, 1.45);
        float d1 = length(rp1), d2 = length(rp2), d3 = length(rp3);
        vec2 nearestDir = d1 < d2 && d1 < d3 ? rp1 / max(0.05, d1)
                        : (d2 < d3 ? rp2 / max(0.05, d2) : rp3 / max(0.05, d3));
        float nearestDist = min(d1, min(d2, d3));
        float cMask = 1.0 - smoothstep(0.65, 1.45, nearestDist);
        float ringSlope = cos(nearestDist * 28.0) * 0.55;
        vec2 kGrad = mix(kMap.xy * 0.48, nearestDir * ringSlope, cMask);

        vec3 worldPerturb = normalize(vec3(
          (hCenter - hRight) * 2.8 - kGrad.x * vWeights.z * 1.4,
          1.0,
          (hCenter - hUp) * 2.8 - kGrad.y * vWeights.z * 1.4
        ));
        vec3 viewPerturb = normalize((viewMatrix * vec4(worldPerturb, 0.0)).xyz);
        normal = normalize(mix(normal, viewPerturb, 0.36 + vWeights.z * 0.28));`,
      );
  };

  let geometry = buildTerrainGeometry(initialSegments);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.name = 'GardenTerrain';
  mesh.userData.surfaceType = 'ground';

  return {
    mesh,
    rebuild: (segments: number) => {
      const nextGeom = buildTerrainGeometry(segments);
      mesh.geometry = nextGeom;
      geometry.dispose();
      geometry = nextGeom;
    },
    updateTime: (elapsed: number) => {
      uniforms.uTime.value = elapsed;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
