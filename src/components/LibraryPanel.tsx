import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eraser,
  FolderPlus,
  Layers,
  Paintbrush,
  Search,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATALOG_CATEGORIES } from '../garden/library/catalog';
import type {
  CatalogCategory,
  CatalogEntry,
  ScatterBrushSettings,
} from '../garden/library/catalogTypes';
import { filterCatalogEntries } from '../garden/library/placementMath';

interface LibraryPanelProps {
  catalog: readonly CatalogEntry[];
  activePlaceItemId: string | null;
  brushSettings: ScatterBrushSettings;
  thumbnails: Record<string, string>;
  onRequestThumbnail: (entry: CatalogEntry) => void;
  onSelectPlaceItem: (entry: CatalogEntry | null) => void;
  onBrushChange: (next: ScatterBrushSettings) => void;
  onClearScatterForItem: (itemId: string) => void;
  onExportJson: () => void;
  onImportJsonFile: (file: File) => void;
  onImportGltfFile: (file: File) => void;
  importFeedback: string | null;
  forceCollapseSignal?: number;
  onOpenMobile?: () => void;
}

const PLACEMENT_LABEL_VI: Record<CatalogEntry['placement'], string> = {
  ground: 'Mặt đất / thảm rêu',
  groundOrWater: 'Đất hoặc mặt hồ nông',
  water: 'Mặt nước hồ',
  waterEdge: 'Mép bờ nước',
  floor: 'Sàn gỗ / hiên',
  tatami: 'Chiếu tatami',
  wall: 'Tường nhà',
  surface: 'Bề mặt đá / bậc thềm',
  scatter: 'Cọ rải bụi tự nhiên',
};

export function LibraryPanel({
  catalog,
  activePlaceItemId,
  brushSettings,
  thumbnails,
  onRequestThumbnail,
  onSelectPlaceItem,
  onBrushChange,
  onClearScatterForItem,
  onExportJson,
  onImportJsonFile,
  onImportGltfFile,
  importFeedback,
  forceCollapseSignal,
  onOpenMobile,
}: LibraryPanelProps) {
  const [open, setOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  );
  const [category, setCategory] = useState<CatalogCategory>('all');
  const [query, setQuery] = useState('');
  const [inspectedId, setInspectedId] = useState<string>(catalog[0]?.id ?? '');

  useEffect(() => {
    if (forceCollapseSignal && window.innerWidth < 768) {
      setOpen(false);
    }
  }, [forceCollapseSignal]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 900) {
        setOpen(false);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const jsonInputRef = useRef<HTMLInputElement>(null);
  const gltfInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(
    () => filterCatalogEntries(catalog, category, query),
    [catalog, category, query],
  );

  // Lazy-render thumbnails only when the panel is open and an entry is visible in filtered list
  useEffect(() => {
    if (!open) return;
    for (const entry of filtered) {
      if (!thumbnails[entry.id]) {
        onRequestThumbnail(entry);
      }
    }
  }, [open, filtered, thumbnails, onRequestThumbnail]);

  const detailEntry = useMemo(() => {
    const active = activePlaceItemId
      ? catalog.find((c) => c.id === activePlaceItemId)
      : undefined;
    if (active) return active;
    return (
      catalog.find((c) => c.id === inspectedId) ??
      filtered[0] ??
      catalog[0] ??
      null
    );
  }, [activePlaceItemId, catalog, filtered, inspectedId]);

  const activeEntry = activePlaceItemId
    ? catalog.find((c) => c.id === activePlaceItemId) ?? null
    : null;

  if (!open) {
    return (
      <div className="fixed top-[68px] sm:top-20 left-3 sm:left-4 z-20">
        <button
          type="button"
          onClick={() => {
            setOpen(true);
            if (window.innerWidth < 768) onOpenMobile?.();
          }}
          aria-expanded="false"
          aria-label="Mở thư viện đồ vật"
          className="inline-flex items-center gap-2 rounded-xl border border-[#e7dcc7]/22 bg-[#161813]/92 px-3.5 py-2 text-xs font-medium text-[#f3efe6] shadow-[0_10px_28px_rgba(0,0,0,0.45)] hover:bg-[#1f231b] transition-colors focus-visible:outline-2 focus-visible:outline-[#d4b475]"
        >
          <Layers className="w-4 h-4 text-[#d4b475]" aria-hidden="true" />
          <span>Thư viện ({catalog.length})</span>
          <ChevronRight className="w-3.5 h-3.5 text-[#cfc6b4]" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <aside
      aria-label="Thư viện đồ vật sân vườn"
      className="fixed top-[68px] sm:top-20 left-3 sm:left-4 z-20 w-[min(328px,calc(100vw-24px))] max-h-[calc(100vh-132px)] sm:max-h-[calc(100vh-195px)] flex flex-col rounded-xl border border-[#e7dcc7]/20 bg-[#161813]/94 text-[#f3efe6] shadow-[0_14px_40px_rgba(0,0,0,0.52)] overflow-hidden"
    >
      {/* Header */}
      <div className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[#e7dcc7]/12">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="w-4 h-4 text-[#d4b475] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-medium tracking-tight truncate">
            Thư viện đồ vật
          </h2>
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-expanded="true"
          aria-label="Thu gọn thư viện đồ vật"
          className="p-1.5 rounded-lg text-[#cfc6b4] hover:text-[#faf6ed] hover:bg-[#23271e] transition-colors focus-visible:outline-2 focus-visible:outline-[#d4b475]"
        >
          <ChevronLeft className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Search */}
      <div className="shrink-0 px-3.5 pt-3 pb-2">
        <div className="relative">
          <Search
            className="w-3.5 h-3.5 text-[#bfb6a4]/70 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm Việt, Nhật, romaji, thẻ..."
            aria-label="Tìm kiếm đồ vật trong thư viện"
            className="w-full rounded-lg border border-[#e7dcc7]/16 bg-[#0e100c]/85 pl-8 pr-8 py-2 text-xs text-[#f5f0e4] placeholder:text-[#aba292]/65 focus:outline-none focus:border-[#d4b475]/65"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#cfc6b4] hover:text-[#faf6ed]"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Category Tabs */}
      <div
        role="tablist"
        aria-label="Danh mục thư viện"
        className="shrink-0 flex items-center gap-1 px-3 pb-2.5 overflow-x-auto no-scrollbar"
      >
        {CATALOG_CATEGORIES.map((cat) => {
          const active = category === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCategory(cat.id)}
              className={`px-2 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                active
                  ? 'bg-[#d4b475] text-[#161813]'
                  : 'text-[#d2c8b6]/80 hover:text-[#f8f4ea] hover:bg-[#22261d]'
              }`}
            >
              {cat.labelVi}
            </button>
          );
        })}
      </div>

      {/* Scrollable Catalog Grid + Detail */}
      <div className="flex-1 overflow-y-auto px-3.5 pb-3 space-y-3">
        {filtered.length === 0 ? (
          <div className="py-6 text-center text-xs text-[#bdb4a2]/75">
            Không có vật thể phù hợp.
            {category === 'custom' && (
              <p className="mt-1.5 text-[11px] text-[#9e9685]">
                Kéo thả tệp .glb hoặc .gltf vào trang để thêm mô hình riêng.
              </p>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            {filtered.map((entry) => {
              const isPlacing = activePlaceItemId === entry.id;
              const isInspected = detailEntry?.id === entry.id;
              const thumb = thumbnails[entry.id];
              return (
                <button
                  key={entry.id}
                  type="button"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-garden-item', entry.id);
                    e.dataTransfer.effectAllowed = 'copy';
                    setInspectedId(entry.id);
                    onSelectPlaceItem(entry);
                  }}
                  onMouseEnter={() => setInspectedId(entry.id)}
                  onClick={() => {
                    setInspectedId(entry.id);
                    onSelectPlaceItem(isPlacing ? null : entry);
                  }}
                  aria-pressed={isPlacing}
                  aria-label={`${entry.name.vi} (${entry.name.romaji})`}
                  className={`group flex flex-col items-start text-left rounded-lg border p-2 transition-colors focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                    isPlacing
                      ? 'border-[#7ec88b]/75 bg-[#243223]/90'
                      : isInspected
                        ? 'border-[#d4b475]/45 bg-[#20241c]/90'
                        : 'border-[#e7dcc7]/12 bg-[#121410]/75 hover:border-[#e7dcc7]/30 hover:bg-[#1a1d17]'
                  }`}
                >
                  <div className="w-full aspect-square rounded-md bg-[#161a14] mb-1.5 overflow-hidden flex items-center justify-center">
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={entry.name.vi}
                        className="w-full h-full object-contain transition-transform group-hover:scale-105"
                      />
                    ) : (
                      <Sparkles className="w-5 h-5 text-[#9c9484]/60" aria-hidden="true" />
                    )}
                  </div>
                  <span className="text-xs font-medium text-[#f4efe3] line-clamp-1 w-full">
                    {entry.name.vi}
                  </span>
                  <span className="text-[10px] text-[#bdb3a1]/80 line-clamp-1 w-full">
                    {entry.name.ja} · {entry.name.romaji}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Detail Card (no nested card borders — clean hairline divider) */}
        {detailEntry && (
          <div className="pt-2.5 border-t border-[#e7dcc7]/12 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-[#faf6ed] truncate">
                  {detailEntry.name.vi}
                </h3>
                <p className="text-[11px] text-[#d4b475]/90">
                  {detailEntry.name.ja} · {detailEntry.name.romaji}
                </p>
              </div>
              <span className="text-[10px] tabular-nums text-[#bdb3a1] whitespace-nowrap shrink-0">
                {detailEntry.realSize.w.toFixed(2)}×{detailEntry.realSize.d.toFixed(2)}×
                {detailEntry.realSize.h.toFixed(2)} m
              </span>
            </div>

            <p className="text-[11px] leading-relaxed text-[#cfc6b4]/90">
              {detailEntry.desc_vi}
            </p>

            <div className="text-[10px] text-[#a9a08f] flex items-center justify-between gap-2">
              <span>{PLACEMENT_LABEL_VI[detailEntry.placement]}</span>
              <span className="tabular-nums">{detailEntry.variants} biến thể</span>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  onSelectPlaceItem(
                    activePlaceItemId === detailEntry.id ? null : detailEntry,
                  )
                }
                className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                  activePlaceItemId === detailEntry.id
                    ? 'bg-[#7ec88b] text-[#111912]'
                    : 'bg-[#d4b475] text-[#161813] hover:bg-[#e1c389]'
                }`}
              >
                {detailEntry.placement === 'scatter' ? (
                  <Paintbrush className="w-3.5 h-3.5" aria-hidden="true" />
                ) : null}
                <span>
                  {activePlaceItemId === detailEntry.id
                    ? detailEntry.placement === 'scatter'
                      ? 'Đang bật cọ rải (Esc để thoát)'
                      : 'Nhấn vào vườn để đặt (Esc)'
                    : detailEntry.placement === 'scatter'
                      ? 'Dùng cọ rải bụi'
                      : 'Đặt vào vườn'}
                </span>
              </button>
            </div>
          </div>
        )}

        {/* Scatter Brush Controls when a scatter item is active */}
        {activeEntry?.placement === 'scatter' && (
          <div className="pt-2.5 border-t border-[#e7dcc7]/12 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#98d49c]">
                Cọ rải: {activeEntry.name.vi}
              </span>
              <button
                type="button"
                aria-pressed={brushSettings.eraser}
                onClick={() =>
                  onBrushChange({ ...brushSettings, eraser: !brushSettings.eraser })
                }
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium border transition-colors ${
                  brushSettings.eraser
                    ? 'border-[#eb6459]/60 bg-[#4c221f] text-[#ffd8d4]'
                    : 'border-[#e7dcc7]/16 bg-[#20241c] text-[#dcd3c2]'
                }`}
              >
                <Eraser className="w-3 h-3" aria-hidden="true" />
                <span>{brushSettings.eraser ? 'Đang tẩy' : 'Chế độ tẩy'}</span>
              </button>
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                <label htmlFor="scatter-radius">Bán kính cọ</label>
                <span className="tabular-nums">{brushSettings.radius.toFixed(1)} m</span>
              </div>
              <input
                id="scatter-radius"
                type="range"
                min={0.5}
                max={3.5}
                step={0.1}
                value={brushSettings.radius}
                onChange={(e) =>
                  onBrushChange({
                    ...brushSettings,
                    radius: parseFloat(e.target.value),
                  })
                }
                className="zen-slider w-full h-4"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-[11px] text-[#cfc6b4]">
                <label htmlFor="scatter-density">Mật độ rải</label>
                <span className="tabular-nums">{brushSettings.density}</span>
              </div>
              <input
                id="scatter-density"
                type="range"
                min={1}
                max={5}
                step={1}
                value={brushSettings.density}
                onChange={(e) =>
                  onBrushChange({
                    ...brushSettings,
                    density: parseInt(e.target.value, 10),
                  })
                }
                className="zen-slider w-full h-4"
              />
            </div>

            <button
              type="button"
              onClick={() => onClearScatterForItem(activeEntry.id)}
              className="w-full rounded-lg border border-[#eb6459]/30 bg-[#2d1c1b]/80 px-2.5 py-1.5 text-[11px] text-[#f2bdb8] hover:bg-[#3d2321] transition-colors"
            >
              Xóa toàn bộ bụi đã rải
            </button>
          </div>
        )}
      </div>

      {/* Footer Actions: Export / Import JSON + Import GLB/GLTF */}
      <div className="px-3.5 py-2.5 border-t border-[#e7dcc7]/12 bg-[#11130f]/80 space-y-1.5">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={onExportJson}
            title="Xuất bố cục đồ vật ra JSON"
            className="inline-flex items-center justify-center gap-1 rounded-md border border-[#e7dcc7]/16 bg-[#1d2119] px-2 py-1.5 text-[11px] text-[#e7dfd0] hover:bg-[#272c22] transition-colors"
          >
            <Download className="w-3 h-3" aria-hidden="true" />
            <span>Xuất</span>
          </button>

          <button
            type="button"
            onClick={() => jsonInputRef.current?.click()}
            title="Nhập bố cục đồ vật từ JSON"
            className="inline-flex items-center justify-center gap-1 rounded-md border border-[#e7dcc7]/16 bg-[#1d2119] px-2 py-1.5 text-[11px] text-[#e7dfd0] hover:bg-[#272c22] transition-colors"
          >
            <Upload className="w-3 h-3" aria-hidden="true" />
            <span>Nhập</span>
          </button>

          <button
            type="button"
            onClick={() => gltfInputRef.current?.click()}
            title="Thêm mô hình .glb / .gltf"
            className="inline-flex items-center justify-center gap-1 rounded-md border border-[#e7dcc7]/16 bg-[#1d2119] px-2 py-1.5 text-[11px] text-[#e7dfd0] hover:bg-[#272c22] transition-colors"
          >
            <FolderPlus className="w-3 h-3" aria-hidden="true" />
            <span>GLB</span>
          </button>
        </div>

        <input
          ref={jsonInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportJsonFile(f);
            e.target.value = '';
          }}
        />
        <input
          ref={gltfInputRef}
          type="file"
          accept=".glb,.gltf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onImportGltfFile(f);
            e.target.value = '';
          }}
        />

        <p className="text-[10px] text-[#9b9383] truncate">
          {importFeedback ?? 'Kéo thả .glb/.gltf vào vườn để thêm vào Của tôi'}
        </p>
      </div>
    </aside>
  );
}
