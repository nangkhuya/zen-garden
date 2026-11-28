import { Aperture, ChevronDown, ChevronUp, Flame, Flower2, RotateCcw, Sun, Wind } from 'lucide-react';
import { useEffect, useState } from 'react';
import { computeLightingForTime, getLanternModeLabelVi } from '../garden/lightingMath';
import { GARDEN_SEASON_ORDER, SEASON_LABELS_VI } from '../garden/seasonMath';
import {
  QUALITY_CONFIGS,
  type GardenSettings,
  type LanternLightMode,
  type QualityPreset,
} from '../garden/types';

interface GardenControlsProps {
  settings: GardenSettings;
  onChange: (next: GardenSettings) => void;
  onResetCamera: () => void;
  forceCollapseSignal?: number;
  onExpandMobile?: () => void;
}

const QUALITY_ORDER: QualityPreset[] = ['low', 'medium', 'high'];

function getWindLabelVi(wind: number): string {
  if (wind < 0.2) return 'Êm ả';
  if (wind < 0.65) return 'Gió nhẹ';
  if (wind < 1.1) return 'Gió vừa';
  return 'Gió mạnh';
}

export function GardenControls({
  settings,
  onChange,
  onResetCamera,
  forceCollapseSignal,
  onExpandMobile,
}: GardenControlsProps) {
  const [collapsed, setCollapsed] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );

  const lighting = computeLightingForTime(settings.timeOfDay);
  const windPercent = Math.round((settings.windStrength / 1.5) * 100);
  const windLabel = getWindLabelVi(settings.windStrength);

  useEffect(() => {
    if (forceCollapseSignal && window.innerWidth < 768) {
      setCollapsed(true);
    }
  }, [forceCollapseSignal]);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 768) {
        setCollapsed(true);
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.toLowerCase() === 'h' &&
        !(e.target instanceof HTMLInputElement) &&
        !(e.target instanceof HTMLTextAreaElement)
      ) {
        setCollapsed((c) => !c);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      {/* Quiet top-left Vietnamese title — unboxed typography with seamless radial shadow */}
      <header className="pointer-events-none fixed top-0 left-0 z-10 select-none px-3.5 pt-3 pb-8 pr-6 sm:px-7 sm:pt-5 sm:pb-16 sm:pr-24 bg-[radial-gradient(closest-side_at_30%_30%,rgba(14,16,13,0.52)_0%,rgba(14,16,13,0.18)_55%,transparent_100%)]">
        <h1 className="font-display text-xl sm:text-3xl font-medium tracking-tight text-[#faf6ed] drop-shadow-[0_2px_12px_rgba(0,0,0,0.85)]">
          Tĩnh Viên
        </h1>
        <p className="text-[11px] sm:text-xs text-[#efe7d8]/92 tracking-wide drop-shadow-[0_1px_8px_rgba(0,0,0,0.85)]">
          Vườn Nhật Bản · Mùa {SEASON_LABELS_VI[settings.season]} · {lighting.clockLabel} · {lighting.phaseLabelVi}
        </p>
      </header>

      {/* Collapsible bottom-center Zen control dock (no backdrop-blur over WebGL) */}
      <aside
        aria-label="Bảng điều khiển khu vườn"
        className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 w-[min(1260px,96vw)] flex flex-col items-center pointer-events-none"
      >
        <button
          type="button"
          onClick={() => {
            setCollapsed((c) => {
              const next = !c;
              if (!next && window.innerWidth < 768) {
                onExpandMobile?.();
              }
              return next;
            });
          }}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Mở bảng điều khiển' : 'Thu gọn bảng điều khiển'}
          className="pointer-events-auto mb-1.5 inline-flex items-center gap-1.5 rounded-t-lg border border-b-0 border-[#e7dcc7]/20 bg-[#171914]/88 px-3.5 py-1.5 text-xs font-medium text-[#e9e1d2] hover:text-[#f8f4ea] hover:bg-[#1f221b]/95 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475]"
        >
          {collapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{collapsed ? 'Điều khiển' : 'Thu gọn'}</span>
        </button>

        {!collapsed && (
          <div className="pointer-events-auto w-full rounded-xl border border-[#e7dcc7]/18 bg-[#171914]/90 px-4 py-3.5 sm:px-5 sm:py-4 shadow-[0_12px_36px_rgba(0,0,0,0.45)]">
            <div className="grid grid-cols-1 lg:grid-cols-[auto_auto_minmax(150px,1fr)_minmax(150px,1fr)_auto] items-center gap-3.5 lg:gap-5">
              {/* Season Selector */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#d8cfc0]/80">Mùa</span>
                <div
                  role="group"
                  aria-label="Chọn mùa"
                  className="inline-flex items-center rounded-lg bg-[#0f110d]/80 p-1 border border-[#e7dcc7]/10"
                >
                  {GARDEN_SEASON_ORDER.map((s) => {
                    const active = settings.season === s;
                    return (
                      <button
                        key={s}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ ...settings, season: s })}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                          active
                            ? 'bg-[#d4b475] text-[#171914]'
                            : 'text-[#ddd4c3]/80 hover:text-[#f6f1e6]'
                        }`}
                      >
                        {SEASON_LABELS_VI[s]}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Quality Selector */}
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-medium text-[#d8cfc0]/80">Chất lượng</span>
                <div
                  role="group"
                  aria-label="Chất lượng đồ họa"
                  className="inline-flex items-center rounded-lg bg-[#0f110d]/80 p-1 border border-[#e7dcc7]/10"
                >
                  {QUALITY_ORDER.map((q) => {
                    const active = settings.quality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ ...settings, quality: q })}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                          active
                            ? 'bg-[#d4b475] text-[#171914]'
                            : 'text-[#ddd4c3]/80 hover:text-[#f6f1e6]'
                        }`}
                      >
                        {QUALITY_CONFIGS[q].labelVi}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Time of Day Slider */}
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label
                    htmlFor="time-of-day-slider"
                    className="inline-flex items-center gap-1.5 font-medium text-[#d8cfc0]/85 whitespace-nowrap"
                  >
                    <Sun className="w-3.5 h-3.5 text-[#d4b475]" aria-hidden="true" />
                    <span>Thời gian</span>
                  </label>
                  <span className="tabular-nums text-[#f3efe6]/90 whitespace-nowrap">
                    {lighting.clockLabel} · {lighting.phaseLabelVi}
                  </span>
                </div>
                <input
                  id="time-of-day-slider"
                  type="range"
                  min={5.75}
                  max={18.75}
                  step={0.05}
                  value={settings.timeOfDay}
                  onChange={(e) =>
                    onChange({ ...settings, timeOfDay: parseFloat(e.target.value) })
                  }
                  className="zen-slider w-full h-5"
                />
              </div>

              {/* Wind Strength Slider */}
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <label
                    htmlFor="wind-strength-slider"
                    className="inline-flex items-center gap-1.5 font-medium text-[#d8cfc0]/85 whitespace-nowrap"
                  >
                    <Wind className="w-3.5 h-3.5 text-[#9ebea6]" aria-hidden="true" />
                    <span>Sức gió</span>
                  </label>
                  <span className="tabular-nums text-[#f3efe6]/90 whitespace-nowrap">
                    {windPercent}% · {windLabel}
                  </span>
                </div>
                <input
                  id="wind-strength-slider"
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={settings.windStrength}
                  onChange={(e) =>
                    onChange({ ...settings, windStrength: parseFloat(e.target.value) })
                  }
                  className="zen-slider w-full h-5"
                />
              </div>

              {/* Lantern Mode + Petals Toggle + Optional DOF + Reset Camera */}
              <div className="flex flex-wrap items-center justify-end md:justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const order: LanternLightMode[] = ['auto', 'on', 'off'];
                    const next = order[(order.indexOf(settings.lanternMode) + 1) % order.length];
                    onChange({ ...settings, lanternMode: next });
                  }}
                  aria-label={`Chế độ đèn: ${getLanternModeLabelVi(settings.lanternMode)}`}
                  title="Chuyển chế độ đèn (Tự động lúc hoàng hôn / Luôn bật / Luôn tắt)"
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                    settings.lanternMode === 'on'
                      ? 'border-[#e8aa54]/55 bg-[#463319]/90 text-[#ffe8bd] hover:bg-[#573f1e]'
                      : settings.lanternMode === 'off'
                        ? 'border-[#e7dcc7]/15 bg-[#1b1d18]/80 text-[#9c9484] hover:bg-[#272b22] hover:text-[#f8f4ea]'
                        : 'border-[#d4b475]/40 bg-[#2e291c]/88 text-[#f3e5c3] hover:bg-[#3c3523]'
                  }`}
                >
                  <Flame className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Đèn: {getLanternModeLabelVi(settings.lanternMode)}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.showPetals}
                  aria-label="Bật tắt cánh hoa đào"
                  title="Bật hoặc tắt cánh hoa đào rơi"
                  onClick={() => onChange({ ...settings, showPetals: !settings.showPetals })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                    settings.showPetals
                      ? 'border-[#e8a8bc]/40 bg-[#4b2d37]/85 text-[#fce8ef] hover:bg-[#5c3643]'
                      : 'border-[#e7dcc7]/15 bg-[#22261e]/80 text-[#d4cbb9]/75 hover:bg-[#2c3127] hover:text-[#f8f4ea]'
                  }`}
                >
                  <Flower2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cánh hoa</span>
                </button>

                <button
                  type="button"
                  aria-pressed={settings.dofEnabled}
                  aria-label="Bật tắt xóa phông nhẹ"
                  title="Bật hoặc tắt độ sâu trường ảnh nhẹ"
                  onClick={() => onChange({ ...settings, dofEnabled: !settings.dofEnabled })}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475] ${
                    settings.dofEnabled
                      ? 'border-[#d4b475]/45 bg-[#3e3621]/90 text-[#f8efd9] hover:bg-[#4e4429]'
                      : 'border-[#e7dcc7]/15 bg-[#22261e]/80 text-[#d4cbb9]/75 hover:bg-[#2c3127] hover:text-[#f8f4ea]'
                  }`}
                >
                  <Aperture className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Xóa phông</span>
                </button>

                <button
                  type="button"
                  onClick={onResetCamera}
                  aria-label="Đặt lại góc nhìn"
                  title="Đặt lại góc nhìn ban đầu"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#e7dcc7]/15 bg-[#22261e]/80 px-3 py-2 text-xs font-medium text-[#e9e1d2] hover:bg-[#2c3127] hover:text-[#f8f4ea] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#d4b475]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Góc nhìn</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
