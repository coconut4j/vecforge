import { SceneBuilder } from './scene';
import { SampledImageData } from './types';

export function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadSvgFile(svgContent: string, filename: string) {
  const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
  downloadBlobFile(blob, filename.endsWith('.svg') ? filename : `${filename}.svg`);
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}

export async function exportSceneToPngBlob(
  scene: SceneBuilder,
  scale = 2,
  backgroundColor?: string
): Promise<Blob | null> {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(scene.width * scale);
  canvas.height = Math.round(scene.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);
  scene.renderToCanvas(ctx, backgroundColor, { hideGuides: true });

  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

export async function downloadSceneAsPng(
  scene: SceneBuilder,
  filename: string,
  scale = 2,
  backgroundColor?: string
): Promise<boolean> {
  const blob = await exportSceneToPngBlob(scene, scale, backgroundColor);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.png') ? filename : `${filename}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return true;
}

export async function copyScenePngToClipboard(
  scene: SceneBuilder,
  scale = 2,
  backgroundColor?: string
): Promise<boolean> {
  try {
    const blob = await exportSceneToPngBlob(scene, scale, backgroundColor);
    if (!blob || !navigator.clipboard?.write) return false;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

/**
 * Load an uploaded image file and sample sRGB + luminance + alpha onto a 192x192 aspect-accurate grid
 * for realtime full-color pixelation, vector halftoning, and distance-field contouring.
 */
export async function loadAndSampleImage(file: File, maxGrid = 192): Promise<SampledImageData> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('文件读取失败'));
    reader.readAsDataURL(file);
  });

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const aspect = img.width / (img.height || 1);
      const gridWidth = aspect >= 1 ? maxGrid : Math.max(16, Math.round(maxGrid * aspect));
      const gridHeight = aspect >= 1 ? Math.max(16, Math.round(maxGrid / aspect)) : maxGrid;

      const canvas = document.createElement('canvas');
      canvas.width = gridWidth;
      canvas.height = gridHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, gridWidth, gridHeight);
      const { data } = ctx.getImageData(0, 0, gridWidth, gridHeight);
      const total = gridWidth * gridHeight;
      const luminance = new Float32Array(total);
      const alpha = new Float32Array(total);
      const rgb = new Uint8ClampedArray(total * 3);

      for (let i = 0; i < total; i++) {
        const R = data[i * 4];
        const G = data[i * 4 + 1];
        const B = data[i * 4 + 2];
        const A = data[i * 4 + 3];
        rgb[i * 3] = R;
        rgb[i * 3 + 1] = G;
        rgb[i * 3 + 2] = B;
        luminance[i] = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
        alpha[i] = A / 255;
      }

      resolve({
        url: dataUrl,
        name: file.name,
        width: img.width,
        height: img.height,
        gridWidth,
        gridHeight,
        luminance,
        alpha,
        rgb,
      });
    };
    img.onerror = () => {
      reject(new Error('图片加载失败'));
    };
    img.src = dataUrl;
  });
}

export interface ImageSamplePixel {
  lum: number;
  alpha: number;
  r: number;
  g: number;
  b: number;
}

export function sampleImageAt(
  img: SampledImageData,
  nx: number,
  ny: number
): ImageSamplePixel {
  // Fit image centered inside [0..1]x[0..1] preserving aspect ratio
  const imgAspect = img.width / (img.height || 1);
  let u = nx;
  let v = ny;
  if (imgAspect > 1) {
    v = (ny - 0.5) * imgAspect + 0.5;
  } else if (imgAspect < 1) {
    u = (nx - 0.5) / imgAspect + 0.5;
  }
  if (u < 0 || u > 1 || v < 0 || v > 1) {
    return { lum: 1, alpha: 0, r: 255, g: 255, b: 255 };
  }
  const gx = Math.min(img.gridWidth - 1, Math.max(0, Math.floor(u * img.gridWidth)));
  const gy = Math.min(img.gridHeight - 1, Math.max(0, Math.floor(v * img.gridHeight)));
  const idx = gy * img.gridWidth + gx;
  return {
    lum: img.luminance[idx],
    alpha: img.alpha[idx],
    r: img.rgb ? img.rgb[idx * 3] : Math.round(img.luminance[idx] * 255),
    g: img.rgb ? img.rgb[idx * 3 + 1] : Math.round(img.luminance[idx] * 255),
    b: img.rgb ? img.rgb[idx * 3 + 2] : Math.round(img.luminance[idx] * 255),
  };
}

/**
 * Area-averaged supersampler over [nx0..nx1] x [ny0..ny1] (3x3 subpixel kernel)
 * so pixelating detailed illustrations/photos preserves crisp colors & clean edges!
 */
export function sampleImageCell(
  img: SampledImageData,
  col: number,
  row: number,
  gridSize: number
): ImageSamplePixel {
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let sumLum = 0;
  let sumA = 0;
  let weightSum = 0;

  const offsets = [0.22, 0.5, 0.78];
  for (const oy of offsets) {
    for (const ox of offsets) {
      const s = sampleImageAt(img, (col + ox) / gridSize, (row + oy) / gridSize);
      sumA += s.alpha;
      const w = Math.max(0.001, s.alpha);
      sumR += s.r * w;
      sumG += s.g * w;
      sumB += s.b * w;
      sumLum += s.lum * w;
      weightSum += w;
    }
  }

  const avgAlpha = sumA / 9;
  if (avgAlpha < 0.05 || weightSum <= 0.01) {
    return { lum: 1, alpha: 0, r: 255, g: 255, b: 255 };
  }
  return {
    alpha: avgAlpha,
    r: Math.round(sumR / weightSum),
    g: Math.round(sumG / weightSum),
    b: Math.round(sumB / weightSum),
    lum: sumLum / weightSum,
  };
}
