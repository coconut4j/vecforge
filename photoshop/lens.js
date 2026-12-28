import { glassName } from './glass-state';
import { pixelLimit } from './glass-size';
import { render } from '../src/glass/optics';
import { readPixels, writePixels, parameters } from './engine';
import { frame } from './preview';
const { app, constants } = require('photoshop');

export function position(p, doc, x = p.cx, y = p.cy) {
  const limit = (v, size, max) => Math.max(0, Math.min(max - size, Math.round(v - size / 2))) + size / 2;
  p.cx = limit(x, p.pxWidth, doc.width);
  p.cy = limit(y, p.pxHeight, doc.height);
}

export function canvas(doc) {
  return { left: 0, top: 0, right: doc.width, bottom: doc.height };
}
export function surround(doc, box, margin = 0.12) {
  const pad = Math.ceil(Math.min(box.right - box.left, box.bottom - box.top) * margin);
  return {
    left: Math.max(0, Math.floor(box.left) - pad),
    top: Math.max(0, Math.floor(box.top) - pad),
    right: Math.min(doc.width, Math.ceil(box.right) + pad),
    bottom: Math.min(doc.height, Math.ceil(box.bottom) + pad),
  };
}
// A preview view around a region. Unlike surround() it may extend past the
// canvas so the overview can show a gutter around the document edge.
export function expand(box, margin = 0.08) {
  const pad = Math.max(1, Math.round(Math.min(box.right - box.left, box.bottom - box.top) * margin));
  return {
    left: Math.round(box.left) - pad,
    top: Math.round(box.top) - pad,
    right: Math.round(box.right) + pad,
    bottom: Math.round(box.bottom) + pad,
  };
}
const composite = (area) => ({ composite: true, id: 'visible', bounds: area });

// A transparent smart object can report the full canvas as its bounds.
// Refine the viewport from a bounded alpha thumbnail, never a full-size scan.
export async function focusBounds(doc, source) {
  const area = surround(doc, source?.boundsNoEffects || source?.bounds || canvas(doc), 0);
  const selection = doc.selection?.bounds;
  if (selection) {
    const overlap = {
      left: Math.max(area.left, selection.left),
      top: Math.max(area.top, selection.top),
      right: Math.min(area.right, selection.right),
      bottom: Math.min(area.bottom, selection.bottom),
    };
    if (overlap.right > overlap.left && overlap.bottom > overlap.top)
      Object.assign(area, surround(doc, overlap, 0));
  }
  const width = area.right - area.left,
    height = area.bottom - area.top;
  if (width <= 0 || height <= 0) throw Error('这个图层在画布内没有内容，请换一个背景。');
  const { w, h, read } = frame(doc, area, { cache: new Map() });
  const data = await read(source || composite(area));
  let l = w,
    t = h,
    r = 0,
    b = 0;
  for (let i = 0; i < w * h; i++) {
    if (!data[i * 4 + 3]) continue;
    const x = i % w,
      y = Math.floor(i / w);
    l = Math.min(l, x);
    t = Math.min(t, y);
    r = Math.max(r, x + 1);
    b = Math.max(b, y + 1);
  }
  if (!r) throw Error('没有找到可见像素，请换一个背景。');
  const content = {
    left: area.left + Math.floor((l * width) / w),
    top: area.top + Math.floor((t * height) / h),
    right: area.left + Math.ceil((r * width) / w),
    bottom: area.top + Math.ceil((b * height) / h),
  };
  // For hollow or disconnected artwork the bounding box centre may be empty.
  const cx = (content.left + content.right) / 2,
    cy = (content.top + content.bottom) / 2;
  let nearest = Infinity;
  for (let y = t; y < b; y++)
    for (let x = l; x < r; x++) {
      if (!data[4 * (y * w + x) + 3]) continue;
      const px = area.left + ((x + 0.5) * width) / w,
        py = area.top + ((y + 0.5) * height) / h;
      const d = (px - cx) ** 2 + (py - cy) ** 2;
      if (d < nearest) {
        nearest = d;
        content.cx = px;
        content.cy = py;
      }
    }
  if (nearest <= ((width / w) ** 2 + (height / h) ** 2) / 4) {
    content.cx = cx;
    content.cy = cy;
  }
  return content;
}
export function lensBox(p) {
  return {
    left: p.cx - p.pxWidth / 2,
    top: p.cy - p.pxHeight / 2,
    right: p.cx + p.pxWidth / 2,
    bottom: p.cy + p.pxHeight / 2,
  };
}
export function pointInView(rect, area, x, y) {
  return [
    area.left + ((x - rect.left) * (area.right - area.left)) / rect.width,
    area.top + ((y - rect.top) * (area.bottom - area.top)) / rect.height,
  ];
}

// Distances in preview/output pixels. Pixel centres keep odd widths aligned.
function lensField(w, h, cx, cy, a, b, p) {
  const f = new Float32Array(w * h);
  const ratio =
    p.cornerPx == null ? p.roundness / 100 : Math.min(1, (2 * p.cornerPx) / Math.min(p.pxWidth, p.pxHeight));
  const r = Math.min(a, b) * (p.shape === 6 ? ratio : 1);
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
        // Near a long ellipse's axis the radial estimate can overshoot the
        // short edge and produce discontinuous refraction at the centre.
        const radial = slope ? (1 - t) / slope : Math.min(a, b);
        f[y * w + x] = Math.min(radial, a - u, b - v);
      } else {
        const i = u - a + r,
          j = v - b + r;
        f[y * w + x] = r - Math.min(0, Math.max(i, j)) - Math.hypot(Math.max(0, i), Math.max(0, j));
      }
    }
  return f;
}

// Step 1 of the UXP panel workflow: a frosted glass coating on a transparent
// layer — no background sampling, so it is cheap and can be freely moved or
// scaled in Photoshop before the real refraction is baked.
export function glassAppearance(p) {
  const W = Math.max(1, Math.round(p.pxWidth)),
    H = Math.max(1, Math.round(p.pxHeight));
  if (W * H > pixelLimit) throw Error("外观超过 2400 万像素，请减小宽高。");
  const f = lensField(W, H, W / 2, H / 2, W / 2, H / 2, p);
  const optics = parameters('custom', p).p;
  const rgba = render(
    new Uint8Array(W * H * 4),
    W,
    H,
    f,
    { ...optics, density: Math.max(optics.density, 0.22) },
    'rim',
    Math.min(W, H),
  );
  return { w: W, h: H, rgba };
}

export async function lens(ctx, p, preview, source, existing) {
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
  const area = preview && !preview.canvas ? p.view : local;
  const { w, h, read } = frame(doc, area, preview);
  if (w * h > pixelLimit)
    throw Error(
      '玻璃含折射边距为 ' +
        w +
        ' × ' +
        h +
        ' 像素（' +
        (w * h / 1e6).toFixed(1) +
        ' MP），超过 2400 万像素上限。请把宽或高调小后再生成。',
    );
  const src = preview
    ? await read(source || composite(area))
    : await readPixels(doc, false, area, source?.id, false, true);
  const sx = w / (area.right - area.left),
    sy = h / (area.bottom - area.top);
  // Document bounds in preview pixels. Views may include pasteboard around the canvas.
  const page = preview
    ? {
        left: Math.max(0, Math.min(w, Math.round(-area.left * sx))),
        top: Math.max(0, Math.min(h, Math.round(-area.top * sy))),
        right: Math.max(0, Math.min(w, Math.round((doc.width - area.left) * sx))),
        bottom: Math.max(0, Math.min(h, Math.round((doc.height - area.top) * sy))),
      }
    : undefined;
  if (preview?.original) return { w, h, pixels: src, document: page };
  const f = lensField(w, h, (p.cx - area.left) * sx, (p.cy - area.top) * sy, (W * sx) / 2, (H * sy) / 2, p);
  let overlap = false;
  for (let i = 0; i < f.length; i++) {
    if (f[i] > -0.5 && src[4 * i + 3]) {
      overlap = true;
      break;
    }
  }
  const warning = '玻璃没有覆盖素材。点击「回到素材」或拖到有内容的位置。';
  if (!overlap && !preview) throw Error(warning);
  const rgba = render(src, w, h, f, optics, 'layer', Math.min(W * sx, H * sy), true);
  if (preview?.canvas) return { w, h, pixels: rgba, hide: [existing] };
  if (preview) return { w, h, pixels: src, front: rgba, document: page, message: overlap ? '' : warning };
  if (ctx.isCancelled) return;
  const top = doc.layers[0];
  await writePixels(
    ctx,
    doc,
    area,
    rgba,
    'VecForge · 液态玻璃 ' + W + ' × ' + H,
    async (output) => {
      if (source) await output.move(source, constants.ElementPlacement.PLACEBEFORE);
      else {
        if (!existing && doc.layers[0].id !== output.id)
          await output.move(top, constants.ElementPlacement.PLACEBEFORE);
        output.name = glassName(output, p);
      }
    },
    existing,
  );
}
