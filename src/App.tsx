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
    timeOfDay: 17.33,
    windStrength: 0.55,
    showPetals: true,
    dofEnabled: false,
  });
  const [adaptiveLevel, setAdaptiveLevel] = useState<AdaptiveLevel>(0);

  // Library catalog & thumbnails
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [thumbnails, setThumbnails] = useState<Record<string, string>>({});
  const [importFeedback, setImportFeedback] = useState<string | null>(null);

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
      tiltX: number,
      tiltZ: number,
      keepPlacing: boolean,
    ) => {
      const uid = `obj_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
      const seed = Math.floor(Math.random() * 900000) + 1000;
      const rec: PlacedObjectRecord = {
        uid,
        id: entry.id,
        variant: entry.variants > 1 ? seed % entry.variants : 0,
        seed,
        pos: [x, y, z],
        rotY: Math.random() * Math.PI * 2,
        scale: 1.0,
        aging: entry.aging ? 0.35 : 0,
        params: { tiltX, tiltZ },
      };
      commitWithHistory([...snapshotRef.current.objects, rec], snapshotRef.current.scatterById, uid);
      if (!keepPlacing) {
        setActivePlaceItemId(null);
      }
    },
    [commitWithHistory],
  );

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
          const merged = { ...o, ...patch };
          const entry = catalogMap.get(o.id);
          if (entry && patch.scale !== undefined) {
            merged.scale = Math.max(
              entry.scaleRange[0],
              Math.min(entry.scaleRange[1], patch.scale),
            );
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
    let tiltX = typeof src.params?.tiltX === 'number' ? src.params.tiltX : 0;
    let tiltZ = typeof src.params?.tiltZ === 'number' ? src.params.tiltZ : 0;

    if (entry) {
      const solved = resolvePlacementTransform({
        entry,
        x: nextX,
        z: nextZ,
        scale: src.scale,
        rotY: src.rotY,
        existingObjects: snapshotRef.current.objects,
        catalogMap,
        gridSnap: snap.gridSnap,
        gridStep: snap.gridStep,
      });
      nextX = solved.x;
      nextY = solved.y;
      nextZ = solved.z;
      tiltX = solved.tiltX;
      tiltZ = solved.tiltZ;
    }

    const dupUid = `obj_${Date.now().toString(36)}_${Math.floor(Math.random() * 10000)}`;
    const dup: PlacedObjectRecord = {
      ...src,
      uid: dupUid,
      seed: Math.floor(Math.random() * 900000) + 1000,
      pos: [nextX, nextY, nextZ],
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
        handlePlaceObject(newEntry, x, y, z, 0, 0, false);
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
      data-time={settings.timeOfDay.toFixed(2)}
      data-wind={settings.windStrength.toFixed(2)}
      data-petals={String(settings.showPetals)}
      data-dof={String(settings.dofEnabled)}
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
    </main>
  );
}
