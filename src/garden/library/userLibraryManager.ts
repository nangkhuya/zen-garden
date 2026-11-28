import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { computeLanternLightFactor } from '../lightingMath';
import { mulberry32 } from '../noise';
import type { ProceduralTexturePack } from '../proceduralTextures';
import { getPlantSeasonState } from '../seasonMath';
import { groundHeightAt } from '../terrainMath';
import type { GardenSeason, LanternLightMode } from '../types';
import type {
  CatalogEntry,
  PlacedObjectRecord,
  ScatterPoint,
} from './catalogTypes';

interface ActiveObjectInstance {
  uid: string;
  id: string;
  variant: number;
  seed: number;
  lengthM?: number;
  group: THREE.Group;
  light?: THREE.PointLight;
  baseIntensity?: number;
  phase: number;
}

/**
 * Builds a clean, understated 1.65 m tall human silhouette figure
 * (standing near the stepping stones) to verify real-world scale.
 */
function createHumanReferenceSilhouette(): THREE.Group {
  const fig = new THREE.Group();
  fig.name = 'HumanReference165';

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc9bfab),
    roughness: 0.74,
    metalness: 0.04,
    transparent: true,
    opacity: 0.94,
    envMapIntensity: 0.25,
  });

  // Total height = 1.65 m, origin at bottom of feet (y = 0)
  const legL = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.68, 4, 8), mat);
  legL.position.set(-0.085, 0.395, 0);
  const legR = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.68, 4, 8), mat);
  legR.position.set(0.085, 0.395, 0);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.135, 0.44, 6, 10), mat);
  torso.scale.set(1.18, 1.0, 0.72);
  torso.position.set(0, 1.05, 0);

  const armL = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.48, 4, 8), mat);
  armL.position.set(-0.21, 1.01, 0);
  armL.rotation.z = 0.08;
  const armR = new THREE.Mesh(new THREE.CapsuleGeometry(0.042, 0.48, 4, 8), mat);
  armR.position.set(0.21, 1.01, 0);
  armR.rotation.z = -0.08;

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.09, 8), mat);
  neck.position.set(0, 1.38, 0);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.105, 12, 10), mat);
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, 1.535, 0);

  // Subtle base scale disc showing 1.65 m footprint
  const baseRing = new THREE.Mesh(
    new THREE.RingGeometry(0.26, 0.30, 28),
    new THREE.MeshBasicMaterial({
      color: 0xd4b475,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.72,
    }),
  );
  baseRing.rotation.x = -Math.PI / 2;
  baseRing.position.y = 0.015;

  for (const m of [legL, legR, torso, armL, armR, neck, head]) {
    m.castShadow = true;
    m.receiveShadow = true;
    fig.add(m);
  }
  fig.add(baseRing);

  const x = 0.15;
  const z = -0.9;
  fig.position.set(x, groundHeightAt(x, z), z);
  fig.rotation.y = -0.25;
  fig.visible = false;

  fig.userData.disposeAll = () => {
    fig.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  };

  return fig;
}

export class UserLibrarySceneManager {
  public readonly root = new THREE.Group();
  public readonly placedRoot = new THREE.Group();
  public readonly scatterRoot = new THREE.Group();
  public readonly ghostGroup = new THREE.Group();
  public readonly brushRing: THREE.Mesh;
  public readonly humanRefGroup: THREE.Group;

  private instances = new Map<string, ActiveObjectInstance>();
  private scatterMeshes = new Map<string, THREE.InstancedMesh>();
  private scatterTemplates = new Map<
    string,
    {
      geometry: THREE.BufferGeometry;
      material: THREE.Material;
      baseColor: THREE.Color;
      dispose: () => void;
    }
  >();

  private selectionBox: THREE.BoxHelper | null = null;
  private selectionBaseRing: THREE.Mesh;

  private ghostItemId: string | null = null;
  private ghostVariant = 0;
  private ghostPreviewObj: THREE.Group | null = null;
  private ghostMatValid: THREE.MeshBasicMaterial;
  private ghostMatInvalid: THREE.MeshBasicMaterial;

  private customTemplates = new Map<string, THREE.Group>();
  private gltfLoader = new GLTFLoader();
  private currentSeason: GardenSeason = 'spring';
  private lastScatterPoints = new Map<string, ScatterPoint[]>();

  constructor(private textures: ProceduralTexturePack) {
    this.root.name = 'UserObjectLibraryRoot';
    this.placedRoot.name = 'PlacedLibraryObjects';
    this.scatterRoot.name = 'ScatterLibraryObjects';
    this.ghostGroup.name = 'PlacementGhostPreview';
    this.ghostGroup.visible = false;

    this.ghostMatValid = new THREE.MeshBasicMaterial({
      color: 0x5fd38d,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    });
    this.ghostMatInvalid = new THREE.MeshBasicMaterial({
      color: 0xeb6459,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });

    this.brushRing = new THREE.Mesh(
      new THREE.RingGeometry(0.94, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0x89d697,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    this.brushRing.rotation.x = -Math.PI / 2;
    this.brushRing.visible = false;

    this.selectionBaseRing = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0xd4b475,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    this.selectionBaseRing.rotation.x = -Math.PI / 2;
    this.selectionBaseRing.visible = false;

    this.humanRefGroup = createHumanReferenceSilhouette();

    this.root.add(
      this.placedRoot,
      this.scatterRoot,
      this.ghostGroup,
      this.brushRing,
      this.selectionBaseRing,
      this.humanRefGroup,
    );
  }

  private getOrCreateScatterTemplate(entry: CatalogEntry) {
    const existing = this.scatterTemplates.get(entry.id);
    if (existing) return existing;

    const sample = entry.build(mulberry32(7001 + entry.id.length * 31), {
      variant: 0,
      seed: 7001,
      aging: 0.25,
    });
    let firstMesh: THREE.Mesh | null = null;
    sample.traverse((obj) => {
      if (!firstMesh && obj instanceof THREE.Mesh) {
        firstMesh = obj;
      }
    });

    if (!firstMesh) {
      const fallbackGeom = new THREE.BoxGeometry(0.2, 0.2, 0.2);
      const fallbackMat = new THREE.MeshStandardMaterial({ color: 0xffffff });
      const tpl = {
        geometry: fallbackGeom,
        material: fallbackMat,
        baseColor: new THREE.Color(0x88aa66),
        dispose: () => {
          fallbackGeom.dispose();
          fallbackMat.dispose();
        },
      };
      this.scatterTemplates.set(entry.id, tpl);
      return tpl;
    }

    const mesh = firstMesh as THREE.Mesh;
    const geometry = mesh.geometry.clone();
    const rawMat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const material = rawMat.clone();
    const baseColor = new THREE.Color(0xffffff);
    if (material instanceof THREE.MeshStandardMaterial) {
      baseColor.copy(material.color);
      // InstancedMesh multiplies material.color * instanceColor, so neutralize material.color
      material.color.setHex(0xffffff);
    }

    if (typeof sample.userData.disposeAsset === 'function') {
      sample.userData.disposeAsset();
    }

    const tpl = {
      geometry,
      material,
      baseColor,
      dispose: () => {
        geometry.dispose();
        material.dispose();
      },
    };
    this.scatterTemplates.set(entry.id, tpl);
    return tpl;
  }

  public getPlacedObjectGroup(uid: string): THREE.Group | undefined {
    return this.instances.get(uid)?.group;
  }

  public getSelectableTargets(): THREE.Object3D[] {
    const targets: THREE.Object3D[] = [];
    for (const inst of this.instances.values()) {
      if (inst.group.visible) targets.push(inst.group);
    }
    return targets;
  }

  public findUidFromHitObject(hit: THREE.Object3D): string | null {
    let cur: THREE.Object3D | null = hit;
    while (cur && cur !== this.placedRoot) {
      if (typeof cur.userData.libraryUid === 'string') {
        return cur.userData.libraryUid;
      }
      cur = cur.parent;
    }
    return null;
  }

  public syncPlacedObjects(
    records: readonly PlacedObjectRecord[],
    catalogMap: ReadonlyMap<string, CatalogEntry>,
    selectedUid: string | null,
    allowShadows: boolean,
  ): void {
    const keepUids = new Set(records.map((r) => r.uid));

    // Remove deleted instances cleanly
    for (const [uid, inst] of this.instances.entries()) {
      if (!keepUids.has(uid)) {
        this.placedRoot.remove(inst.group);
        if (typeof inst.group.userData.disposeAsset === 'function') {
          inst.group.userData.disposeAsset();
        }
        this.instances.delete(uid);
      }
    }

    // Create or update active instances
    for (const rec of records) {
      const entry = catalogMap.get(rec.id);
      if (!entry) continue;

      let inst = this.instances.get(rec.uid);
      const recLengthM =
        typeof rec.params?.lengthM === 'number' ? rec.params.lengthM : undefined;
      const needsRebuild =
        !inst ||
        inst.id !== rec.id ||
        inst.variant !== rec.variant ||
        inst.seed !== rec.seed ||
        inst.lengthM !== recLengthM;

      if (needsRebuild) {
        if (inst) {
          this.placedRoot.remove(inst.group);
          if (typeof inst.group.userData.disposeAsset === 'function') {
            inst.group.userData.disposeAsset();
          }
        }

        const rng = mulberry32(rec.seed);
        const group = entry.build(rng, {
          variant: rec.variant,
          seed: rec.seed,
          aging: rec.aging,
          season: this.currentSeason,
          ...(rec.params || {}),
        });
        group.userData.libraryUid = rec.uid;
        group.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.castShadow = allowShadows;
            child.receiveShadow = true;
          }
        });

        let light: THREE.PointLight | undefined;
        if (entry.light) {
          light = new THREE.PointLight(
            entry.light.color,
            entry.light.intensity,
            entry.light.distance,
            1.7,
          );
          const off = entry.light.offset ?? [0, entry.realSize.h * 0.72, 0];
          light.position.set(off[0], off[1], off[2]);
          group.add(light);
        }

        this.placedRoot.add(group);
        inst = {
          uid: rec.uid,
          id: rec.id,
          variant: rec.variant,
          seed: rec.seed,
          lengthM: recLengthM,
          group,
          light,
          baseIntensity: entry.light?.intensity,
          phase: (rec.seed % 100) * 0.13,
        };
        this.instances.set(rec.uid, inst);
      }

      if (!inst) continue;
      inst.group.position.set(rec.pos[0], rec.pos[1], rec.pos[2]);
      const tiltX = typeof rec.params?.tiltX === 'number' ? rec.params.tiltX : 0;
      const tiltZ = typeof rec.params?.tiltZ === 'number' ? rec.params.tiltZ : 0;
      inst.group.rotation.set(tiltX, rec.rotY, tiltZ);
      inst.group.scale.setScalar(rec.scale);
      inst.group.visible = !rec.hidden;
      if (typeof inst.group.userData.setAging === 'function') {
        inst.group.userData.setAging(rec.aging);
      }
    }

    this.updateSelectionHighlight(selectedUid);
  }

  public updateSelectionHighlight(selectedUid: string | null): void {
    if (this.selectionBox) {
      this.root.remove(this.selectionBox);
      this.selectionBox.dispose();
      this.selectionBox = null;
    }
    this.selectionBaseRing.visible = false;

    if (!selectedUid) return;
    const inst = this.instances.get(selectedUid);
    if (!inst || !inst.group.visible) return;

    inst.group.updateMatrixWorld(true);
    this.selectionBox = new THREE.BoxHelper(inst.group, 0xd4b475);
    this.root.add(this.selectionBox);

    const box = new THREE.Box3().setFromObject(inst.group);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);
    const r = Math.max(0.32, Math.hypot(size.x, size.z) * 0.56);
    this.selectionBaseRing.position.set(center.x, box.min.y + 0.015, center.z);
    this.selectionBaseRing.scale.setScalar(r);
    this.selectionBaseRing.visible = true;
  }

  public syncScatter(
    scatterById: Record<string, ScatterPoint[]>,
    catalogMap: ReadonlyMap<string, CatalogEntry>,
  ): void {
    const activeIds = new Set(
      Object.entries(scatterById)
        .filter(([, pts]) => pts.length > 0)
        .map(([id]) => id),
    );

    for (const [id, mesh] of this.scatterMeshes.entries()) {
      if (!activeIds.has(id)) {
        this.scatterRoot.remove(mesh);
        mesh.dispose();
        this.scatterMeshes.delete(id);
      }
    }

    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    for (const id of activeIds) {
      const pts = scatterById[id] || [];
      const entry = catalogMap.get(id);
      if (!entry) continue;
      const tpl = this.getOrCreateScatterTemplate(entry);

      let mesh = this.scatterMeshes.get(id);
      const needed = Math.max(1, pts.length);
      if (!mesh || mesh.instanceMatrix.count < needed) {
        if (mesh) {
          this.scatterRoot.remove(mesh);
          mesh.dispose();
        }
        const cap = Math.max(64, Math.ceil(needed * 1.5));
        mesh = new THREE.InstancedMesh(tpl.geometry, tpl.material, cap);
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.frustumCulled = true;
        this.scatterRoot.add(mesh);
        this.scatterMeshes.set(id, mesh);
      }

      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.setScalar(p.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        const seasonState = getPlantSeasonState(id, this.currentSeason);
        const seasonHex = seasonState.leafPalette[0];
        color.setHex(seasonHex).offsetHSL(p.tint * 0.28, p.tint * 0.25, p.tint * 0.55);
        mesh.setColorAt(i, color);
      }

      this.lastScatterPoints.set(id, pts);
      mesh.count = pts.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }

  public setSeason(season: GardenSeason): void {
    if (this.currentSeason === season) return;
    this.currentSeason = season;

    for (const inst of this.instances.values()) {
      if (typeof inst.group.userData.applySeason === 'function') {
        inst.group.userData.applySeason(season);
      }
    }

    const color = new THREE.Color();
    for (const [id, mesh] of this.scatterMeshes.entries()) {
      const pts = this.lastScatterPoints.get(id);
      if (!pts) continue;
      const seasonState = getPlantSeasonState(id, season);
      const seasonHex = seasonState.leafPalette[0];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        color.setHex(seasonHex).offsetHSL(p.tint * 0.28, p.tint * 0.25, p.tint * 0.55);
        mesh.setColorAt(i, color);
      }
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  public setGhostPreview(
    entry: CatalogEntry | null,
    variant: number,
    pose: { x: number; y: number; z: number; rotY: number; scale: number; tiltX: number; tiltZ: number; valid: boolean } | null,
  ): void {
    if (!entry || !pose) {
      this.ghostGroup.visible = false;
      return;
    }

    if (this.ghostItemId !== entry.id || this.ghostVariant !== variant || !this.ghostPreviewObj) {
      if (this.ghostPreviewObj) {
        this.ghostGroup.remove(this.ghostPreviewObj);
        if (typeof this.ghostPreviewObj.userData.disposeAsset === 'function') {
          this.ghostPreviewObj.userData.disposeAsset();
        }
      }
      const rng = mulberry32(9001 + variant * 13);
      const preview = entry.build(rng, {
        variant,
        seed: 9001,
        aging: 0.25,
        season: this.currentSeason,
      });
      preview.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.castShadow = false;
          obj.receiveShadow = false;
        }
      });
      this.ghostPreviewObj = preview;
      this.ghostGroup.add(preview);
      this.ghostItemId = entry.id;
      this.ghostVariant = variant;
    }

    const mat = pose.valid ? this.ghostMatValid : this.ghostMatInvalid;
    this.ghostPreviewObj.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.material = mat;
      }
    });

    this.ghostGroup.position.set(pose.x, pose.y, pose.z);
    this.ghostGroup.rotation.set(pose.tiltX, pose.rotY, pose.tiltZ);
    this.ghostGroup.scale.setScalar(pose.scale);
    this.ghostGroup.visible = true;
  }

  public setBrushRing(
    visible: boolean,
    x = 0,
    y = 0,
    z = 0,
    radius = 1.2,
    eraser = false,
  ): void {
    this.brushRing.visible = visible;
    if (!visible) return;
    this.brushRing.position.set(x, y + 0.04, z);
    this.brushRing.scale.setScalar(radius);
    const mat = this.brushRing.material as THREE.MeshBasicMaterial;
    mat.color.setHex(eraser ? 0xeb6459 : 0x7fd88d);
  }

  public update(
    elapsed: number,
    timeOfDay: number,
    lanternMode: LanternLightMode = 'auto',
    windStrength = 0.55,
    season: GardenSeason = this.currentSeason,
  ): void {
    const lightFactor = computeLanternLightFactor(timeOfDay, lanternMode);
    for (const inst of this.instances.values()) {
      if (!inst.group.visible) continue;
      if (typeof inst.group.userData.updateAnimation === 'function') {
        inst.group.userData.updateAnimation(elapsed, timeOfDay, lightFactor, windStrength, season);
      }
      if (inst.light && inst.baseIntensity !== undefined) {
        if (lightFactor <= 0.01) {
          inst.light.visible = false;
          inst.light.intensity = 0;
        } else {
          inst.light.visible = true;
          const flicker =
            1.0 +
            Math.sin(elapsed * 5.2 + inst.phase) * 0.06 +
            Math.sin(elapsed * 11.7 + inst.phase) * 0.03;
          inst.light.intensity = inst.baseIntensity * lightFactor * flicker;
        }
      }
    }
    for (const tpl of this.scatterTemplates.values()) {
      const uniforms = tpl.material.userData?.plantUniforms as
        | { uTime: { value: number }; uWindStrength: { value: number } }
        | undefined;
      if (uniforms) {
        uniforms.uTime.value = elapsed;
        uniforms.uWindStrength.value = windStrength;
      }
    }
    if (this.selectionBox && this.selectionBox.visible) {
      this.selectionBox.update();
    }
  }

  /**
   * Parses a user-dropped .glb / .gltf file, normalizes scale and base-center pivot,
   * and returns a ready-to-use CatalogEntry under category "Của tôi" ('custom').
   */
  public async importGltfFile(file: File): Promise<CatalogEntry> {
    const buffer = await file.arrayBuffer();
    const gltf = await new Promise<{ scene: THREE.Group }>((resolve, reject) => {
      this.gltfLoader.parse(buffer, '', resolve, reject);
    });

    const template = gltf.scene;
    template.updateMatrixWorld(true);
    const rawBox = new THREE.Box3().setFromObject(template);
    const rawSize = new THREE.Vector3();
    const rawCenter = new THREE.Vector3();
    rawBox.getSize(rawSize);
    rawBox.getCenter(rawCenter);

    const maxSpan = Math.max(0.001, rawSize.x, rawSize.y, rawSize.z);
    const normScale = maxSpan > 2.4 || maxSpan < 0.25 ? 1.1 / maxSpan : 1.0;

    // Normalize child wrapper so origin is at bottom-center (0, 0, 0)
    const wrapper = new THREE.Group();
    template.scale.multiplyScalar(normScale);
    template.position.set(
      -rawCenter.x * normScale,
      -rawBox.min.y * normScale,
      -rawCenter.z * normScale,
    );
    wrapper.add(template);
    wrapper.updateMatrixWorld(true);

    const normBox = new THREE.Box3().setFromObject(wrapper);
    const finalSize = new THREE.Vector3();
    normBox.getSize(finalSize);

    const cleanName = file.name.replace(/\.(glb|gltf)$/i, '').trim() || 'Mô hình riêng';
    const entryId = `custom-${Date.now().toString(36)}`;
    this.customTemplates.set(entryId, wrapper);

    let triEstimate = 0;
    wrapper.traverse((obj) => {
      if (obj instanceof THREE.Mesh && obj.geometry) {
        const g = obj.geometry;
        triEstimate += g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
      }
    });

    return {
      id: entryId,
      name: {
        vi: cleanName,
        ja: '自作',
        romaji: 'Custom',
      },
      category: 'custom',
      tags: ['glb', 'gltf', 'tải lên', 'của tôi', cleanName.toLowerCase()],
      desc_vi: `Mô hình 3D nhập từ tệp ${file.name} (${finalSize.x.toFixed(2)} × ${finalSize.z.toFixed(2)} × ${finalSize.y.toFixed(2)} m).`,
      realSize: {
        w: Number(finalSize.x.toFixed(2)),
        d: Number(finalSize.z.toFixed(2)),
        h: Number(finalSize.y.toFixed(2)),
      },
      scaleRange: [0.3, 3.0],
      placement: 'ground',
      footprint: {
        type: 'circle',
        radius: Math.max(0.25, Math.max(finalSize.x, finalSize.z) * 0.45),
      },
      variants: 1,
      aging: false,
      sacred: false,
      light: null,
      tris: triEstimate > 3000 ? 'L' : triEstimate > 900 ? 'M' : 'S',
      estimatedTris: Math.max(120, Math.round(triEstimate)),
      build: () => {
        const clone = wrapper.clone(true);
        clone.userData.disposeAsset = () => {
          // Template geometries/materials remain cached in customTemplates until manager disposal
        };
        return clone;
      },
    };
  }

  public dispose(): void {
    for (const inst of this.instances.values()) {
      if (typeof inst.group.userData.disposeAsset === 'function') {
        inst.group.userData.disposeAsset();
      }
    }
    this.instances.clear();

    for (const m of this.scatterMeshes.values()) {
      m.dispose();
    }
    this.scatterMeshes.clear();

    if (this.ghostPreviewObj && typeof this.ghostPreviewObj.userData.disposeAsset === 'function') {
      this.ghostPreviewObj.userData.disposeAsset();
    }
    for (const tpl of this.scatterTemplates.values()) {
      tpl.dispose();
    }
    this.scatterTemplates.clear();
    this.ghostMatValid.dispose();
    this.ghostMatInvalid.dispose();
    this.selectionBox?.dispose();
    this.selectionBaseRing.geometry.dispose();
    (this.selectionBaseRing.material as THREE.Material).dispose();
    this.brushRing.geometry.dispose();
    (this.brushRing.material as THREE.Material).dispose();

    if (typeof this.humanRefGroup.userData.disposeAll === 'function') {
      this.humanRefGroup.userData.disposeAll();
    }

    for (const tpl of this.customTemplates.values()) {
      tpl.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry?.dispose();
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
          else obj.material?.dispose();
        }
      });
    }
    this.customTemplates.clear();
  }
}
