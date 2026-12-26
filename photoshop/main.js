import { defaults, field, render } from '../src/glass/optics';
const { app, core, imaging, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const sRGB = 'sRGB IEC61966-2.1';

async function readPixels(doc, selection) {
  const { width: w, height: h } = doc;
  const options = { documentID: doc.id, sourceBounds: { left: 0, top: 0, right: w, bottom: h } };
  const result = selection
    ? await imaging.getSelection(options)
    : await imaging.getPixels({
        ...options,
        colorSpace: 'RGB',
        colorProfile: sRGB,
        componentSize: 8,
        applyAlpha: true,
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
    if (!selection) out.fill(255);
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * n,
          j = (top + y) * w + left + x;
        if (selection) {
          out[j] = data[i];
          if (data[i] >= 128) inside = true;
          else outside = true;
        } else {
          out[4 * j] = data[i];
          out[4 * j + 1] = data[i + 1];
          out[4 * j + 2] = data[i + 2];
        }
      }
    if (selection && (!inside || !outside)) throw Error('请先建立局部选区，不能全选或留空。');
    return out;
  } finally {
    image.dispose();
  }
}

async function generate(ctx, pass, shape, p) {
  if (!app.documents.length) throw Error('请先打开文档。');
  const doc = app.activeDocument,
    w = doc.width,
    h = doc.height;
  if (
    doc.mode !== constants.DocumentMode.RGB ||
    doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT
  )
    throw Error('请使用 RGB、8 位/通道的文档。');
  if (w * h > 12000000) throw Error('超过 1200 万像素，请先缩小文档副本。');
  const mask = shape === 'selection' ? await readPixels(doc, true) : undefined;
  const src = pass === 'layer' ? await readPixels(doc, false) : new Uint8Array(w * h * 4);
  if (ctx.isCancelled) return;
  const rgba = render(src, w, h, field(w, h, p, shape, mask), p, pass);
  if (ctx.isCancelled) return;
  const data = await imaging.createImageDataFromBuffer(new Uint8Array(rgba.buffer), {
    width: w,
    height: h,
    components: 4,
    chunky: true,
    colorSpace: 'RGB',
    colorProfile: sRGB,
  });
  const name = pass === 'layer' ? 'VecForge · 液态玻璃' : 'VecForge · 透明质感';
  try {
    const history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name });
    let success = false;
    try {
      const layer = await doc.createLayer({ name });
      await imaging.putPixels({
        documentID: doc.id,
        layerID: layer.id,
        imageData: data,
        targetBounds: { left: 0, top: 0 },
        replace: true,
        commandName: name,
      });
      success = !ctx.isCancelled;
    } finally {
      await ctx.hostControl.resumeHistory(history, success);
    }
  } finally {
    data.dispose();
  }
}

let running = false;
async function apply(pass) {
  if (running) return;
  running = true;
  el('layer').disabled = el('rim').disabled = true;
  try {
    const shape = Array.from(document.querySelectorAll('sp-radio'))
      .find((r) => r.checked)
      ?.getAttribute('value');
    if (!shape) throw Error('请选择形状。');
    const p = { ...defaults, x: 0.5, y: 0.5 };
    for (const key of ['size', 'bend', 'depth', 'frost', 'dispersion', 'light', 'shine', 'shadow']) {
      const value = Number(el(key).value);
      if (!Number.isFinite(value)) throw Error('参数读取失败 ' + key);
      p[key] = value / (key === 'light' ? 1 : key === 'frost' ? 1000 : 100);
    }
    el('status').textContent = '正在读取文档并计算玻璃…';
    await core.executeAsModal(
      async (ctx) => {
        await generate(ctx, pass, shape, p);
        el('status').textContent = ctx.isCancelled
          ? '已取消'
          : '已生成新图层。再次折射前请先隐藏或撤销本次结果。';
      },
      { commandName: 'VecForge Glass' },
    );
  } catch (e) {
    console.error(e);
    el('status').textContent = '生成失败 · ' + (e.message || String(e));
  } finally {
    running = false;
    el('layer').disabled = el('rim').disabled = false;
  }
}
for (const id of ['layer', 'rim']) el(id).addEventListener('click', () => apply(id));
