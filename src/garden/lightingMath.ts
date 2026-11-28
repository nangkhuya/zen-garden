import type { LanternLightMode } from './types';

export interface LightingState {
  /** Sun elevation in degrees above horizon */
  elevationDeg: number;
  /** Sun azimuth in degrees */
  azimuthDeg: number;
  /** Normalized direction vector FROM origin TOWARD the sun */
  sunDirection: { x: number; y: number; z: number };
  /** RGB sun color [0..1] */
  sunColor: [number, number, number];
  sunIntensity: number;
  /** Cool sky hemisphere top color [0..1] */
  hemiSkyColor: [number, number, number];
  /** Ground bounce hemisphere color [0..1] */
  hemiGroundColor: [number, number, number];
  hemiIntensity: number;
  /** Horizon fog color [0..1] */
  fogColor: [number, number, number];
  fogDensity: number;
  /** Three.js Sky shader parameters */
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
  exposure: number;
  /** God rays & mist visibility [0..1] */
  godRayStrength: number;
  /** Formatted clock string e.g. "17:20" */
  clockLabel: string;
  /** Vietnamese phase label e.g. "Giờ vàng" */
  phaseLabelVi: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
  t: number,
): [number, number, number] {
  return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
}

/**
 * Computes lantern light intensity factor [0..1.28] from time-of-day and manual toggle:
 * - 'off': 0 (extinguished)
 * - 'on': 1.15 (manually lit regardless of sun hour)
 * - 'auto': 0 during bright midday (7:00..16:00), smoothly kindles at dusk (16:00..18:15) & pre-dawn (<7:00)
 */
export function computeLanternLightFactor(
  timeOfDay: number,
  mode: LanternLightMode = 'auto',
): number {
  if (mode === 'off') return 0;
  if (mode === 'on') return 1.15;
  const duskRamp = smoothstep(16.0, 18.15, timeOfDay);
  const dawnRamp = 1.0 - smoothstep(5.9, 7.05, timeOfDay);
  const active = Math.max(duskRamp, dawnRamp);
  return active <= 0.005 ? 0 : active * 1.25;
}

export function getLanternModeLabelVi(mode: LanternLightMode): string {
  if (mode === 'on') return 'Bật';
  if (mode === 'off') return 'Tắt';
  return 'Tự động';
}

export function formatTimeClock(hour: number): string {
  const clamped = clamp(hour, 0, 23.99);
  const h = Math.floor(clamped);
  const m = Math.round((clamped - h) * 60);
  const adjH = m === 60 ? (h + 1) % 24 : h;
  const adjM = m === 60 ? 0 : m;
  return `${String(adjH).padStart(2, '0')}:${String(adjM).padStart(2, '0')}`;
}

export function getTimePhaseLabelVi(hour: number): string {
  if (hour < 7.2) return 'Bình minh';
  if (hour < 10.5) return 'Sáng sớm';
  if (hour < 15.3) return 'Ban trưa';
  if (hour < 16.6) return 'Chiều muộn';
  if (hour < 18.0) return 'Giờ vàng';
  return 'Hoàng hôn';
}

/**
 * Computes physically cohesive Sky, Sun, Hemisphere Fill, Fog, and God-ray parameters
 * from an hour in [5.75, 18.75].
 * Note: Three.js Sky outputs high HDR physical radiance, so renderer exposure stays in
 * [0.46, 0.58] while direct light intensities are balanced accordingly for rich contrast.
 */
export function computeLightingForTime(hourInput: number): LightingState {
  const hour = clamp(hourInput, 5.75, 18.75);
  const dayT = clamp((hour - 6.0) / 12.5, 0, 1);

  // Solar elevation: ~50° midday, ~9.5° at 17:20 golden hour, ~1.8° dusk
  const arc = Math.sin(dayT * Math.PI);
  const elevationDeg = 1.6 + Math.pow(Math.max(0, arc), 1.15) * 48.0;

  const azimuthDeg = lerp(74, 152, dayT);
  const phi = ((90 - elevationDeg) * Math.PI) / 180;
  // At 17:20 (dayT ~ 0.906), sun sits behind-right (+X, -Z quadrant) at ~24° right of -Z
  const behindRightAngle = lerp(-0.85, 0.54, dayT);

  const sinPhi = Math.sin(phi);
  const sunDirection = {
    x: sinPhi * Math.sin(behindRightAngle),
    y: Math.cos(phi),
    z: -sinPhi * Math.cos(behindRightAngle),
  };

  const lowSunFactor = clamp(1.0 - (elevationDeg - 3.5) / 25.0, 0, 1);
  const duskFactor = clamp(1.0 - (elevationDeg - 1.5) / 5.5, 0, 1);

  const noonSunColor: [number, number, number] = [1.0, 0.95, 0.87];
  const goldenSunColor: [number, number, number] = [1.0, 0.68, 0.32];
  const duskSunColor: [number, number, number] = [0.95, 0.42, 0.2];

  let sunColor = lerpRgb(noonSunColor, goldenSunColor, lowSunFactor);
  sunColor = lerpRgb(sunColor, duskSunColor, duskFactor * 0.65);

  const sunIntensity = lerp(3.1, 2.75, lowSunFactor) * (1 - duskFactor * 0.45);

  // Cool sky fill contrasting with warm golden sun
  const noonHemiSky: [number, number, number] = [0.55, 0.72, 0.95];
  const goldenHemiSky: [number, number, number] = [0.38, 0.51, 0.74];
  const duskHemiSky: [number, number, number] = [0.22, 0.28, 0.46];

  let hemiSkyColor = lerpRgb(noonHemiSky, goldenHemiSky, lowSunFactor);
  hemiSkyColor = lerpRgb(hemiSkyColor, duskHemiSky, duskFactor * 0.68);

  const noonGround: [number, number, number] = [0.16, 0.2, 0.13];
  const goldenGround: [number, number, number] = [0.18, 0.15, 0.09];
  const hemiGroundColor = lerpRgb(noonGround, goldenGround, lowSunFactor);
  const hemiIntensity = lerp(0.75, 0.68, lowSunFactor) * (1 - duskFactor * 0.3);

  // Warm atmospheric horizon fog matched to Sky scattering
  const noonFog: [number, number, number] = [0.68, 0.76, 0.82];
  const goldenFog: [number, number, number] = [0.76, 0.56, 0.36];
  const duskFog: [number, number, number] = [0.36, 0.26, 0.28];

  let fogColor = lerpRgb(noonFog, goldenFog, lowSunFactor);
  fogColor = lerpRgb(fogColor, duskFog, duskFactor * 0.72);

  const fogDensity = lerp(0.012, 0.021, lowSunFactor);

  // Calibrated Three.js Sky parameters so sky displays rich warm amber horizon + blue zenith
  const turbidity = lerp(2.8, 6.4, lowSunFactor);
  const rayleigh = lerp(1.1, 2.55, lowSunFactor);
  const mieCoefficient = lerp(0.0025, 0.0065, lowSunFactor);
  const mieDirectionalG = lerp(0.78, 0.86, lowSunFactor);

  // Calibrated ACESFilmic exposure for Three.js Sky
  const exposure = lerp(0.52, 0.56, lowSunFactor) * (1 - duskFactor * 0.1);
  const godRayStrength = clamp(lowSunFactor * 1.15 - duskFactor * 0.4, 0.12, 1.0);

  return {
    elevationDeg,
    azimuthDeg,
    sunDirection,
    sunColor,
    sunIntensity,
    hemiSkyColor,
    hemiGroundColor,
    hemiIntensity,
    fogColor,
    fogDensity,
    turbidity,
    rayleigh,
    mieCoefficient,
    mieDirectionalG,
    exposure,
    godRayStrength,
    clockLabel: formatTimeClock(hour),
    phaseLabelVi: getTimePhaseLabelVi(hour),
  };
}
