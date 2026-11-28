import type * as THREE from 'three';
import type { ProceduralTexturePack } from '../proceduralTextures';
import type { CatalogEntry, ObjectBuildParams } from './catalogTypes';
import {
  buildGardenFern,
  buildKasugaLantern,
  buildMossyBoulder,
  buildTobiIshiStone,
  buildTsukubaiBasin,
  buildWoodenBench,
} from './proceduralBuilders';

export interface CatalogCategoryTab {
  id: 'all' | 'lanterns-stone' | 'furniture' | 'foliage' | 'custom';
  labelVi: string;
}

export const CATALOG_CATEGORIES: CatalogCategoryTab[] = [
  { id: 'all', labelVi: 'Tất cả' },
  { id: 'lanterns-stone', labelVi: 'Đèn & Đá' },
  { id: 'furniture', labelVi: 'Nội thất' },
  { id: 'foliage', labelVi: 'Cây cỏ' },
  { id: 'custom', labelVi: 'Của tôi' },
];

/**
 * Single source of truth for the built-in procedural Object Library.
 * Adding a new object requires ONLY adding one entry here — no UI or placement changes needed.
 */
export function createBuiltInCatalog(textures: ProceduralTexturePack): CatalogEntry[] {
  return [
    {
      id: 'kasuga-toro',
      name: {
        vi: 'Đèn đá Kasuga',
        ja: '春日灯籠',
        romaji: 'Kasuga-dōrō',
      },
      category: 'lanterns-stone',
      tags: ['đèn đá', 'kasuga', 'toro', 'ánh sáng', 'đá hoa cương', 'rêu'],
      desc_vi:
        'Đèn đá truyền thống sáu cạnh có mái cong và ánh lửa ấm lung linh bên lối đi.',
      realSize: { w: 0.68, d: 0.68, h: 1.78 },
      scaleRange: [0.65, 1.45],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.36 },
      variants: 3,
      aging: true,
      sacred: false,
      light: {
        color: 0xff9f40,
        intensity: 1.8,
        distance: 6.5,
        flicker: true,
      },
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1450,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildKasugaLantern(rng, params, textures),
    },
    {
      id: 'tobi-ishi',
      name: {
        vi: 'Đá bước dạo Tobi-ishi',
        ja: '飛び石',
        romaji: 'Tobi-ishi',
      },
      category: 'lanterns-stone',
      tags: ['đá bước', 'tobi-ishi', 'lối đi', 'đá phẳng', 'sân vườn'],
      desc_vi:
        'Tấm đá tự nhiên mặt phẳng hơi thô ráp đặt thành lối đi uốn lượn trên thảm rêu.',
      realSize: { w: 0.56, d: 0.44, h: 0.14 },
      scaleRange: [0.65, 1.5],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.30 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'S',
      heavyStone: true,
      estimatedTris: 320,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildTobiIshiStone(rng, params, textures),
    },
    {
      id: 'mossy-boulder',
      name: {
        vi: 'Đá tảng phủ rêu',
        ja: '景石',
        romaji: 'Keiseki',
      },
      category: 'lanterns-stone',
      tags: ['đá tảng', 'rêu phong', 'keiseki', 'bờ hồ', 'cảnh quan'],
      desc_vi:
        'Khối đá tự nhiên đa diện phủ rêu mặt trên, hợp đặt bên bờ hồ hoặc dưới bóng cây.',
      realSize: { w: 0.95, d: 0.78, h: 0.56 },
      scaleRange: [0.45, 2.2],
      placement: 'groundOrWater',
      footprint: { type: 'circle', radius: 0.46 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1280,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildMossyBoulder(rng, params, textures),
    },
    {
      id: 'wooden-bench',
      name: {
        vi: 'Ghế gỗ ngoài vườn',
        ja: '縁台',
        romaji: 'Endai',
      },
      category: 'furniture',
      tags: ['ghế gỗ', 'endai', 'nghỉ chân', 'gỗ tuyết tùng', 'ngắm hồ'],
      desc_vi:
        'Băng ghế gỗ tuyết tùng mộc mạc gồm bốn thanh ván ghép hở để ngắm hồ cá Koi.',
      realSize: { w: 1.48, d: 0.46, h: 0.42 },
      scaleRange: [0.8, 1.25],
      placement: 'ground',
      footprint: { type: 'box', w: 1.5, d: 0.48 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 960,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildWoodenBench(rng, params, textures),
    },
    {
      id: 'garden-fern',
      name: {
        vi: 'Bụi dương xỉ',
        ja: '羊歯',
        romaji: 'Shida',
      },
      category: 'foliage',
      tags: ['dương xỉ', 'shida', 'cỏ rêu', 'bụi cây', 'cọ rải', 'bờ nước'],
      desc_vi:
        'Cụm lá dương xỉ cong tự nhiên ưa ẩm; hỗ trợ cọ rải ngẫu nhiên theo khóm.',
      realSize: { w: 0.55, d: 0.55, h: 0.36 },
      scaleRange: [0.6, 1.5],
      placement: 'scatter',
      footprint: { type: 'circle', radius: 0.26 },
      variants: 3,
      aging: false,
      sacred: false,
      light: null,
      tris: 'S',
      heavyStone: false,
      estimatedTris: 220,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildGardenFern(rng, params, textures),
    },
    {
      id: 'tsukubai-basin',
      name: {
        vi: 'Bồn đá rửa tay Tsukubai',
        ja: '蹲踞',
        romaji: 'Tsukubai',
      },
      category: 'lanterns-stone',
      tags: ['tsukubai', 'bồn đá', 'nước', 'ống tre', 'trà thất', 'tịnh tâm'],
      desc_vi:
        'Bồn đá khoét lòng đựng nước trong kèm ống dẫn tre kakei và gáo tre trước hiên trà.',
      realSize: { w: 0.64, d: 0.64, h: 0.48 },
      scaleRange: [0.75, 1.35],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.38 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1380,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildTsukubaiBasin(rng, params, textures),
    },
  ];
}
