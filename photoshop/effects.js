import { chrome, deform, initial, styles, finishes } from '../src/effects/kernel';
import { readPixels, writePixels } from './engine';
const { app, core, constants } = require('photoshop');
const names = ['水波置换', 'MAP 图层置换', '液态金属', '动态文字'];

async function apply(ctx, mode, p) {
  const doc = app.activeDocument,
    layer = doc.activeLayers[0];
  if (
    doc.mode !== constants.DocumentMode.RGB ||
    doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT
  )
    throw Error('请使用 RGB 8 位文档。');
  if (!layer) throw Error('请选择原图层。');
  const selection = doc.selection?.bounds;
  const b = selection || layer.boundsNoEffects || layer.bounds;
  const x = Math.max(0, Math.floor(b.left)),
    y = Math.max(0, Math.floor(b.top));
  const width = Math.min(doc.width, Math.ceil(b.right)) - x,
    height = Math.min(doc.height, Math.ceil(b.bottom)) - y;
  if (!(width > 0 && height > 0)) throw Error('图层没有可处理区域。');
  const extra =
    mode === 3 ? Math.ceil(height * 0.8) : mode === 2 ? 2 : Math.ceil(Math.min(width, height) * 0.24);
  const area = {
    left: Math.max(0, x - (mode === 3 ? 0 : extra)),
    right: Math.min(doc.width, x + width + (mode === 3 ? 0 : extra)),
    top: Math.max(0, y - extra),
    bottom: Math.min(doc.height, y + height + extra),
  };
  const w = area.right - area.left,
    h = area.bottom - area.top;
  if (w * h > 24000000) throw Error('含边距超过 2400 万像素，请缩小选区。');
  let map;
  if (mode === 1) {
    const target = Array.from(doc.layers).find((l) => l.name === 'MAP' && l.id !== layer.id);
    if (!target) throw Error('请在顶层放一张名为 MAP 的置换图，选中原图层再运行。');
    map = await readPixels(doc, false, area, target.id);
  }
  const src = await readPixels(doc, false, area, layer.id);
  const mask = selection ? await readPixels(doc, true, area, undefined, true) : undefined;
  const alpha = mode === 2 ? new Uint8Array(w * h) : null;
  let inside = false,
    outside = false;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4 + 3;
    if (mask) src[k] = Math.round((src[k] * mask[i]) / 255);
    if (alpha) alpha[i] = src[k];
    if (src[k] >= 128) inside = true;
    else outside = true;
  }
  if (!inside) throw Error('没有找到不透明内容，请检查选区和图层。');
  if (alpha && !outside) throw Error('金属效果需要透明轮廓或局部选区。');
  if (ctx.isCancelled) return;
  const out = alpha
    ? chrome(alpha, w, h, p)
    : deform(src, w, h, p, mode === 3, map, { x: x - area.left, y: y - area.top, w: width, h: height });
  if (!ctx.isCancelled) await writePixels(ctx, doc, area, out, 'VecForge · ' + names[mode]);
}

export async function openEffects() {
  let dialog;
  try {
    if (!app.documents.length) throw Error('请先打开文档。');
    dialog = document.createElement('dialog');
    const sliders = [
      ['amount', '强度 %', -95, 95],
      ['cycles', '周期', 1, 12],
      ['phase', '相位 °', 0, 360],
      ['angle', '置换方向 / 金属光向 °', -180, 180],
      ['bevel', '金属倒角 %', 1, 25],
      ['contrast', '金属对比度 %', 50, 180],
    ];
    const group = (id, items) =>
      `<sp-radio-group column id="${id}">${items.map((v, i) => `<sp-radio value="${i}" ${i ? '' : 'checked'}>${v}</sp-radio>`).join('')}</sp-radio-group>`;
    dialog.innerHTML =
      '<sp-heading size="S">VecForge · 变形与材质</sp-heading>' +
      group('mode', names) +
      '<div style="height:360px;width:410px;overflow:auto">' +
      sliders
        .map(
          ([key, label, min, max]) =>
            `<sp-slider style="width:370px;margin-bottom:8px" id="${key}" min="${min}" max="${max}" value="${initial[key]}"><sp-label slot="label">${label}</sp-label></sp-slider>`,
        )
        .join('') +
      '<sp-body>金属材质</sp-body>' +
      group('finish', finishes) +
      '<sp-body>文字样式</sp-body>' +
      group('style', styles) +
      '</div>' +
      '<footer><sp-button id="cancel">取消</sp-button><sp-button id="apply" variant="cta">生成新图层</sp-button></footer>';
    document.body.appendChild(dialog);
    const el = (id) => document.getElementById(id);
    const choice = (id) =>
      Number(
        Array.from(el(id).querySelectorAll('sp-radio'))
          .find((r) => r.checked)
          ?.getAttribute('value') || 0,
      );
    let request;
    el('cancel').addEventListener('click', () => dialog.close());
    el('apply').addEventListener('click', () => {
      const p = { ...initial, finish: choice('finish'), style: choice('style') };
      for (const [key, , min, max] of sliders) {
        const v = Number(el(key).value);
        if (Number.isFinite(v)) p[key] = Math.round(Math.min(max, Math.max(min, v)));
      }
      request = { mode: choice('mode'), p };
      dialog.close();
    });
    await dialog.showModal();
    if (request)
      await core.executeAsModal((ctx) => apply(ctx, request.mode, request.p), {
        commandName: 'VecForge Effects',
      });
  } catch (e) {
    await app.showAlert('VecForge Effects · ' + (e.message || String(e)));
  } finally {
    if (dialog?.parentNode) dialog.parentNode.removeChild(dialog);
  }
}
