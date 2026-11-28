import { Flame, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GardenCanvas, type LibraryCanvasActions } from './components/GardenCanvas';
import { GardenControls } from './components/GardenControls';
import { InspectorOutlinerPanel } from './components/InspectorOutlinerPanel';
import { LibraryPanel } from './components/LibraryPanel';
import type { AdaptiveLevel } from './garden/adaptiveQualityMath';
import type {
  CatalogEntry,
  PlacedObjectRecord,
  ScatterBrushSettings,
  ScatterPoint,
  SnapSettings,
  TransformMode,
} from './garden/library/catalogTypes';
import {
  createHistoryState,
  deserializeGardenLibrary,
  estimateTriangleBudget,
  pushHistorySnapshot,
  redoHistory,
  serializeGardenLibrary,
  undoHistory,
  type SceneSnapshot,
} from './garden/library/historyStack';
import {
  eraseScatterPointsInRadius,
  generateScatterBrushSamples,
  resolvePlacementTransform,
} from './garden/library/placementMath';
import { groundHeightAt } from './garden/terrainMath';
import type { GardenSettings } from './garden/types';

const AUTOSAVE_STORAGE_KEY = 'tinh-vien-garden-library-v1';

function readAutosaveSafe(): {
  objects: PlacedObjectRecord[];
  scatterById: Record<string, ScatterPoint[]>;
} | null {
  try {
    const raw = window.localStorage.getItem(AUTOSAVE_STORAGE_KEY);
    if (!raw) return null;
    return deserializeGardenLibrary(JSON.parse(raw));
  } catch {
    return null;
  }
}

function writeAutosaveSafe(
  objects: readonly PlacedObjectRecord[],
  scatterById: Record<string, ScatterPoint[]>,
): void {
  try {
    const payload = serializeGardenLibrary(objects, scatterById);
    window.localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Graceful no-op when localStorage is unavailable or full
  }
}

export default function App() {
  const [settings, setSettings] = useState<GardenSettings>({
    quality: 'medium',
    season: 'spring',
    timeOfDay: 17.33,
    windStrength: 0.55,
    showPetals: true,
    dofEnabled: false,
    lanternMode: 'auto',
  });
  const [adaptiveLevel, setAdaptiveLevel] = useState<AdaptiveLevel>(0);

  // Library catalog & thumbnails
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [importFeedback, setImportFeedback] = useState<string | null>(null);
  const [tsukubaiHint, setTsukubaiHint] = useState<{ x: number; z: number } | null>(null);

  // Placed scene objects & scatter clumps (hydrated safely from localStorage)
  const initialSave = useMemo(() => readAutosaveSafe(), []);
  const [placedObjects, setPlacedObjects] = useState<PlacedObjectRecord[]>(
    () => initialSave?.objects ?? [],
  );
  const [scatterById, setScatterById] = useState<Record<string, ScatterPoint[]>>(
    () => initialSave?.scatterById ?? {},
  );
  const [selectedUid, setSelectedUid] = useState<string | null>(null);
  const [activePlaceItemId, setActivePlaceItemId] = useState<string | null>(null);
  const [transformMode, setTransformMode] = useState<TransformMode>('translate');
  const [snap, setSnap] = useState<SnapSettings>({
    gridSnap: false,
    gridStep: 0.1,
    angleSnap: false,
    angleStepDeg: 15,
  });
  const [brushSettings, setBrushSettings] = useState<ScatterBrushSettings>({
    radius: 1.2,
    density: 3,
    eraser: false,
  });
  const [humanRefVisible, setHumanRefVisible] = useState(false);
  const [collapseLibrarySig, setCollapseLibrarySig] = useState(0);
  const [collapseInspectorSig, setCollapseInspectorSig] = useState(0);
  const [collapseControlsSig, setCollapseControlsSig] = useState(0);

  // 50-step Undo/Redo command history
  const [history, setHistory] = useState(() => createHistoryState(50));

  const resetCameraRef = useRef<(() => void) | null>(null);
  const libraryActionsRef = useRef<LibraryCanvasActions | null>(null);

  // Keep fresh snapshot ref for atomic undo/redo & keyboard handlers
  const snapshotRef = useRef<SceneSnapshot>({
    objects: placedObjects,
    scatterById,
    selectedUid,
  });
  snapshotRef.current = {
    objects: placedObjects,
    scatterById,
    selectedUid,
  };

  const catalogMap = useMemo(
    () => new Map(catalog.map((c) => [c.id, c])),
    [catalog],
  );

  // Autosave to localStorage inside try/catch whenever scene library state changes
  useEffect(() => {
    writeAutosaveSafe(placedObjects, scatterById);
  }, [placedObjects, scatterById]);

  const handleCameraReady = useCallback((resetFn: () => void) => {
    resetCameraRef.current = resetFn;
  }, []);

  const handleResetCamera = useCallback(() => {
    resetCameraRef.current?.();
  }, []);

  const handleCatalogReady = useCallback((builtIn: CatalogEntry[]) => {
    setCatalog((prev) => {
      const customs = prev.filter((c) => c.category === 'custom');
      return [...builtIn, ...customs];
    });
  }, []);

  const handleLibraryActionsReady = useCallback((actions: LibraryCanvasActions) => {
    libraryActionsRef.current = actions;
  }, []);

  const handleRequestThumbnail = useCallback((entry: CatalogEntry) => {
    const url = libraryActionsRef.current?.renderThumbnail(entry);
    if (url) {
      setThumbnails((prev) => (prev[entry.id] ? prev : { ...prev, [entry.id]: url }));
    }
  }, []);

  const commitWithHistory = useCallback(
    (
      nextObjects: PlacedObjectRecord[],
      nextScatter: Record<string, ScatterPoint[]>,
      nextSelectedUid: string | null,
    ) => {
      setHistory((h) => pushHistorySnapshot(h, snapshotRef.current));
      setPlacedObjects(nextObjects);
      setScatterById(nextScatter);
      setSelectedUid(nextSelectedUid);
    },
    [],
  );

  const handlePlaceObject = useCallback(
    (
      entry: CatalogEntry,
      x: number,
      y: number,
      z: number,
      rotY: number,
      tiltX: number,
      tiltZ: number,
      keepPlacing: boolean,
    ) => {
      const uid = `obj_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
      const seed = Math.floor(Math.random() * 900000) + 1000;
      const useAlignedRot = Boolean(entry.defaultAlign || entry.snapEnds);
      const rec: PlacedObjectRecord = {
        uid,
        id: entry.id,
        variant: entry.variants > 1 ? seed % entry.variants : 0,
        seed,
        pos: [x, y, z],
        rotY: useAlignedRot ? rotY : Math.random() * Math.PI * 2,
        scale: 1.0,
        aging: entry.aging ? 0.35 : 0,
        params: { tiltX, tiltZ },
      };
      const nextObjects = [...snapshotRef.current.objects, rec];
      commitWithHistory(nextObjects, snapshotRef.current.scatterById, uid);

      if (entry.id === 'tsukubai-basin' || entry.id === 'kazari-chozubachi') {
        const hasPlacedLanternNear = nextObjects.some((o) => {
          if (o.hidden) return false;
          const ce = catalogMap.get(o.id);
          return ce?.category === 'lanterns' && Math.hypot(o.pos[0] - x, o.pos[2] - z) <= 2.3;
        });
        const hasBuiltInLanternNear =
          Math.hypot(2.28 - x, -0.05 - z) <= 2.3 || Math.hypot(-1.12 - x, -0.58 - z) <= 2.3;
        if (!hasPlacedLanternNear && !hasBuiltInLanternNear) {
          setTsukubaiHint({ x, z });
        }
      } else if (entry.category === 'lanterns') {
        setTsukubaiHint((prev) =>
          prev && Math.hypot(prev.x - x, prev.z - z) <= 2.5 ? null : prev,
        );
      }

      if (!keepPlacing) {
        setActivePlaceItemId(null);
      }
    },
    [catalogMap, commitWithHistory],
  );

  const handleAcceptTsukubaiLantern = useCallback(() => {
    if (!tsukubaiHint) return;
    const doroEntry = catalogMap.get('tsukubai-doro');
    if (!doroEntry) {
      setTsukubaiHint(null);
      return;
    }
    const angles = [0.65, -0.75, 1.45, -1.55, 2.35, -2.45];
    let chosen: ReturnType<typeof resolvePlacementTransform> | null = null;
    for (const ang of angles) {
      const candX = tsukubaiHint.x + Math.cos(ang) * 0.72;
      const candZ = tsukubaiHint.z + Math.sin(ang) * 0.72;
      const solved = resolvePlacementTransform({
        entry: doroEntry,
        x: candX,
        z: candZ,
        hitSurface: 'ground',
        scale: 1.0,
        rotY: Math.atan2(tsukubaiHint.x - candX, tsukubaiHint.z - candZ),
        existingObjects: snapshotRef.current.objects,
        catalogMap,
        gridSnap: snap.gridSnap,
        gridStep: snap.gridStep,
      });
      if (solved.valid) {
        chosen = solved;
        break;
      }
    }
    if (chosen) {
      const uid = `obj_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
      const seed = Math.floor(Math.random() * 900000) + 1000;
      const rec: PlacedObjectRecord = {
        uid,
        id: doroEntry.id,
        variant: doroEntry.variants > 1 ? seed % doroEntry.variants : 0,
        seed,
        pos: [chosen.x, chosen.y, chosen.z],
        rotY: Math.atan2(tsukubaiHint.x - chosen.x, tsukubaiHint.z - chosen.z),
        scale: 1.0,
        aging: doroEntry.aging ? 0.35 : 0,
        params: { tiltX: chosen.tiltX, tiltZ: chosen.tiltZ },
      };
      commitWithHistory([...snapshotRef.current.objects, rec], snapshotRef.current.scatterById, uid);
    }
    setTsukubaiHint(null);
  }, [tsukubaiHint, catalogMap, snap, commitWithHistory]);

  const handleTransformCommit = useCallback(
    (
      uid: string,
      pos: [number, number, number],
      rotY: number,
      scale: number,
      tiltX: number,
      tiltZ: number,
    ) => {
      const next = snapshotRef.current.objects.map((o) =>
        o.uid === uid
          ? {
              ...o,
              pos,
              rotY,
              scale,
              params: { ...(o.params || {}), tiltX, tiltZ },
            }
          : o,
      );
      commitWithHistory(next, snapshotRef.current.scatterById, uid);
    },
    [commitWithHistory],
  );

  const handleUpdateSelected = useCallback(
    (patch: Partial<PlacedObjectRecord>, recordHistory = false) => {
      const uid = snapshotRef.current.selectedUid;
      if (!uid) return;
      const applyUpdate = (list: PlacedObjectRecord[]) =>
        list.map((o) => {
          if (o.uid !== uid) return o;
          const merged: PlacedObjectRecord = {
            ...o,
            ...patch,
            params: patch.params ? { ...(o.params || {}), ...patch.params } : o.params,
          };
          const entry = catalogMap.get(o.id);
          if (entry && patch.scale !== undefined) {
            merged.scale = Math.max(
              entry.scaleRange[0],
              Math.min(entry.scaleRange[1], patch.scale),
            );
          }
          if (
            entry?.terrainFollowAxis &&
            (patch.rotY !== undefined ||
              patch.params?.lengthM !== undefined ||
              patch.scale !== undefined)
          ) {
            const lengthM =
              typeof merged.params?.lengthM === 'number' ? merged.params.lengthM : undefined;
            const solved = resolvePlacementTransform({
              entry,
              x: merged.pos[0],
              z: merged.pos[2],
              hitSurface: 'ground',
              scale: merged.scale,
              rotY: merged.rotY,
              lengthM,
              existingObjects: list,
              catalogMap,
              ignoreUid: o.uid,
            });
            merged.pos = [merged.pos[0], solved.y, merged.pos[2]];
            merged.params = {
              ...(merged.params || {}),
              tiltX: solved.tiltX,
              tiltZ: solved.tiltZ,
            };
          }
          return merged;
        });

      if (recordHistory) {
        commitWithHistory(
          applyUpdate(snapshotRef.current.objects),
          snapshotRef.current.scatterById,
          uid,
        );
      } else {
        setPlacedObjects((prev) => applyUpdate(prev));
      }
    },
    [catalogMap, commitWithHistory],
  );

  const handleRerollVariant = useCallback(() => {
    const uid = snapshotRef.current.selectedUid;
    if (!uid) return;
    const obj = snapshotRef.current.objects.find((o) => o.uid === uid);
    if (!obj) return;
    const entry = catalogMap.get(obj.id);
    const maxVar = Math.max(1, entry?.variants ?? 1);
    const nextSeed = Math.floor(Math.random() * 900000) + 1000;
    const nextVariant = maxVar > 1 ? (obj.variant + 1) % maxVar : 0;
    handleUpdateSelected({ seed: nextSeed, variant: nextVariant }, true);
  }, [catalogMap, handleUpdateSelected]);

  const handleDuplicateSelected = useCallback(() => {
    const uid = snapshotRef.current.selectedUid;
    if (!uid) return;
    const src = snapshotRef.current.objects.find((o) => o.uid === uid);
    if (!src) return;
    const entry = catalogMap.get(src.id);

    let nextX = src.pos[0] + 0.65;
    let nextY = src.pos[1];
    let nextZ = src.pos[2] + 0.45;
    let nextRotY = src.rotY;
    let tiltX = typeof src.params?.tiltX === 'number' ? src.params.tiltX : 0;
    let tiltZ = typeof src.params?.tiltZ === 'number' ? src.params.tiltZ : 0;

    if (entry) {
      const lengthM = typeof src.params?.lengthM === 'number' ? src.params.lengthM : undefined;
      const solved = resolvePlacementTransform({
        entry,
        x: nextX,
        z: nextZ,
        scale: src.scale,
        rotY: src.rotY,
        lengthM,
        existingObjects: snapshotRef.current.objects,
        catalogMap,
        gridSnap: snap.gridSnap,
        gridStep: snap.gridStep,
      });
      nextX = solved.x;
      nextY = solved.y;
      nextZ = solved.z;
      nextRotY = solved.rotY;
      tiltX = solved.tiltX;
      tiltZ = solved.tiltZ;
    }

    const dupUid = `obj_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
    const dup: PlacedObjectRecord = {
      ...src,
      uid: dupUid,
      seed: Math.floor(Math.random() * 900000) + 1000,
      pos: [nextX, nextY, nextZ],
      rotY: nextRotY,
      locked: false,
      params: { ...(src.params || {}), tiltX, tiltZ },
    };

    commitWithHistory(
      [...snapshotRef.current.objects, dup],
      snapshotRef.current.scatterById,
      dupUid,
    );
  }, [catalogMap, commitWithHistory, snap]);

  const handleDeleteUid = useCallback(
    (uid: string) => {
      const next = snapshotRef.current.objects.filter((o) => o.uid !== uid);
      const nextSel = snapshotRef.current.selectedUid === uid ? null : snapshotRef.current.selectedUid;
      commitWithHistory(next, snapshotRef.current.scatterById, nextSel);
    },
    [commitWithHistory],
  );

  const handleDeleteSelected = useCallback(() => {
    if (snapshotRef.current.selectedUid) {
      handleDeleteUid(snapshotRef.current.selectedUid);
    }
  }, [handleDeleteUid]);

  const handleToggleHideUid = useCallback(
    (uid: string) => {
      const next = snapshotRef.current.objects.map((o) =>
        o.uid === uid ? { ...o, hidden: !o.hidden } : o,
      );
      commitWithHistory(next, snapshotRef.current.scatterById, snapshotRef.current.selectedUid);
    },
    [commitWithHistory],
  );

  const handlePaintScatter = useCallback(
    (itemId: string, x: number, z: number) => {
      const curMap = snapshotRef.current.scatterById;
      const curPts = curMap[itemId] ?? [];
      let nextPts: ScatterPoint[];
      if (brushSettings.eraser) {
        nextPts = eraseScatterPointsInRadius(curPts, x, z, brushSettings.radius);
        if (nextPts.length === curPts.length) return;
      } else {
        const added = generateScatterBrushSamples({
          centerX: x,
          centerZ: z,
          radius: brushSettings.radius,
          density: brushSettings.density,
          seed: Math.floor(Math.random() * 900000) + 7,
          existingPoints: curPts,
        });
        if (added.length === 0) return;
        nextPts = [...curPts, ...added];
      }

      commitWithHistory(
        snapshotRef.current.objects,
        { ...curMap, [itemId]: nextPts },
        snapshotRef.current.selectedUid,
      );
    },
    [brushSettings, commitWithHistory],
  );

  const handleClearScatterId = useCallback(
    (itemId: string) => {
      const nextScatter = { ...snapshotRef.current.scatterById };
      delete nextScatter[itemId];
      commitWithHistory(
        snapshotRef.current.objects,
        nextScatter,
        snapshotRef.current.selectedUid,
      );
    },
    [commitWithHistory],
  );

  const handleUndo = useCallback(() => {
    setHistory((h) => {
      const res = undoHistory(h, snapshotRef.current);
      if (res.snapshot) {
        setPlacedObjects(res.snapshot.objects);
        setScatterById(res.snapshot.scatterById);
        setSelectedUid(res.snapshot.selectedUid);
      }
      return res.history;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((h) => {
      const res = redoHistory(h, snapshotRef.current);
      if (res.snapshot) {
        setPlacedObjects(res.snapshot.objects);
        setScatterById(res.snapshot.scatterById);
        setSelectedUid(res.snapshot.selectedUid);
      }
      return res.history;
    });
  }, []);

  const handleExportJson = useCallback(() => {
    const payload = serializeGardenLibrary(
      snapshotRef.current.objects,
      snapshotRef.current.scatterById,
    );
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'tinh-vien-canh.json';
    a.click();
    URL.revokeObjectURL(url);
    setImportFeedback('Đã xuất tệp tinh-vien-canh.json');
  }, []);

  const handleImportJsonFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = deserializeGardenLibrary(JSON.parse(text));
        commitWithHistory(parsed.objects, parsed.scatterById, null);
        setImportFeedback(`Đã nhập ${parsed.objects.length} đồ vật từ JSON`);
      } catch (err) {
        setImportFeedback(
          err instanceof Error ? err.message : 'Không thể đọc tệp JSON.',
        );
      }
    },
    [commitWithHistory],
  );

  const handleImportGltfAt = useCallback(
    async (file: File, dropX?: number, dropY?: number, dropZ?: number) => {
      if (!libraryActionsRef.current) return;
      try {
        setImportFeedback(`Đang xử lý ${file.name}...`);
        const newEntry = await libraryActionsRef.current.importGltfFile(file);
        setCatalog((prev) => [...prev, newEntry]);
        const thumb = libraryActionsRef.current.renderThumbnail(newEntry);
        if (thumb) {
          setThumbnails((prev) => ({ ...prev, [newEntry.id]: thumb }));
        }
        const x = dropX ?? 0.25;
        const z = dropZ ?? 2.65;
        const y = dropY ?? groundHeightAt(x, z);
        handlePlaceObject(newEntry, x, y, z, 0, 0, 0, false);
        setImportFeedback(`Đã thêm "${newEntry.name.vi}" vào Của tôi`);
      } catch {
        setImportFeedback('Tệp GLB/GLTF không hợp lệ hoặc bị lỗi.');
      }
    },
    [handlePlaceObject],
  );

  // Global keyboard shortcuts: R rotate, Del delete, Ctrl+D duplicate, Ctrl+Z/Y undo/redo, Esc cancel
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }

      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (key === 'escape') {
        if (activePlaceItemId) {
          setActivePlaceItemId(null);
        } else if (selectedUid) {
          setSelectedUid(null);
        }
        return;
      }

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod && key === 'd') {
        if (snapshotRef.current.selectedUid) {
          e.preventDefault();
          handleDuplicateSelected();
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && snapshotRef.current.selectedUid) {
        e.preventDefault();
        handleDeleteSelected();
        return;
      }

      if (!mod && key === 'r' && snapshotRef.current.selectedUid) {
        setTransformMode((m) => (m === 'rotate' ? 'translate' : 'rotate'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePlaceItemId,
    selectedUid,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
  ]);

  const selectedObject = useMemo(
    () => (selectedUid ? placedObjects.find((o) => o.uid === selectedUid) ?? null : null),
    [placedObjects, selectedUid],
  );
  const selectedEntry = selectedObject ? catalogMap.get(selectedObject.id) ?? null : null;

  const budget = useMemo(
    () =>
      estimateTriangleBudget(
        placedObjects,
        scatterById,
        catalogMap,
        settings.quality,
      ),
    [placedObjects, scatterById, catalogMap, settings.quality],
  );

  return (
    <main
      className="relative w-screen h-screen overflow-hidden bg-[#121411]"
      data-quality={settings.quality}
      data-season={settings.season}
      data-time={settings.timeOfDay.toFixed(2)}
      data-wind={settings.windStrength.toFixed(2)}
      data-petals={String(settings.showPetals)}
      data-dof={String(settings.dofEnabled)}
      data-lantern-mode={settings.lanternMode}
      data-adaptive-level={String(adaptiveLevel)}
      data-placed-count={String(placedObjects.length)}
      data-scatter-count={String(budget.scatterCount)}
      data-human-ref={String(humanRefVisible)}
      onDragOver={(e) => {
        if (Array.from(e.dataTransfer.types).includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        const gltf = Array.from(e.dataTransfer.files ?? []).find((f) =>
          /\.(glb|gltf)$/i.test(f.name),
        );
        if (gltf) {
          e.preventDefault();
          handleImportGltfAt(gltf);
        }
      }}
    >
      <GardenCanvas
        settings={settings}
        catalog={catalog}
        placedObjects={placedObjects}
        scatterById={scatterById}
        selectedUid={selectedUid}
        activePlaceItemId={activePlaceItemId}
        transformMode={transformMode}
        snap={snap}
        brushSettings={brushSettings}
        humanRefVisible={humanRefVisible}
        onCatalogReady={handleCatalogReady}
        onLibraryActionsReady={handleLibraryActionsReady}
        onPlaceObject={handlePlaceObject}
        onSelectUid={setSelectedUid}
        onTransformCommit={handleTransformCommit}
        onPaintScatter={handlePaintScatter}
        onDropGltfAt={handleImportGltfAt}
        onCameraReady={handleCameraReady}
        onAdaptiveLevelChange={setAdaptiveLevel}
      />

      <LibraryPanel
        catalog={catalog}
        activePlaceItemId={activePlaceItemId}
        brushSettings={brushSettings}
        thumbnails={thumbnails}
        onRequestThumbnail={handleRequestThumbnail}
        onSelectPlaceItem={(entry) => {
          setSelectedUid(null);
          setActivePlaceItemId(entry?.id ?? null);
          if (entry && window.innerWidth < 768) {
            setCollapseLibrarySig((n) => n + 1);
            setCollapseControlsSig((n) => n + 1);
          }
        }}
        onBrushChange={setBrushSettings}
        onClearScatterForItem={handleClearScatterId}
        onExportJson={handleExportJson}
        onImportJsonFile={handleImportJsonFile}
        onImportGltfFile={(file) => handleImportGltfAt(file)}
        importFeedback={importFeedback}
        forceCollapseSignal={collapseLibrarySig}
        onOpenMobile={() => {
          setCollapseInspectorSig((n) => n + 1);
          setCollapseControlsSig((n) => n + 1);
        }}
      />

      <InspectorOutlinerPanel
        selectedObject={selectedObject}
        selectedEntry={selectedEntry}
        objects={placedObjects}
        scatterById={scatterById}
        catalogMap={catalogMap}
        budget={budget}
        transformMode={transformMode}
        snap={snap}
        humanRefVisible={humanRefVisible}
        canUndo={history.past.length > 0}
        canRedo={history.future.length > 0}
        onToggleHumanRef={() => setHumanRefVisible((v) => !v)}
        onChangeTransformMode={setTransformMode}
        onChangeSnap={setSnap}
        onUpdateSelected={handleUpdateSelected}
        onRerollVariant={handleRerollVariant}
        onDuplicateSelected={handleDuplicateSelected}
        onDeleteSelected={handleDeleteSelected}
        onSelectAndFocus={(uid) => {
          setActivePlaceItemId(null);
          setSelectedUid(uid);
          libraryActionsRef.current?.focusObject(uid);
        }}
        onToggleHideUid={handleToggleHideUid}
        onDeleteUid={handleDeleteUid}
        onClearScatterId={handleClearScatterId}
        onUndo={handleUndo}
        onRedo={handleRedo}
        forceCollapseSignal={collapseInspectorSig}
        onOpenMobile={() => {
          setCollapseLibrarySig((n) => n + 1);
          setCollapseControlsSig((n) => n + 1);
        }}
      />

      <GardenControls
        settings={settings}
        onChange={setSettings}
        onResetCamera={handleResetCamera}
        forceCollapseSignal={collapseControlsSig}
        onExpandMobile={() => {
          setCollapseLibrarySig((n) => n + 1);
          setCollapseInspectorSig((n) => n + 1);
        }}
      />

      {tsukubaiHint && (
        <aside
          role="status"
          aria-live="polite"
          data-testid="tsukubai-lantern-hint"
          className="fixed bottom-[166px] sm:bottom-[152px] left-1/2 -translate-x-1/2 z-20 w-[min(520px,92vw)] rounded-xl border border-[#d4b475]/35 bg-[#161813]/94 px-3.5 py-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.48)] flex items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Flame className="w-4 h-4 text-[#e8aa54] shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[11.5px] leading-snug text-[#efe7d8]">
              Gợi ý: Đặt một chiếc đèn đá thấp <span className="text-[#f3d492]">Tsukubai-dōrō</span> cạnh bồn rửa tay để soi sáng lối nước lúc chiều tà.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleAcceptTsukubaiLantern}
              className="rounded-md bg-[#d4b475] px-2.5 py-1 text-[11px] font-medium text-[#171914] hover:bg-[#e1c589] transition-colors whitespace-nowrap"
            >
              Đặt đèn bên cạnh
            </button>
            <button
              type="button"
              onClick={() => setTsukubaiHint(null)}
              aria-label="Bỏ qua gợi ý đèn đá"
              className="rounded-md border border-[#e7dcc7]/15 p-1 text-[#cfc6b4] hover:text-[#f8f4ea] hover:bg-[#262a20]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </aside>
      )}
    </main>
  );
}
