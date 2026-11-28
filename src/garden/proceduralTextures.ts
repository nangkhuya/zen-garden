import * as THREE from 'three';
import { mulberry32 } from './noise';

export interface ProceduralTexturePack {
  mossAlbedo: THREE.CanvasTexture;
  mossBump: THREE.CanvasTexture;
  earthAlbedo: THREE.CanvasTexture;
  earthBump: THREE.CanvasTexture;
  gravelAlbedo: THREE.CanvasTexture;
  gravelBump: THREE.CanvasTexture;
  karesansuiNormal: THREE.DataTexture;
  pondBedAlbedo: THREE.CanvasTexture;
  stoneAlbedo: THREE.CanvasTexture;
  stoneBump: THREE.CanvasTexture;
  barkAlbedo: THREE.CanvasTexture;
  barkBump: THREE.CanvasTexture;
  sakuraBlossomMap: THREE.CanvasTexture;
  fernFrondMap: THREE.CanvasTexture;
  foliageClusterMap: THREE.CanvasTexture;
  azaleaFlowerMap: THREE.CanvasTexture;
  waterNormal: THREE.DataTexture;
  woodAlbedo: THREE.CanvasTexture;
  woodBump: THREE.CanvasTexture;
  roofTileAlbedo: THREE.CanvasTexture;
  roofTileBump: THREE.CanvasTexture;
  shojiAlbedo: THREE.CanvasTexture;
  shojiEmissive: THREE.CanvasTexture;
  koiKohakuMap: THREE.CanvasTexture;
  koiYamabukiMap: THREE.CanvasTexture;
  koiUtsuriMap: THREE.CanvasTexture;
  dispose: () => void;
}

function makeTileableNoiseGrid(period: number, seed: number): Float32Array {
  const rng = mulberry32(seed);
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng();
  }
  return grid;
}

function sampleTileable(grid: Float32Array, period: number, u: number, v: number): number {
  const x = (((u * period) % period) + period) % period;
  const y = (((v * period) % period) + period) % period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = (x0 + 1) & (period - 1);
  const y1 = (y0 + 1) & (period - 1);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const a = grid[y0 * period + x0];
  const b = grid[y0 * period + x1];
  const c = grid[y1 * period + x0];
  const d = grid[y1 * period + x1];
  return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
}

function fastTileableFbm(
  grids: Float32Array[],
  periods: number[],
  u: number,
  v: number,
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  for (let i = 0; i < grids.length; i++) {
    sum += sampleTileable(grids[i], periods[i], u, v) * amp;
    norm += amp;
    amp *= 0.5;
  }
  return sum / norm;
}

function configureTexture<T extends THREE.Texture>(
  tex: T,
  isColor: boolean,
  maxAnisotropy: number,
  wrap = true,
): T {
  tex.wrapS = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = wrap ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createCanvasPair(
  size: number,
  maxAnisotropy: number,
  seed: number,
  pixelFn: (
    u: number,
    v: number,
    nLow: number,
    nMed: number,
    nFine: number,
    jitter: number,
  ) => { r: number; g: number; b: number; h: number },
): { albedo: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d')!;
  const bImg = bCtx.createImageData(size, size);

  const periods = [8, 16, 32, 64, 128, 256];
  const grids = periods.map((p, idx) => makeTileableNoiseGrid(p, seed + idx * 97));
  const rng = mulberry32(seed + 999);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const nLow = sampleTileable(grids[0], periods[0], u, v);
      const nMed = fastTileableFbm([grids[1], grids[2]], [periods[1], periods[2]], u, v);
      const nFine = fastTileableFbm(
        [grids[3], grids[4], grids[5]],
        [periods[3], periods[4], periods[5]],
        u,
        v,
      );

      const res = pixelFn(u, v, nLow, nMed, nFine, rng());
      const idx = (y * size + x) * 4;
      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(res.r)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(res.g)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(res.b)));
      aImg.data[idx + 3] = 255;

      const bh = Math.max(0, Math.min(255, Math.round(res.h * 255)));
      bImg.data[idx] = bh;
      bImg.data[idx + 1] = bh;
      bImg.data[idx + 2] = bh;
      bImg.data[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  return {
    albedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy),
    bump: configureTexture(new THREE.CanvasTexture(bumpCanvas), false, maxAnisotropy),
  };
}

function createKaresansuiNormalTexture(size: number, maxAnisotropy: number): THREE.DataTexture {
  const periods = [8, 32];
  const grids = periods.map((p, idx) => makeTileableNoiseGrid(p, 811 + idx * 41));
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const noise = fastTileableFbm(grids, periods, u, v);
      // Flowing parallel Zen rake ridges + fine pebble grain
      const wave = Math.sin((u * 10 + Math.sin(v * Math.PI * 2) * 0.45) * Math.PI * 2);
      heights[y * size + x] = wave * 0.55 + (noise - 0.5) * 0.45;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.4;
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (heights[y * size + xNext] - heights[y * size + xPrev]) * strength;
      const dy = (heights[yNext * size + x] - heights[yPrev * size + x]) * strength;
      const len = Math.hypot(-dx, -dy, 1.0);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  return configureTexture(tex, false, maxAnisotropy);
}

function createWaterNormalTexture(size: number, maxAnisotropy: number): THREE.DataTexture {
  const periods = [8, 16, 32];
  const grids = periods.map((p, idx) => makeTileableNoiseGrid(p, 710 + idx * 53));
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const fbm = fastTileableFbm(grids, periods, u, v);
      const waveA = Math.sin((u * 4 + v * 3) * Math.PI * 2 + fbm * 2.2) * 0.16;
      const waveB = Math.cos((u * 3 - v * 5) * Math.PI * 2 + fbm * 1.8) * 0.13;
      heights[y * size + x] = fbm * 0.72 + waveA + waveB;
    }
  }

  const data = new Uint8Array(size * size * 4);
  const strength = 2.8;
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (heights[y * size + xNext] - heights[y * size + xPrev]) * strength;
      const dy = (heights[yNext * size + x] - heights[yPrev * size + x]) * strength;
      const len = Math.hypot(-dx, -dy, 1.0);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((1.0 / len) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  return configureTexture(tex, false, maxAnisotropy);
}

/**
 * Draws an organic alpha-masked sakura blossom cluster card (18-24 five-petaled
 * cherry blossoms with notched tips, blush-pink to ivory gradients, and stamens).
 */
function createSakuraBlossomTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(44109);

  // Subtle dark twig hints behind blossom cluster
  ctx.strokeStyle = 'rgba(72, 52, 46, 0.75)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let t = 0; t < 4; t++) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5 + (rng() - 0.5) * 40, size * 0.85);
    ctx.quadraticCurveTo(
      size * (0.3 + rng() * 0.4),
      size * (0.45 + rng() * 0.25),
      size * (0.2 + rng() * 0.6),
      size * (0.18 + rng() * 0.4),
    );
    ctx.stroke();
  }

  function drawSakuraFlower(cx: number, cy: number, radius: number, rot: number, blushMix: number) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.rotate((p * Math.PI * 2) / 5);

      const grad = ctx.createRadialGradient(0, radius * 0.15, radius * 0.08, 0, radius * 0.6, radius);
      const centerPink = blushMix > 0.5 ? '#f5b8c8' : '#f8ccd8';
      const tipCol = blushMix > 0.35 ? '#fdeef1' : '#fff9f8';
      grad.addColorStop(0, centerPink);
      grad.addColorStop(0.55, '#fbdde5');
      grad.addColorStop(1, tipCol);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.bezierCurveTo(-radius * 0.48, radius * 0.28, -radius * 0.54, radius * 0.85, -radius * 0.12, radius);
      // Characteristic sakura petal tip notch
      ctx.lineTo(0, radius * 0.84);
      ctx.lineTo(radius * 0.12, radius);
      ctx.bezierCurveTo(radius * 0.54, radius * 0.85, radius * 0.48, radius * 0.28, 0, 0);
      ctx.closePath();
      ctx.fill();

      ctx.restore();
    }

    // Deep rose center & delicate stamens
    ctx.fillStyle = 'rgba(186, 82, 108, 0.72)';
    ctx.beginPath();
    ctx.arc(0, 0, radius * 0.14, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(220, 148, 128, 0.8)';
    ctx.lineWidth = 1.2;
    for (let s = 0; s < 7; s++) {
      const a = (s * Math.PI * 2) / 7 + rng() * 0.3;
      const len = radius * (0.24 + rng() * 0.14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * len, Math.sin(a) * len);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Paint ~28 overlapping blossoms in an irregular airy spray so cards blend softly
  const count = 28;
  for (let i = 0; i < count; i++) {
    const angle = rng() * Math.PI * 2;
    const dist = Math.pow(rng(), 0.58) * (size * 0.37);
    const cx = size * 0.5 + Math.cos(angle) * dist * (0.9 + rng() * 0.25);
    const cy = size * 0.5 + Math.sin(angle) * dist * (0.85 + rng() * 0.25);
    const r = size * (0.065 + rng() * 0.055);
    drawSakuraFlower(cx, cy, r, rng() * Math.PI * 2, rng());
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, false);
}

/**
 * Draws a natural alpha-masked pinnate fern frond with central stem and curved leaflets.
 */
function createFernFrondTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Central rachis stem
  ctx.strokeStyle = '#3f5d2b';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.98);
  ctx.lineTo(size * 0.5, size * 0.05);
  ctx.stroke();

  const pairs = 15;
  for (let i = 0; i < pairs; i++) {
    const t = i / (pairs - 1); // 0 at base, 1 at tip
    const y = size * (0.9 - t * 0.82);
    const span = size * (0.16 + Math.sin(t * Math.PI * 0.88) * 0.32) * (1 - t * 0.35);

    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(size * 0.5, y);
      ctx.rotate(side * (0.28 - t * 0.14));

      const grad = ctx.createLinearGradient(0, 0, side * span, -6);
      grad.addColorStop(0, '#2c4a20');
      grad.addColorStop(0.55, '#466c2b');
      grad.addColorStop(1, '#638838');
      ctx.fillStyle = grad;

      ctx.beginPath();
      ctx.moveTo(0, 3);
      ctx.quadraticCurveTo(side * span * 0.48, -9, side * span, -4);
      ctx.quadraticCurveTo(side * span * 0.55, 6, 0, -2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, false);
}

/**
 * Draws a neutral white-tinted organic foliage leaf cluster for instancing
 * azalea leaves, Japanese maple leaves, and pine needle tufts with setColorAt().
 */
function createFoliageClusterTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(66213);
  for (let i = 0; i < 28; i++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.7) * (size * 0.32);
    const cx = size * 0.5 + Math.cos(a) * d;
    const cy = size * 0.5 + Math.sin(a) * d;
    const len = size * (0.11 + rng() * 0.08);
    const wid = len * (0.45 + rng() * 0.25);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI * 2);
    const lum = Math.round(185 + rng() * 65);
    ctx.fillStyle = `rgb(${lum}, ${lum}, ${lum})`;
    ctx.beginPath();
    ctx.moveTo(0, -len * 0.5);
    ctx.quadraticCurveTo(wid, 0, 0, len * 0.5);
    ctx.quadraticCurveTo(-wid, 0, 0, -len * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, false);
}

/**
 * Draws an alpha-masked azalea blossom cluster (white-base for per-instance pink/rose/white tinting).
 */
function createAzaleaFlowerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  const rng = mulberry32(99041);
  for (let f = 0; f < 9; f++) {
    const a = rng() * Math.PI * 2;
    const d = Math.pow(rng(), 0.65) * (size * 0.28);
    const cx = size * 0.5 + Math.cos(a) * d;
    const cy = size * 0.5 + Math.sin(a) * d;
    const r = size * (0.12 + rng() * 0.05);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI * 2);
    for (let p = 0; p < 5; p++) {
      ctx.save();
      ctx.rotate((p * Math.PI * 2) / 5);
      const grad = ctx.createRadialGradient(0, r * 0.15, 2, 0, r * 0.55, r);
      grad.addColorStop(0, 'rgba(215, 200, 205, 1)');
      grad.addColorStop(1, 'rgba(255, 255, 255, 1)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, r * 0.52, r * 0.38, r * 0.48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = 'rgba(245, 220, 140, 0.9)';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, false);
}

function createShojiTextures(maxAnisotropy: number): {
  albedo: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} {
  const size = 256;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const emisCanvas = document.createElement('canvas');
  emisCanvas.width = size;
  emisCanvas.height = size;
  const eCtx = emisCanvas.getContext('2d')!;

  // Warm rice-paper gradient backlit from interior room
  const paperGrad = aCtx.createLinearGradient(0, 0, 0, size);
  paperGrad.addColorStop(0, '#c8a678');
  paperGrad.addColorStop(0.45, '#ecd09e');
  paperGrad.addColorStop(1, '#e1bb82');
  aCtx.fillStyle = paperGrad;
  aCtx.fillRect(0, 0, size, size);

  const emisGrad = eCtx.createRadialGradient(size * 0.5, size * 0.56, 12, size * 0.5, size * 0.54, size * 0.68);
  emisGrad.addColorStop(0, '#ffc778');
  emisGrad.addColorStop(0.6, '#e29848');
  emisGrad.addColorStop(1, '#9d6229');
  eCtx.fillStyle = emisGrad;
  eCtx.fillRect(0, 0, size, size);

  // Subtle paper fiber texture
  const rng = mulberry32(48291);
  aCtx.strokeStyle = 'rgba(255, 245, 224, 0.16)';
  aCtx.lineWidth = 1;
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + (rng() - 0.5) * 18, y + (rng() - 0.5) * 18);
    aCtx.stroke();
  }

  // Dark cedar kumiko grid lattice (blocked on emissive so bars stay dark silhouettes)
  const cols = 4;
  const rows = 6;
  const drawGrid = (ctx: CanvasRenderingContext2D, barCol: string, borderW: number, innerW: number) => {
    ctx.fillStyle = barCol;
    ctx.fillRect(0, 0, size, borderW);
    ctx.fillRect(0, size - borderW, size, borderW);
    ctx.fillRect(0, 0, borderW, size);
    ctx.fillRect(size - borderW, 0, borderW, size);
    for (let c = 1; c < cols; c++) {
      const x = Math.round((c / cols) * size - innerW * 0.5);
      ctx.fillRect(x, 0, innerW, size);
    }
    for (let r = 1; r < rows; r++) {
      const y = Math.round((r / rows) * size - innerW * 0.5);
      ctx.fillRect(0, y, size, innerW);
    }
    // Solid lower kick panel (koshita)
    ctx.fillRect(0, size * 0.78, size, size * 0.22);
  };

  drawGrid(aCtx, '#35261c', 10, 5);
  drawGrid(eCtx, '#060402', 10, 5);

  return {
    albedo: configureTexture(new THREE.CanvasTexture(albedoCanvas), true, maxAnisotropy, false),
    emissive: configureTexture(new THREE.CanvasTexture(emisCanvas), true, maxAnisotropy, false),
  };
}

function createKoiSkinTexture(
  variant: 'kohaku' | 'yamabuki' | 'utsuri',
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rng = mulberry32(variant === 'kohaku' ? 5011 : variant === 'yamabuki' ? 5022 : 5033);

  // Base scale tone: u wraps around body cross-section (0.5 = dorsal spine), v runs snout(0)->tail(1)
  if (variant === 'yamabuki') {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#c98a28');
    grad.addColorStop(0.5, '#f4c048');
    grad.addColorStop(1, '#c98a28');
    ctx.fillStyle = grad;
  } else {
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, '#cfd4d8');
    grad.addColorStop(0.5, '#f9f6f1');
    grad.addColorStop(1, '#cfd4d8');
    ctx.fillStyle = grad;
  }
  ctx.fillRect(0, 0, w, h);

  // Organic asymmetric dorsal markings (hi = vermilion red, sumi = ink black)
  const drawOrganicBlotch = (cx: number, cy: number, rx: number, ry: number, col: string) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rng() - 0.5) * 0.6);
    ctx.fillStyle = col;
    ctx.beginPath();
    const pts = 12;
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * Math.PI * 2;
      const rr = 0.72 + rng() * 0.42;
      const px = Math.cos(a) * rx * rr;
      const py = Math.sin(a) * ry * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  if (variant === 'kohaku') {
    // Classic red-white Kohaku patches along head and dorsal spine
    drawOrganicBlotch(w * 0.5, h * 0.14, w * 0.24, h * 0.12, '#d8381c');
    drawOrganicBlotch(w * 0.46, h * 0.42, w * 0.28, h * 0.16, '#df4121');
    drawOrganicBlotch(w * 0.54, h * 0.68, w * 0.22, h * 0.12, '#cc331a');
  } else if (variant === 'utsuri') {
    // White-black Shiro Utsuri / Sanke markings
    drawOrganicBlotch(w * 0.48, h * 0.22, w * 0.26, h * 0.14, '#1b1d20');
    drawOrganicBlotch(w * 0.54, h * 0.48, w * 0.28, h * 0.15, '#191a1c');
    drawOrganicBlotch(w * 0.46, h * 0.72, w * 0.22, h * 0.11, '#202224');
    drawOrganicBlotch(w * 0.52, h * 0.34, w * 0.12, h * 0.08, '#d43c1e');
  } else {
    // Rich golden highlight along Yamabuki spine
    drawOrganicBlotch(w * 0.5, h * 0.4, w * 0.24, h * 0.34, '#fad05e');
  }

  // Subtle scale diamond shimmer
  ctx.strokeStyle = variant === 'yamabuki' ? 'rgba(130, 78, 12, 0.22)' : 'rgba(120, 120, 125, 0.14)';
  ctx.lineWidth = 1;
  for (let y = 14; y < h * 0.84; y += 11) {
    for (let x = 8; x < w; x += 14) {
      const ox = (Math.floor(y / 11) % 2) * 7;
      ctx.beginPath();
      ctx.arc(x + ox, y, 5.5, 0.15, Math.PI - 0.15);
      ctx.stroke();
    }
  }

  // Delicate dark eyes near snout (v ~ 0.07, flanking dorsal center)
  ctx.fillStyle = '#121316';
  ctx.beginPath();
  ctx.arc(w * 0.34, h * 0.07, 4.5, 0, Math.PI * 2);
  ctx.arc(w * 0.66, h * 0.07, 4.5, 0, Math.PI * 2);
  ctx.fill();

  return configureTexture(new THREE.CanvasTexture(canvas), true, maxAnisotropy, false);
}

export function createProceduralTexturePack(maxAnisotropy: number): ProceduralTexturePack {
  const texSize = 512;

  const moss = createCanvasPair(texSize, maxAnisotropy, 101, (_u, _v, nLow, nMed, nFine, jitter) => {
    const h = Math.max(0, Math.min(1, nLow * 0.42 + nMed * 0.38 + nFine * 0.2));
    const warmTip = Math.max(0, h - 0.52) * 1.6;
    const r = 34 + h * 46 + warmTip * 26 + (jitter - 0.5) * 10;
    const g = 52 + h * 68 + warmTip * 18 + (jitter - 0.5) * 12;
    const b = 20 + h * 22 + (jitter - 0.5) * 7;
    return { r, g, b, h };
  });

  const earth = createCanvasPair(texSize, maxAnisotropy, 202, (_u, _v, nLow, nMed, nFine, jitter) => {
    const speck = jitter > 0.96 ? 0.22 : 0;
    const h = Math.max(0, Math.min(1, nLow * 0.45 + nMed * 0.35 + nFine * 0.2 + speck));
    const r = 34 + h * 36 + speck * 45 + (jitter - 0.5) * 10;
    const g = 27 + h * 28 + speck * 38 + (jitter - 0.5) * 8;
    const b = 20 + h * 20 + speck * 28 + (jitter - 0.5) * 7;
    return { r, g, b, h };
  });

  const gravel = createCanvasPair(texSize, maxAnisotropy, 303, (u, v, nLow, nMed, nFine, jitter) => {
    const rake = Math.sin((u * 10 + Math.sin(v * Math.PI * 2) * 0.35) * Math.PI * 2) * 0.5 + 0.5;
    const grain = nMed * 0.5 + nFine * 0.5;
    const mineral = jitter > 0.87 ? -34 : jitter < 0.14 ? 22 : (jitter - 0.5) * 20;
    const h = Math.max(0, Math.min(1, rake * 0.42 + grain * 0.42 + (jitter - 0.5) * 0.16));
    const base = 122 + nLow * 16 + rake * 20 + grain * 20 + mineral;
    return { r: base + 6, g: base + 3, b: base - 4, h };
  });

  const pondBed = createCanvasPair(texSize, maxAnisotropy, 404, (_u, _v, nLow, nMed, nFine, jitter) => {
    const h = Math.max(0, Math.min(1, nLow * 0.45 + nMed * 0.35 + nFine * 0.2));
    const r = 20 + h * 24 + (jitter - 0.5) * 8;
    const g = 28 + h * 28 + (jitter - 0.5) * 9;
    const b = 26 + h * 22 + (jitter - 0.5) * 7;
    return { r, g, b, h };
  });

  const stone = createCanvasPair(texSize, maxAnisotropy, 505, (_u, _v, nLow, nMed, nFine, jitter) => {
    const h = Math.max(0, Math.min(1, nLow * 0.48 + nMed * 0.34 + nFine * 0.18));
    const lichen = Math.max(0, nLow - 0.62) * 1.4;
    const base = 56 + h * 46 + (jitter - 0.5) * 14;
    return {
      r: base + lichen * 8,
      g: base + 2 + lichen * 22,
      b: base - 3 - lichen * 6,
      h,
    };
  });

  // Rough cherry & pine bark: vertical fissures + horizontal lenticels
  const bark = createCanvasPair(256, maxAnisotropy, 606, (u, v, nLow, nMed, nFine, jitter) => {
    const furrow = Math.sin(u * Math.PI * 16 + nLow * 4.5) * 0.5 + 0.5;
    const lenticel = Math.pow(Math.max(0, Math.sin(v * Math.PI * 28 + nMed * 3.0)), 6);
    const h = Math.max(0, Math.min(1, furrow * 0.45 + nMed * 0.35 + nFine * 0.2));
    const base = 42 + h * 34 + lenticel * 24 + (jitter - 0.5) * 10;
    return {
      r: base + 8,
      g: base - 2,
      b: base - 7,
      h,
    };
  });

  // Weathered cedar wood planks: longitudinal grain lines, subtle knots & silver-brown age patina
  const wood = createCanvasPair(256, maxAnisotropy, 707, (u, v, nLow, nMed, nFine, jitter) => {
    const ring = Math.sin(u * Math.PI * 22 + nLow * 6.5 + Math.sin(v * Math.PI * 2) * 1.4) * 0.5 + 0.5;
    const fiber = nMed * 0.55 + nFine * 0.45;
    const h = Math.max(0, Math.min(1, ring * 0.45 + fiber * 0.55));
    const base = 76 + h * 46 + (jitter - 0.5) * 10;
    return {
      r: base + 14,
      g: base + 2,
      b: base - 12,
      h,
    };
  });

  // Gray curved Japanese kawara roof tiles: repeating horizontal & vertical wave scallops
  const roofTile = createCanvasPair(256, maxAnisotropy, 808, (u, v, nLow, nMed, _nFine, jitter) => {
    const colWave = Math.cos(u * Math.PI * 16) * 0.5 + 0.5; // barrel tile ridges
    const rowStep = (v * 10) % 1;
    const lipShadow = rowStep > 0.86 ? (1 - (rowStep - 0.86) / 0.14) * 0.45 + 0.55 : 1.0;
    const h = Math.max(0, Math.min(1, colWave * 0.65 + (1 - rowStep) * 0.25 + nMed * 0.1));
    const base = (54 + h * 34 + (nLow - 0.5) * 14 + (jitter - 0.5) * 8) * lipShadow;
    return {
      r: base - 2,
      g: base,
      b: base + 5,
      h,
    };
  });

  const karesansuiNormal = createKaresansuiNormalTexture(256, maxAnisotropy);
  const waterNormal = createWaterNormalTexture(256, maxAnisotropy);
  const sakuraBlossomMap = createSakuraBlossomTexture(maxAnisotropy);
  const fernFrondMap = createFernFrondTexture(maxAnisotropy);
  const foliageClusterMap = createFoliageClusterTexture(maxAnisotropy);
  const azaleaFlowerMap = createAzaleaFlowerTexture(maxAnisotropy);
  const shoji = createShojiTextures(maxAnisotropy);
  const koiKohakuMap = createKoiSkinTexture('kohaku', maxAnisotropy);
  const koiYamabukiMap = createKoiSkinTexture('yamabuki', maxAnisotropy);
  const koiUtsuriMap = createKoiSkinTexture('utsuri', maxAnisotropy);

  const allTextures: THREE.Texture[] = [
    moss.albedo,
    moss.bump,
    earth.albedo,
    earth.bump,
    gravel.albedo,
    gravel.bump,
    karesansuiNormal,
    pondBed.albedo,
    pondBed.bump,
    stone.albedo,
    stone.bump,
    bark.albedo,
    bark.bump,
    sakuraBlossomMap,
    fernFrondMap,
    foliageClusterMap,
    azaleaFlowerMap,
    waterNormal,
    wood.albedo,
    wood.bump,
    roofTile.albedo,
    roofTile.bump,
    shoji.albedo,
    shoji.emissive,
    koiKohakuMap,
    koiYamabukiMap,
    koiUtsuriMap,
  ];

  return {
    mossAlbedo: moss.albedo,
    mossBump: moss.bump,
    earthAlbedo: earth.albedo,
    earthBump: earth.bump,
    gravelAlbedo: gravel.albedo,
    gravelBump: gravel.bump,
    karesansuiNormal,
    pondBedAlbedo: pondBed.albedo,
    stoneAlbedo: stone.albedo,
    stoneBump: stone.bump,
    barkAlbedo: bark.albedo,
    barkBump: bark.bump,
    sakuraBlossomMap,
    fernFrondMap,
    foliageClusterMap,
    azaleaFlowerMap,
    waterNormal,
    woodAlbedo: wood.albedo,
    woodBump: wood.bump,
    roofTileAlbedo: roofTile.albedo,
    roofTileBump: roofTile.bump,
    shojiAlbedo: shoji.albedo,
    shojiEmissive: shoji.emissive,
    koiKohakuMap,
    koiYamabukiMap,
    koiUtsuriMap,
    dispose: () => {
      for (const tex of allTextures) tex.dispose();
    },
  };
}
