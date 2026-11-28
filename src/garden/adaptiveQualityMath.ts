export type AdaptiveLevel = 0 | 1 | 2;

export interface AdaptiveQualityState {
  level: AdaptiveLevel;
  windowFrames: number;
  windowTimeSec: number;
  cooldownSec: number;
  lastFps: number;
}

export interface AdaptiveStepResult {
  changed: boolean;
  level: AdaptiveLevel;
  fps: number;
}

export function createAdaptiveQualityState(): AdaptiveQualityState {
  return {
    level: 0,
    windowFrames: 0,
    windowTimeSec: 0,
    cooldownSec: 2.5, // Initial shader-compile warmup grace period
    lastFps: 60,
  };
}

/**
 * Monitors rolling frame rate and automatically lowers rendering effects
 * (adaptiveLevel 0 -> 1 -> 2) if sustained FPS drops below 40.
 */
export function stepAdaptiveQuality(
  state: AdaptiveQualityState,
  dtSec: number,
  isSoftwareRenderer = false,
): AdaptiveStepResult {
  if (isSoftwareRenderer || dtSec <= 0 || dtSec > 0.25) {
    return { changed: false, level: state.level, fps: state.lastFps };
  }

  if (state.cooldownSec > 0) {
    state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);
    return { changed: false, level: state.level, fps: state.lastFps };
  }

  state.windowFrames += 1;
  state.windowTimeSec += dtSec;

  if (state.windowTimeSec < 1.8) {
    return { changed: false, level: state.level, fps: state.lastFps };
  }

  const fps = state.windowFrames / state.windowTimeSec;
  state.lastFps = fps;
  state.windowFrames = 0;
  state.windowTimeSec = 0;

  if (fps < 40 && state.level < 2) {
    state.level = (state.level + 1) as AdaptiveLevel;
    state.cooldownSec = 4.0;
    return { changed: true, level: state.level, fps };
  }

  if (fps > 55 && state.level > 0) {
    state.level = (state.level - 1) as AdaptiveLevel;
    state.cooldownSec = 6.0;
    return { changed: true, level: state.level, fps };
  }

  return { changed: false, level: state.level, fps };
}
