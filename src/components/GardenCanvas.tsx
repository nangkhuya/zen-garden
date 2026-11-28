import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import {
  createAdaptiveQualityState,
  stepAdaptiveQuality,
  type AdaptiveLevel,
} from '../garden/adaptiveQualityMath';
import { createAtmosphereRig } from '../garden/atmosphereBuilder';
import { createBridgeRig } from '../garden/bridgeBuilder';
import { createKoiRig } from '../garden/koiBuilder';
import { createLanternsRig } from '../garden/lanternsBuilder';
import { createBuiltInCatalog } from '../garden/library/catalog';
import type {
  CatalogEntry,
  PlacedObjectRecord,
  ScatterBrushSettings,
  ScatterPoint,
  SnapSettings,
  TransformMode,
} from '../garden/library/catalogTypes';
import {
  resolvePlacementTransform,
  snapAngleRad,
  snapValue,
} from '../garden/library/placementMath';
import { LibraryThumbnailCache } from '../garden/library/thumbnailRenderer';
import { UserLibrarySceneManager } from '../garden/library/userLibraryManager';
import { computeLightingForTime } from '../garden/lightingMath';
import { createMinkaRig } from '../garden/minkaBuilder';
import { createPetalsRig } from '../garden/petalsBuilder';
import { createProceduralTexturePack } from '../garden/proceduralTextures';
import { createRocksRig } from '../garden/rocksBuilder';
import { createSakuraRig } from '../garden/sakuraBuilder';
import { createSteppingStonesRig } from '../garden/steppingStonesBuilder';
import { createTerrainRig } from '../garden/terrainBuilder';
import { DEFAULT_CAMERA_POSE, groundHeightAt } from '../garden/terrainMath';
import { QUALITY_CONFIGS, type GardenSettings } from '../garden/types';
import { createUndergrowthRig } from '../garden/undergrowthBuilder';
import { createWaterRig } from '../garden/waterBuilder';

export interface LibraryCanvasActions {
  renderThumbnail: (entry: CatalogEntry) => string | null;
  focusObject: (uid: string) => void;
  importGltfFile: (file: File) => Promise<CatalogEntry>;
}

interface GardenCanvasProps {
  settings: GardenSettings;
  catalog: readonly CatalogEntry[];
  placedObjects: readonly PlacedObjectRecord[];
  scatterById: Record<string, ScatterPoint[]>;
  selectedUid: string | null;
  activePlaceItemId: string | null;
  transformMode: TransformMode;
  snap: SnapSettings;
  brushSettings: ScatterBrushSettings;
  humanRefVisible: boolean;
  onCatalogReady: (builtIn: CatalogEntry[]) => void;
  onLibraryActionsReady: (actions: LibraryCanvasActions) => void;
  onPlaceObject: (
    entry: CatalogEntry,
    x: number,
    y: number,
    z: number,
    rotY: number,
    tiltX: number,
    tiltZ: number,
    keepPlacing: boolean,
  ) => void;
  onSelectUid: (uid: string | null) => void;
  onTransformCommit: (
    uid: string,
    pos: [number, number, number],
    rotY: number,
    scale: number,
    tiltX: number,
    tiltZ: number,
  ) => void;
  onPaintScatter: (itemId: string, x: number, z: number) => void;
  onDropGltfAt: (file: File, x: number, y: number, z: number) => void;
  onCameraReady?: (resetFn: () => void) => void;
  onAdaptiveLevelChange?: (level: AdaptiveLevel) => void;
}

const GardenGradeVignetteShader = {
  uniforms: {
    tDiffuse: { value: null },
    uWarmth: { value: 0.08 },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uWarmth;
    uniform float uVignette;
    varying vec2 vUv;

    void main() {
      vec4 tex = texture2D(tDiffuse, vUv);
      vec3 col = tex.rgb;

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      vec3 shadowTint = vec3(0.95, 0.98, 1.03);
      vec3 highlightTint = vec3(1.045, 1.005, 0.94);
      vec3 gradeTint = mix(shadowTint, highlightTint, smoothstep(0.18, 0.82, luma));
      col *= mix(vec3(1.0), gradeTint, 0.45 + uWarmth * 1.4);

      col = mix(col, col * col * (3.0 - 2.0 * col), 0.08);

      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);
      float vig = 1.0 - smoothstep(0.16, 0.72, r2) * uVignette;
      col *= vig;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), tex.a);
    }
  `,
};

function detectSoftwareGl(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

function getHitSurfaceType(obj: THREE.Object3D): string | undefined {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    if (typeof cur.userData.surfaceType === 'string') {
      return cur.userData.surfaceType;
    }
    cur = cur.parent;
  }
  return undefined;
}

export function GardenCanvas({
  settings,
  catalog,
  placedObjects,
  scatterById,
  selectedUid,
  activePlaceItemId,
  transformMode,
  snap,
  brushSettings,
  humanRefVisible,
  onCatalogReady,
  onLibraryActionsReady,
  onPlaceObject,
  onSelectUid,
  onTransformCommit,
  onPaintScatter,
  onDropGltfAt,
  onCameraReady,
  onAdaptiveLevelChange,
}: GardenCanvasProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const settingsRef = useRef<GardenSettings>(settings);
  const prevSettingsRef = useRef<GardenSettings>(settings);
  const applySettingsRef = useRef<((next: GardenSettings, prev: GardenSettings) => void) | null>(
    null,
  );

  // Mutable live refs for Three.js event listeners without tearing down WebGL context
  const catalogRef = useRef(catalog);
  const placedObjectsRef = useRef(placedObjects);
  const scatterByIdRef = useRef(scatterById);
  const selectedUidRef = useRef(selectedUid);
  const activePlaceItemIdRef = useRef(activePlaceItemId);
  const transformModeRef = useRef(transformMode);
  const snapRef = useRef(snap);
  const brushRef = useRef(brushSettings);
  const humanRefVisibleRef = useRef(humanRefVisible);

  const callbacksRef = useRef({
    onCatalogReady,
    onLibraryActionsReady,
    onPlaceObject,
    onSelectUid,
    onTransformCommit,
    onPaintScatter,
    onDropGltfAt,
    onCameraReady,
    onAdaptiveLevelChange,
  });
  callbacksRef.current = {
    onCatalogReady,
    onLibraryActionsReady,
    onPlaceObject,
    onSelectUid,
    onTransformCommit,
    onPaintScatter,
    onDropGltfAt,
    onCameraReady,
    onAdaptiveLevelChange,
  };

  const syncLibrarySceneRef = useRef<(() => void) | null>(null);

  catalogRef.current = catalog;
  placedObjectsRef.current = placedObjects;
  scatterByIdRef.current = scatterById;
  selectedUidRef.current = selectedUid;
  activePlaceItemIdRef.current = activePlaceItemId;
  transformModeRef.current = transformMode;
  snapRef.current = snap;
  brushRef.current = brushSettings;
  humanRefVisibleRef.current = humanRefVisible;

  const [webglError, setWebglError] = useState<string | null>(null);

  useEffect(() => {
    const prev = prevSettingsRef.current;
    settingsRef.current = settings;
    prevSettingsRef.current = settings;
    applySettingsRef.current?.(settings, prev);
  }, [settings]);

  useEffect(() => {
    syncLibrarySceneRef.current?.();
  }, [
    catalog,
    placedObjects,
    scatterById,
    selectedUid,
    activePlaceItemId,
    transformMode,
    snap,
    humanRefVisible,
  ]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareGl();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('Trình duyệt không hỗ trợ WebGL để hiển thị khu vườn 3D.');
      return;
    }

    const initialConfig = QUALITY_CONFIGS[settingsRef.current.quality];
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, initialConfig.maxPixelRatio, 1.5),
    );
    renderer.setSize(
      container.clientWidth || window.innerWidth,
      container.clientHeight || window.innerHeight,
    );
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('Ngữ cảnh đồ họa WebGL tạm thời bị gián đoạn.');
    };
    const onContextRestored = () => {
      setWebglError(null);
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    canvas.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const aspect =
      (container.clientWidth || window.innerWidth) /
      Math.max(1, container.clientHeight || window.innerHeight);
    const camera = new THREE.PerspectiveCamera(44, aspect, 0.12, 2200);
    camera.position.set(
      DEFAULT_CAMERA_POSE.position.x,
      DEFAULT_CAMERA_POSE.position.y,
      DEFAULT_CAMERA_POSE.position.z,
    );

    const controls = new OrbitControls(camera, canvas);
    controls.target.set(
      DEFAULT_CAMERA_POSE.target.x,
      DEFAULT_CAMERA_POSE.target.y,
      DEFAULT_CAMERA_POSE.target.z,
    );
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.055;
    controls.minPolarAngle = 0.22;
    controls.maxPolarAngle = Math.PI * 0.482;
    controls.minDistance = 2.6;
    controls.maxDistance = 26.0;
    controls.panSpeed = 0.65;
    controls.rotateSpeed = 0.68;
    controls.update();

    callbacksRef.current.onCameraReady?.(() => {
      camera.position.set(
        DEFAULT_CAMERA_POSE.position.x,
        DEFAULT_CAMERA_POSE.position.y,
        DEFAULT_CAMERA_POSE.position.z,
      );
      controls.target.set(
        DEFAULT_CAMERA_POSE.target.x,
        DEFAULT_CAMERA_POSE.target.y,
        DEFAULT_CAMERA_POSE.target.z,
      );
      controls.update();
    });

    const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const textures = createProceduralTexturePack(maxAniso);

    const terrainRig = createTerrainRig(textures, initialConfig.terrainSegments);
    scene.add(terrainRig.mesh);

    const rocksRig = createRocksRig(
      textures,
      initialConfig.pebbleCount,
      initialConfig.shoreRockCount,
    );
    scene.add(rocksRig.group);

    const waterRig = createWaterRig(textures, initialConfig.waterSegments);
    scene.add(waterRig.mesh);

    const steppingStonesRig = createSteppingStonesRig(textures);
    scene.add(steppingStonesRig.group);

    const bridgeRig = createBridgeRig(textures);
    scene.add(bridgeRig.group);

    const lanternsRig = createLanternsRig(textures);
    scene.add(lanternsRig.group);

    const minkaRig = createMinkaRig(textures);
    scene.add(minkaRig.group);

    const koiRig = createKoiRig(textures, initialConfig.koiCount);
    scene.add(koiRig.group);

    const sakuraRig = createSakuraRig(textures, initialConfig.sakuraBlossomCount);
    scene.add(sakuraRig.group);

    const undergrowthRig = createUndergrowthRig(textures, initialConfig);
    scene.add(undergrowthRig.group);

    const petalsRig = createPetalsRig(
      initialConfig.fallenPetalCount,
      initialConfig.airPetalCount,
    );
    petalsRig.setVisible(settingsRef.current.showPetals);
    scene.add(petalsRig.group);

    const atmosphereRig = createAtmosphereRig(
      scene,
      renderer,
      initialConfig.godRayCount,
      !isSoftwareGl,
      initialConfig.shadowMapSize,
    );

    // --- Object Library Scene Manager, TransformControls & Thumbnail Cache ---
    const builtInCatalog = createBuiltInCatalog(textures);
    const thumbnailCache = new LibraryThumbnailCache();
    const libraryManager = new UserLibrarySceneManager(textures);
    scene.add(libraryManager.root);

    const transformControls = new TransformControls(camera, canvas);
    transformControls.setSize(0.82);
    scene.add(transformControls.getHelper());

    let isGizmoDragging = false;
    let didTransformChange = false;
    transformControls.addEventListener('dragging-changed', (event) => {
      const dragging = Boolean((event as { value?: boolean }).value);
      isGizmoDragging = dragging;
      if (dragging) didTransformChange = false;
      controls.enabled = !dragging;
    });

    transformControls.addEventListener('objectChange', () => {
      const attached = transformControls.object;
      const uid = selectedUidRef.current;
      if (!attached || !uid) return;
      const rec = placedObjectsRef.current.find((o) => o.uid === uid);
      if (!rec) return;
      const catMap = new Map(catalogRef.current.map((c) => [c.id, c]));
      const entry = catMap.get(rec.id);
      if (!entry) return;

      didTransformChange = true;
      const s = snapRef.current;
      const sx = attached.scale.x;
      const sy = attached.scale.y;
      const sz = attached.scale.z;
      const dx = Math.abs(sx - rec.scale);
      const dy = Math.abs(sy - rec.scale);
      const dz = Math.abs(sz - rec.scale);
      const activeScale = dy > dx && dy >= dz ? sy : dz > dx ? sz : sx;
      const nextScale = THREE.MathUtils.clamp(
        activeScale,
        entry.scaleRange[0],
        entry.scaleRange[1],
      );
      attached.scale.setScalar(nextScale);

      if (transformModeRef.current === 'translate') {
        const axis = transformControls.axis;
        if (axis !== 'Y') {
          const solved = resolvePlacementTransform({
            entry,
            x: attached.position.x,
            z: attached.position.z,
            scale: nextScale,
            rotY: attached.rotation.y,
            lengthM: typeof rec.params?.lengthM === 'number' ? rec.params.lengthM : undefined,
            existingObjects: placedObjectsRef.current,
            catalogMap: catMap,
            ignoreUid: uid,
            gridSnap: s.gridSnap,
            gridStep: s.gridStep,
          });
          attached.position.set(solved.x, solved.y, solved.z);
          if (solved.snapped) attached.rotation.y = solved.rotY;
          attached.rotation.x = solved.tiltX;
          attached.rotation.z = solved.tiltZ;
        } else if (s.gridSnap) {
          attached.position.y = snapValue(attached.position.y, s.gridStep);
        }
      } else if (transformModeRef.current === 'rotate') {
        if (s.angleSnap) {
          attached.rotation.y = snapAngleRad(attached.rotation.y, s.angleStepDeg);
        }
        if (entry.terrainFollowAxis) {
          const solved = resolvePlacementTransform({
            entry,
            x: attached.position.x,
            z: attached.position.z,
            scale: nextScale,
            rotY: attached.rotation.y,
            lengthM: typeof rec.params?.lengthM === 'number' ? rec.params.lengthM : undefined,
            existingObjects: placedObjectsRef.current,
            catalogMap: catMap,
            ignoreUid: uid,
          });
          attached.position.y = solved.y;
          attached.rotation.x = solved.tiltX;
          attached.rotation.z = solved.tiltZ;
        }
      }
      libraryManager.updateSelectionHighlight(uid);
    });

    transformControls.addEventListener('mouseUp', () => {
      if (!didTransformChange) return;
      didTransformChange = false;
      const attached = transformControls.object;
      const uid = selectedUidRef.current;
      if (!attached || !uid) return;
      callbacksRef.current.onTransformCommit(
        uid,
        [attached.position.x, attached.position.y, attached.position.z],
        attached.rotation.y,
        attached.scale.x,
        attached.rotation.x,
        attached.rotation.z,
      );
    });

    // Camera focus tween target
    let focusTween: {
      active: boolean;
      targetCamPos: THREE.Vector3;
      targetLook: THREE.Vector3;
    } | null = null;

    const syncLibraryScene = () => {
      const catMap = new Map(catalogRef.current.map((c) => [c.id, c]));
      if (!isGizmoDragging) {
        libraryManager.syncPlacedObjects(
          placedObjectsRef.current,
          catMap,
          selectedUidRef.current,
          !isSoftwareGl,
        );
      }
      libraryManager.syncScatter(scatterByIdRef.current, catMap);
      libraryManager.humanRefGroup.visible = humanRefVisibleRef.current;

      if (!activePlaceItemIdRef.current) {
        libraryManager.setGhostPreview(null, 0, null);
        libraryManager.setBrushRing(false);
      }

      const selUid = selectedUidRef.current;
      const selRec = selUid
        ? placedObjectsRef.current.find((o) => o.uid === selUid)
        : undefined;
      if (selRec && !selRec.locked && !selRec.hidden && !activePlaceItemIdRef.current) {
        const grp = libraryManager.getPlacedObjectGroup(selRec.uid);
        if (grp) {
          if (transformControls.object !== grp) {
            transformControls.attach(grp);
          }
          const mode = transformModeRef.current;
          transformControls.setMode(mode);
          if (mode === 'rotate') {
            transformControls.showX = false;
            transformControls.showY = true;
            transformControls.showZ = false;
          } else {
            transformControls.showX = true;
            transformControls.showY = true;
            transformControls.showZ = true;
          }
          transformControls.setTranslationSnap(
            snapRef.current.gridSnap ? snapRef.current.gridStep : null,
          );
          transformControls.setRotationSnap(
            snapRef.current.angleSnap
              ? THREE.MathUtils.degToRad(snapRef.current.angleStepDeg)
              : null,
          );
        } else {
          transformControls.detach();
        }
      } else {
        transformControls.detach();
      }
    };
    syncLibrarySceneRef.current = syncLibraryScene;

    callbacksRef.current.onCatalogReady(builtInCatalog);
    callbacksRef.current.onLibraryActionsReady({
      renderThumbnail: (entry) => thumbnailCache.renderThumbnail(entry),
      focusObject: (uid) => {
        const grp = libraryManager.getPlacedObjectGroup(uid);
        if (!grp) return;
        const box = new THREE.Box3().setFromObject(grp);
        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        box.getCenter(center);
        box.getSize(size);
        const dist = Math.max(2.6, Math.max(size.x, size.y, size.z) * 2.8);
        const dir = camera.position.clone().sub(controls.target).normalize();
        if (dir.lengthSq() < 0.01) dir.set(0.4, 0.35, 0.85).normalize();
        const targetCamPos = center
          .clone()
          .addScaledVector(dir, dist);
        targetCamPos.y = Math.max(
          targetCamPos.y,
          groundHeightAt(targetCamPos.x, targetCamPos.z) + 0.65,
        );
        focusTween = {
          active: true,
          targetCamPos,
          targetLook: center,
        };
      },
      importGltfFile: (file) => libraryManager.importGltfFile(file),
    });

    // --- Raycasting for Placement, Selection, Scatter Brush & Drag-Drop ---
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const raycastSurfaces: THREE.Object3D[] = [
      terrainRig.mesh,
      waterRig.mesh,
      minkaRig.group,
      bridgeRig.group,
      rocksRig.group,
    ];

    const raycastSurfaceAtClient = (
      clientX: number,
      clientY: number,
      includePlacedSurfaces = false,
    ): { point: THREE.Vector3; surfaceType: string | undefined } | null => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const targets = includePlacedSurfaces
        ? [...raycastSurfaces, libraryManager.placedRoot]
        : raycastSurfaces;
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length === 0) return null;
      const hitObj = hits[0].object;
      let surfaceType = getHitSurfaceType(hitObj);
      if (!surfaceType && includePlacedSurfaces) {
        let cur: THREE.Object3D | null = hitObj;
        while (cur && cur !== libraryManager.placedRoot) {
          if (typeof cur.userData.libraryUid === 'string') {
            surfaceType = 'surface';
            break;
          }
          cur = cur.parent;
        }
      }
      return {
        point: hits[0].point,
        surfaceType,
      };
    };

    const raycastSelectableAtClient = (clientX: number, clientY: number): string | null => {
      const targets = libraryManager.getSelectableTargets();
      if (targets.length === 0) return null;
      const rect = canvas.getBoundingClientRect();
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(targets, true);
      if (hits.length === 0) return null;
      return libraryManager.findUidFromHitObject(hits[0].object);
    };

    let pointerDownPos: { x: number; y: number } | null = null;
    let isPaintingScatter = false;
    let lastPaintAt = 0;

    const updateGhostOrBrushAt = (clientX: number, clientY: number) => {
      const placeId = activePlaceItemIdRef.current;
      if (!placeId) return;
      const entry = catalogRef.current.find((c) => c.id === placeId);
      if (!entry) return;

      const includePlaced = entry.placement === 'floor' || entry.placement === 'surface';
      const hit = raycastSurfaceAtClient(clientX, clientY, includePlaced);
      if (!hit) {
        libraryManager.setGhostPreview(null, 0, null);
        libraryManager.setBrushRing(false);
        return;
      }

      if (entry.placement === 'scatter') {
        libraryManager.setGhostPreview(null, 0, null);
        libraryManager.setBrushRing(
          true,
          hit.point.x,
          hit.point.y,
          hit.point.z,
          brushRef.current.radius,
          brushRef.current.eraser,
        );
        return;
      }

      libraryManager.setBrushRing(false);
      const catMap = new Map(catalogRef.current.map((c) => [c.id, c]));
      const solved = resolvePlacementTransform({
        entry,
        x: hit.point.x,
        z: hit.point.z,
        surfaceY: hit.point.y,
        hitSurface: hit.surfaceType,
        scale: 1.0,
        rotY: 0,
        existingObjects: placedObjectsRef.current,
        catalogMap: catMap,
        gridSnap: snapRef.current.gridSnap,
        gridStep: snapRef.current.gridStep,
      });

      libraryManager.setGhostPreview(entry, 0, {
        x: solved.x,
        y: solved.y,
        z: solved.z,
        rotY: solved.rotY,
        scale: 1.0,
        tiltX: solved.tiltX,
        tiltZ: solved.tiltZ,
        valid: solved.valid,
      });
    };

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || isGizmoDragging) return;
      pointerDownPos = { x: e.clientX, y: e.clientY };

      const placeId = activePlaceItemIdRef.current;
      const entry = placeId
        ? catalogRef.current.find((c) => c.id === placeId)
        : undefined;
      if (entry?.placement === 'scatter') {
        const hit = raycastSurfaceAtClient(e.clientX, e.clientY);
        if (hit) {
          isPaintingScatter = true;
          controls.enabled = false;
          callbacksRef.current.onPaintScatter(entry.id, hit.point.x, hit.point.z);
          lastPaintAt = performance.now();
        }
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      updateGhostOrBrushAt(e.clientX, e.clientY);
      if (isPaintingScatter && activePlaceItemIdRef.current) {
        const now = performance.now();
        if (now - lastPaintAt > 75) {
          const hit = raycastSurfaceAtClient(e.clientX, e.clientY);
          if (hit) {
            callbacksRef.current.onPaintScatter(
              activePlaceItemIdRef.current,
              hit.point.x,
              hit.point.z,
            );
            lastPaintAt = now;
          }
        }
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isPaintingScatter) {
        isPaintingScatter = false;
        controls.enabled = true;
        pointerDownPos = null;
        return;
      }

      if (e.button !== 0 || !pointerDownPos || isGizmoDragging) {
        pointerDownPos = null;
        return;
      }

      const dist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
      pointerDownPos = null;
      if (dist > 6) return; // Camera orbit/pan gesture

      const placeId = activePlaceItemIdRef.current;
      if (placeId) {
        const entry = catalogRef.current.find((c) => c.id === placeId);
        if (!entry || entry.placement === 'scatter') return;
        const includePlaced = entry.placement === 'floor' || entry.placement === 'surface';
        const hit = raycastSurfaceAtClient(e.clientX, e.clientY, includePlaced);
        if (!hit) return;

        const catMap = new Map(catalogRef.current.map((c) => [c.id, c]));
        const solved = resolvePlacementTransform({
          entry,
          x: hit.point.x,
          z: hit.point.z,
          surfaceY: hit.point.y,
          hitSurface: hit.surfaceType,
          scale: 1.0,
          rotY: 0,
          existingObjects: placedObjectsRef.current,
          catalogMap: catMap,
          gridSnap: snapRef.current.gridSnap,
          gridStep: snapRef.current.gridStep,
        });

        if (solved.valid) {
          callbacksRef.current.onPlaceObject(
            entry,
            solved.x,
            solved.y,
            solved.z,
            solved.rotY,
            solved.tiltX,
            solved.tiltZ,
            e.shiftKey,
          );
        }
        return;
      }

      // Selection raycast against placed user library objects
      const hitUid = raycastSelectableAtClient(e.clientX, e.clientY);
      callbacksRef.current.onSelectUid(hitUid);
    };

    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      updateGhostOrBrushAt(e.clientX, e.clientY);
    };

    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      const itemId = e.dataTransfer?.getData('application/x-garden-item');
      const dropEntry = itemId ? catalogRef.current.find((c) => c.id === itemId) : undefined;
      const includePlaced =
        dropEntry?.placement === 'floor' || dropEntry?.placement === 'surface';
      const hit = raycastSurfaceAtClient(e.clientX, e.clientY, Boolean(includePlaced));
      const dropX = hit ? hit.point.x : 0.2;
      const dropZ = hit ? hit.point.z : 2.6;
      const dropY = hit ? hit.point.y : groundHeightAt(dropX, dropZ);

      const gltfFile = Array.from(e.dataTransfer?.files ?? []).find((f) =>
        /\.(glb|gltf)$/i.test(f.name),
      );
      if (gltfFile) {
        callbacksRef.current.onDropGltfAt(gltfFile, dropX, dropY, dropZ);
        return;
      }

      if (dropEntry) {
        if (dropEntry.placement === 'scatter') {
          callbacksRef.current.onPaintScatter(dropEntry.id, dropX, dropZ);
          return;
        }
        const catMap = new Map(catalogRef.current.map((c) => [c.id, c]));
        const solved = resolvePlacementTransform({
          entry: dropEntry,
          x: dropX,
          z: dropZ,
          surfaceY: dropY,
          hitSurface: hit?.surfaceType,
          scale: 1.0,
          rotY: 0,
          existingObjects: placedObjectsRef.current,
          catalogMap: catMap,
          gridSnap: snapRef.current.gridSnap,
          gridStep: snapRef.current.gridStep,
        });
        if (solved.valid) {
          callbacksRef.current.onPlaceObject(
            dropEntry,
            solved.x,
            solved.y,
            solved.z,
            solved.rotY,
            solved.tiltX,
            solved.tiltZ,
            false,
          );
        }
      }
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('dragover', onDragOver);
    canvas.addEventListener('drop', onDrop);

    // --- Post-Processing Pipeline (GPU only) ---
    const initW = container.clientWidth || window.innerWidth;
    const initH = Math.max(1, container.clientHeight || window.innerHeight);
    let hdrRenderTarget: THREE.WebGLRenderTarget | null = null;
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    let bokehPass: BokehPass | null = null;
    let smaaPass: SMAAPass | null = null;
    let outputPass: OutputPass | null = null;
    let gradeVignettePass: ShaderPass | null = null;

    const adaptiveState = createAdaptiveQualityState();

    if (!isSoftwareGl) {
      hdrRenderTarget = new THREE.WebGLRenderTarget(initW, initH, {
        type: THREE.HalfFloatType,
        samples: 4,
      });
      composer = new EffectComposer(renderer, hdrRenderTarget);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, initialConfig.maxPixelRatio, 1.5));
      composer.setSize(initW, initH);

      const renderPass = new RenderPass(scene, camera);
      bloomPass = new UnrealBloomPass(
        new THREE.Vector2(initW, initH),
        0.34,
        0.48,
        0.92,
      );
      bokehPass = new BokehPass(scene, camera, {
        focus: 8.5,
        aperture: 0.00018,
        maxblur: 0.0045,
      });
      bokehPass.enabled = settingsRef.current.dofEnabled;

      smaaPass = new SMAAPass();
      outputPass = new OutputPass();
      gradeVignettePass = new ShaderPass(GardenGradeVignetteShader);

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(bokehPass);
      composer.addPass(smaaPass);
      composer.addPass(outputPass);
      composer.addPass(gradeVignettePass);
    }

    let lightingState = computeLightingForTime(settingsRef.current.timeOfDay);
    atmosphereRig.applyLighting(lightingState, renderer, scene, true);
    sakuraRig.setSeason(settingsRef.current.season);
    undergrowthRig.setSeason(settingsRef.current.season);
    petalsRig.setSeason(settingsRef.current.season);
    libraryManager.setSeason(settingsRef.current.season);
    syncLibraryScene();

    const syncAdaptiveEffects = (level: AdaptiveLevel) => {
      const cfg = QUALITY_CONFIGS[settingsRef.current.quality];
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      const basePr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, cfg.maxPixelRatio, 1.5);
      const pr = level >= 1 ? Math.min(basePr, 1.0) : basePr;

      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      if (composer && bloomPass) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
        bloomPass.enabled = level < 2;
        bloomPass.strength = level === 0 ? 0.34 : 0.18;
      }
      if (bokehPass) {
        bokehPass.enabled = settingsRef.current.dofEnabled && level === 0;
      }
      if (smaaPass) {
        smaaPass.enabled = level < 2;
      }
      if (level === 2) {
        atmosphereRig.setGodRayCount(Math.min(2, cfg.godRayCount));
      } else {
        atmosphereRig.setGodRayCount(cfg.godRayCount);
      }
    };

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    applySettingsRef.current = (next, prev) => {
      if (next.quality !== prev.quality) {
        const cfg = QUALITY_CONFIGS[next.quality];
        terrainRig.rebuild(cfg.terrainSegments);
        waterRig.rebuild(cfg.waterSegments);
        rocksRig.rebuild(cfg.pebbleCount, cfg.shoreRockCount);
        koiRig.rebuild(cfg.koiCount);
        sakuraRig.rebuild(cfg.sakuraBlossomCount);
        undergrowthRig.rebuild(cfg);
        petalsRig.rebuild(cfg.fallenPetalCount, cfg.airPetalCount);
        atmosphereRig.setShadowQuality(cfg.shadowMapSize, !isSoftwareGl);
        syncAdaptiveEffects(adaptiveState.level);
      }
      if (next.timeOfDay !== prev.timeOfDay) {
        lightingState = computeLightingForTime(next.timeOfDay);
        atmosphereRig.applyLighting(lightingState, renderer, scene, false);
        if (gradeVignettePass) {
          const sunLow = Math.max(0, 1 - lightingState.elevationDeg / 45);
          gradeVignettePass.uniforms.uWarmth.value = 0.04 + sunLow * 0.08;
        }
      }
      if (next.season !== prev.season) {
        sakuraRig.setSeason(next.season);
        undergrowthRig.setSeason(next.season);
        petalsRig.setSeason(next.season);
        libraryManager.setSeason(next.season);
      }
      if (next.showPetals !== prev.showPetals) {
        petalsRig.setVisible(next.showPetals);
      }
      if (next.dofEnabled !== prev.dofEnabled && bokehPass) {
        bokehPass.enabled = next.dofEnabled && adaptiveState.level === 0;
      }
    };

    const handleResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = Math.max(1, container.clientHeight || window.innerHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      const cfg = QUALITY_CONFIGS[settingsRef.current.quality];
      const basePr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, cfg.maxPixelRatio, 1.5);
      const pr = adaptiveState.level >= 1 ? Math.min(basePr, 1.0) : basePr;
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h);
      if (composer && bloomPass) {
        composer.setPixelRatio(pr);
        composer.setSize(w, h);
        bloomPass.resolution.set(w, h);
      }
    };
    window.addEventListener('resize', handleResize);

    const _sunDir = new THREE.Vector3();
    const _sunCol = new THREE.Color();
    const startMs = performance.now();
    let prevTimeSec = 0;
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) return;
          const status = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (status === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            frameId = window.setTimeout(cb, 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      } else {
        frameId = window.setTimeout(cb, 80);
      }
    }

    function tick() {
      if (disposed) return;
      const elapsed = (performance.now() - startMs) * 0.001;
      const rawDt = Math.max(0.001, elapsed - prevTimeSec);
      const dt = Math.min(0.05, rawDt);
      prevTimeSec = elapsed;
      const currentSettings = settingsRef.current;

      const adaptiveRes = stepAdaptiveQuality(adaptiveState, rawDt, isSoftwareGl);
      if (adaptiveRes.changed) {
        syncAdaptiveEffects(adaptiveRes.level);
        callbacksRef.current.onAdaptiveLevelChange?.(adaptiveRes.level);
      }

      if (focusTween?.active) {
        const lerpK = 1 - Math.exp(-6.5 * dt);
        camera.position.lerp(focusTween.targetCamPos, lerpK);
        controls.target.lerp(focusTween.targetLook, lerpK);
        if (camera.position.distanceTo(focusTween.targetCamPos) < 0.05) {
          focusTween.active = false;
        }
      }

      controls.update();
      const minCamY = groundHeightAt(camera.position.x, camera.position.z) + 0.35;
      if (camera.position.y < minCamY) {
        camera.position.y = minCamY;
      }

      if (bokehPass && bokehPass.enabled) {
        const focusDist = THREE.MathUtils.clamp(
          camera.position.distanceTo(controls.target),
          3.0,
          18.0,
        );
        (bokehPass.uniforms as Record<string, THREE.IUniform>).focus.value = focusDist;
      }

      _sunDir
        .set(
          lightingState.sunDirection.x,
          lightingState.sunDirection.y,
          lightingState.sunDirection.z,
        )
        .normalize();
      _sunCol.setRGB(
        lightingState.sunColor[0],
        lightingState.sunColor[1],
        lightingState.sunColor[2],
      );

      terrainRig.updateTime(elapsed);
      waterRig.update(elapsed, currentSettings.windStrength, _sunDir, _sunCol);
      lanternsRig.update(elapsed, currentSettings.timeOfDay, currentSettings.lanternMode);
      minkaRig.update(elapsed, currentSettings.timeOfDay);
      koiRig.update(dt, elapsed);
      sakuraRig.update(elapsed, currentSettings.windStrength, _sunDir, _sunCol);
      undergrowthRig.update(elapsed, currentSettings.windStrength, _sunDir, _sunCol);
      petalsRig.update(elapsed, currentSettings.windStrength, _sunDir, _sunCol);
      libraryManager.update(
        elapsed,
        currentSettings.timeOfDay,
        currentSettings.lanternMode,
        currentSettings.windStrength,
        currentSettings.season,
      );
      atmosphereRig.updateAnimation(
        elapsed,
        currentSettings.windStrength,
        lightingState.godRayStrength,
      );

      if (composer) {
        composer.render();
      } else {
        renderer.render(scene, camera);
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('dragover', onDragOver);
      canvas.removeEventListener('drop', onDrop);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      canvas.removeEventListener('webglcontextrestored', onContextRestored);
      transformControls.dispose();
      controls.dispose();
      thumbnailCache.dispose();
      libraryManager.dispose();
      bloomPass?.dispose();
      bokehPass?.dispose();
      smaaPass?.dispose();
      outputPass?.dispose();
      gradeVignettePass?.dispose();
      composer?.dispose();
      hdrRenderTarget?.dispose();
      terrainRig.dispose();
      rocksRig.dispose();
      waterRig.dispose();
      steppingStonesRig.dispose();
      bridgeRig.dispose();
      lanternsRig.dispose();
      minkaRig.dispose();
      koiRig.dispose();
      sakuraRig.dispose();
      undergrowthRig.dispose();
      petalsRig.dispose();
      atmosphereRig.dispose();
      textures.dispose();
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full">
      <div
        ref={mountRef}
        data-testid="garden-viewport"
        className={`w-full h-full ${
          activePlaceItemId
            ? 'cursor-crosshair'
            : 'cursor-grab active:cursor-grabbing'
        }`}
      />
      {webglError && (
        <div
          role="alert"
          className="absolute inset-0 flex items-center justify-center bg-[#141713] px-6 text-center"
        >
          <div className="max-w-md border border-[#f3efe6]/15 bg-[#1b1f19] p-6 rounded-xl">
            <h2 className="font-display text-2xl text-[#f3efe6] mb-2">
              Không thể khởi tạo khung cảnh 3D
            </h2>
            <p className="text-sm text-[#f3efe6]/75 leading-relaxed">{webglError}</p>
          </div>
        </div>
      )}
    </div>
  );
}
