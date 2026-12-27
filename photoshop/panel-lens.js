// Liquid glass workbench for the persistent UXP panel.
// Step 1 drops a cheap frosted-glass "appearance" layer (no refraction).
// The user moves / resizes it with Photoshop's own move tool or Ctrl+T.
// Step 2 bakes the real refraction into that same layer.
import { lens, position, canvas, glassAppearance } from './lens';
import { defaultGlass } from './glass-size';
import { maxRadius, radius } from './transform';
import { writePixels } from './engine';
import { defaults, glassSliders } from './studio-model';

const { constants } = require('photoshop');
const violet = '#c0afff',
  muted = '#acaabb',
  raised = '#2b2a36';
const row = 'display:flex;flex-direction:row;align-items:center;';
const center = row + 'justify-content:center;';
const card = 'border-radius:9px;';
const grow = 'flex:1;min-width:0;';
const small = 'font-size:11px;color:' + muted + ';';
const bold = 'font-weight:bold;';
const column = 'display:flex;flex-direction:column;';
const box = (content, style = '', id = '') =>
  `<div style="${style}"${id ? ' id="' + id + '"' : ''}>${content}</div>`;
const shapes = ['椭圆', '圆角矩形', '胶囊'];
const lookKeys = [
  'shape',
  'roundness',
  'cornerPx',
  'bend',
  'depth',
  'frost',
  'dispersion',
  'light',
  'shine',
  'shadow',
];

export function lensDefaults(doc, focus = canvas(doc)) {
  const width = focus.right - focus.left,
    height = focus.bottom - focus.top;
  const size = defaultGlass(width, height);
  const p = {
    ...defaults(7),
    shape: 5,
    pxWidth: size.width,
    pxHeight: size.height,
    roundness: 0,
    ...(size.scaled ? { autoScaled: true } : {}),
  };
  position(p, doc, focus.cx ?? focus.left + width / 2, focus.cy ?? focus.top + height / 2);
  return p;
}

export function createLensPanel(onChange) {
  let p = null,
    doc = null,
    docId = null,
    layerId = null,
    active = false,
    root = null,
    drag = null,
    sizeDirty = false;
  const el = (id) => document.getElementById(id);

  function locate(id) {
    const walk = (layers) => {
      for (const layer of Array.from(layers || [])) {
        if (!layer) continue;
        if (layer.id === id) return layer;
        if (layer.layers) {
          const hit = walk(layer.layers);
          if (hit) return hit;
        }
      }
      return null;
    };
    return walk(doc?.layers);
  }
  function layerBox(layer) {
    const b = layer.boundsNoEffects || layer.bounds || {};
    return {
      left: Math.round(b.left),
      top: Math.round(b.top),
      right: Math.round(b.right),
      bottom: Math.round(b.bottom),
    };
  }
  function infoText() {
    if (layerId == null) return '';
    const layer = locate(layerId);
    if (!layer) return '';
    const b = layerBox(layer);
    return (
      '当前外观：' +
      (b.right - b.left) +
      ' × ' +
      (b.bottom - b.top) +
      ' px，左上 ' +
      b.left +
      ', ' +
      b.top +
      ' · 在画布里拖动 / Ctrl+T 调整'
    );
  }

  function draw() {
    if (!active || !p || !root) return;
    drag = null;
    if (layerId != null && !locate(layerId)) layerId = null;
    const events = [];
    const btn = (id, label, fn, style = '') => {
      events.push([id, fn]);
      return box(label, 'cursor:pointer;' + style, id);
    };
    const chip = (id, label, fn, on = false) =>
      btn(
        id,
        label,
        fn,
        center +
          card +
          'padding:6px 6px;margin:2px;font-size:12px;flex-grow:1;' +
          (on ? 'background-color:' + violet + ';color:#20192f;' + bold : 'background-color:' + raised + ';color:#e3e0ef;'),
      );
    const change = () => {
      if (onChange) onChange();
    };
    const setShape = (i) => {
      p.shape = i + 5;
      p.roundness = i === 0 ? 0 : 45;
      if (p.shape === 6 && p.cornerPx == null) p.cornerPx = radius(p);
      draw();
      change();
    };
    const range = ([key, name, min, max]) => {
      const v = p[key];
      const set = (n) => {
        const value = Math.round(Math.max(min, Math.min(max, n)));
        p[key] = value;
        if (el('num' + key)) el('num' + key).textContent = String(value);
        if (el('bar' + key)) el('bar' + key).style.width = ((value - min) / (max - min)) * 100 + '%';
        change();
      };
      const step = (d) =>
        btn(
          (d < 0 ? 'minus' : 'plus') + key,
          d < 0 ? '−' : '+',
          () => set(p[key] + d),
          center + 'width:23px;height:22px;background-color:' + raised + ';border-radius:6px;',
        );
      const track = box(
        box(
          box(
            '',
            'height:5px;border-radius:3px;background-color:' +
              violet +
              ';width:' +
              ((v - min) / (max - min)) * 100 +
              '%;',
            'bar' + key,
          ),
          'height:5px;border-radius:3px;background-color:#41404e;width:100%;',
        ),
        center + grow + 'height:24px;cursor:pointer;margin:0 9px;',
        'track' + key,
      );
      events.push([
        'track' + key,
        (e) => {
          const rect = el('track' + key).getBoundingClientRect();
          if (!rect.width) return;
          drag = (x) => set(min + ((max - min) * (x - rect.left)) / rect.width);
          drag(e.clientX);
        },
        'pointerdown',
      ]);
      return box(
        box(box(name, grow + 'font-size:12px;') + box(v, bold + 'color:' + violet + ';', 'num' + key), row) +
          box(step(-1) + track + step(1), row + 'margin-top:3px;'),
        column + 'margin-top:9px;',
      );
    };
    let corner = '';
    if (p.shape === 6) {
      corner = box(
        box('圆角 / px', small + grow) +
          '<input type="text" id="lensCorner" value="' +
          radius(p) +
          '" style="width:96px;height:27px;background-color:#33313f;border:1px solid #524d65;border-radius:6px;color:#fafaff;padding:3px 7px;"/>',
        row + 'margin:6px 0 2px;',
      );
      events.push([
        'lensCorner',
        (e) => {
          const v = Number(e.target.value);
          if (e.target.value === '' || !Number.isFinite(v)) return;
          p.cornerPx = Math.max(0, Math.min(Math.round(v), maxRadius(p)));
          change();
        },
        'input',
      ]);
    }
    const liveLayer = layerId != null ? locate(layerId) : null;
    const liveBox = liveLayer ? layerBox(liveLayer) : null;
    const shownW = liveBox ? liveBox.right - liveBox.left : p.pxWidth;
    const shownH = liveBox ? liveBox.bottom - liveBox.top : p.pxHeight;
    const sizeField = (key, label, value) =>
      box(
        box(label + ' / px', small) +
          '<input type="text" id="' +
          key +
          '" value="' +
          value +
          '" style="width:82px;height:27px;background-color:#33313f;border:1px solid #524d65;border-radius:6px;color:#fafaff;padding:3px 7px;"/>',
        column + grow,
      );
    for (const [key, dim] of [
      ['lensWidth', 'pxWidth'],
      ['lensHeight', 'pxHeight'],
    ]) {
      events.push([
        key,
        (e) => {
          const v = Number(e.target.value);
          if (e.target.value === '' || !Number.isFinite(v)) return;
          p[dim] = Math.max(1, Math.min(dim === 'pxWidth' ? doc.width : doc.height, Math.round(v)));
          sizeDirty = true;
          change();
        },
        'input',
      ]);
    }
    const makeCircle = () => {
      const layer = layerId != null ? locate(layerId) : null;
      const b = layer ? layerBox(layer) : null;
      const w = b ? b.right - b.left : p.pxWidth;
      const h = b ? b.bottom - b.top : p.pxHeight;
      const d = Math.max(1, Math.min(w, h));
      p.pxWidth = d;
      p.pxHeight = d;
      sizeDirty = true;
      change();
    };
    const autoNote = p.autoScaled
      ? '画布很大，默认外观已自动缩小到 2400 万像素处理范围内。'
      : '';
    const html =
      '<div class="hint" id="lensGuide">' +
      autoNote +
      '① 点底部「创建外观图层」→ ② 在画布里拖动 / Ctrl+T 调整 → ③ 点「生成折射效果」。外观阶段不计算折射。</div>' +
      box(
        infoText(),
        small + 'color:#96e3d0;margin-top:6px;' + (layerId == null ? 'display:none;' : ''),
        'lensSize',
      ) +
      '<div class="title">形状</div>' +
      '<div class="options">' +
      shapes.map((name, i) => chip('lensshape' + i, name, () => setShape(i), p.shape === 5 + i)).join('') +
      '</div>' +
      (p.shape === 5 ? range(['roundness', '弧度 · 椭圆 → 方圆', 0, 100]) : '') +
      corner +
      box(sizeField('lensWidth', '宽', shownW) + sizeField('lensHeight', '高', shownH), row + 'margin-top:6px;') +
      box(
        btn(
          'lensCircle',
          '设为圆形（宽 = 高）',
          makeCircle,
          center + card + 'padding:5px 8px;margin-top:4px;font-size:12px;background-color:' + raised + ';color:' + violet + ';',
        ),
        row,
      ) +
      '<div class="title">外观 / 折射参数</div>' +
      glassSliders.slice(1).map(range).join('');
    root.innerHTML = '<div style="' + column + 'width:100%;">' + html + '</div>';
    for (const [id, fn, event] of events) el(id).addEventListener(event || 'click', fn);
    if (el('lensSize')) el('lensSize').textContent = infoText();
  }

  function show(nextDoc) {
    if (!nextDoc) return;
    doc = nextDoc;
    root = el('content');
    active = true;
    if (docId !== doc.id || !p) {
      docId = doc.id;
      p = lensDefaults(doc);
      layerId = null;
      sizeDirty = false;
    }
    draw();
  }
  function stop() {
    active = false;
    drag = null;
  }
  function reset() {
    if (!doc) return;
    p = lensDefaults(doc);
    sizeDirty = false;
    draw();
  }
  function syncInfo() {
    if (!active || !p) return;
    if (layerId != null && !locate(layerId)) {
      layerId = null;
      draw();
      return;
    }
    if (el('lensSize')) el('lensSize').textContent = infoText();
  }

  async function createAppearance(ctx) {
    if (!doc || !p) throw Error('请先打开 RGB 8 位文档。');
    if (layerId != null) return false;
    position(p, doc);
    const { w, h, rgba } = glassAppearance(p);
    const left = Math.round(p.cx - w / 2),
      top = Math.round(p.cy - h / 2);
    const area = { left, top, right: left + w, bottom: top + h };
    const topLayer = doc.layers[0];
    let created = null;
    await writePixels(ctx, doc, area, rgba, 'VecForge · 玻璃外观', async (layer) => {
      created = layer;
      if (topLayer && doc.layers[0].id !== layer.id) await layer.move(topLayer, constants.ElementPlacement.PLACEBEFORE);
    });
    if (ctx.isCancelled) return false;
    if (!created) throw Error('无法创建外观图层。');
    layerId = created.id;
    p.pxWidth = w;
    p.pxHeight = h;
    p.cx = left + w / 2;
    p.cy = top + h / 2;
    draw();
    return true;
  }

  // Geometry normally comes from the layer's current canvas bounds (it may
  // have been moved or scaled with Photoshop's tools). If the width / height
  // fields in the panel were just edited, those win, centred on the layer.
  async function syncGeometry() {
    const layer = locate(layerId);
    if (!layer) {
      layerId = null;
      sizeDirty = false;
      draw();
      throw Error('外观图层已被删除。请重新点「创建外观图层」。');
    }
    const b = layerBox(layer);
    const oldW = Math.max(1, b.right - b.left),
      oldH = Math.max(1, b.bottom - b.top);
    let W = oldW,
      H = oldH;
    if (sizeDirty) {
      W = Math.max(1, Math.min(doc.width, Math.round(p.pxWidth)));
      H = Math.max(1, Math.min(doc.height, Math.round(p.pxHeight)));
      sizeDirty = false;
      if (p.shape === 6 && p.cornerPx != null) {
        const k = Math.min(W / oldW, H / oldH);
        p.cornerPx = Math.round(p.cornerPx * k);
      }
    } else if (p.shape === 6 && p.pxWidth > 0 && p.pxHeight > 0) {
      const k = Math.min(W / p.pxWidth, H / p.pxHeight);
      if (Math.abs(k - 1) > 0.01) p.cornerPx = Math.round((p.cornerPx ?? radius(p)) * k);
    }
    if (p.shape === 6) p.cornerPx = Math.max(0, Math.min(maxRadius({ pxWidth: W, pxHeight: H }), p.cornerPx ?? 0));
    p.pxWidth = W;
    p.pxHeight = H;
    p.cx = (b.left + b.right) / 2;
    p.cy = (b.top + b.bottom) / 2;
    position(p, doc);
    const left = Math.round(p.cx - W / 2),
      top = Math.round(p.cy - H / 2);
    return { layer, left, top, W, H };
  }

  // Re-render the appearance into the same layer using its current canvas
  // bounds (the layer may have been moved or scaled with Photoshop's tools).
  async function refreshAppearance(ctx) {
    if (!doc || !p || layerId == null) return false;
    const g = await syncGeometry();
    const { rgba } = glassAppearance(p);
    const area = { left: g.left, top: g.top, right: g.left + g.W, bottom: g.top + g.H };
    const history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: 'VecForge · 更新玻璃外观' });
    let ok = false;
    try {
      await writePixels(ctx, doc, area, rgba, 'VecForge · 更新玻璃外观', null, g.layer);
      ok = !ctx.isCancelled;
    } finally {
      await ctx.hostControl.resumeHistory(history, ok);
    }
    draw();
    return ok;
  }

  // Bake the real refraction into the appearance layer (same pixels/layer).
  async function finalize(ctx) {
    if (!doc || !p || layerId == null) return false;
    const g = await syncGeometry();
    const layer = g.layer;
    const visible = layer.visible !== false;
    const history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: 'VecForge · 生成液态玻璃' });
    let ok = false;
    try {
      layer.visible = false;
      await lens(ctx, { ...p }, undefined, null, layer);
      if (ctx.isCancelled) return false;
      layer.visible = visible;
      ok = true;
    } finally {
      await ctx.hostControl.resumeHistory(history, ok);
    }
    if (!ok) return false;
    const next = lensDefaults(doc);
    for (const key of lookKeys) if (p[key] != null) next[key] = p[key];
    if (next.shape === 6) next.cornerPx = Math.min(next.cornerPx ?? radius(next), maxRadius(next));
    p = next;
    layerId = null;
    sizeDirty = false;
    draw();
    return true;
  }

  return {
    show,
    stop,
    reset,
    syncInfo,
    createAppearance,
    refreshAppearance,
    finalize,
    params: () => p,
    phase: () => (layerId == null ? 'idle' : 'appearance'),
  };
}
