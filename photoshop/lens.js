import { render } from '../src/glass/optics';
import { readPixels, writePixels, parameters } from './engine';
import { frame } from './preview';
const { app, constants } = require('photoshop');

export function position(p, doc, x = p.cx, y = p.cy) {
  const limit = (v, size, max) => Math.max(0, Math.min(max - size, Math.round(v - size / 2))) + size / 2;
  p.cx = limit(x, p.pxWidth, doc.width);
  p.cy = limit(y, p.pxHeight, doc.height);
}

// Distances in preview/output pixels. Pixel centres keep odd widths aligned.
function lensField(w, h, cx, cy, a, b, p) {
  const f = new Float32Array(w * h);
  const r = Math.min(a, b) * (p.shape === 6 ? p.roundness / 100 : 1);
  const power = 2 + p.roundness * 0.06;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = Math.abs(x + 0.5 - cx),
        v = Math.abs(y + 0.5 - cy);
      if (p.shape === 5) {
        const dx = u / a,
          dy = v / b;
        const t = (dx ** power + dy ** power) ** (1 / power);
        const slope = t === 0 ? 0 : Math.hypot((dx / t) ** (power - 1) / a, (dy / t) ** (power - 1) / b);
        f[y * w + x] = slope ? (1 - t) / slope : Math.min(a, b);
      } else {
        const i = u - a + r,
          j = v - b + r;
        f[y * w + x] = r - Math.min(0, Math.max(i, j)) - Math.hypot(Math.max(0, i), Math.max(0, j));
      }
    }
  return f;
}
export async function lens(ctx, p, preview, source) {
  const doc = app.activeDocument;
  const { width, height } = doc;
  const { pxWidth: W, pxHeight: H } = p;
  if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || W > width || H > height)
    throw Error('宽高请填画布范围内的正整数。');
  position(p, doc);
  const optics = parameters('custom', p).p;
  const side = Math.min(W, H);
  const pad =
    Math.ceil(side * Math.max(0.25, Math.abs(optics.bend) * (1 + optics.dispersion) + 2 * optics.frost)) + 4;
  const local = {
    left: Math.max(0, p.cx - W / 2 - pad),
    top: Math.max(0, p.cy - H / 2 - pad),
    right: Math.min(width, p.cx + W / 2 + pad),
    bottom: Math.min(height, p.cy + H / 2 + pad),
  };
  const area = preview && !p.zoom ? { left: 0, top: 0, right: width, bottom: height } : local;
  const { w, h, read } = frame(doc, area, preview);
  if (w * h > 24000000) throw Error('玻璃和折射边距超过 2400 万像素，请缩小尺寸。');
  const src = preview
    ? await read(source || { composite: true, id: 'visible', bounds: area })
    : await readPixels(doc, false, area, source?.id);
  if (source) {
    for (let k = 0; k < src.length; k += 4) {
      const a = src[k + 3] / 255;
      for (let c = 0; c < 3; c++) src[k + c] = Math.round(src[k + c] * a + 255 * (1 - a));
      src[k + 3] = 255;
    }
  }
  if (preview?.original) return { w, h, pixels: src };
  const sx = w / (area.right - area.left),
    sy = h / (area.bottom - area.top);
  const f = lensField(w, h, (p.cx - area.left) * sx, (p.cy - area.top) * sy, (W * sx) / 2, (H * sy) / 2, p);
  const rgba = render(src, w, h, f, optics, 'layer', Math.min(W * sx, H * sy));
  if (preview) return { w, h, pixels: src, front: rgba };
  if (ctx.isCancelled) return;
  const top = doc.layers[0];
  await writePixels(ctx, doc, area, rgba, 'VecForge · 液态玻璃 ' + W + ' × ' + H, async (output) => {
    if (source) await output.move(source, constants.ElementPlacement.PLACEBEFORE);
    else if (doc.layers[0].id !== output.id) await output.move(top, constants.ElementPlacement.PLACEBEFORE);
  });
}
