import { defaults, titles, glass, shards, layout, processEffect } from './studio-model';
import { createLensPanel } from './panel-lens';
const { app, core, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const states = titles.map((_, i) => defaults(i));
const bindings = titles.map(() => ({}));
const LENS = 'lens';
const lensPanel = createLensPanel(lensChanged);
let tabsExpanded = false;
let mode = 4,
  busy = false,
  docID,
  fields = [];
const status = (s, error = false) => {
  el('status').textContent = s;
  el('status').style.color = error ? '#ffac99' : '#96e3d0';
};
// UXP panels do not always resolve height:100% against the docked viewport.
// Pin the body to the real panel height so the scroll area uses all the space
// Photoshop gives us (and the footer stays at the bottom).
function fitPanelHeight() {
  if (typeof window === 'undefined' || !document.body) return;
  const h = window.innerHeight;
  if (h > 0) document.body.style.height = h + 'px';
}
function drawTabs() {
  if (mode === LENS && !tabsExpanded) {
    el('tabs').innerHTML =
      '<div class="tab active" id="tablens">液态玻璃</div>' +
      '<div class="tab" id="tabmore" style="width:96px;flex-grow:0">其他效果 ▾</div>';
    el('tabmore').addEventListener('click', () => {
      tabsExpanded = true;
      render();
    });
    return;
  }
  const events = [];
  el('tabs').innerHTML = [LENS, 4, glass, shards, 6, 5, 2, 0, 1, 3]
    .map((i) => {
      const id = i === LENS ? 'tablens' : 'tab' + i;
      const label =
        i === LENS ? '液态玻璃' : i === 7 ? '玻璃 · 轮廓' : i === 1 ? '贴图置换' : titles[i];
      events.push([
        id,
        () => {
          if (busy) return;
          mode = i;
          if (i === LENS) tabsExpanded = false;
          if (i !== LENS) syncDocument();
          render();
          if (el('scroll')) el('scroll').scrollTop = 0;
        },
      ]);
      return `<div class="${mode === i ? 'tab active' : 'tab'}" id="${id}">${label}</div>`;
    })
    .join('');
  for (const [id, fn] of events) el(id).addEventListener('click', fn);
}
function documentNow() {
  if (!app.documents.length) throw Error('请先打开 RGB 8 位文档。');
  return app.activeDocument;
}
function syncDocument() {
  const id = app.documents.length ? app.activeDocument.id : undefined;
  if (id === docID) return false;
  docID = id;
  bindings.forEach((_, i) => (bindings[i] = {}));
  return true;
}
function findLayer(layers, id) {
  for (const layer of Array.from(layers)) {
    if (layer.id === id) return layer;
    if (layer.kind === constants.LayerKind.GROUP) {
      const child = findLayer(layer.layers, id);
      if (child) return child;
    }
  }
}
function bind(key) {
  if (busy) return;
  if (syncDocument()) render();
  try {
    const doc = documentNow();
    if (doc.activeLayers.length !== 1) throw Error('请在 PS 图层面板中单选一个图层。');
    const layer = doc.activeLayers[0];
    if (layer.kind === constants.LayerKind.GROUP) throw Error('请展开组，选择其中一个图层。');
    if (fields.some(([k]) => k !== key && bindings[mode][k]?.id === layer.id))
      throw Error('两个角色需要不同的图层。');
    bindings[mode][key] = { id: layer.id, name: layer.name };
    render();
  } catch (e) {
    status(e.message, true);
  }
}
function resolve() {
  const doc = documentNow(),
    result = {};
  if (doc.id !== docID) throw Error('文档已切换，请重新绑定。');
  for (const [key, label] of fields) {
    const ref = bindings[mode][key];
    if (!ref) throw Error('请绑定「' + label + '」。');
    const layer = findLayer(doc.layers, ref.id);
    if (!layer) throw Error('「' + label + '」已移除，请重新绑定。');
    if (key === 'front' && !layer.visible) throw Error('请先显示「' + label + '」。');
    if (Object.values(result).some((other) => other.id === layer.id))
      throw Error('两个角色需要不同的图层，请换绑。');
    result[key] = layer;
  }
  return result;
}
function render() {
  drawTabs();
  if (mode === LENS) return renderLens();
  lensPanel.stop();
  const p = states[mode],
    refs = bindings[mode];
  const events = [];
  function button(id, label, fn, cls = 'chip') {
    events.push([id, fn]);
    return `<div class="${cls}" id="${id}">${label}</div>`;
  }
  function options(key, items) {
    return (
      '<div class="options">' +
      items
        .map((name, i) =>
          button(
            key + i,
            name,
            () => {
              p[key] = i;
              render();
            },
            i === p[key] ? 'chip active' : 'chip',
          ),
        )
        .join('') +
      '</div>'
    );
  }
  const config = layout(mode, p, options, button, render);
  const { head, extra, list, note } = config;
  fields = config.fields;
  // UXP lays out block children like a flex row, so stack everything explicitly.
  el('content').innerHTML =
    '<div style="display:flex;flex-direction:column;width:100%;">' +
    head +
    '<div class="title">输入图层</div><div class="hint">在 PS 中单选一层，再点对应的「绑定」。</div>' +
    fields
      .map(
        ([key, label]) =>
          `<div class="slot"><div class="info"><div class="label">${label}</div><div class="value" id="value${key}"></div></div>${button('bind' + key, refs[key] ? '换绑' : '绑定', () => bind(key), 'link')}</div>`,
      )
      .join('') +
    '<div class="title">效果参数</div>' +
    extra +
    list
      .map(
        ([key, label, min, max]) =>
          `<sp-slider id="${key}" min="${min}" max="${max}" value="${p[key]}"><sp-label slot="label">${label}</sp-label></sp-slider>`,
      )
      .join('') +
    '</div>';
  for (const [key] of fields) {
    const ref = refs[key];
    el('value' + key).textContent = ref ? ref.name + '  #' + ref.id : '未绑定';
  }
  for (const [id, fn] of events)
    el(id).addEventListener('click', () => {
      if (!busy) fn();
    });
  for (const [key, , min, max] of list) {
    const slider = el(key);
    for (const event of ['input', 'change'])
      slider.addEventListener(event, () => {
        const n = Number(slider.value);
        if (Number.isFinite(n)) p[key] = Math.round(Math.max(min, Math.min(max, n)));
      });
  }
  el('output').textContent = note;
  el('apply').textContent = '生成' + titles[mode];
  el('apply').disabled = fields.some(([key]) => !refs[key]);
  status(el('apply').disabled ? '请先绑定所需图层。' : '就绪 · 生成后可在 PS 中撤销');
}
function renderLens() {
  fields = [];
  el('apply').disabled = false;
  lensPanel.stop();
  try {
    lensPanel.show(documentNow());
    syncLensChrome();
    status(
      lensPanel.phase() === 'appearance'
        ? '外观已就绪 · 在画布里拖动或用 Ctrl+T 调整，满意后点「生成折射效果」'
        : '第一步 · 点「创建外观图层」，然后在画布里拖动 / Ctrl+T 调整位置和大小',
    );
  } catch (e) {
    status(e.message || String(e), true);
  }
}
function syncLensChrome() {
  const phase = lensPanel.phase();
  el('apply').textContent = phase === 'appearance' ? '生成折射效果' : '创建外观图层';
  el('output').textContent = '';
}
let lensTimer;
function lensChanged() {
  if (mode !== LENS || lensPanel.phase() !== 'appearance') return;
  clearTimeout(lensTimer);
  lensTimer = setTimeout(() => {
    refreshLensAppearance();
  }, 260);
}
async function refreshLensAppearance() {
  if (busy || mode !== LENS || lensPanel.phase() !== 'appearance') return;
  busy = true;
  try {
    await core.executeAsModal(
      async (ctx) => {
        await lensPanel.refreshAppearance(ctx);
      },
      { commandName: 'VecForge · 更新玻璃外观' },
    );
    status('外观已更新 · 继续在画布里拖动 / Ctrl+T 调整，满意后生成折射');
  } catch (e) {
    status(e.message || String(e), true);
  } finally {
    busy = false;
    if (mode === LENS) syncLensChrome();
  }
}
async function applyLens() {
  if (!lensPanel.params()) return;
  clearTimeout(lensTimer);
  busy = true;
  el('apply').disabled = true;
  try {
    if (lensPanel.phase() === 'appearance') {
      status('正在生成折射效果…');
      let done = false;
      await core.executeAsModal(
        async (ctx) => {
          done = await lensPanel.finalize(ctx);
        },
        { commandName: 'VecForge · 生成液态玻璃' },
      );
      status(
        done && lensPanel.phase() === 'idle'
          ? '已把外观层烘焙成折射玻璃 · 图层名带 [VF1:…]，可继续创建下一块'
          : '已取消',
      );
    } else {
      status('正在创建磨砂外观…');
      let done = false;
      await core.executeAsModal(
        async (ctx) => {
          done = await lensPanel.createAppearance(ctx);
        },
        { commandName: 'VecForge · 创建玻璃外观' },
      );
      status(
        done && lensPanel.phase() === 'appearance'
          ? '外观已创建 · 在画布里拖动或用 Ctrl+T 调整大小，满意后点「生成折射效果」'
          : '已取消',
      );
    }
  } catch (e) {
    status(e.message || String(e), true);
  } finally {
    busy = false;
    el('apply').disabled = false;
    syncLensChrome();
  }
}
async function apply() {
  if (busy) return;
  if (syncDocument()) {
    render();
    return;
  }
  if (mode === LENS) return applyLens();
  busy = true;
  el('apply').disabled = true;
  try {
    const p = { ...states[mode] };
    status('正在生成…');
    const done = await core.executeAsModal(
      async (ctx) => {
        const inputs = resolve();
        await processEffect(ctx, mode, p, inputs);
        return !ctx.isCancelled;
      },
      { commandName: 'VecForge · ' + titles[mode] },
    );
    status(done ? '已生成新图层，输入绑定保持不变。' : '已取消');
  } catch (e) {
    status(e.message || String(e), true);
  } finally {
    busy = false;
    el('apply').disabled = fields.some(([key]) => !bindings[mode][key]);
  }
}
el('reset').addEventListener('click', () => {
  if (busy) return;
  if (mode === LENS) {
    lensPanel.reset();
    lensChanged();
    return;
  }
  states[mode] = defaults(mode);
  bindings[mode] = {};
  syncDocument();
  render();
});
el('apply').addEventListener('click', apply);
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('resize', fitPanelHeight);
syncDocument();
fitPanelHeight();
render();
setInterval(() => {
  fitPanelHeight();
  if (busy) return;
  if (syncDocument()) render();
  else if (mode === LENS) lensPanel.syncInfo();
}, 800);
