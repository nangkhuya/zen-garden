import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import type { CatalogEntry, PlacedObjectRecord } from './catalogTypes';
import {
  createHistoryState,
  deserializeGardenLibrary,
  estimateTriangleBudget,
  pushHistorySnapshot,
  redoHistory,
  serializeGardenLibrary,
  undoHistory,
} from './historyStack';
import {
  checkPlacementSurfaceValid,
  eraseScatterPointsInRadius,
  filterCatalogEntries,
  generateScatterBrushSamples,
  resolvePlacementTransform,
  snapAngleRad,
  snapValue,
} from './placementMath';

const MOCK_CATALOG: CatalogEntry[] = [
  {
    id: 'kasuga-toro',
    name: { vi: 'Đèn đá Kasuga', ja: '春日灯籠', romaji: 'Kasuga-dōrō' },
    category: 'lanterns',
    tags: ['đèn đá', 'kasuga'],
    desc_vi: 'Đèn đá truyền thống',
    realSize: { w: 0.68, d: 0.68, h: 1.78 },
    scaleRange: [0.65, 1.45],
    placement: 'ground',
    footprint: { type: 'circle', radius: 0.36 },
    variants: 3,
    aging: true,
    sacred: false,
    light: { color: 0xff9f40, intensity: 1.8, distance: 6.5, flicker: true },
    tris: 'M',
    heavyStone: true,
    estimatedTris: 1450,
    build: () => new THREE.Group(),
  },
  {
    id: 'mossy-boulder',
    name: { vi: 'Đá tảng phủ rêu', ja: '景石', romaji: 'Keiseki' },
    category: 'stones-gravel',
    tags: ['đá tảng', 'rêu'],
    desc_vi: 'Đá tảng tự nhiên',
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
    build: () => new THREE.Group(),
  },
  {
    id: 'garden-fern',
    name: { vi: 'Bụi dương xỉ (cọ rải)', ja: '羊歯', romaji: 'Shida' },
    category: 'shrubs-ground',
    tags: ['dương xỉ', 'shida'],
    desc_vi: 'Cụm dương xỉ',
    realSize: { w: 0.55, d: 0.55, h: 0.36 },
    scaleRange: [0.6, 1.5],
    placement: 'scatter',
    footprint: { type: 'circle', radius: 0.26 },
    variants: 3,
    aging: false,
    sacred: false,
    light: null,
    tris: 'S',
    estimatedTris: 220,
    build: () => new THREE.Group(),
  },
];

const MOCK_MAP = new Map(MOCK_CATALOG.map((e) => [e.id, e]));

test('catalog search matches Vietnamese (accent-insensitive), Japanese kanji, romaji, and tags', () => {
  assert.equal(filterCatalogEntries(MOCK_CATALOG, 'all', 'den da').length, 1);
  assert.equal(filterCatalogEntries(MOCK_CATALOG, 'all', '春日灯籠').length, 1);
  assert.equal(filterCatalogEntries(MOCK_CATALOG, 'all', 'keiseki').length, 1);
  assert.equal(filterCatalogEntries(MOCK_CATALOG, 'shrubs-ground', 'shida').length, 1);
  assert.equal(filterCatalogEntries(MOCK_CATALOG, 'furniture', 'kasuga').length, 0);
});

test('grid snap (0.1m) and angle snap (15deg) round accurately', () => {
  assert.ok(Math.abs(snapValue(1.24, 0.1) - 1.2) < 1e-6);
  assert.ok(Math.abs(snapValue(-0.77, 0.1) - -0.8) < 1e-6);
  const snapped = snapAngleRad((22 * Math.PI) / 180, 15);
  assert.ok(Math.abs(snapped - (15 * Math.PI) / 180) < 1e-6);
});

test('placement rejects pond water for ground-only lantern and allows groundOrWater boulder', () => {
  // (1.55, 3.65) is inside main pond basin
  assert.equal(checkPlacementSurfaceValid('ground', 'water', 1.55, 3.65), false);
  assert.equal(checkPlacementSurfaceValid('groundOrWater', 'water', 1.55, 3.65), true);
  // (-2.5, 5.5) is dry bank/gravel court
  assert.equal(checkPlacementSurfaceValid('ground', 'ground', -2.5, 5.5), true);
});

test('placement engine pushes overlapping objects apart and sinks heavy stones slightly', () => {
  const existing: PlacedObjectRecord[] = [
    {
      uid: 'u1',
      id: 'kasuga-toro',
      variant: 0,
      seed: 101,
      pos: [0.3, 0.25, 5.3],
      rotY: 0,
      scale: 1,
      aging: 0.3,
    },
  ];
  const solved = resolvePlacementTransform({
    entry: MOCK_CATALOG[1],
    x: 0.31,
    z: 5.3,
    hitSurface: 'ground',
    scale: 1,
    rotY: 0,
    existingObjects: existing,
    catalogMap: MOCK_MAP,
  });
  assert.equal(solved.pushed, true);
  assert.ok(Math.hypot(solved.x - 0.3, solved.z - 5.3) > 0.45);
});

test('scatter brush creates organic Poisson-spaced samples and supports radius eraser', () => {
  const samples = generateScatterBrushSamples({
    centerX: -3.5,
    centerZ: -2.0,
    radius: 1.5,
    density: 4,
    seed: 5511,
    minSpacing: 0.28,
    existingPoints: [],
  });
  assert.ok(samples.length > 4);
  for (let i = 0; i < samples.length; i++) {
    for (let j = i + 1; j < samples.length; j++) {
      const d = Math.hypot(samples[i].x - samples[j].x, samples[i].z - samples[j].z);
      assert.ok(d >= 0.279, `Expected spacing >= 0.28, got ${d}`);
    }
  }
  const afterErase = eraseScatterPointsInRadius(samples, -3.5, -2.0, 2.0);
  assert.equal(afterErase.length, 0);
});

test('50-step undo/redo history stack and JSON v1 serialization round-trip', () => {
  let hist = createHistoryState(50);
  for (let i = 0; i < 55; i++) {
    hist = pushHistorySnapshot(hist, {
      objects: [
        {
          uid: `u${i}`,
          id: 'tobi-ishi',
          variant: 0,
          seed: i,
          pos: [i * 0.2, 0.2, 5.0],
          rotY: 0,
          scale: 1,
          aging: 0.2,
        },
      ],
      scatterById: {},
      selectedUid: `u${i}`,
    });
  }
  assert.equal(hist.past.length, 50);

  const cur = { objects: [], scatterById: {}, selectedUid: null };
  const undone = undoHistory(hist, cur);
  assert.ok(undone.snapshot);
  assert.equal(undone.snapshot.objects[0].seed, 54);

  const redone = redoHistory(undone.history, undone.snapshot);
  assert.ok(redone.snapshot);
  assert.equal(redone.snapshot.objects.length, 0);

  const json = serializeGardenLibrary(undone.snapshot.objects, {
    'garden-fern': [{ x: -3.2, y: 0.2, z: -2.1, rotY: 1.1, scale: 1.0, tint: 0.02 }],
  });
  assert.equal(json.version, 1);
  const parsed = deserializeGardenLibrary(json);
  assert.equal(parsed.objects.length, 1);
  assert.equal(parsed.scatterById['garden-fern'].length, 1);
});

test('triangle budget estimator flags overBudget when exceeding quality threshold', () => {
  const many: PlacedObjectRecord[] = Array.from({ length: 35 }, (_, i) => ({
    uid: `k${i}`,
    id: 'kasuga-toro',
    variant: 0,
    seed: i,
    pos: [i, 0, 0],
    rotY: 0,
    scale: 1,
    aging: 0.3,
  }));
  const lowBudget = estimateTriangleBudget(many, {}, MOCK_MAP, 'low');
  assert.equal(lowBudget.overBudget, true);
  const highBudget = estimateTriangleBudget(many, {}, MOCK_MAP, 'high');
  assert.equal(highBudget.overBudget, false);
});

test('placement engine pushes objects clear of actual tall lantern and right sakura trunk', () => {
  const nearLantern = resolvePlacementTransform({
    entry: MOCK_CATALOG[1],
    x: 2.3,
    z: -0.05,
    hitSurface: 'ground',
    scale: 1,
    rotY: 0,
    existingObjects: [],
    catalogMap: MOCK_MAP,
  });
  assert.equal(nearLantern.pushed, true);
  assert.ok(Math.hypot(nearLantern.x - 2.28, nearLantern.z + 0.05) >= 0.8);

  const nearSakura = resolvePlacementTransform({
    entry: MOCK_CATALOG[0],
    x: 4.16,
    z: -1.14,
    hitSurface: 'ground',
    scale: 1,
    rotY: 0,
    existingObjects: [],
    catalogMap: MOCK_MAP,
  });
  assert.equal(nearSakura.pushed, true);
  assert.ok(Math.hypot(nearSakura.x - 4.15, nearSakura.z + 1.15) >= 0.78);
});

test('new categories (stones-gravel, karesansui, water, bridges) filter and search accurately', () => {
  const extended: CatalogEntry[] = [
    ...MOCK_CATALOG,
    {
      id: 'sanzon-seki',
      name: { vi: 'Tam tôn thạch Sanzon-seki', ja: '三尊石', romaji: 'Sanzon-seki' },
      category: 'stones-gravel',
      tags: ['sanzon', 'tam tôn thạch'],
      desc_vi: 'Bộ ba tảng đá kinh điển',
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
      build: () => new THREE.Group(),
    },
    {
      id: 'raked-gravel-patch',
      name: { vi: 'Thảm sỏi cào Karesansui', ja: '枯山水砂紋', romaji: 'Karesansui samon' },
      category: 'karesansui',
      tags: ['karesansui', 'vườn khô', 'sỏi cào'],
      desc_vi: 'Khoảnh sỏi trắng cào vân',
      realSize: { w: 2.55, d: 2.35, h: 0.24 },
      scaleRange: [0.6, 1.8],
      placement: 'ground',
      footprint: { type: 'circle', radius: 1.25 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      build: () => new THREE.Group(),
    },
    {
      id: 'shishi-odoshi',
      name: { vi: 'Ống tre Shishi-odoshi', ja: '鹿威し', romaji: 'Shishi-odoshi' },
      category: 'water',
      tags: ['shishi-odoshi', 'ống tre', 'nước chảy'],
      desc_vi: 'Ống tre hứng nước gõ nhịp',
      realSize: { w: 0.56, d: 0.68, h: 0.68 },
      scaleRange: [0.75, 1.35],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.36 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      build: () => new THREE.Group(),
    },
    {
      id: 'taiko-bashi',
      name: { vi: 'Cầu vòm gỗ Taiko-bashi', ja: '太鼓橋', romaji: 'Taiko-bashi' },
      category: 'bridges',
      tags: ['cầu vòm', 'taiko-bashi', 'nhịp 2-5m'],
      desc_vi: 'Cầu gỗ dáng trống vòm cong',
      realSize: { w: 1.12, d: 3.2, h: 1.05 },
      scaleRange: [0.625, 1.5625],
      placement: 'groundOrWater',
      footprint: { type: 'box', w: 1.14, d: 3.2 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'M',
      build: () => new THREE.Group(),
    },
  ];

  assert.equal(filterCatalogEntries(extended, 'stones-gravel', '').length, 2);
  assert.equal(filterCatalogEntries(extended, 'karesansui', 'vuon kho').length, 1);
  assert.equal(filterCatalogEntries(extended, 'water', '鹿威し').length, 1);
  assert.equal(filterCatalogEntries(extended, 'bridges', 'taiko').length, 1);

  const taiko = extended.find((e) => e.id === 'taiko-bashi')!;
  assert.equal(checkPlacementSurfaceValid(taiko.placement, 'water', 1.55, 3.65), true);
  assert.ok(taiko.realSize.d * taiko.scaleRange[0] <= 2.01);
  assert.ok(taiko.realSize.d * taiko.scaleRange[1] >= 4.99);
});

test('modular fences snap end-to-end, follow terrain slope along X, and filter new categories', () => {
  const fenceEntry: CatalogEntry = {
    id: 'yotsume-gaki',
    name: { vi: 'Hàng rào tre mắt cáo Yotsume-gaki', ja: '四つ目垣', romaji: 'Yotsume-gaki' },
    category: 'gates-fences',
    tags: ['hàng rào', 'tre', 'yotsume-gaki'],
    desc_vi: 'Hàng rào tre thưa truyền thống',
    realSize: { w: 1.8, d: 0.14, h: 1.1 },
    scaleRange: [0.7, 1.45],
    placement: 'ground',
    footprint: { type: 'box', w: 1.8, d: 0.22 },
    variants: 3,
    aging: true,
    sacred: false,
    light: null,
    tris: 'S',
    snapEnds: true,
    adjustableLength: [0.9, 3.6],
    terrainFollowAxis: 'x',
    defaultAlign: true,
    build: () => new THREE.Group(),
  };
  const rojiEntry: CatalogEntry = {
    id: 'andon-lantern',
    name: { vi: 'Đèn giấy Andon', ja: '行灯', romaji: 'Andon' },
    category: 'lanterns',
    tags: ['andon', 'đèn giấy'],
    desc_vi: 'Đèn khung gỗ bọc giấy shoji',
    realSize: { w: 0.28, d: 0.28, h: 0.62 },
    scaleRange: [0.75, 1.35],
    placement: 'floor',
    footprint: { type: 'box', w: 0.3, d: 0.3 },
    variants: 2,
    aging: false,
    sacred: false,
    light: { color: 0xffa74f, intensity: 1.4, distance: 4.5, flicker: true, offset: [0, 0.38, 0] },
    tris: 'S',
    build: () => new THREE.Group(),
  };
  const benchEntry: CatalogEntry = {
    id: 'stone-bench',
    name: { vi: 'Ghế đá nghỉ chân', ja: '石の腰掛け', romaji: 'Ishi-no-koshikake' },
    category: 'roji',
    tags: ['lộ địa', 'ghế đá'],
    desc_vi: 'Ghế đá mộc nghỉ trà thất',
    realSize: { w: 1.35, d: 0.44, h: 0.42 },
    scaleRange: [0.75, 1.35],
    placement: 'ground',
    footprint: { type: 'box', w: 1.35, d: 0.46 },
    variants: 3,
    aging: true,
    sacred: false,
    light: null,
    tris: 'M',
    heavyStone: true,
    build: () => new THREE.Group(),
  };

  const catList = [...MOCK_CATALOG, fenceEntry, rojiEntry, benchEntry];
  const catMap = new Map(catList.map((e) => [e.id, e]));

  assert.equal(filterCatalogEntries(catList, 'lanterns', '').length, 2);
  assert.equal(filterCatalogEntries(catList, 'gates-fences', 'yotsume').length, 1);
  assert.equal(filterCatalogEntries(catList, 'roji', 'ghế đá').length, 1);

  // Floor placement rejects water, accepts floor or dry ground
  assert.equal(checkPlacementSurfaceValid('floor', 'water', 1.55, 3.65), false);
  assert.equal(checkPlacementSurfaceValid('floor', 'floor', 1.55, 3.65), true);
  assert.equal(checkPlacementSurfaceValid('floor', 'ground', -2.5, 5.5), true);

  // End-to-end snapping from an existing rotated fence segment
  const firstRotY = 0.4;
  const existingFence: PlacedObjectRecord = {
    uid: 'fence-1',
    id: 'yotsume-gaki',
    variant: 0,
    seed: 12,
    pos: [-2.8, 0.25, 4.8],
    rotY: firstRotY,
    scale: 1,
    aging: 0.3,
    params: { lengthM: 1.8 },
  };
  const endDirX = Math.cos(firstRotY);
  const endDirZ = -Math.sin(firstRotY);
  const endProbeX = existingFence.pos[0] + endDirX * 0.9;
  const endProbeZ = existingFence.pos[2] + endDirZ * 0.9;

  const snappedSeg = resolvePlacementTransform({
    entry: fenceEntry,
    x: endProbeX + 0.08,
    z: endProbeZ - 0.05,
    hitSurface: 'ground',
    scale: 1,
    rotY: 0,
    lengthM: 2.0,
    existingObjects: [existingFence],
    catalogMap: catMap,
  });
  assert.equal(snappedSeg.valid, true);
  assert.equal(snappedSeg.snapped, true);
  assert.ok(Math.abs(snappedSeg.rotY - firstRotY) < 1e-6);
  const expectedOffset = 0.9 + 1.0 - 0.03;
  assert.ok(Math.abs(snappedSeg.x - (existingFence.pos[0] + endDirX * expectedOffset)) < 1e-4);
  assert.ok(Math.abs(snappedSeg.z - (existingFence.pos[2] + endDirZ * expectedOffset)) < 1e-4);

  // Terrain-following slope tilt along local X
  const slopedSeg = resolvePlacementTransform({
    entry: fenceEntry,
    x: -4.2,
    z: 3.0,
    hitSurface: 'ground',
    scale: 1,
    rotY: 0.2,
    lengthM: 2.4,
    existingObjects: [],
    catalogMap: catMap,
  });
  assert.ok(Number.isFinite(slopedSeg.tiltZ));
  assert.equal(slopedSeg.tiltX, 0);
});

test('botanical catalog categories, water plant placement, and seasonal palettes behave accurately', async () => {
  const { WATER_LEVEL } = await import('../terrainMath');
  const { getPlantSeasonState, isDeciduousBareInWinter } = await import('../seasonMath');
  const { generateLocalTreeSkeleton } = await import('./plantShaderUtils');

  const plantCatalog: CatalogEntry[] = [
    ...MOCK_CATALOG,
    {
      id: 'momiji-maple',
      name: { vi: 'Cây phong Nhật Momiji', ja: '紅葉', romaji: 'Momiji' },
      category: 'trees',
      tags: ['phong nhật', 'momiji'],
      desc_vi: 'Phong đổi màu theo mùa',
      realSize: { w: 3.0, d: 2.9, h: 3.1 },
      scaleRange: [0.6, 1.45],
      placement: 'ground',
      footprint: { type: 'circle', radius: 0.44 },
      variants: 3,
      aging: true,
      sacred: false,
      light: null,
      tris: 'L',
      build: () => new THREE.Group(),
    },
    {
      id: 'lotus-cluster',
      name: { vi: 'Khóm hoa sen Hasu', ja: '蓮', romaji: 'Hasu' },
      category: 'water-plants',
      tags: ['hoa sen', 'lotus'],
      desc_vi: 'Sen nổi mặt hồ',
      realSize: { w: 1.25, d: 1.25, h: 0.62 },
      scaleRange: [0.65, 1.45],
      placement: 'water',
      footprint: { type: 'circle', radius: 0.62 },
      variants: 3,
      aging: false,
      sacred: false,
      light: null,
      tris: 'M',
      build: () => new THREE.Group(),
    },
    {
      id: 'water-iris',
      name: { vi: 'Diên vĩ nước Hanashōbu', ja: '花菖蒲', romaji: 'Hanashōbu' },
      category: 'water-plants',
      tags: ['diên vĩ', 'iris'],
      desc_vi: 'Diên vĩ ven hồ',
      realSize: { w: 0.56, d: 0.56, h: 0.72 },
      scaleRange: [0.65, 1.45],
      placement: 'waterEdge',
      footprint: { type: 'circle', radius: 0.28 },
      variants: 3,
      aging: false,
      sacred: false,
      light: null,
      tris: 'S',
      build: () => new THREE.Group(),
    },
  ];
  const plantMap = new Map(plantCatalog.map((e) => [e.id, e]));

  assert.equal(filterCatalogEntries(plantCatalog, 'trees', 'momiji').length, 1);
  assert.equal(filterCatalogEntries(plantCatalog, 'water-plants', 'hoa sen').length, 1);

  // Lotus requires water surface and settles strictly at WATER_LEVEL
  assert.equal(checkPlacementSurfaceValid('water', 'ground', -3.0, 5.2), false);
  assert.equal(checkPlacementSurfaceValid('water', 'water', 1.55, 3.65), true);
  const lotusPose = resolvePlacementTransform({
    entry: plantCatalog[4],
    x: 1.55,
    z: 3.65,
    hitSurface: 'water',
    scale: 1,
    rotY: 0,
    existingObjects: [],
    catalogMap: plantMap,
  });
  assert.equal(lotusPose.valid, true);
  assert.ok(Math.abs(lotusPose.y - WATER_LEVEL) < 1e-6);

  // Momiji shifts green -> red by season and is bare in winter; Matsu pine remains evergreen
  const momijiSpring = getPlantSeasonState('momiji-maple', 'spring');
  const momijiAutumn = getPlantSeasonState('momiji-maple', 'autumn');
  assert.notEqual(momijiSpring.leafPalette[0], momijiAutumn.leafPalette[0]);
  assert.ok((momijiAutumn.leafPalette[0] >> 16) > ((momijiAutumn.leafPalette[0] >> 8) & 0xff));
  assert.equal(isDeciduousBareInWinter('momiji-maple'), true);
  assert.equal(isDeciduousBareInWinter('matsu-pine'), false);
  assert.equal(getPlantSeasonState('camellia-shrub', 'winter').flowerDensity, 1.0);
  assert.equal(getPlantSeasonState('hydrangea-shrub', 'summer').flowerDensity, 1.0);
  assert.equal(getPlantSeasonState('wisteria-trellis', 'spring').flowerDensity, 1.0);
  assert.equal(getPlantSeasonState('wisteria-trellis', 'summer').flowerDensity, 0);

  // Local tree skeleton must never be symmetric
  const sk = generateLocalTreeSkeleton(
    {
      trunkHeight: 1.4,
      baseRadius: 0.2,
      leanX: 0.2,
      leanZ: -0.1,
      maxDepth: 3,
      crookedness: 1.0,
      spread: 0.75,
      upwardBias: 0.5,
      droopFactor: 0.2,
    },
    4401,
  );
  assert.ok(sk.branches.length > 10);
  assert.ok(sk.anchors.length > 12);
});



