import type { GardenSeason } from './types';

export const GARDEN_SEASON_ORDER: readonly GardenSeason[] = [
  'spring',
  'summer',
  'autumn',
  'winter',
];

export const SEASON_LABELS_VI: Record<GardenSeason, string> = {
  spring: 'Xuân',
  summer: 'Hạ',
  autumn: 'Thu',
  winter: 'Đông',
};

export interface SeasonalAppearance {
  /** Leaf/foliage visibility density factor (0 = bare/dormant, 1 = full canopy) */
  leafDensity: number;
  /** Primary & secondary foliage hex palette */
  leafPalette: readonly number[];
  /** Flower/berry visibility factor (0 = hidden, 1 = full bloom) */
  flowerDensity: number;
  /** Flower/berry hex palette */
  flowerPalette: readonly number[];
  /** Whether sakura/leaf cards use blossom texture vs leaf cluster texture */
  useBlossomTexture?: boolean;
}

const DEFAULT_EVERGREEN: Record<GardenSeason, SeasonalAppearance> = {
  spring: {
    leafDensity: 1,
    leafPalette: [0x2c4e24, 0x355b2a, 0x24421e],
    flowerDensity: 0,
    flowerPalette: [],
  },
  summer: {
    leafDensity: 1,
    leafPalette: [0x24461e, 0x2c5224, 0x1e3b19],
    flowerDensity: 0,
    flowerPalette: [],
  },
  autumn: {
    leafDensity: 1,
    leafPalette: [0x274720, 0x2f5026, 0x203b1a],
    flowerDensity: 0,
    flowerPalette: [],
  },
  winter: {
    leafDensity: 0.94,
    leafPalette: [0x1f3a1b, 0x274421, 0x193016],
    flowerDensity: 0,
    flowerPalette: [],
  },
};

const SPECIES_SEASON_TABLE: Record<string, Record<GardenSeason, SeasonalAppearance>> = {
  'sakura-yaezakura': {
    spring: {
      leafDensity: 0.18,
      leafPalette: [0x6b9444, 0x7aa34f],
      flowerDensity: 1.0,
      flowerPalette: [0xf7c5d5, 0xf3a3bc, 0xfadce6, 0xec86a8],
      useBlossomTexture: true,
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3d682b, 0x4c7936, 0x345b24],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.78,
      leafPalette: [0xb45c2a, 0xc77434, 0x9b4523, 0xd4923b],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x6a5c52],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'sakura-shidarezakura': {
    spring: {
      leafDensity: 0.14,
      leafPalette: [0x6e9847],
      flowerDensity: 1.0,
      flowerPalette: [0xfbe2ea, 0xf6c3d3, 0xf9d1de, 0xfff5f7],
      useBlossomTexture: true,
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x447130, 0x54823b, 0x3a6228],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.74,
      leafPalette: [0xc17232, 0xd38b3a, 0xa85328],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x6a5c52],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'sakura-somei-yoshino': {
    spring: {
      leafDensity: 0.1,
      leafPalette: [0x6d9646],
      flowerDensity: 1.0,
      flowerPalette: [0xfef3f5, 0xfce6ec, 0xf9d5e0, 0xfff9f9],
      useBlossomTexture: true,
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x406c2e, 0x4f7d38, 0x375d27],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.76,
      leafPalette: [0xb8662e, 0xc87f36, 0x9e4b25],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x6a5c52],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'ume-plum': {
    spring: {
      leafDensity: 0.42,
      leafPalette: [0x628c3d, 0x729d48],
      flowerDensity: 0.92,
      flowerPalette: [0xf9e5ea, 0xdf5b7b, 0xfff6f4, 0xc93b5c],
      useBlossomTexture: true,
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3b632a, 0x497334, 0x335523],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.75,
      leafPalette: [0x9f6c30, 0xb58338, 0x865426],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x50443d],
      flowerDensity: 0.85,
      flowerPalette: [0xfff4f5, 0xe87b94, 0xc73657],
      useBlossomTexture: true,
    },
  },
  'momiji-maple': {
    spring: {
      leafDensity: 0.94,
      leafPalette: [0x78a23a, 0x8cb546, 0x678f32, 0x9ec052],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3d6b2a, 0x4b7b34, 0x315a22],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.96,
      leafPalette: [0xc62d21, 0xdf5022, 0xa81f1b, 0xe68425],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x5d524a],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'matsu-pine': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x244320, 0x2d5027, 0x1d3819],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x203e1c, 0x284923, 0x1a3317],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1,
      leafPalette: [0x22401d, 0x2a4b24, 0x1b3418],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 1,
      leafPalette: [0x1c3619, 0x244020, 0x172d14],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'ginkgo-tree': {
    spring: {
      leafDensity: 0.9,
      leafPalette: [0x6da13e, 0x7fb24a, 0x5c8f34],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x4c8030, 0x5b913a, 0x406f28],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.95,
      leafPalette: [0xe6ba2a, 0xf2cb38, 0xd4a122, 0xf5d652],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x6e6256],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'weeping-willow': {
    spring: {
      leafDensity: 0.92,
      leafPalette: [0x7ba946, 0x8dba54, 0x679439],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x4b7c32, 0x5b8d3e, 0x3e6a29],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.82,
      leafPalette: [0xb49739, 0xc6aa44, 0x9b8030],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x64584c],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'bamboo-clump': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x4f7f36, 0x619242, 0x426f2d],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x43732f, 0x54853b, 0x386227],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.96,
      leafPalette: [0x567c35, 0x68893c, 0x45692b],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.9,
      leafPalette: [0x3d632b, 0x4a7033, 0x335424],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'bamboo-grove': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x58863c],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x497832],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1,
      leafPalette: [0x5d8038],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 1,
      leafPalette: [0x42672f],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'bodhi-tree': {
    spring: {
      leafDensity: 0.96,
      leafPalette: [0x679a3c, 0x7cb04b, 0x568732],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3c6f2c, 0x4b8036, 0x315e24],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.88,
      leafPalette: [0xbd9434, 0xcfa942, 0x8e8432],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.35,
      leafPalette: [0x9e7d3a, 0x856c35],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'wisteria-trellis': {
    spring: {
      leafDensity: 0.68,
      leafPalette: [0x6e9c43, 0x81ae50],
      flowerDensity: 1.0,
      flowerPalette: [0x8b6bc9, 0xa88be0, 0x7454b5, 0xc3adeb],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x416f2f, 0x50803a, 0x365e27],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.78,
      leafPalette: [0xc19e3a, 0xd4b247, 0xa48030],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0,
      leafPalette: [0x5d5046],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'karikomi-azalea': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x2b4b23, 0x35582a],
      flowerDensity: 1.0,
      flowerPalette: [0xe7708d, 0xd54d6e, 0xf2a5b8, 0xf8f0ea],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x26441f, 0x2f5026],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1,
      leafPalette: [0x2d4822, 0x3a4f25],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.96,
      leafPalette: [0x233b1d, 0x2b4423],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'camellia-shrub': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x1f3f1f, 0x284b26],
      flowerDensity: 0.9,
      flowerPalette: [0xc82b3b, 0xe36275, 0xf8eef0],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x1c3a1c, 0x244522],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1,
      leafPalette: [0x1f3c1e, 0x264423],
      flowerDensity: 0.15,
      flowerPalette: [0xc82b3b],
    },
    winter: {
      leafDensity: 1,
      leafPalette: [0x1a331a, 0x213c20],
      flowerDensity: 1.0,
      flowerPalette: [0xc92536, 0xde4e64, 0xf7ebee],
    },
  },
  'hydrangea-shrub': {
    spring: {
      leafDensity: 0.85,
      leafPalette: [0x54853a, 0x649546],
      flowerDensity: 0.18,
      flowerPalette: [0x9bb5dc],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3d6b2b, 0x4b7b35],
      flowerDensity: 1.0,
      flowerPalette: [0x6c8fd8, 0x8d7ad6, 0x5c7ec7, 0xb19be6],
    },
    autumn: {
      leafDensity: 0.72,
      leafPalette: [0x765f35, 0x8c6c39, 0x5e5932],
      flowerDensity: 0.25,
      flowerPalette: [0x7a7b91],
    },
    winter: {
      leafDensity: 0.12,
      leafPalette: [0x584c3c],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'nandina-shrub': {
    spring: {
      leafDensity: 1.0,
      leafPalette: [0x5b7c34, 0x718d3e, 0x875633],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x446c2d, 0x537b36],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1.0,
      leafPalette: [0xa93426, 0xc2492a, 0x873b27],
      flowerDensity: 1.0,
      flowerPalette: [0xd92522, 0xc41c1a],
    },
    winter: {
      leafDensity: 0.92,
      leafPalette: [0x8c2e25, 0x732a23, 0x9f3b2a],
      flowerDensity: 1.0,
      flowerPalette: [0xe02822, 0xc71d1a],
    },
  },
  'hosta-clump': {
    spring: {
      leafDensity: 0.95,
      leafPalette: [0x5e8c45, 0x76a256],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x4c7838, 0x628f48],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.85,
      leafPalette: [0xb49a3c, 0xc4ab49],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.12,
      leafPalette: [0x6e6042],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'hakone-grass': {
    spring: {
      leafDensity: 0.92,
      leafPalette: [0x9eb946, 0xb2ca56],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x8fad3d, 0xa5bf4d],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 0.92,
      leafPalette: [0xc49c42, 0xd4ae52],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.55,
      leafPalette: [0x8b7648, 0x7c6940],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'moss-patch': {
    spring: { leafDensity: 1, leafPalette: [0x6d9344], flowerDensity: 0, flowerPalette: [] },
    summer: { leafDensity: 1, leafPalette: [0x5e843a], flowerDensity: 0, flowerPalette: [] },
    autumn: { leafDensity: 1, leafPalette: [0x66843c], flowerDensity: 0, flowerPalette: [] },
    winter: { leafDensity: 1, leafPalette: [0x516e34], flowerDensity: 0, flowerPalette: [] },
  },
  'garden-fern': {
    spring: { leafDensity: 1, leafPalette: [0x8db25d], flowerDensity: 0, flowerPalette: [] },
    summer: { leafDensity: 1, leafPalette: [0x769c4b], flowerDensity: 0, flowerPalette: [] },
    autumn: { leafDensity: 0.9, leafPalette: [0x908b43], flowerDensity: 0, flowerPalette: [] },
    winter: { leafDensity: 0.52, leafPalette: [0x6d6938], flowerDensity: 0, flowerPalette: [] },
  },
  'short-grass-tufts': {
    spring: { leafDensity: 1, leafPalette: [0x567732], flowerDensity: 0, flowerPalette: [] },
    summer: { leafDensity: 1, leafPalette: [0x47682a], flowerDensity: 0, flowerPalette: [] },
    autumn: { leafDensity: 0.92, leafPalette: [0x847e3c], flowerDensity: 0, flowerPalette: [] },
    winter: { leafDensity: 0.65, leafPalette: [0x786c43], flowerDensity: 0, flowerPalette: [] },
  },
  'lotus-cluster': {
    spring: {
      leafDensity: 0.72,
      leafPalette: [0x4e803a, 0x5d9046],
      flowerDensity: 0.18,
      flowerPalette: [0xf7b9cb, 0xfdf1f4],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3d6e2f, 0x4b7e3a],
      flowerDensity: 1.0,
      flowerPalette: [0xf4a8c0, 0xfce7ee, 0xeb84a6, 0xfff8f7],
    },
    autumn: {
      leafDensity: 0.78,
      leafPalette: [0x7a7437, 0x8f823d],
      flowerDensity: 0.12,
      flowerPalette: [0xd9b3be],
    },
    winter: {
      leafDensity: 0.16,
      leafPalette: [0x5c5838],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'water-lily': {
    spring: {
      leafDensity: 0.85,
      leafPalette: [0x487937, 0x578943],
      flowerDensity: 0.45,
      flowerPalette: [0xfff8f6, 0xf7cbd7, 0xfbe8b8],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3b6a2d, 0x487a38],
      flowerDensity: 1.0,
      flowerPalette: [0xfffaf7, 0xf5b9cb, 0xfbe6b0, 0xfbe0e9],
    },
    autumn: {
      leafDensity: 0.76,
      leafPalette: [0x736c35, 0x85783a],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.15,
      leafPalette: [0x565436],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'reeds-clump': {
    spring: {
      leafDensity: 0.85,
      leafPalette: [0x5e883e, 0x6e984b],
      flowerDensity: 0.25,
      flowerPalette: [0xb9aa84],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x4a7532, 0x58843c],
      flowerDensity: 0.65,
      flowerPalette: [0xc7b690],
    },
    autumn: {
      leafDensity: 0.94,
      leafPalette: [0xb4934a, 0xc6a558],
      flowerDensity: 1.0,
      flowerPalette: [0xdfd1b2, 0xcebd98],
    },
    winter: {
      leafDensity: 0.78,
      leafPalette: [0x8c784f, 0x9b875c],
      flowerDensity: 0.75,
      flowerPalette: [0xd2c4a8],
    },
  },
  'water-iris': {
    spring: {
      leafDensity: 1.0,
      leafPalette: [0x4d7e37, 0x5c8e42],
      flowerDensity: 1.0,
      flowerPalette: [0x6e54b8, 0x896ed4, 0x52409b, 0xf6f3fa],
    },
    summer: {
      leafDensity: 1.0,
      leafPalette: [0x3f6f2e, 0x4c7e38],
      flowerDensity: 0.45,
      flowerPalette: [0x7359bf, 0xf6f3fa],
    },
    autumn: {
      leafDensity: 0.8,
      leafPalette: [0x8b7e3c, 0x747035],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 0.22,
      leafPalette: [0x61593a],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
  'bonsai-stand': {
    spring: {
      leafDensity: 1,
      leafPalette: [0x274922, 0x305629],
      flowerDensity: 0,
      flowerPalette: [],
    },
    summer: {
      leafDensity: 1,
      leafPalette: [0x22411e, 0x2b4d25],
      flowerDensity: 0,
      flowerPalette: [],
    },
    autumn: {
      leafDensity: 1,
      leafPalette: [0x24431f, 0x2d4e26],
      flowerDensity: 0,
      flowerPalette: [],
    },
    winter: {
      leafDensity: 1,
      leafPalette: [0x1e391a, 0x254220],
      flowerDensity: 0,
      flowerPalette: [],
    },
  },
};

export function getPlantSeasonState(
  speciesId: string,
  season: GardenSeason,
): SeasonalAppearance {
  const table = SPECIES_SEASON_TABLE[speciesId];
  if (!table) {
    return DEFAULT_EVERGREEN[season];
  }
  return table[season];
}

export function isDeciduousBareInWinter(speciesId: string): boolean {
  const winterState = getPlantSeasonState(speciesId, 'winter');
  return winterState.leafDensity === 0;
}
