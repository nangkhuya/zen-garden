import * as THREE from 'three';
import { mulberry32 } from '../noise';
import type { CatalogEntry } from './catalogTypes';

/**
 * Lazily renders crisp 144x144 thumbnails once onto an offscreen WebGL canvas
 * using a single reusable tiny renderer so WebGL context limits are never exceeded.
 */
export class LibraryThumbnailCache {
  private cache = new Map<string, string>();
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.05, 50);
  private size = 144;

  constructor() {
    const hemi = new THREE.HemisphereLight(0xfaf2e4, 0x3b4434, 1.65);
    const key = new THREE.DirectionalLight(0xffe4bc, 2.35);
    key.position.set(2.4, 3.2, 2.6);
    const rim = new THREE.DirectionalLight(0xb2cbe4, 0.95);
    rim.position.set(-2.2, 1.4, -2.0);
    this.scene.add(hemi, key, rim);
  }

  private ensureRenderer(): THREE.WebGLRenderer | null {
    if (this.renderer) return this.renderer;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = this.size;
      canvas.height = this.size;
      const r = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        preserveDrawingBuffer: true,
      });
      r.outputColorSpace = THREE.SRGBColorSpace;
      r.toneMapping = THREE.ACESFilmicToneMapping;
      r.toneMappingExposure = 1.08;
      r.setSize(this.size, this.size, false);
      this.renderer = r;
      return r;
    } catch {
      return null;
    }
  }

  public getCached(id: string): string | undefined {
    return this.cache.get(id);
  }

  public setThumbnail(id: string, dataUrl: string): void {
    this.cache.set(id, dataUrl);
  }

  public renderThumbnail(entry: CatalogEntry): string | null {
    const existing = this.cache.get(entry.id);
    if (existing) return existing;

    const r = this.ensureRenderer();
    if (!r) return null;

    const rng = mulberry32(1042 + entry.id.length * 79);
    const group = entry.build(rng, { variant: 0, seed: 1042, aging: 0.38 });
    this.scene.add(group);

    // Frame object nicely using world Box3
    group.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(group);
    const center = new THREE.Vector3();
    const sizeVec = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(sizeVec);

    const maxDim = Math.max(0.25, sizeVec.x, sizeVec.y, sizeVec.z);
    const dist = maxDim * 2.15;
    this.camera.position.set(
      center.x + dist * 0.72,
      center.y + dist * 0.44,
      center.z + dist * 0.78,
    );
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();

    r.clear();
    r.render(this.scene, this.camera);
    const dataUrl = r.domElement.toDataURL('image/png');

    this.scene.remove(group);
    if (typeof group.userData.disposeAsset === 'function') {
      group.userData.disposeAsset();
    }

    this.cache.set(entry.id, dataUrl);
    return dataUrl;
  }

  public dispose(): void {
    this.cache.clear();
    this.renderer?.dispose();
    this.renderer = null;
  }
}
