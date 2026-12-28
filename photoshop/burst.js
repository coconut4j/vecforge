import { frame } from './preview';
import { readPixels, writePixels } from './engine';
import { field } from '../src/glass/optics';
import { preset, fragments, direction, trails, unit } from '../src/burst/geometry';
const { app, core, constants } = require('photoshop');

// Scan convert convex polygons at pixel centers with half-open edges.
function fill(points, w, h, paint) {
  const ys = points.map((p) => p[1]);
  const bottom = Math.min(h, Math.ceil(Math.max(...ys) - 0.5));
  for (let y = Math.max(0, Math.ceil(Math.min(...ys) - 0.5)); y < bottom; y++) {
    let l = Infinity,
      r = -Infinity;
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i],
        [x1, y1] = points[(i + 1) % points.length];
      if (y0 > y + 0.5 === y1 > y + 0.5) continue;
      const x = x0 + ((x1 - x0) * (y + 0.5 - y0)) / (y1 - y0);
      l = Math.min(x, l);
      r = Math.max(x, r);
    }
    for (let x = Math.max(0, Math.ceil(l - 0.5)); x < Math.min(w, r - 0.5); x++) paint(x, y, 4 * (y * w + x));
  }
}

// Signed light on a cut face. Precompute line equations once per fragment.
// The winding is clockwise in image coordinates, with light from upper left.
function bevelEdges(points) {
  return points.map(([x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    const length = Math.hypot(u - x, v - y) || 1;
    const a = (y - v) / length,
      b = (u - x) / length;
    return { a, b, c: a * (0.5 - x) + b * (0.5 - y), light: 0.55 * a + 0.83 * b };
  });
}

function pixels(src, mask, w, h, box, p, only) {
  const out = new Uint8Array(w * h * 4);
  if (p.mode === 'pulse') {
    const f = field(w, h, p, 'custom', mask);
    const spacing = Math.max(1, (Math.min(box.w, box.h) * p.gap) / 100);
    for (let i = 0; i < f.length; i++) {
      const n = Math.ceil(-f[i] / spacing);
      if (n < 1 || n > p.bands || -f[i] < (n - p.width / 100) * spacing) continue;
      const c = n % 2 ? p.color : p.accent;
      for (let j = 0; j < 3; j++) out[4 * i + j] = parseInt(c.slice(j * 2 + 1, j * 2 + 3), 16);
      out[4 * i + 3] = 255 * (1 - (((n - 1) / p.bands) * p.fade) / 100);
    }
  } else if (p.mode === 'trail') {
    const { u, v } = direction(p);
    for (const { points, x, y, l, rgb } of trails(src, mask, w, box, p)) {
      fill(points, w, h, (a, b, k) => {
        out.set(rgb, k);
        out[k + 3] = 255 * (1 - (p.fade / 100) * unit(((a - x) * u + (b - y) * v) / l));
      });
    }
  } else {
    const bevel = Math.max(0.7, Math.min(box.w, box.h) * 0.002);
    for (const { points, moving, cos, sin, dx, dy, alpha } of fragments(box, p)) {
      if (!moving && only) continue;
      const rotated = points.map(([x, y]) => [cos * x - sin * y + dx, sin * x + cos * y + dy]);
      const reflection = p.impact && moving ? (Math.min(0.18, Math.abs(sin) * 0.32) * p.glint) / 100 : 0;
      const edges = p.glint && moving ? bevelEdges(rotated) : null;
      fill(rotated, w, h, (x, y, k) => {
        const a = x + 0.5 - dx,
          b = y + 0.5 - dy;
        // Sample rotating fragments in premultiplied colour. A transparent
        // neighbour contributes no RGB, even when its stored colour is black.
        const sx = cos * a + sin * b - 0.5, sy = -sin * a + cos * b - 0.5;
        if (sx <= -1 || sx >= w || sy <= -1 || sy >= h) return;
        const u = Math.floor(sx), v = Math.floor(sy);
        const fx = sx - u, fy = sy - v;
        const i = Math.max(0, v) * w + Math.max(0, u);
        const right = u >= 0 && u + 1 < w ? 1 : 0;
        const down = v >= 0 && v + 1 < h ? w : 0;
        const leftWeight = u < 0 ? 0 : 1 - fx, rightWeight = u + 1 < w ? fx : 0;
        const topWeight = v < 0 ? 0 : 1 - fy, bottomWeight = v + 1 < h ? fy : 0;
        const q0 = mask[i] * leftWeight * topWeight,
          q1 = mask[i + right] * rightWeight * topWeight,
          q2 = mask[i + down] * leftWeight * bottomWeight,
          q3 = mask[i + down + right] * rightWeight * bottomWeight;
        const coverage = q0 + q1 + q2 + q3;
        if (coverage * alpha < 0.5) return;
        for (let c = 0; c < 3; c++) {
          const j = 4 * i + c;
          out[k + c] = Math.round((src[j] * q0 + src[j + 4 * right] * q1 +
            src[j + 4 * down] * q2 + src[j + 4 * (right + down)] * q3) / coverage);
        }
        out[k + 3] = Math.round(coverage * alpha);
        if (!edges) return;
        let nearest = bevel,
          light = 0;
        for (let j = 0; j < edges.length; j++) {
          const edge = edges[j];
          const distance = Math.abs(edge.a * x + edge.b * y + edge.c);
          if (distance < nearest) {
            nearest = distance;
            light = edge.light;
          }
        }
        const strength = (1 - nearest / bevel) * (p.glint / 100);
        const shine = strength * (light > 0 ? light : light * 0.48);
        for (let c = 0; c < 3; c++) {
          const value = out[k + c];
          const face = value + ((sin > 0 ? 225 + c * 15 : 0) - value) * reflection;
          out[k + c] = face + (shine > 0 ? 255 - face : face) * shine;
        }
      });
    }
  }
  if (!only && p.mode !== 'shards') {
    for (let i = 0; i < mask.length; i++)
      if (mask[i]) {
        const k = i * 4;
        out[k] = src[k];
        out[k + 1] = src[k + 1];
        out[k + 2] = src[k + 2];
        out[k + 3] = mask[i];
      }
  }
  return out;
}

export async function apply(ctx, p, only, source, preview) {
  const doc = app.activeDocument;
  if (doc.mode !== constants.DocumentMode.RGB || doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT)
    throw Error('请使用 RGB 8 位文档。');
  const selection = doc.selection?.bounds;
  const b = selection ?? source?.boundsNoEffects ?? source?.bounds;
  if (!b) throw Error('请先建立局部选区。');
  const x = Math.max(0, Math.floor(b.left)),
    y = Math.max(0, Math.floor(b.top));
  const width = Math.min(doc.width, Math.ceil(b.right)) - x,
    height = Math.min(doc.height, Math.ceil(b.bottom)) - y;
  if (!(width > 0 && height > 0)) throw Error('选区在画布外。');
  const { u, v } = direction(p);
  const length = (Math.max(width, height) * p.length) / 100;
  const side = p.mode === 'shards' ? (length * p.spread) / 100 : 0;
  const extra =
    p.mode === 'pulse' ? (Math.min(width, height) * p.gap * p.bands) / 100 : Math.max(width, height) * 0.08;
  const margin = (d, n) =>
    Math.ceil(
      3 +
        extra +
        (p.impact ? side : 0) +
        (p.mode === 'pulse' ? 0 : Math.max(0, d) * length + Math.abs(n) * side),
    );
  const area = {
    left: Math.max(0, x - margin(-u, v)),
    top: Math.max(0, y - margin(-v, u)),
    right: Math.min(doc.width, x + width + margin(u, v)),
    bottom: Math.min(doc.height, y + height + margin(v, u)),
  };
  const { w, h, read, scale } = frame(doc, area, preview);
  if (w * h > 24000000) throw Error('选区含效果边距超过 2400 万像素，请减小选区或距离。');
  const box = { x: (x - area.left) * scale, y: (y - area.top) * scale, w: width * scale, h: height * scale };
  // Cache the occupied source independently of the changing flight margins.
  // During a drag only resample the cached thumbnail into the new rectangle.
  const stable = preview && p.impact && p.mode === 'shards' && (!selection || preview.canvas);
  const sample = async (layer) => {
    if (!stable) return read(layer);
    const crop = frame(
      doc,
      { left: x, top: y, right: x + width, bottom: y + height },
      { ...preview, canvas: false },
    );
    const bytes = await crop.read(layer);
    const src = layer ? new Uint32Array(bytes.buffer) : bytes;
    const out = layer ? new Uint32Array(w * h) : new Uint8Array(w * h);
    const left = Math.round(box.x),
      right = Math.min(w, Math.round(box.x + box.w));
    const bottom = Math.min(h, Math.round(box.y + box.h));
    for (let j = Math.round(box.y); j < bottom; j++) {
      const row = Math.min(crop.h - 1, Math.floor(((j + 0.5 - box.y) * crop.h) / box.h)) * crop.w;
      for (let i = left; i < right; i++) {
        out[j * w + i] = src[row + Math.min(crop.w - 1, Math.floor(((i + 0.5 - box.x) * crop.w) / box.w))];
      }
    }
    return new Uint8Array(out.buffer);
  };
  const mask = selection
    ? preview
      ? await sample()
      : await readPixels(doc, true, area, undefined, !!source)
    : new Uint8Array(w * h).fill(255);
  const src = preview
    ? await sample(source)
    : !source && only && p.mode === 'pulse'
      ? null
      : await readPixels(doc, false, area, source?.id);
  if (preview?.original) return { w, h, pixels: src, box };
  if (source) {
    for (let i = 0; i < mask.length; i++) mask[i] = Math.round((mask[i] * src[i * 4 + 3]) / 255);
    if (!mask.some(Boolean)) throw Error('破碎范围内没有像素，请检查素材与选区。');
  }
  if (ctx.isCancelled) return;
  const result = pixels(src, mask, w, h, box, p, only);
  if (ctx.isCancelled) return;
  if (source && !result.some((v, i) => i % 4 === 3 && v))
    throw Error('效果超出画布或没有碎片，请调整方向或范围。');
  if (preview) {
    if (preview.canvas) return { w, h, pixels: result, hide: !selection && !only ? [source] : [] };
    // A selection or effects-only output leaves the source visible in PS.
    if ((only || selection) && source?.visible) return { w, h, pixels: src, front: result, box };
    return { w, h, pixels: result, box };
  }
  const label = { pulse: '轮廓扩散', shards: '定向破碎', trail: '取色拖尾' }[p.mode];
  await writePixels(
    ctx,
    doc,
    area,
    result,
    'VecForge · ' + label + (only ? ' · 特效' : ' · 合成'),
    source &&
      (async (output) => {
        await output.move(source, constants.ElementPlacement.PLACEBEFORE);
        if (!selection && !only) source.visible = false;
      }),
  );
}

export const sliders = [
  ['angle', '方向 °', -180, 180],
  ['length', '飞散或拖尾距离 %', 1, 85],
  ['count', '碎片或拖尾密度', 12, 480],
  ['start', '起碎点 %', 0, 90],
  ['spread', '散开或收尖 %', 0, 100],
  ['turn', '旋转 °', 0, 180],
  ['seed', '随机种子', 1, 999],
  ['bands', '扩散层数', 1, 10],
  ['gap', '扩散间距 %', 1, 10],
  ['width', '扩散线宽 %', 5, 100],
  ['fade', '渐隐 %', 0, 100],
];

export async function openBurst() {
  let dialog;
  try {
    if (!app.documents.length || !app.activeDocument.selection?.bounds)
      throw Error('请先打开图片并建立局部选区。');
    dialog = document.createElement('dialog');
    dialog.innerHTML =
      '<sp-heading size="S">VecForge · 轮廓与破碎</sp-heading>' +
      '<sp-radio-group column><sp-radio value="triangle" checked>三角破碎</sp-radio><sp-radio value="block">方块破碎</sp-radio><sp-radio value="strip">横切片</sp-radio><sp-radio value="trail">取色拖尾</sp-radio><sp-radio value="pulse">轮廓扩散</sp-radio></sp-radio-group>' +
      '<div style="height:320px;width:400px;overflow:auto">' +
      sliders
        .map(
          ([key, label, min, max]) =>
            `<sp-slider style="width:360px;margin-bottom:8px" id="${key}" min="${min}" max="${max}" value="${preset[key]}"><sp-label slot="label">${label}</sp-label></sp-slider>`,
        )
        .join('') +
      '</div><footer><sp-button id="cancel">取消</sp-button><sp-button id="only">仅特效</sp-button><sp-button id="full" variant="cta">完整效果</sp-button></footer>';
    document.body.appendChild(dialog);
    let request;
    for (const id of ['cancel', 'only', 'full'])
      document.getElementById(id).addEventListener('click', () => {
        if (id !== 'cancel') {
          const type = Array.from(dialog.querySelectorAll('sp-radio'))
            .find((r) => r.checked)
            ?.getAttribute('value');
          const p = { ...preset };
          if (type === 'pulse' || type === 'trail') p.mode = type;
          else p.kind = type || 'triangle';
          for (const [key, , min, max] of sliders) {
            const n = Number(document.getElementById(key).value);
            if (Number.isFinite(n)) p[key] = Math.round(Math.min(max, Math.max(min, n)));
          }
          request = { p, only: id === 'only' };
        }
        dialog.close();
      });
    await dialog.showModal();
    if (request)
      await core.executeAsModal((ctx) => apply(ctx, request.p, request.only), {
        commandName: 'VecForge Burst',
      });
  } catch (e) {
    await app.showAlert('VecForge Burst · ' + (e.message || String(e)));
  } finally {
    if (dialog?.parentNode) dialog.parentNode.removeChild(dialog);
  }
}
