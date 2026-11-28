import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Dices,
  Eye,
  EyeOff,
  ListTree,
  Lock,
  Move,
  Redo2,
  RotateCw,
  Scaling,
  Sliders,
  Trash2,
  Undo2,
  Unlock,
  User,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import type {
  CatalogEntry,
  PlacedObjectRecord,
  ScatterPoint,
  SnapSettings,
  TransformMode,
} from '../garden/library/catalogTypes';
import type { BudgetSummary } from '../garden/library/historyStack';

interface InspectorOutlinerPanelProps {
  selectedObject: PlacedObjectRecord | null;
  selectedEntry: CatalogEntry | null;
  objects: readonly PlacedObjectRecord[];
  scatterById: Record<string, ScatterPoint[]>;
  catalogMap: ReadonlyMap<string, CatalogEntry>;
  budget: BudgetSummary;
  transformMode: TransformMode;
  snap: SnapSettings;
  humanRefVisible: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleHumanRef: () => void;
  onChangeTransformMode: (mode: TransformMode) => void;
  onChangeSnap: (next: SnapSettings) => void;
  onUpdateSelected: (patch: Partial<PlacedObjectRecord>, recordHistory?: boolean) => void;
  onRerollVariant: () => void;
  onDuplicateSelected: () => void;
  onDeleteSelected: () => void;
  onSelectAndFocus: (uid: string) => void;
  onToggleHideUid: (uid: string) => void;
  onDeleteUid: (uid: string) => void;
  onClearScatterId: (id: string) => void;
  onUndo: () => void;
  onRedo: () => void;
  forceCollapseSignal?: number;
  onOpenMobile?: () => void;
}

export function InspectorOutlinerPanel({
  selectedObject,
  selectedEntry,
  objects,
  scatterById,
  catalogMap,
  budget,
  transformMode,
  snap,
  humanRefVisible,
  canUndo,
  canRedo,
  onToggleHumanRef,
  onChangeTransformMode,
  onChangeSnap,
  onUpdateSelected,
  onRerollVariant,
  onDuplicateSelected,
  onDeleteSelected,
  onSelectAndFocus,
  onToggleHideUid,
  onDeleteUid,
  onClearScatterId,
  onUndo,
  onRedo,
  forceCollapseSignal,
  onOpenMobile,
}: InspectorOutlinerPanelProps) {
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'inspector' | 'outliner'>('inspector');

  useEffect(() => {
    if (forceCollapseSignal && window.innerWidth < 768) {
      setOpen(false);
    }
  }, [forceCollapseSignal]);

  const isEffectiveOpen = open || Boolean(selectedObject);
  const currentTab = selectedObject ? activeTab : 'outliner';

  const rotDeg = selectedObject
    ? Math.round((((selectedObject.rotY * 180) / Math.PI) % 360 + 360) % 360)
    : 0;

  return (
    <div className="fixed top-3 sm:top-4 right-2.5 sm:right-4 z-20 flex flex-col items-end gap-2 pointer-events-none">
      {/* Compact top-right utility strip: Undo/Redo, 1.65m Human Scale Toggle, Outliner trigger */}
      <div className="pointer-events-auto flex items-center justify-end gap-1 sm:gap-1.5">
        <div className="inline-flex items-center rounded-xl border border-[#e7dcc7]/18 bg-[#161813]/92 p-0.5 sm:p-1 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Hoàn tác (Ctrl+Z)"
            title="Hoàn tác (Ctrl+Z)"
            className="p-1.5 rounded-lg text-[#dfd6c6] hover:bg-[#23271e] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Làm lại (Ctrl+Y)"
            title="Làm lại (Ctrl+Y)"
            className="p-1.5 rounded-lg text-[#dfd6c6] hover:bg-[#23271e] disabled:opacity-35 disabled:pointer-events-none transition-colors"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          aria-pressed={humanRefVisible}
          onClick={onToggleHumanRef}
          aria-label="Người tham chiếu 1.65 m"
          title="Hiện/ẩn hình người cao 1.65 m để đối chiếu tỉ lệ"
          className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs font-medium shadow-[0_8px_24px_rgba(0,0,0,0.4)] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
            humanRefVisible
              ? 'border-[#d4b475]/55 bg-[#3b3421]/95 text-[#faf0d8]'
              : 'border-[#e7dcc7]/18 bg-[#161813]/92 text-[#e6dfd1] hover:bg-[#1f231b]'
          }`}
        >
          <User className="w-3.5 h-3.5 text-[#d4b475]" aria-hidden="true" />
          <span className="hidden sm:inline">Người tham chiếu 1.65 m</span>
          <span className="sm:hidden">1.65m</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setOpen((o) => {
              const next = !o;
              if (next && window.innerWidth < 768) onOpenMobile?.();
              return next;
            });
          }}
          aria-expanded={isEffectiveOpen}
          aria-label="Danh sách trong cảnh"
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#e7dcc7]/18 bg-[#161813]/92 px-2 sm:px-3 py-1.5 sm:py-2 text-xs font-medium text-[#f3efe6] shadow-[0_8px_24px_rgba(0,0,0,0.4)] hover:bg-[#1f231b] transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#d4b475]"
        >
          <ListTree className="w-3.5 h-3.5 text-[#9ebea6]" aria-hidden="true" />
          <span className="hidden sm:inline">
            Danh sách trong cảnh ({budget.objectCount + budget.scatterCount})
          </span>
          <span className="sm:hidden">
            Cảnh ({budget.objectCount + budget.scatterCount})
          </span>
          {isEffectiveOpen ? (
            <ChevronRight className="w-3.5 h-3.5 text-[#cfc6b4]" aria-hidden="true" />
          ) : (
            <ChevronLeft className="w-3.5 h-3.5 text-[#cfc6b4]" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Collapsible Inspector / Scene Outliner Drawer */}
      {isEffectiveOpen && (
        <aside
          aria-label="Thanh kiểm tra và danh sách trong cảnh"
          className="pointer-events-auto w-[min(300px,calc(100vw-24px))] max-h-[calc(100vh-132px)] sm:max-h-[calc(100vh-200px)] flex flex-col rounded-xl border border-[#e7dcc7]/20 bg-[#161813]/94 text-[#f3efe6] shadow-[0_14px_40px_rgba(0,0,0,0.52)] overflow-hidden"
        >
          {/* Tabs */}
          <div className="flex items-center gap-1 px-3 py-2 border-b border-[#e7dcc7]/12">
            <button
              type="button"
              onClick={() => setActiveTab('inspector')}
              disabled={!selectedObject}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                currentTab === 'inspector'
                  ? 'bg-[#d4b475] text-[#161813]'
                  : 'text-[#d2c8b6] hover:bg-[#22261d]'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Thuộc tính</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('outliner')}
              className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                currentTab === 'outliner'
                  ? 'bg-[#d4b475] text-[#161813]'
                  : 'text-[#d2c8b6] hover:bg-[#22261d]'
              }`}
            >
              <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Trong cảnh</span>
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {currentTab === 'inspector' && selectedObject && selectedEntry ? (
              <>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-xs font-semibold text-[#faf6ed] truncate">
                      {selectedEntry.name.vi}
                    </h3>
                    <p className="text-[10px] text-[#bdb3a1]">
                      {selectedEntry.name.ja} · {selectedEntry.name.romaji}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onRerollVariant}
                    title="Đổi ngẫu nhiên hình dáng và biến thể"
                    className="inline-flex items-center gap-1 rounded-md border border-[#d4b475]/40 bg-[#2a2519] px-2 py-1 text-[11px] font-medium text-[#f4e4bd] hover:bg-[#383121] transition-colors shrink-0"
                  >
                    <Dices className="w-3 h-3" aria-hidden="true" />
                    <span>🎲 Biến thể</span>
                  </button>
                </div>

                {/* Transform Mode + Lock */}
                <div className="flex items-center justify-between gap-1.5">
                  <div
                    role="group"
                    aria-label="Chế độ biến đổi"
                    className="inline-flex items-center rounded-lg bg-[#0d0f0b] p-0.5 border border-[#e7dcc7]/12"
                  >
                    {(
                      [
                        ['translate', Move, 'Di chuyển'],
                        ['rotate', RotateCw, 'Xoay (R)'],
                        ['scale', Scaling, 'Tỉ lệ'],
                      ] as const
                    ).map(([mode, Icon, label]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onChangeTransformMode(mode)}
                        aria-pressed={transformMode === mode}
                        title={label}
                        aria-label={label}
                        className={`p-1.5 rounded-md transition-colors ${
                          transformMode === mode
                            ? 'bg-[#d4b475] text-[#161813]'
                            : 'text-[#cfc6b4] hover:text-[#faf6ed]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    aria-pressed={Boolean(selectedObject.locked)}
                    onClick={() =>
                      onUpdateSelected({ locked: !selectedObject.locked }, true)
                    }
                    className={`inline-flex items-center gap-1 rounded-md border px-2 py-1.5 text-[11px] font-medium transition-colors ${
                      selectedObject.locked
                        ? 'border-[#d4b475]/55 bg-[#362f1f] text-[#f5e7c2]'
                        : 'border-[#e7dcc7]/15 bg-[#1d2119] text-[#cfc6b4] hover:text-[#faf6ed]'
                    }`}
                  >
                    {selectedObject.locked ? (
                      <Lock className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Unlock className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>{selectedObject.locked ? 'Đã khóa' : 'Khóa'}</span>
                  </button>
                </div>

                {/* Snap Toggles */}
                <div className="flex items-center gap-2 text-[11px]">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#cfc6b4]">
                    <input
                      type="checkbox"
                      checked={snap.gridSnap}
                      onChange={(e) =>
                        onChangeSnap({ ...snap, gridSnap: e.target.checked })
                      }
                      className="accent-[#d4b475]"
                    />
                    <span>Lưới 0.1 m</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-[#cfc6b4]">
                    <input
                      type="checkbox"
                      checked={snap.angleSnap}
                      onChange={(e) =>
                        onChangeSnap({ ...snap, angleSnap: e.target.checked })
                      }
                      className="accent-[#d4b475]"
                    />
                    <span>Góc 15°</span>
                  </label>
                </div>

                {/* Position X / Y / Z */}
                <div className="space-y-1">
                  <span className="text-[11px] text-[#bfb6a4]">Vị trí (m)</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(['X', 'Y', 'Z'] as const).map((axis, idx) => (
                      <label key={axis} className="flex flex-col gap-0.5 text-[10px] text-[#9e9685]">
                        <span>{axis}</span>
                        <input
                          type="number"
                          step={0.05}
                          disabled={Boolean(selectedObject.locked)}
                          value={Number(selectedObject.pos[idx].toFixed(2))}
                          onChange={(e) => {
                            const nextPos = [...selectedObject.pos] as [number, number, number];
                            nextPos[idx] = parseFloat(e.target.value) || 0;
                            onUpdateSelected({ pos: nextPos }, true);
                          }}
                          className="w-full rounded border border-[#e7dcc7]/15 bg-[#0e100c] px-1.5 py-1 text-[11px] tabular-nums text-[#f3efe6] disabled:opacity-45"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Rotation Y */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                    <label htmlFor="insp-rot-y">Xoay góc Y</label>
                    <span className="tabular-nums">{rotDeg}°</span>
                  </div>
                  <input
                    id="insp-rot-y"
                    type="range"
                    min={0}
                    max={360}
                    step={snap.angleSnap ? snap.angleStepDeg : 1}
                    disabled={Boolean(selectedObject.locked)}
                    value={rotDeg}
                    onChange={(e) =>
                      onUpdateSelected(
                        { rotY: (parseFloat(e.target.value) * Math.PI) / 180 },
                        false,
                      )
                    }
                    onPointerUp={() => onUpdateSelected({}, true)}
                    className="zen-slider w-full h-4 disabled:opacity-45"
                  />
                </div>

                {/* Adjustable segment length for modular fences / earthen walls */}
                {selectedEntry.adjustableLength && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                      <label htmlFor="insp-length-m">Chiều dài đoạn</label>
                      <span className="tabular-nums">
                        {(typeof selectedObject.params?.lengthM === 'number'
                          ? selectedObject.params.lengthM
                          : selectedEntry.realSize.w
                        ).toFixed(2)}{' '}
                        m
                      </span>
                    </div>
                    <input
                      id="insp-length-m"
                      type="range"
                      min={selectedEntry.adjustableLength[0]}
                      max={selectedEntry.adjustableLength[1]}
                      step={0.1}
                      disabled={Boolean(selectedObject.locked)}
                      value={
                        typeof selectedObject.params?.lengthM === 'number'
                          ? selectedObject.params.lengthM
                          : selectedEntry.realSize.w
                      }
                      onChange={(e) =>
                        onUpdateSelected(
                          {
                            params: {
                              ...(selectedObject.params || {}),
                              lengthM: parseFloat(e.target.value),
                            },
                          },
                          false,
                        )
                      }
                      onPointerUp={() => onUpdateSelected({}, true)}
                      className="zen-slider w-full h-4 disabled:opacity-45"
                    />
                  </div>
                )}

                {/* Scale clamped to scaleRange */}
                <div className="space-y-1">
                  <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                    <label htmlFor="insp-scale">Tỉ lệ</label>
                    <span className="tabular-nums">{selectedObject.scale.toFixed(2)}×</span>
                  </div>
                  <input
                    id="insp-scale"
                    type="range"
                    min={selectedEntry.scaleRange[0]}
                    max={selectedEntry.scaleRange[1]}
                    step={0.02}
                    disabled={Boolean(selectedObject.locked)}
                    value={selectedObject.scale}
                    onChange={(e) =>
                      onUpdateSelected({ scale: parseFloat(e.target.value) }, false)
                    }
                    onPointerUp={() => onUpdateSelected({}, true)}
                    className="zen-slider w-full h-4 disabled:opacity-45"
                  />
                </div>

                {/* Aging ("Rêu phong") slider */}
                {selectedEntry.aging && (
                  <div className="space-y-1">
                    <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                      <label htmlFor="insp-aging">Rêu phong</label>
                      <span className="tabular-nums">
                        {Math.round(selectedObject.aging * 100)}%
                      </span>
                    </div>
                    <input
                      id="insp-aging"
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={selectedObject.aging}
                      onChange={(e) =>
                        onUpdateSelected({ aging: parseFloat(e.target.value) }, false)
                      }
                      onPointerUp={() => onUpdateSelected({}, true)}
                      className="zen-slider w-full h-4"
                    />
                  </div>
                )}

                {/* Variant Selector */}
                {selectedEntry.variants > 1 && (
                  <div className="space-y-1">
                    <span className="text-[11px] text-[#bfb6a4]">Mẫu biến thể</span>
                    <div className="flex items-center gap-1">
                      {Array.from({ length: selectedEntry.variants }, (_, vIdx) => (
                        <button
                          key={vIdx}
                          type="button"
                          onClick={() => onUpdateSelected({ variant: vIdx }, true)}
                          className={`flex-1 py-1 rounded text-[11px] font-medium border transition-colors ${
                            selectedObject.variant === vIdx
                              ? 'border-[#d4b475] bg-[#d4b475] text-[#161813]'
                              : 'border-[#e7dcc7]/15 bg-[#1b1f18] text-[#cfc6b4] hover:text-[#faf6ed]'
                          }`}
                        >
                          #{vIdx + 1}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Duplicate + Delete */}
                <div className="flex items-center gap-2 pt-2 border-t border-[#e7dcc7]/12">
                  <button
                    type="button"
                    onClick={onDuplicateSelected}
                    title="Nhân bản (Ctrl+D)"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#e7dcc7]/18 bg-[#1f241c] px-2.5 py-1.5 text-xs font-medium text-[#eee6d6] hover:bg-[#2a3026] transition-colors"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nhân bản</span>
                  </button>
                  <button
                    type="button"
                    onClick={onDeleteSelected}
                    title="Xóa đối tượng (Del)"
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#eb6459]/35 bg-[#331e1c] px-2.5 py-1.5 text-xs font-medium text-[#f9c6c1] hover:bg-[#462624] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Xóa</span>
                  </button>
                </div>
              </>
            ) : (
              /* Scene Outliner Tab */
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-[11px] text-[#cfc6b4]">
                  <span>
                    {budget.objectCount} vật thể · {budget.scatterCount} bụi rải
                  </span>
                  <span className="tabular-nums text-[#a8a090]">
                    ~{budget.estimatedTris.toLocaleString('vi-VN')} tris
                  </span>
                </div>

                {budget.overBudget && (
                  <div
                    role="status"
                    className="flex items-start gap-2 rounded-lg border border-[#e0a24b]/40 bg-[#352815]/90 p-2 text-[11px] text-[#f7dbb0]"
                  >
                    <AlertTriangle className="w-4 h-4 text-[#e0a24b] shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Vượt ngưỡng tam giác khuyến nghị ({budget.budgetTris.toLocaleString('vi-VN')}). Cân nhắc giảm số lượng hoặc tăng mức chất lượng.
                    </span>
                  </div>
                )}

                {objects.length === 0 && budget.scatterCount === 0 ? (
                  <p className="py-5 text-center text-xs text-[#aba292]/80">
                    Chưa có đồ vật nào được đặt thêm. Chọn một mẫu ở Thư viện bên trái để đặt vào vườn.
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {objects.map((obj, idx) => {
                      const entry = catalogMap.get(obj.id);
                      const label = entry?.name.vi ?? obj.id;
                      const isSel = selectedObject?.uid === obj.uid;
                      return (
                        <li
                          key={obj.uid}
                          className={`flex items-center gap-1 rounded-lg border px-2 py-1.5 transition-colors ${
                            isSel
                              ? 'border-[#d4b475]/55 bg-[#25241b]'
                              : 'border-[#e7dcc7]/10 bg-[#121410]/70 hover:bg-[#1a1d17]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => onSelectAndFocus(obj.uid)}
                            className="flex-1 text-left text-xs text-[#f2ede1] truncate py-0.5"
                          >
                            {idx + 1}. {label}
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleHideUid(obj.uid)}
                            aria-label={obj.hidden ? `Hiện ${label}` : `Ẩn ${label}`}
                            className="p-1 rounded text-[#bfb6a4] hover:text-[#faf6ed]"
                          >
                            {obj.hidden ? (
                              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteUid(obj.uid)}
                            aria-label={`Xóa ${label}`}
                            className="p-1 rounded text-[#d99b95] hover:text-[#ffd6d2]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}

                    {Object.entries(scatterById).map(([id, pts]) => {
                      if (pts.length === 0) return null;
                      const entry = catalogMap.get(id);
                      const label = entry?.name.vi ?? id;
                      return (
                        <li
                          key={`scatter-${id}`}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#e7dcc7]/10 bg-[#121410]/70 px-2 py-1.5 text-xs text-[#cde3cf]"
                        >
                          <span className="truncate">
                            Cọ rải: {label} ({pts.length})
                          </span>
                          <button
                            type="button"
                            onClick={() => onClearScatterId(id)}
                            aria-label={`Xóa tất cả ${label}`}
                            className="p-1 rounded text-[#d99b95] hover:text-[#ffd6d2]"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
