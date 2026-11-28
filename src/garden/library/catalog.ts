import type * as THREE from 'three';
import type { ProceduralTexturePack } from '../proceduralTextures';
import {
  buildDobashi,
  buildIshiBashi,
  buildTaikoBashi,
  buildYatsuhashi,
} from './bridgeFeatureBuilders';
import type { CatalogCategory, CatalogEntry, ObjectBuildParams } from './catalogTypes';
import { buildCraneTurtleIsland, buildRakedGravelPatch } from './karesansuiBuilders';
import {
  buildGardenFern,
  buildKasugaLantern,
  buildMossyBoulder,
  buildTobiIshiStone,
  buildTsukubaiBasin,
  buildWoodenBench,
} from './proceduralBuilders';
import {
  buildFushiishiStone,
  buildNobedanPath,
  buildRiverPebbles,
  buildSanzonSeki,
  buildTateishiStone,
  buildTobiIshiPath,
} from './stoneBuilders';
import {
  buildKazariChozubachi,
  buildShishiOdoshi,
  buildSmallWaterfall,
  buildStreamSegment,
} from './waterFeatureBuilders';

export interface CatalogCategoryTab {
  id: CatalogCategory;
  labelVi: string;
}

export const CATALOG_CATEGORIES: CatalogCategoryTab[] = [
  { id: 'all', labelVi: 'Tất cả' },
  { id: 'stones-gravel', labelVi: 'Đá & sỏi' },
  { id: 'karesansui', labelVi: 'Vườn khô' },
  { id: 'water', labelVi: 'Nước' },
  { id: 'bridges', labelVi: 'Cầu' },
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
    // ========================================================================
    // ĐÈN & ĐÁ (Existing core entries preserved)
    // ========================================================================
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
      footprint: { type: 'circle', radius: 0.3 },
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

    // ========================================================================
    // ĐÁ & SỎI (Stones & Gravel)
    // ========================================================================
    {
      id: 'tateishi',
      name: {
        vi: 'Đá đứng Tateishi',
        ja: '立石',
        romaji: 'Tateishi',
      },
      category: 'stones-gravel',
      tags: ['tateishi', 'đá đứng', 'keiseki', 'trụ đá', 'rêu chân đá'],
      desc_vi:
        'Khối đá dựng đứng cao hơn rộng với chân đá bám rêu, làm điểm tựa vững chãi trong bố cục vườn.',
      realSize: { w: 0.56, d: 0.48, h: 1.18 },
      scaleRange: [0.51, 1.52],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.32 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1650,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildTateishiStone(rng, params, textures),
    },
    {
      id: 'fushiishi',
      name: {
        vi: 'Đá nằm Fushiishi',
        ja: '伏石',
        romaji: 'Fushiishi',
      },
      category: 'stones-gravel',
      tags: ['fushiishi', 'đá nằm', 'đá phẳng', 'bờ rêu', 'cảnh quan'],
      desc_vi:
        'Tảng đá dẹt trải ngang trầm tĩnh, cân bằng thị giác bên thảm rêu hoặc cạnh đá đứng.',
      realSize: { w: 1.18, d: 0.82, h: 0.36 },
      scaleRange: [0.68, 1.27],
      placement: 'ground',
      footprint: { type: 'box', w: 1.2, d: 0.84 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1250,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildFushiishiStone(rng, params, textures),
    },
    {
      id: 'sanzon-seki',
      name: {
        vi: 'Tam tôn thạch Sanzon-seki',
        ja: '三尊石',
        romaji: 'Sanzon-seki',
      },
      category: 'stones-gravel',
      tags: ['sanzon', 'tam tôn thạch', 'cụm ba đá', 'bất đối xứng', 'thiền viện'],
      desc_vi:
        'Bộ ba tảng đá kinh điển gồm một chủ thạch cao ở giữa và hai đá hộ vệ thấp lệch bất đối xứng.',
      realSize: { w: 2.1, d: 1.65, h: 1.28 },
      scaleRange: [0.65, 1.45],
      placement: 'ground',
      footprint: { type: 'box', w: 2.1, d: 1.6 },
      variants: 3,
      aging: true,
      sacred: true,
      light: null,
      tris: 'L',
      heavyStone: true,
      estimatedTris: 3650,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildSanzonSeki(rng, params, textures),
    },
    {
      id: 'mossy-boulder',
      name: {
        vi: 'Đá tảng phủ rêu',
        ja: '景石',
        romaji: 'Keiseki',
      },
      category: 'stones-gravel',
      tags: ['đá tảng', 'rêu phong', 'keiseki', 'bờ hồ', 'ngấn nước'],
      desc_vi:
        'Khối đá tự nhiên 6 biến thể phủ rêu mặt trên và có dải sẫm ướt tự nhiên khi đặt sát mép nước.',
      realSize: { w: 1.05, d: 0.86, h: 0.62 },
      scaleRange: [0.5, 1.45],
      placement: 'groundOrWater',
      footprint: { type: 'circle', radius: 0.5 },
      variants: 6,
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
      id: 'river-pebbles',
      name: {
        vi: 'Sỏi cuội bờ suối',
        ja: '玉砂利',
        romaji: 'Tamajari',
      },
      category: 'stones-gravel',
      tags: ['sỏi', 'cuội', 'tamajari', 'cọ rải', 'bờ nước', 'đá nhỏ'],
      desc_vi:
        'Cụm sỏi suối mài tròn nhiều sắc độ tự nhiên; dùng cọ rải ngẫu nhiên ven hồ và lối đi.',
      realSize: { w: 0.36, d: 0.36, h: 0.06 },
      scaleRange: [0.6, 1.6],
      placement: 'scatter',
      footprint: { type: 'circle', radius: 0.2 },
      variants: 3,
      aging: false,
      sacred: false,
      light: null,
      tris: 'S',
      heavyStone: false,
      estimatedTris: 180,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildRiverPebbles(rng, params, textures),
    },
    {
      id: 'tobi-ishi-path',
      name: {
        vi: 'Chuỗi đá bước Tobi-ishi',
        ja: '飛び石の小径',
        romaji: 'Tobi-ishi komichi',
      },
      category: 'stones-gravel',
      tags: ['lối đi', 'tobi-ishi', 'đá bước', 'uốn lượn', 'sân rêu'],
      desc_vi:
        'Dải 8 viên đá bước rộng 0,3–0,5 m, mặt nhô 3–6 cm xếp uốn cong với khoảng cách tự nhiên.',
      realSize: { w: 1.05, d: 3.7, h: 0.12 },
      scaleRange: [0.75, 1.3],
      placement: 'ground',
      footprint: { type: 'box', w: 1.05, d: 3.7 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'L',
      heavyStone: true,
      estimatedTris: 2350,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildTobiIshiPath(rng, params, textures),
    },
    {
      id: 'nobedan-path',
      name: {
        vi: 'Lối lát đá Nobedan',
        ja: '延段',
        romaji: 'Nobedan',
      },
      category: 'stones-gravel',
      tags: ['nobedan', 'lối lát đá', 'đá cắt', 'đá tự nhiên', 'roji'],
      desc_vi:
        'Lối dạo ghép xen kẽ giữa phiến đá cắt vuông vức và cụm đá tự nhiên trên nền vữa rêu.',
      realSize: { w: 1.02, d: 3.55, h: 0.08 },
      scaleRange: [0.75, 1.35],
      placement: 'ground',
      footprint: { type: 'box', w: 1.02, d: 3.55 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1920,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildNobedanPath(rng, params, textures),
    },

    // ========================================================================
    // VƯỜN KHÔ (Karesansui)
    // ========================================================================
    {
      id: 'raked-gravel-patch',
      name: {
        vi: 'Thảm sỏi cào Karesansui',
        ja: '枯山水砂紋',
        romaji: 'Karesansui samon',
      },
      category: 'karesansui',
      tags: ['karesansui', 'vườn khô', 'sỏi cào', 'vân sóng', 'vòng đồng tâm'],
      desc_vi:
        'Khoảnh sỏi trắng cào vân thủ công: biến thể 1 vòng đồng tâm quanh đá, 2 đường thẳng, 3 gợn sóng.',
      realSize: { w: 2.55, d: 2.35, h: 0.24 },
      scaleRange: [0.6, 1.8],
      placement: 'ground',
      footprint: { type: 'circle', radius: 1.25 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 980,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildRakedGravelPatch(rng, params, textures),
    },
    {
      id: 'tsurukame-island',
      name: {
        vi: 'Đảo Hạc & Đảo Rùa',
        ja: '鶴島・亀島',
        romaji: 'Tsurushima · Kameshima',
      },
      category: 'karesansui',
      tags: ['đảo hạc', 'đảo rùa', 'tsurukame', 'mô đất', 'tùng', 'karesansui'],
      desc_vi:
        'Mô đất rêu 2–4 m biểu trưng trường thọ gồm đá thế phong thủy và cây tùng dáng cổ thụ.',
      realSize: { w: 2.75, d: 2.3, h: 1.68 },
      scaleRange: [0.73, 1.45],
      placement: 'groundOrWater',
      footprint: { type: 'circle', radius: 1.32 },
      variants: 3,
      aging: true,
      sacred: true,
      light: null,
      tris: 'L',
      heavyStone: false,
      estimatedTris: 2650,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildCraneTurtleIsland(rng, params, textures),
    },

    // ========================================================================
    // NƯỚC (Water Features)
    // ========================================================================
    {
      id: 'kazari-chozubachi',
      name: {
        vi: 'Chậu đá Kazari-chozubachi',
        ja: '飾り手水鉢',
        romaji: 'Kazari-chōzubachi',
      },
      category: 'water',
      tags: ['chozubachi', 'chậu đá', 'nước', 'hiên nhà', 'gáo tre'],
      desc_vi:
        'Chậu đá tạc cao trang nhã đặt cạnh hiên gỗ, mặt nước tĩnh lặng kèm gáo tre và đá kê chân.',
      realSize: { w: 0.62, d: 0.72, h: 0.72 },
      scaleRange: [0.72, 1.25],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.36 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1480,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildKazariChozubachi(rng, params, textures),
    },
    {
      id: 'shishi-odoshi',
      name: {
        vi: 'Ống tre Shishi-odoshi',
        ja: '鹿威し',
        romaji: 'Shishi-odoshi',
      },
      category: 'water',
      tags: ['shishi-odoshi', 'ống tre', 'nước chảy', 'chuyển động', 'âm thanh'],
      desc_vi:
        'Ống tre hứng nước nghiêng đổ rồi gõ nhịp lên phiến đá; biến thể 2 bật tiếng gõ tre dịu nhẹ.',
      realSize: { w: 0.56, d: 0.68, h: 0.68 },
      scaleRange: [0.75, 1.35],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.36 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 1120,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildShishiOdoshi(rng, params, textures),
    },
    {
      id: 'small-waterfall',
      name: {
        vi: 'Thác đá Taki',
        ja: '滝組',
        romaji: 'Takigumi',
      },
      category: 'water',
      tags: ['thác nước', 'taki', 'đá xếp tầng', 'bọt nước', 'sương mù'],
      desc_vi:
        'Thác nước hai tầng cao 1–2,5 m giữa các tầng đá rêu phong, có dải nước chảy và làn sương nhẹ.',
      realSize: { w: 1.35, d: 1.38, h: 1.48 },
      scaleRange: [0.68, 1.68],
      placement: 'groundOrWater',
      footprint: { type: 'circle', radius: 0.72 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'L',
      heavyStone: true,
      estimatedTris: 2450,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildSmallWaterfall(rng, params, textures),
    },
    {
      id: 'stream-segment',
      name: {
        vi: 'Đoạn suối cạn Yarimizu',
        ja: '遣水',
        romaji: 'Yarimizu',
      },
      category: 'water',
      tags: ['suối', 'yarimizu', 'dòng chảy', 'sỏi suối', 'nước'],
      desc_vi:
        'Đoạn suối uốn lượn với lòng suối rải sỏi cuội, đá kè hai bờ phủ rêu và dòng nước chuyển động.',
      realSize: { w: 1.48, d: 3.35, h: 0.28 },
      scaleRange: [0.7, 1.5],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 1.45, d: 3.3 },
      variants: 4,
      aging: true,
      sacred: false,
      light: null,
      tris: 'L',
      heavyStone: false,
      estimatedTris: 2850,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildStreamSegment(rng, params, textures),
    },

    // ========================================================================
    // CẦU (Bridges)
    // ========================================================================
    {
      id: 'ishi-bashi',
      name: {
        vi: 'Cầu phiến đá Ishi-bashi',
        ja: '石橋',
        romaji: 'Ishi-bashi',
      },
      category: 'bridges',
      tags: ['cầu đá', 'ishi-bashi', 'phiến đá', 'bờ suối', 'hồ nước'],
      desc_vi:
        'Cầu đá nguyên khối đẽo cong nhẹ đặt trên hai đá gối bờ, mộc mạc mà bền vững.',
      realSize: { w: 0.92, d: 2.35, h: 0.34 },
      scaleRange: [0.75, 1.65],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 0.95, d: 2.35 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: true,
      estimatedTris: 1450,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildIshiBashi(rng, params, textures),
    },
    {
      id: 'yatsuhashi',
      name: {
        vi: 'Cầu ziczac Yatsuhashi',
        ja: '八橋',
        romaji: 'Yatsuhashi',
      },
      category: 'bridges',
      tags: ['cầu gỗ', 'yatsuhashi', 'ziczac', 'hồ cạn', 'diên vĩ'],
      desc_vi:
        'Cầu ván gỗ tuyết tùng ghép gấp khúc tam đoạn giúp người dạo dừng ngắm hoa và mặt nước.',
      realSize: { w: 1.35, d: 3.4, h: 0.42 },
      scaleRange: [0.7, 1.45],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 1.35, d: 3.4 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 1240,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildYatsuhashi(rng, params, textures),
    },
    {
      id: 'dobashi',
      name: {
        vi: 'Cầu đất phủ rêu Dobashi',
        ja: '土橋',
        romaji: 'Dobashi',
      },
      category: 'bridges',
      tags: ['cầu đất', 'dobashi', 'rêu xanh', 'gỗ kè', 'vườn truyền thống'],
      desc_vi:
        'Cầu vòm thấp bằng khung gỗ kè hai bên, mặt cầu đắp đất nện phủ thảm rêu hòa lẫn cảnh quan.',
      realSize: { w: 1.16, d: 2.9, h: 0.48 },
      scaleRange: [0.7, 1.5],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 1.16, d: 2.9 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 1580,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildDobashi(rng, params, textures),
    },
    {
      id: 'taiko-bashi',
      name: {
        vi: 'Cầu vòm gỗ Taiko-bashi',
        ja: '太鼓橋',
        romaji: 'Taiko-bashi',
      },
      category: 'bridges',
      tags: ['cầu vòm', 'taiko-bashi', 'cầu trống', 'lan can', 'nhịp 2-5m'],
      desc_vi:
        'Cầu gỗ dáng trống vòm cong có tay vịn đồng cổ; 3 biến thể và thanh tỉ lệ chỉnh nhịp 2–5 m.',
      realSize: { w: 1.12, d: 3.2, h: 1.05 },
      scaleRange: [0.625, 1.5625],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 1.14, d: 3.2 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      heavyStone: false,
      estimatedTris: 1620,
      build: (rng: () => number, params: ObjectBuildParams): THREE.Group =>
        buildTaikoBashi(rng, params, textures),
    },

    // ========================================================================
    // NỘI THẤT & CÂY CỎ (Existing entries preserved)
    // ========================================================================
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
  ];
}
