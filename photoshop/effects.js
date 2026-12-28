import { frame, livePreview } from './preview';
import { interact, interactionDefaults, passes, tints } from './interaction';
import { screenPixels, screenDefaults } from './screen';
import { pair, wrapStrip, wrapDefaults } from './wrap';
import { chrome, deform, initial, styles, finishes } from '../src/effects/kernel';
import { readPixels, writePixels } from './engine';
const { app, core, constants } = require('photoshop');
export const names = [
  '水波置换',
  'MAP 图层置换',
  '液态金属',
  '动态文字',
  '立绘绕字',
  '线描与网点',
  '人物与背景',
];

async function composite(ctx, doc, p, preview, inputs) {
  const { front, source } = inputs ?? pair(doc);
  if (!source.visible && !preview?.canvas) throw Error('请显示下层背景。');
  const selection = doc.selection?.bounds;
  const bounds = [front, source].map((l) => l.boundsNoEffects || l.bounds);
  const pad = selection ? 2 * p.reachPx + 4 : 0;
  const area = {
    left: Math.max(0, Math.floor(selection ? selection.left - pad : Math.min(...bounds.map((b) => b.left)))),
    top: Math.max(0, Math.floor(selection ? selection.top - pad : Math.min(...bounds.map((b) => b.top)))),
    right: Math.min(
      doc.width,
      Math.ceil(selection ? selection.right + pad : Math.max(...bounds.map((b) => b.right))),
    ),
    bottom: Math.min(
      doc.height,
      Math.ceil(selection ? selection.bottom + pad : Math.max(...bounds.map((b) => b.bottom))),
    ),
  };
  // A large opaque backing layer need not force a full-document read.
  const cropped = !selection && (area.right - area.left) * (area.bottom - area.top) > 24000000;
  if (cropped) {
    const margin = 2 * p.reachPx + 4;
    area.left = Math.max(area.left, Math.floor(bounds[0].left) - margin);
    area.top = Math.max(area.top, Math.floor(bounds[0].top) - margin);
    area.right = Math.min(area.right, Math.ceil(bounds[0].right) + margin);
    area.bottom = Math.min(area.bottom, Math.ceil(bounds[0].bottom) + margin);
  }
  const { w, h, scale, read } = frame(doc, area, preview);
  if (w <= 0 || h <= 0 || w * h > 24000000)
    throw Error('处理区域需在画布内，含边距不超过 2400 万像素。请缩小选区。');
  if (preview && !preview.canvas) {
    const bg = await read(source),
      fg = await read(front);
    if (preview.original) return { w, h, pixels: bg, front: fg };
    const pixels = interact(bg, fg, w, h, { ...p, reachPx: Math.max(1, p.reachPx * scale) });
    if (selection) {
      const mask = await read();
      for (let i = 0; i < w * h; i++) {
        const a = mask[i] / 255,
          k = 4 * i,
          alpha = fg[k + 3] / 255;
        for (let c = 0; c < 3; c++)
          pixels[k + c] = a * pixels[k + c] + (1 - a) * (fg[k + c] * alpha + bg[k + c] * (1 - alpha));
      }
    }
    return { w, h, pixels };
  }
  const bg = preview ? await read(source) : await readPixels(doc, false, area, source.id);
  const fg = preview ? await read(front) : await readPixels(doc, false, area, front.id);
  const mask = selection
    ? preview
      ? await read()
      : await readPixels(doc, true, area, undefined, true)
    : null;
  if (ctx.isCancelled) return;
  const result = interact(
    bg,
    fg,
    w,
    h,
    preview ? { ...p, reachPx: Math.max(1, p.reachPx * scale) } : p,
    mask,
  );
  let transparent = false,
    content = false;
  for (let i = 0; i < w * h; i++) {
    if (mask && !mask[i]) continue;
    if (fg[4 * i + 3]) content = true;
    if (bg[4 * i + 3] < 255 || result[4 * i + 3] < (mask ? mask[i] : 255)) transparent = true;
  }
  if (!content) throw Error('选区内没有人物，请让选区覆盖人物边缘。');
  if ((mask || cropped) && transparent) throw Error('局部合成需要不透明背景，请补齐下层底色或缩小选区。');
  if (ctx.isCancelled) return;
  if (preview) return { w, h, pixels: result, hide: transparent ? [front, source] : [] };
  await writePixels(ctx, doc, area, result, 'VecForge · 人物与背景 · ' + passes[p.pass], async (layer) => {
    await layer.move(front, constants.ElementPlacement.PLACEBEFORE);
    if (transparent) {
      front.visible = false;
      source.visible = false;
    }
  });
}

export async function apply(ctx, mode, p, preview, inputs) {
  const doc = app.activeDocument,
    layers = mode === 4 ? (inputs ?? pair(doc)) : null,
    layer = inputs?.source ?? layers?.source ?? doc.activeLayers[0];
  if (doc.mode !== constants.DocumentMode.RGB || doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT)
    throw Error('请使用 RGB 8 位文档。');
  if (mode === 6) return composite(ctx, doc, p, preview, inputs);
  if (!layer) throw Error('请选择原图层。');
  const arrange = inputs ? (output) => output.move(layer, constants.ElementPlacement.PLACEBEFORE) : undefined;
  const selection = doc.selection?.bounds;
  const b = selection || layer.boundsNoEffects || layer.bounds;
  const x = Math.max(0, Math.floor(b.left)),
    y = Math.max(0, Math.floor(b.top));
  const width = Math.min(doc.width, Math.ceil(b.right)) - x,
    height = Math.min(doc.height, Math.ceil(b.bottom)) - y;
  if (!(width > 0 && height > 0)) throw Error('图层没有可处理区域。');
  const extra =
    mode === 5
      ? 0
      : layers
        ? Math.ceil((height * Math.abs(p.lift)) / 100) + 2
        : mode === 3
          ? Math.ceil(height * 0.8)
          : mode === 2
            ? 2
            : Math.ceil(Math.min(width, height) * 0.24);
  const area = {
    left: Math.max(0, x - (layers || mode === 3 ? 0 : extra)),
    right: Math.min(doc.width, x + width + (layers || mode === 3 ? 0 : extra)),
    top: Math.max(0, y - (layers && p.lift < 0 ? 0 : extra)),
    bottom: Math.min(doc.height, y + height + (layers && p.lift >= 0 ? 0 : extra)),
  };
  // Keep the preview framing fixed while dragging the wrap height.
  if (preview && !preview.canvas && layers && inputs) {
    const margin = Math.ceil(height * 1.5) + 2;
    area.top = Math.max(0, y - margin);
    area.bottom = Math.min(doc.height, y + height + margin);
  }
  const { w, h, scale, read } = frame(doc, area, preview);
  if (w * h > 24000000) throw Error('含边距超过 2400 万像素，请缩小选区。');
  let map;
  if (mode === 1) {
    const target = inputs?.map ?? Array.from(doc.layers).find((l) => l.name === 'MAP' && l.id !== layer.id);
    if (!target) throw Error('请在顶层放一张名为 MAP 的置换图，选中原图层再运行。');
    map = preview ? await read(target) : await readPixels(doc, false, area, target.id);
  }
  const src = preview ? await read(layer) : await readPixels(doc, false, area, layer.id);
  const mask = selection
    ? preview
      ? await read()
      : await readPixels(doc, true, area, undefined, true)
    : undefined;
  const alpha = mode === 2 ? new Uint8Array(w * h) : null;
  let inside = false,
    outside = false;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4 + 3;
    if (mask) src[k] = Math.round((src[k] * mask[i]) / 255);
    if (alpha) alpha[i] = src[k];
    if (src[k] >= (alpha ? 128 : 1)) inside = true;
    else outside = true;
  }
  if (!inside) throw Error('没有找到可处理的内容，请检查选区和图层透明度。');
  if (alpha && !outside) throw Error('金属效果需要透明轮廓或局部选区。');
  if (preview?.original) return { w, h, pixels: src, front: layers ? await read(layers.front) : undefined };
  if (ctx.isCancelled) return;
  if (mode === 5) {
    const result = screenPixels(src, w, h, area.left * scale, area.top * scale, {
      ...p,
      pitch: p.pitch * scale,
    });
    if (preview) return { w, h, pixels: result, white: p.paper !== 1 };
    if (!result.some((v, i) => i % 4 === 3 && v)) throw Error('没有生成可见纹理，请切换黑线或白线。');
    if (!ctx.isCancelled) await writePixels(ctx, doc, area, result, 'VecForge · ' + names[mode], arrange);
    return;
  }
  const box = {
    x: Math.round((x - area.left) * scale),
    y: Math.min(h - 1, Math.round((y - area.top) * scale)),
    w: Math.max(1, Math.round(width * scale)),
    h: Math.max(1, Math.round(height * scale)),
  };
  if (layers) {
    const silhouette = preview
      ? await read(layers.front)
      : await readPixels(doc, false, area, layers.front.id);
    const result = wrapStrip(src, silhouette, w, h, box.y, Math.min(box.h, h - box.y), p);
    if (preview?.canvas) return { w, h, pixels: result, hide: selection ? [] : [layer] };
    if (preview) return { w, h, pixels: result, front: silhouette };
    if (ctx.isCancelled) return;
    if (!result.some((value, index) => index % 4 === 3 && value))
      throw Error('变形结果超出画布，请减小弧高或移动素材。');
    await writePixels(ctx, doc, area, result, 'VecForge · 立绘绕字', async (output) => {
      await output.move(layers.front, constants.ElementPlacement.PLACEAFTER);
      if (!selection) layer.visible = false;
    });
    return;
  }
  const out = alpha ? chrome(alpha, w, h, p) : deform(src, w, h, p, mode === 3, map, box);
  // A transformed layer composited over its source leaves the old glyphs visible.
  const replace = inputs && !selection && mode !== 2;
  if (preview) return { w, h, pixels: out, hide: replace ? [layer] : [] };
  if (ctx.isCancelled) return;
  if (!out.some((value, i) => i % 4 === 3 && value))
    throw Error('变形结果超出画布，请减小强度或移动素材。');
  await writePixels(ctx, doc, area, out, 'VecForge · ' + names[mode], replace ? async (output) => {
    await arrange(output);
    layer.visible = false;
  } : arrange);
}

export const recipes = [
  ['轻柔', { reachPx: 95, sun: -135, glow: 40, cast: 34, drift: 12, bleed: 25 }],
  ['竞速', { reachPx: 195, sun: -135, glow: 98, cast: 79, drift: 56, bleed: 73 }],
  ['下沉', { reachPx: 165, sun: -45, glow: 75, cast: 60, drift: -42, bleed: 50 }],
];
export const interaction = [
  ['reachPx', '影响范围 px', 5, 1200],
  ['sun', '光源方向 °', -180, 180],
  ['glow', '轮廓光 %', 0, 100],
  ['cast', '投影 %', 0, 100],
  ['drift', '背景弯曲 % · 正上负下', -90, 90],
  ['bleed', '边缘融合 %', 0, 100],
];
export const screens = [
  ['pitch', '间距 px', 3, 150],
  ['tilt', '角度 °', -90, 90],
  ['tone', '明暗对比 %', 10, 250],
];
export const controls = [
  ['lift', '弧高 % · 正向上，负向下', -150, 150],
  ['lead', '提前距离 % · 越大越早起弯', 10, 600],
  ['curve', '弧线收紧 · 越大越贴近边缘', 0, 100],
  ['squeeze', '近处压扁 %', 0, 70],
];
export const sliders = [
  ['amount', '强度 %', -95, 95],
  ['cycles', '周期', 1, 12],
  ['phase', '相位 °', 0, 360],
  ['angle', '置换方向 / 金属光向 °', -180, 180],
  ['bevel', '金属倒角 %', 1, 25],
  ['contrast', '金属对比度 %', 50, 180],
];

export async function openEffects() {
  let dialog, preview;
  try {
    if (!app.documents.length) throw Error('请先打开文档。');
    dialog = document.createElement('dialog');
    const group = (id, items) =>
      `<sp-radio-group column id="${id}">${items.map((v, i) => `<sp-radio value="${id === 'mode' ? names.indexOf(v) : i}" ${i ? '' : 'checked'}>${v}</sp-radio>`).join('')}</sp-radio-group>`;
    const render = (list, values) =>
      list
        .map(
          ([key, label, min, max]) =>
            `<sp-slider style="width:370px;margin-bottom:8px" id="${key}" min="${min}" max="${max}" value="${values[key]}"><sp-label slot="label">${label}</sp-label></sp-slider>`,
        )
        .join('');
    dialog.innerHTML =
      '<sp-heading size="S">VecForge · 变形与材质</sp-heading>' +
      '<div style="display:flex;flex-direction:row"><div style="width:420px">' +
      group('mode', [names[6], names[4], names[5], ...names.slice(0, 4)]) +
      '<div style="height:300px;width:410px;overflow:auto">' +
      '<div id="interactionPanel"><sp-body>上层透明人物，下层背景。选中背景或同时选中相邻两层。综合模式叠加三种效果。</sp-body>' +
      '<div style="display:flex">' +
      recipes.map(([name], i) => `<sp-button id="recipe${i}">${name}</sp-button>`).join('') +
      '</div>' +
      group('pass', passes) +
      '<sp-body>轮廓光颜色</sp-body>' +
      group('tint', tints) +
      render(interaction, interactionDefaults) +
      '</div>' +
      '<div id="wrapPanel" style="display:none"><sp-body>上层 B 透明立绘，下层 A 文字或图案。选 A 或同时选中两层。百分比以 A 高度为准。</sp-body>' +
      render(controls, wrapDefaults) +
      '<sp-body>无选区时自动隐藏原 A。有选区时保留原 A 可见。</sp-body></div>' +
      '<div id="screenPanel" style="display:none"><sp-body>选中立绘或照片。生成透明纹理后，隐藏原图查看。</sp-body>' +
      render(screens, screenDefaults) +
      group('pattern', ['平行线', '圆点', '交叉排线']) +
      group('paper', ['黑线 · 浅底', '白线 · 深底', '原图色 · 浅底']) +
      '</div>' +
      '<div id="classicPanel" style="display:none">' +
      render(sliders, initial) +
      '<sp-body>金属材质</sp-body>' +
      group('finish', finishes) +
      '<sp-body>文字样式</sp-body>' +
      group('style', styles) +
      '</div></div>' +
      '</div><div style="width:490px;margin-left:12px"><div style="height:370px;display:flex;align-items:center;justify-content:center;background-color:#222"><img id="previewImage" style="display:none"/></div><sp-body id="previewStatus">正在读取缩略图…</sp-body><sp-checkbox id="original">对比原图</sp-checkbox><sp-body>缩略图仅供参考，生成时使用原始分辨率。</sp-body></div></div>' +
      '<footer><sp-button id="cancel">取消</sp-button><sp-button id="apply" variant="cta">生成新图层</sp-button></footer>';
    document.body.appendChild(dialog);
    const el = (id) => document.getElementById(id);
    const choice = (id) =>
      Number(
        Array.from(el(id).querySelectorAll('sp-radio'))
          .find((r) => r.checked)
          ?.getAttribute('value') || 0,
      );
    recipes.forEach(([, settings], i) => {
      el('recipe' + i).addEventListener?.('click', () => {
        for (const [key, value] of Object.entries(settings)) el(key).value = value;
        preview.update();
      });
    });
    el('mode').addEventListener?.('change', () => {
      const mode = choice('mode');
      el('interactionPanel').style.display = mode === 6 ? 'block' : 'none';
      el('wrapPanel').style.display = mode === 4 ? 'block' : 'none';
      el('screenPanel').style.display = mode === 5 ? 'block' : 'none';
      el('classicPanel').style.display = mode >= 4 ? 'none' : 'block';
    });
    let request;
    el('cancel').addEventListener('click', () => dialog.close());
    function parameters() {
      const p = {
        ...initial,
        ...wrapDefaults,
        ...screenDefaults,
        ...interactionDefaults,
        pass: choice('pass'),
        tint: choice('tint'),
        pattern: choice('pattern'),
        paper: choice('paper'),
        finish: choice('finish'),
        style: choice('style'),
      };
      for (const [key, , min, max] of [...sliders, ...controls, ...screens, ...interaction]) {
        const v = Number(el(key).value);
        if (Number.isFinite(v)) p[key] = Math.round(Math.min(max, Math.max(min, v)));
      }
      return { mode: choice('mode'), p };
    }
    preview = livePreview(el, async (state) => {
      const { mode, p } = parameters();
      return apply({}, mode, p, state);
    });
    for (const id of [
      'original',
      'mode',
      'pass',
      'tint',
      'pattern',
      'paper',
      'style',
      'finish',
      ...[...interaction, ...screens, ...controls, ...sliders].map(([key]) => key),
    ]) {
      for (const event of ['input', 'change']) el(id).addEventListener?.(event, preview.update);
    }
    el('apply').addEventListener('click', () => {
      request = parameters();
      dialog.close();
    });
    preview.update();
    await dialog.showModal();
    await preview.stop();
    if (request)
      await core.executeAsModal((ctx) => apply(ctx, request.mode, request.p), {
        commandName: 'VecForge Effects',
      });
  } catch (e) {
    await app.showAlert('VecForge Effects · ' + (e.message || String(e)));
  } finally {
    await preview?.stop();
    if (dialog?.parentNode) dialog.parentNode.removeChild(dialog);
  }
}
