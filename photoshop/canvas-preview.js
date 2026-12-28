import { bindImpactMap } from './impact';
import { frame, jpeg } from './preview';
import { writePixels } from './engine';
import { processEffect, layout, glassSliders, shards, titles } from './studio-model';
const { constants } = require('photoshop');

// Expand after processing so the temporary pixels occupy the exact document
// rectangle. Scaling a layer would scale its nontransparent bounds instead.
function expand({ pixels, w, h }, area, previous) {
  const width = area.right - area.left,
    height = area.bottom - area.top;
  if (w === width && h === height) return pixels;
  const src = new Uint32Array(pixels.buffer, pixels.byteOffset, w * h);
  const out = previous?.length === width * height * 4 ? previous : new Uint8Array(width * height * 4);
  const dst = new Uint32Array(out.buffer);
  const columns = new Uint32Array(width);
  for (let x = 0; x < width; x++) columns[x] = Math.floor(((x + 0.5) * w) / width);
  let last = -1;
  for (let y = 0; y < height; y++) {
    const row = Math.floor(((y + 0.5) * h) / height) * w;
    const offset = y * width;
    if (row === last) dst.copyWithin(offset, offset - width, offset);
    else for (let x = 0; x < width; x++) dst[offset + x] = src[row + columns[x]];
    last = row;
  }
  return out;
}

function controls(mode, p, lens) {
  if (lens) return glassSliders.slice(1);
  const empty = () => '';
  const { list } = layout(mode, p, empty, empty, empty);
  if (mode === shards && p.type < 3) list.push(['glint', '切面光 %', 0, 100]);
  return list;
}

// The entire dialog is one disposable history suspension. Even OK rolls
// back before the normal full-resolution renderer runs in a fresh history.
export async function canvasPreview(ctx, doc, mode, settings, inputs) {
  const lens = !!inputs.existing;
  const anchor = inputs.existing || inputs.silhouette || inputs.front || inputs.source;
  if (mode === 6 && !inputs.source.visible) throw Error('请显示下层背景。');
  const originals = new Map(
    Object.values(inputs)
      .filter(Boolean)
      .map((layer) => [layer, layer.visible]),
  );
  const p = { ...settings },
    cache = new Map();
  let map = '';
  if (mode === shards && p.type < 3) {
    const b = doc.selection?.bounds || inputs.source.boundsNoEffects || inputs.source.bounds;
    const area = {
      left: Math.max(0, Math.floor(b.left)),
      top: Math.max(0, Math.floor(b.top)),
      right: Math.min(doc.width, Math.ceil(b.right)),
      bottom: Math.min(doc.height, Math.ceil(b.bottom)),
    };
    if (area.right <= area.left || area.bottom <= area.top) throw Error('破碎范围在画布外。');
    const { w, h, read } = frame(doc, area, { cache, maxWidth: 560, maxHeight: 240 });
    const url = await jpeg({ w, h, pixels: await read(inputs.source) });
    const fit = Math.min(280 / w, 120 / h);
    map = `<div class="hint">点图设中心 · 拖出飞散方向与距离</div>
    <div class="row" style="justify-content:center"><div id="live-map" style="position:relative;cursor:crosshair;width:${Math.max(1, Math.round(w * fit))}px;height:${Math.max(1, Math.round(h * fit))}px">
    <img src="${url}" draggable="false" style="width:100%;height:100%"/>
    <div id="live-marker" style="position:absolute;width:12px;height:12px;border-radius:6px;margin:-6px;border:2px solid #fff;background:#ff4778"></div></div></div>`;
  }
  const dialog = document.createElement('dialog');
  const list = controls(mode, p, lens);
  dialog.innerHTML = `<div class="dialog" style="width:328px">
    <div class="title">${titles[mode]} · 画布预览</div>${map}
    <div style="display:flex;flex-direction:column;max-height:${map ? 285 : 390}px;overflow:auto">
    ${list.map(([key, label, min, max]) => `<sp-slider style="width:290px;flex-shrink:0" id="live-${key}" min="${min}" max="${max}" value="${p[key]}"><sp-label slot="label">${label}</sp-label></sp-slider>`).join('')}
    </div>
    <div class="row"><sp-checkbox id="live-enabled" checked>预览</sp-checkbox><div class="info"></div><div class="link" id="live-reset">还原参数</div></div>
    <div class="hint" id="live-status" style="margin:6px 0">正在准备画布…</div>
    <div class="row" style="justify-content:flex-end"><sp-button id="live-cancel">取消</sp-button><sp-button style="margin-left:8px" id="live-ok" variant="cta">确定</sp-button></div></div>`;
  document.body.appendChild(dialog);
  const get = (key) => document.getElementById('live-' + key);
  const enabled = get('enabled'),
    status = get('status');
  let closed = false,
    accepted = false,
    temporary,
    buffer,
    history,
    timer,
    settle,
    worker,
    pending,
    request = 0;
  let failure;
  const stopped = () => closed || ctx.isCancelled;
  function visibility(hide = [], show = false) {
    for (const [layer, visible] of originals) {
      const next = hide.includes(layer) ? false : visible;
      if (layer.visible !== next) layer.visible = next;
    }
    if (temporary && temporary.visible !== show) temporary.visible = show;
  }
  async function paint(draft, token) {
    if (!enabled.checked) {
      visibility();
      status.textContent = '原图 · 勾选预览可继续调整';
      return;
    }
    const limit = draft ? 360 : 1200;
    const options = { canvas: true, cache, maxWidth: limit, maxHeight: limit };
    // A lens samples the composite, so exclude both the coating and our proof.
    if (lens) options.beforeComposite = () => visibility([inputs.existing]);
    const result = await processEffect(ctx, mode, p, inputs, options);
    if (stopped() || !enabled.checked || token !== request) return;
    if (!temporary) {
      temporary = await doc.createLayer({ name: 'VecForge · 临时预览' });
      if (anchor)
        await temporary.move(
          anchor,
          mode === 4 ? constants.ElementPlacement.PLACEAFTER : constants.ElementPlacement.PLACEBEFORE,
        );
    }
    if (stopped()) return;
    buffer = expand(result, options.area, buffer);
    await writePixels(ctx, doc, options.area, buffer, 'VecForge · 预览', null, temporary);
    if (stopped()) return;
    visibility(result.hide, true);
    status.textContent = draft ? '快速预览' : '画布预览 · 确定后按原分辨率生成';
  }
  async function run() {
    while (pending != null && !stopped()) {
      const { draft, request: token } = pending;
      pending = null;
      try {
        await paint(draft, token);
      } catch (e) {
        if (stopped()) return;
        // Fail closed on host errors, including partially written layers.
        failure = e;
        closed = true;
        dialog.close();
      }
    }
  }
  function queue(draft = false) {
    if (stopped()) return;
    // Photoshop layer writes are the expensive part. Do not enter Photoshop
    // every few milliseconds while a slider or direction handle is still
    // moving: let the pointer/value feedback run at 60 Hz and render once the
    // gesture rests, then render normally when it actually ends.
    if (draft) {
      request++;
      pending = null;
      clearTimeout(timer);
      timer = null;
      clearTimeout(settle);
      settle = setTimeout(() => {
        settle = null;
        queue(false);
      }, 160);
      return;
    }
    clearTimeout(settle);
    settle = null;
    pending = null;
    const token = ++request;
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      if (token !== request) return;
      pending = { draft: false, request: token };
      if (!worker)
        worker = run().finally(() => {
          worker = null;
        });
    }, 24);
  }
  function close(ok) {
    accepted = ok;
    closed = true;
    dialog.close();
  }
  try {
    const mark = map ? bindImpactMap(get, p, queue) : null;
    enabled.checked = true;
    enabled.addEventListener('change', () => queue());
    get('cancel').addEventListener('click', () => close(false));
    get('ok').addEventListener('click', () => close(true));
    get('reset').addEventListener('click', () => {
      p.impact = settings.impact;
      mark?.();
      for (const [key] of list) get(key).value = p[key] = settings[key];
      queue();
    });
    for (const [key, , min, max] of list) {
      const slider = get(key);
      for (const event of ['input', 'change'])
        slider.addEventListener(event, () => {
          const value = Number(slider.value);
          if (!Number.isFinite(value)) return;
          p[key] = Math.round(Math.max(min, Math.min(max, value)));
          queue(event === 'input');
        });
    }
    history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name: 'VecForge · 画布预览' });
    ctx.onCancel = () => {
      if (!closed) close(false);
    };
    queue();
    try {
      await dialog.showModal();
    } catch (error) {
      if (error !== 'reasonCanceled' && error?.message !== 'reasonCanceled') throw error;
    }
  } finally {
    closed = true;
    clearTimeout(timer);
    clearTimeout(settle);
    try {
      await worker;
    } finally {
      try {
        if (history != null) await ctx.hostControl.resumeHistory(history, false);
      } finally {
        dialog.parentNode?.removeChild(dialog);
      }
    }
  }
  if (failure) throw failure;
  return accepted && !ctx.isCancelled ? p : null;
}
