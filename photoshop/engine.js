import { frame } from './preview';
import { defaults, field, render } from '../src/glass/optics';
const { app, core, imaging, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const sRGB = 'sRGB IEC61966-2.1';

const pixelLimit = 24_000_000;
function region(doc, shape, pass, p, silhouette) {
  const { width, height } = doc;
  if (!silhouette && width * height <= pixelLimit) return { left: 0, top: 0, right: width, bottom: height };
  if (!silhouette && shape !== 'selection')
    throw Error('整图超过 2400 万像素，请画局部选区并选择「当前选区」。');
  const bounds = silhouette ? silhouette.boundsNoEffects || silhouette.bounds : doc.selection?.bounds;
  if (!bounds) throw Error('请先建立局部选区。大图选区需要 Photoshop 25.0 或更高版本。');
  const left = Math.max(0, Math.floor(bounds.left)),
    top = Math.max(0, Math.floor(bounds.top));
  const right = Math.min(width, Math.ceil(bounds.right)),
    bottom = Math.min(height, Math.ceil(bounds.bottom));
  const scale = Math.min(right - left, bottom - top);
  if (!(scale > 0)) throw Error('选区需要位于画布内。');
  // Include displaced samples, two blur passes and shadow falloff.
  const warp = Math.abs(p.bend) * (1 + p.dispersion) + 2 * p.frost;
  const margin = pass === 'rim' ? 0.01 : Math.max(warp, p.shadow ? 0.23 : 0.01);
  const pad = Math.ceil(scale * margin) + 4;
  const area = {
    left: Math.max(0, left - pad),
    top: Math.max(0, top - pad),
    right: Math.min(width, right + pad),
    bottom: Math.min(height, bottom + pad),
  };
  const w = area.right - area.left,
    h = area.bottom - area.top;
  if (w * h > pixelLimit)
    throw Error('选区含效果边距为 ' + w + ' × ' + h + '，超过 2400 万像素，请缩小选区。');
  return { ...area, scale };
}

export async function readPixels(doc, selection, area, layerID, allowFull = false, preserveAlpha = false) {
  const { left: x0, top: y0, right, bottom } = area;
  const w = right - x0,
    h = bottom - y0;
  const options = { documentID: doc.id, sourceBounds: { left: x0, top: y0, right, bottom } };
  const result = selection
    ? await imaging.getSelection(options)
    : await imaging.getPixels({
        ...options,
        colorSpace: 'RGB',
        colorProfile: sRGB,
        componentSize: 8,
        ...(layerID == null ? { applyAlpha: !preserveAlpha } : { layerID, applyAlpha: false }),
      });
  const image = result.imageData;
  if (!image) throw Error(selection ? '请先建立选区。' : '文档没有可读取的像素。');
  try {
    const data = await image.getData({ chunky: true });
    const { left, top } = result.sourceBounds;
    const { width, height, components: n } = image;
    if ((!selection && n < 3) || data.BYTES_PER_ELEMENT !== 1) throw Error('请使用 8 位 RGB 文档。');
    // Photoshop trims empty margins. Restore full document coordinates before sampling.
    const out = new Uint8Array(w * h * (selection ? 1 : 4));
    let inside = false,
      outside = width * height < w * h;
    if (!selection && layerID == null && !preserveAlpha) out.fill(255);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * n,
          j = (top - y0 + y) * w + left - x0 + x;
        if (selection) {
          out[j] = data[i];
          if (data[i] >= 128) inside = true;
          else outside = true;
        } else {
          out[4 * j + 3] = n === 4 ? data[i + 3] : 255;
          out[4 * j] = data[i];
          out[4 * j + 1] = data[i + 1];
          out[4 * j + 2] = data[i + 2];
        }
      }
    if (selection && (!inside || (!outside && !allowFull))) throw Error('请先建立局部选区，不能全选或留空。');
    return out;
  } finally {
    image.dispose();
  }
}

export async function generate(ctx, pass, shape, p, { silhouette, source, existing } = {}, preview) {
  if (!app.documents.length) throw Error('请先打开文档。');
  const doc = app.activeDocument;
  if (doc.mode !== constants.DocumentMode.RGB || doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT)
    throw Error('请使用 RGB、8 位/通道的文档。');
  const area = region(doc, shape, pass, p, silhouette);
  if (shape === 'selection' && (source || preview) && !doc.selection?.bounds)
    throw Error('请先在 PS 里建立选区，或改用图层轮廓。');
  // Selection glass refracts the visible composite. No separate background
  // layer has to be bound; 'visible' is the cache key used for that sample.
  const backdrop =
    source || (shape === 'selection' && pass === 'layer' ? { composite: true, id: 'visible', bounds: area } : undefined);
  const layerID = (layer) => (layer?.composite ? null : layer?.id);
  const { w, h, read, scale } = frame(doc, area, preview);
  const sample = (layer) => (preview ? read(layer) : readPixels(doc, false, area, layerID(layer)));
  if (preview?.original) return { w, h, pixels: await read(backdrop || silhouette) };
  let history = null,
    wasVisible = true,
    committed = false;
  if (existing && !preview) {
    history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: 'VecForge · 更新液态玻璃' });
    wasVisible = existing.visible;
    existing.visible = false;
  }
  try {
    let mask = shape === 'selection' ? (preview ? await read() : await readPixels(doc, true, area)) : undefined;
    if (mask && preview && (!mask.some((a) => a >= 128) || !mask.some((a) => a < 128)))
      throw Error('请先建立局部选区，不能全选或留空。');
    if (silhouette) {
      const pixels = await sample(silhouette);
      mask = new Uint8Array(w * h);
      for (let i = 0; i < mask.length; i++) mask[i] = pixels[4 * i + 3];
      if (!mask.some((a) => a >= 128) || !mask.some((a) => a < 128))
        throw Error('请选择带透明轮廓的文字或图形层。');
    }
    const src = pass === 'layer' ? await sample(backdrop) : new Uint8Array(0);
    if (backdrop && pass === 'layer') {
      for (let i = 0; i < src.length; i += 4) {
        const alpha = src[i + 3] / 255;
        src[i + 3] = 255;
        for (let c = 0; c < 3; c++) src[i + c] = Math.round(src[i + c] * alpha + 255 * (1 - alpha));
      }
    }
    if (ctx.isCancelled) return;
    const rgba = render(
      src,
      w,
      h,
      field(w, h, p, shape, mask),
      p,
      pass,
      area.scale ? area.scale * scale : undefined,
    );
    if (preview?.canvas)
      return {
        w,
        h,
        pixels: rgba,
        hide: existing ? [existing] : silhouette && pass === 'layer' ? [silhouette] : [],
      };
    if (preview) return pass === 'layer' ? { w, h, pixels: src, front: rgba } : { w, h, pixels: rgba };
    if (ctx.isCancelled) return;
    const name = pass === 'layer' ? 'VecForge · 液态玻璃' : 'VecForge · 透明质感';
    const anchor = silhouette ?? source;
    await writePixels(
      ctx,
      doc,
      area,
      rgba,
      name,
      !existing &&
        anchor &&
        (async (output) => {
          await output.move(anchor, constants.ElementPlacement.PLACEBEFORE);
          if (silhouette && pass === 'layer') silhouette.visible = false;
        }),
      existing,
    );
    if (existing) existing.visible = wasVisible;
    committed = !ctx.isCancelled;
  } finally {
    if (history != null) {
      if (existing && existing.visible !== wasVisible) existing.visible = wasVisible;
      await ctx.hostControl.resumeHistory(history, committed);
    }
  }
}

export async function writePixels(ctx, doc, area, rgba, name, arrange, existing) {
  const w = area.right - area.left,
    h = area.bottom - area.top;
  const data = await imaging.createImageDataFromBuffer(new Uint8Array(rgba.buffer), {
    width: w,
    height: h,
    components: 4,
    chunky: true,
    colorSpace: 'RGB',
    colorProfile: sRGB,
  });
  try {
    // An in-place refresh already owns the history suspension, including visibility.
    const history = existing ? null : await ctx.hostControl.suspendHistory({ documentID: doc.id, name });
    let success = false;
    try {
      const layer = existing || (await doc.createLayer({ name }));
      await imaging.putPixels({
        documentID: doc.id,
        layerID: layer.id,
        imageData: data,
        targetBounds: { left: area.left, top: area.top },
        replace: true,
        commandName: name,
      });
      if (arrange && !ctx.isCancelled) await arrange(layer);
      success = !ctx.isCancelled;
    } finally {
      if (!existing) await ctx.hostControl.resumeHistory(history, success);
    }
  } finally {
    data.dispose();
  }
}

export function parameters(selectedShape, values) {
  const shape =
    selectedShape ??
    Array.from(document.querySelectorAll('sp-radio'))
      .find((r) => r.checked)
      ?.getAttribute('value');
  if (!shape) throw Error('请选择形状。');
  const p = { ...defaults, x: 0.5, y: 0.5 };
  for (const key of ['size', 'bend', 'depth', 'frost', 'dispersion', 'light', 'shine', 'shadow']) {
    const value = Number(values ? values[key] : el(key).value);
    if (!Number.isFinite(value)) throw Error('参数读取失败 ' + key);
    p[key] = value / (key === 'light' ? 1 : key === 'frost' ? 1000 : 100);
  }
  return { shape, p };
}

export async function run(pass, { shape, p }) {
  return core.executeAsModal(
    async (ctx) => {
      await generate(ctx, pass, shape, p);
      return !ctx.isCancelled;
    },
    { commandName: 'VecForge Glass' },
  );
}
