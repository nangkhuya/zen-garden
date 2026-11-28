import type * as THREE from 'three';

export type CatalogCategory =
  | 'all'
  | 'lanterns-stone'
  | 'stones-gravel'
  | 'karesansui'
  | 'water'
  | 'bridges'
  | 'furniture'
  | 'foliage'
  | 'custom';

export type PlacementSurface =
  | 'ground'
  | 'groundOrWater'
  | 'water'
  | 'waterEdge'
  | 'floor'
  | 'tatami'
  | 'wall'
  | 'surface'
  | 'scatter';

export type TriangleTier = 'S' | 'M' | 'L';

export type FootprintShape =
  | { type: 'circle'; radius: number }
  | { type: 'box'; w: number; d: number };

export interface ObjectBuildParams {
  variant: number;
  seed: number;
  aging: number;
  [key: string]: unknown;
}

export interface LightSpec {
  color: number;
  intensity: number;
  distance: number;
  flicker?: boolean;
}

export interface CatalogEntry {
  id: string;
  name: {
    vi: string;
    ja: string;
    romaji: string;
  };
  category: Exclude<CatalogCategory, 'all'>;
  tags: string[];
  desc_vi: string;
  realSize: { w: number; d: number; h: number };
  scaleRange: [number, number];
  placement: PlacementSurface;
  footprint: FootprintShape;
  variants: number;
  aging: boolean;
  sacred: boolean;
  light: LightSpec | null;
  tris: TriangleTier;
  /** True for heavy carved stone or boulders that settle slightly into earth and tilt gently on slopes */
  heavyStone?: boolean;
  /** Estimated triangles per instance used for scene budget calculation */
  estimatedTris?: number;
  build: (rng: () => number, params: ObjectBuildParams) => THREE.Group;
}

export interface ScatterPoint {
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  tint: number;
}

export interface PlacedObjectRecord {
  uid: string;
  id: string;
  variant: number;
  seed: number;
  pos: [number, number, number];
  rotY: number;
  scale: number;
  aging: number;
  locked?: boolean;
  hidden?: boolean;
  params?: Record<string, unknown>;
}

export interface SceneSerializationV1 {
  version: 1;
  objects: Array<{
    id: string;
    variant: number;
    seed: number;
    pos: [number, number, number];
    rotY: number;
    scale: number;
    aging: number;
    locked?: boolean;
    hidden?: boolean;
    params?: Record<string, unknown>;
  }>;
}

export type TransformMode = 'translate' | 'rotate' | 'scale';

export interface SnapSettings {
  gridSnap: boolean;
  gridStep: number;
  angleSnap: boolean;
  angleStepDeg: number;
}

export interface ScatterBrushSettings {
  radius: number;
  density: number;
  eraser: boolean;
}
