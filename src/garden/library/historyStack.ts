import type { QualityPreset } from '../types';
import type {
  CatalogEntry,
  PlacedObjectRecord,
  ScatterPoint,
  SceneSerializationV1,
} from './catalogTypes';

export interface SceneSnapshot {
  objects: PlacedObjectRecord[];
  scatterById: Record<string, ScatterPoint[]>;
  selectedUid: string | null;
}

export interface HistoryState {
  past: SceneSnapshot[];
  future: SceneSnapshot[];
  maxSteps: number;
}

export function cloneSceneSnapshot(snap: SceneSnapshot): SceneSnapshot {
  const scatterCopy: Record<string, ScatterPoint[]> = {};
  for (const [k, pts] of Object.entries(snap.scatterById)) {
    scatterCopy[k] = pts.map((p) => ({ ...p }));
  }
  return {
    objects: snap.objects.map((o) => ({
      ...o,
      pos: [...o.pos] as [number, number, number],
      params: o.params ? { ...o.params } : undefined,
    })),
    scatterById: scatterCopy,
    selectedUid: snap.selectedUid,
  };
}

export function createHistoryState(maxSteps = 50): HistoryState {
  return {
    past: [],
    future: [],
    maxSteps,
  };
}

export function pushHistorySnapshot(
  history: HistoryState,
  beforeSnapshot: SceneSnapshot,
): HistoryState {
  const nextPast = [...history.past, cloneSceneSnapshot(beforeSnapshot)];
  if (nextPast.length > history.maxSteps) {
    nextPast.shift();
  }
  return {
    past: nextPast,
    future: [],
    maxSteps: history.maxSteps,
  };
}

export function undoHistory(
  history: HistoryState,
  currentSnapshot: SceneSnapshot,
): { history: HistoryState; snapshot: SceneSnapshot | null } {
  if (history.past.length === 0) {
    return { history, snapshot: null };
  }
  const prev = history.past[history.past.length - 1];
  const nextPast = history.past.slice(0, -1);
  const nextFuture = [cloneSceneSnapshot(currentSnapshot), ...history.future];
  if (nextFuture.length > history.maxSteps) {
    nextFuture.pop();
  }
  return {
    history: {
      past: nextPast,
      future: nextFuture,
      maxSteps: history.maxSteps,
    },
    snapshot: cloneSceneSnapshot(prev),
  };
}

export function redoHistory(
  history: HistoryState,
  currentSnapshot: SceneSnapshot,
): { history: HistoryState; snapshot: SceneSnapshot | null } {
  if (history.future.length === 0) {
    return { history, snapshot: null };
  }
  const next = history.future[0];
  const nextFuture = history.future.slice(1);
  const nextPast = [...history.past, cloneSceneSnapshot(currentSnapshot)];
  if (nextPast.length > history.maxSteps) {
    nextPast.shift();
  }
  return {
    history: {
      past: nextPast,
      future: nextFuture,
      maxSteps: history.maxSteps,
    },
    snapshot: cloneSceneSnapshot(next),
  };
}

const TIER_TRIS: Record<'S' | 'M' | 'L', number> = {
  S: 320,
  M: 1200,
  L: 3600,
};

const QUALITY_TRI_BUDGET: Record<QualityPreset, number> = {
  low: 45000,
  medium: 95000,
  high: 180000,
};

export interface BudgetSummary {
  objectCount: number;
  scatterCount: number;
  estimatedTris: number;
  budgetTris: number;
  overBudget: boolean;
}

export function estimateTriangleBudget(
  objects: readonly PlacedObjectRecord[],
  scatterById: Record<string, ScatterPoint[]>,
  catalogMap: ReadonlyMap<string, CatalogEntry>,
  quality: QualityPreset,
): BudgetSummary {
  let estimatedTris = 0;
  for (const obj of objects) {
    if (obj.hidden) continue;
    const entry = catalogMap.get(obj.id);
    if (!entry) continue;
    estimatedTris += entry.estimatedTris ?? TIER_TRIS[entry.tris];
  }
  let scatterCount = 0;
  for (const [id, pts] of Object.entries(scatterById)) {
    scatterCount += pts.length;
    const entry = catalogMap.get(id);
    const perTris = entry ? (entry.estimatedTris ?? TIER_TRIS[entry.tris]) : 180;
    estimatedTris += pts.length * perTris;
  }

  const budgetTris = QUALITY_TRI_BUDGET[quality];
  return {
    objectCount: objects.length,
    scatterCount,
    estimatedTris,
    budgetTris,
    overBudget: estimatedTris > budgetTris,
  };
}

export function serializeGardenLibrary(
  objects: readonly PlacedObjectRecord[],
  scatterById: Record<string, ScatterPoint[]>,
): SceneSerializationV1 {
  const serializedObjects: SceneSerializationV1['objects'] = objects.map((obj) => ({
    id: obj.id,
    variant: obj.variant,
    seed: obj.seed,
    pos: [
      Number(obj.pos[0].toFixed(4)),
      Number(obj.pos[1].toFixed(4)),
      Number(obj.pos[2].toFixed(4)),
    ],
    rotY: Number(obj.rotY.toFixed(4)),
    scale: Number(obj.scale.toFixed(4)),
    aging: Number(obj.aging.toFixed(3)),
    ...(obj.locked ? { locked: true } : {}),
    ...(obj.hidden ? { hidden: true } : {}),
    ...(obj.params ? { params: obj.params } : {}),
  }));

  for (const [id, pts] of Object.entries(scatterById)) {
    if (pts.length === 0) continue;
    serializedObjects.push({
      id,
      variant: 0,
      seed: 1,
      pos: [0, 0, 0],
      rotY: 0,
      scale: 1,
      aging: 0.3,
      params: {
        isScatterGroup: true,
        scatterPoints: pts.map((p) => ({
          x: Number(p.x.toFixed(4)),
          y: Number(p.y.toFixed(4)),
          z: Number(p.z.toFixed(4)),
          rotY: Number(p.rotY.toFixed(4)),
          scale: Number(p.scale.toFixed(4)),
          tint: Number(p.tint.toFixed(4)),
        })),
      },
    });
  }

  return {
    version: 1,
    objects: serializedObjects,
  };
}

export function deserializeGardenLibrary(raw: unknown): {
  objects: PlacedObjectRecord[];
  scatterById: Record<string, ScatterPoint[]>;
} {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Dữ liệu JSON không hợp lệ.');
  }
  const obj = raw as Partial<SceneSerializationV1>;
  if (obj.version !== 1 || !Array.isArray(obj.objects)) {
    throw new Error('Phiên bản hoặc cấu trúc tệp cảnh không được hỗ trợ.');
  }

  const objects: PlacedObjectRecord[] = [];
  const scatterById: Record<string, ScatterPoint[]> = {};

  obj.objects.forEach((item, idx) => {
    if (!item || typeof item.id !== 'string') return;
    if (
      item.params &&
      item.params.isScatterGroup === true &&
      Array.isArray(item.params.scatterPoints)
    ) {
      const validPts: ScatterPoint[] = [];
      for (const p of item.params.scatterPoints as Array<Partial<ScatterPoint>>) {
        if (
          typeof p?.x === 'number' &&
          typeof p?.y === 'number' &&
          typeof p?.z === 'number'
        ) {
          validPts.push({
            x: p.x,
            y: p.y,
            z: p.z,
            rotY: typeof p.rotY === 'number' ? p.rotY : 0,
            scale: typeof p.scale === 'number' ? p.scale : 1,
            tint: typeof p.tint === 'number' ? p.tint : 0,
          });
        }
      }
      if (validPts.length > 0) {
        scatterById[item.id] = validPts;
      }
      return;
    }

    const pos: [number, number, number] =
      Array.isArray(item.pos) && item.pos.length === 3
        ? [Number(item.pos[0]) || 0, Number(item.pos[1]) || 0, Number(item.pos[2]) || 0]
        : [0, 0, 0];

    objects.push({
      uid: `obj_${Date.now()}_${idx}_${Math.floor(Math.random() * 10000)}`,
      id: item.id,
      variant: typeof item.variant === 'number' ? item.variant : 0,
      seed: typeof item.seed === 'number' ? item.seed : 1000 + idx,
      pos,
      rotY: typeof item.rotY === 'number' ? item.rotY : 0,
      scale: typeof item.scale === 'number' ? item.scale : 1,
      aging: typeof item.aging === 'number' ? Math.max(0, Math.min(1, item.aging)) : 0.35,
      locked: Boolean(item.locked),
      hidden: Boolean(item.hidden),
      params: item.params,
    });
  });

  return { objects, scatterById };
}
