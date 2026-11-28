export type QualityPreset = 'low' | 'medium' | 'high';

export type LanternLightMode = 'auto' | 'on' | 'off';

export type GardenSeason = 'spring' | 'summer' | 'autumn' | 'winter';

export interface GardenSettings {
  quality: QualityPreset;
  /** Global botanical season affecting foliage, flowers, and falling petals */
  season: GardenSeason;
  /** Hour of day in [5.75, 18.75], default 17.33 (~17:20 golden hour) */
  timeOfDay: number;
  /** Wind strength in [0.0, 1.5], default 0.55 */
  windStrength: number;
  /** Toggle drifting & floating sakura petals / autumn leaves */
  showPetals: boolean;
  /** Optional light depth-of-field post-processing */
  dofEnabled: boolean;
  /** Stone & floor lantern lighting mode: automatic at dusk, always on, or always off */
  lanternMode: LanternLightMode;
}

export interface QualityConfig {
  labelVi: string;
  maxPixelRatio: number;
  terrainSegments: number;
  waterSegments: number;
  shadowMapSize: number;
  pebbleCount: number;
  shoreRockCount: number;
  godRayCount: number;
  sakuraBlossomCount: number;
  fernCount: number;
  azaleaClusterCount: number;
  grassTuftCount: number;
  mossPatchCount: number;
  fallenPetalCount: number;
  airPetalCount: number;
  koiCount: number;
  envUpdateThrottleMs: number;
}

export const QUALITY_CONFIGS: Record<QualityPreset, QualityConfig> = {
  low: {
    labelVi: 'Thấp',
    maxPixelRatio: 1.0,
    terrainSegments: 96,
    waterSegments: 52,
    shadowMapSize: 512,
    pebbleCount: 180,
    shoreRockCount: 54,
    godRayCount: 3,
    sakuraBlossomCount: 1800,
    fernCount: 140,
    azaleaClusterCount: 240,
    grassTuftCount: 220,
    mossPatchCount: 120,
    fallenPetalCount: 520,
    airPetalCount: 160,
    koiCount: 8,
    envUpdateThrottleMs: 180,
  },
  medium: {
    labelVi: 'Trung bình',
    maxPixelRatio: 1.25,
    terrainSegments: 132,
    waterSegments: 72,
    shadowMapSize: 1024,
    pebbleCount: 320,
    shoreRockCount: 84,
    godRayCount: 5,
    sakuraBlossomCount: 3200,
    fernCount: 240,
    azaleaClusterCount: 420,
    grassTuftCount: 380,
    mossPatchCount: 210,
    fallenPetalCount: 880,
    airPetalCount: 280,
    koiCount: 10,
    envUpdateThrottleMs: 110,
  },
  high: {
    labelVi: 'Cao',
    maxPixelRatio: 1.5,
    terrainSegments: 192,
    waterSegments: 104,
    shadowMapSize: 2048,
    pebbleCount: 520,
    shoreRockCount: 114,
    godRayCount: 7,
    sakuraBlossomCount: 4600,
    fernCount: 340,
    azaleaClusterCount: 620,
    grassTuftCount: 540,
    mossPatchCount: 300,
    fallenPetalCount: 1280,
    airPetalCount: 420,
    koiCount: 12,
    envUpdateThrottleMs: 70,
  },
};

export interface SurfaceWeights {
  moss: number;
  dampEarth: number;
  gravel: number;
  pondBed: number;
}
