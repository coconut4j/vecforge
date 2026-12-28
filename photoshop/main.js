import { vectorDialog } from './vector';
import { pathImpact } from './impact';
import { canvasPreview } from './canvas-preview';
import { panelPreview } from './panel-preview';
import { range, cancelDrag } from './panel-range';
import { defaults, titles, glass, shards, layout, processEffect } from './studio-model';
import { createLensPanel, glassLooks } from './panel-lens';
const { app, core, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const states = titles.map((_, i) => panelDefaults(i));
const bindings = titles.map(() => ({}));
const LENS = 'lens';
const lensPanel = createLensPanel(lensChanged);
let advanced = false;
function panelDefaults(i) {
  return i === shards ? { ...defaults(i), glint: 55 } : defaults(i);
}
let mode = LENS,
  busy = false,
  docID,
  fields = [];
const setStatus = (s, error = false) => {
  el('status').textContent = s;
  el('status').style.color = error ? '#ff9f94' : '#c7c7cc';
};
const preview = panelPreview(
  (options) => processEffect({}, mode, states[mode], resolve(), options),
  (change) => {
    if (busy || mode !== shards || states[mode].type === 4) return false;
    if (change) {
      const p = states[mode];
      if (p.type === 3 && change.angle == null) return false;
      if (p.type < 3 && change.impact) {
        p.impact = change.impact;
        el('focusReset').textContent = '中心 ' + p.impact.map((t) => Math.round(t * 100)).join(',') + '% ×';
      }
      for (const [key, min, max] of [
        ['angle', -180, 180],
        ['length', 1, 85],
      ]) {
        if (change[key] == null) continue;
        p[key] = change[key];
        el('num' + key).value = String(p[key]);
        el('bar' + key).style.width = ((p[key] - min) * 100) / (max - min) + '%';
      }
    }
    return true;
  },
);
function fitPanelHeight() {
  preview.fit();
}
function selectTool(next) {
  if (busy) return;
  syncDocument();
  mode = next;
  if (mode === shards && !bindings[shards].source && docID != null) {
    const layers = app.activeDocument.activeLayers;
    if (layers?.length === 1 && layers[0].kind !== constants.LayerKind.GROUP) {
      bindings[shards].source = { id: layers[0].id, name: layers[0].name };
    }
  }
  render();
  el('scroll').scrollTop = 0;
}
function drawTabs() {
  const glassTool = mode !== shards;
  el('tabs').innerHTML = `<div class="row">
    <div class="segments">
      <div class="tab${glassTool ? ' active' : ''}" id="tablens">液态玻璃</div>
      <div class="tab${glassTool ? '' : ' active'}" id="tab${shards}">破碎效果</div>
    </div>
    <div class="link action" id="vectors">SVG 素材</div>
  </div>` + (glassTool ? `<div class="row modes">
    <div class="tab${mode === LENS ? ' current' : ''}" id="freeGlass">自由形状</div>
    <div class="tab${mode === glass ? ' current' : ''}" id="tab${glass}">图层与选区</div>
  </div>` : '');
  el('tablens').addEventListener('click', () => selectTool(LENS));
  el('tab' + shards).addEventListener('click', () => selectTool(shards));
  if (glassTool) {
    el('freeGlass').addEventListener('click', () => selectTool(LENS));
    el('tab' + glass).addEventListener('click', () => selectTool(glass));
  }
  el('vectors').addEventListener('click', async () => {
    if (busy) return;
    if (syncDocument()) render();
    busy = true;
    try {
      const doc = documentNow();
      if (await vectorDialog(doc)) setStatus('已置入 SVG 智能对象');
    } catch (e) {
      setStatus(e.message || String(e), true);
    } finally {
      busy = false;
    }
  });
}
function documentNow() {
  if (!app.documents.length) throw Error('请先打开 RGB 8 位文档。');
  return app.activeDocument;
}
function syncDocument() {
  const id = app.documents.length ? app.activeDocument.id : undefined;
  if (id === docID) return false;
  docID = id;
  delete states[shards].impact;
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
    if (mode === shards) delete states[mode].impact;
    bindings[mode][key] = { id: layer.id, name: layer.name };
    render();
    el('scroll').scrollTop = 0;
  } catch (e) {
    setStatus(e.message, true);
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
  clearTimeout(lensTimer);
  cancelDrag();
  preview.stop();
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
  const config = layout(mode, p, mode === shards ? () => '' : options, button, render);
  let { head, extra, list, note } = config;
  let details = '';
  if (mode === glass) {
    head = '<div class="options quick">' + glassLooks.map(([name, values], i) =>
      button('look' + i, name, () => { Object.assign(p, values); render(); }),
    ).join('') + '</div>' + head;
  }
  if (mode === shards) {
    head = '<div class="title">破碎方式</div>' + options('type', ['三角', '方块', '切片', '拖尾', '扩散']);
    const quick = [];
    const shortcut = (key, name, values) =>
      quick.push(
        button(key, name, () => {
          Object.assign(p, values());
          render();
        }),
      );
    if (p.type < 3) {
      shortcut('crystal', '碎玻璃', () => ({
        type: 0,
        impact: p.impact || [0.5, 0.5],
        length: 24,
        count: 155,
        start: 28,
        spread: 42,
        turn: 28,
        fade: 8,
        glint: 95,
      }));
      shortcut('burst', '爆裂', () => ({
        type: 0, impact: p.impact || [0.5, 0.5], length: 52, count: 245, start: 12,
        spread: 85, turn: 88, fade: 28, glint: 72,
      }));
      shortcut('dust', '粉碎', () => ({
        impact: undefined,
        length: 64,
        count: 470,
        start: 45,
        spread: 36,
        turn: 125,
        fade: 64,
        glint: 10,
      }));
      head += '<div class="options quick">' + quick.join('') + '</div>';
      quick.length = 0;
      list.push(['glint', '切面光 %', 0, 100]);
    }
    if (p.type !== 4) {
      shortcut('reverse', '反向', () => ({ angle: p.angle < 0 ? p.angle + 180 : p.angle - 180 }));
      shortcut('shuffle', '换一组', () => ({ seed: (p.seed % 999) + 1 }));
    }
    if (p.type < 3 && refs.source) head += '<div class="hint note">点击预览定位中心，拖动设置方向和距离。</div>';
    extra = quick.length ? '<div class="options quick">' + quick.join('') + '</div>' : '';
    if (p.type < 3) {
      extra +=
        '<div class="row">' +
        button(
          'pathFocus',
          '读取钢笔路径',
          () => {
            try {
              Object.assign(p, pathImpact(documentNow(), resolve().source, constants));
              render();
            } catch (e) {
              setStatus(e.message, true);
            }
          },
          'link',
        ) +
        button(
          'focusReset',
          p.impact ? '中心 ' + p.impact.map((t) => Math.round(t * 100)).join(',') + '% ×' : '居中破碎',
          () => {
            if (p.impact) delete p.impact;
            else p.impact = [0.5, 0.5];
            render();
          },
          'link',
        ) +
        '</div>';
    }
    const primary = ['angle', 'length', 'count', 'start', 'spread', 'bands', 'gap', 'width', 'fade'];
    const common = (key) => primary.includes(key) && (p.type >= 3 || key !== 'fade');
    const secondary = list.filter(([key]) => !common(key));
    if (secondary.length) details = button(
      'advanced',
      advanced ? '收起高级参数 ▴' : '高级参数 ▾',
      () => {
        advanced = !advanced;
        render();
      },
      'link',
    );
    if (advanced)
      details +=
        secondary
          .map((spec) => range(spec, p, events, preview.update))
          .join('');
    details += options('only', ['完整效果', '仅特效']);
    list = list.filter(([key]) => common(key));
  }
  fields = config.fields;
  const ready = fields.every(([key]) => refs[key]);
  const swap =
    fields.length === 2 && ready
      ? button(
          'swap',
          '互换',
          () => {
            const [[a], [b]] = fields;
            [refs[a], refs[b]] = [refs[b], refs[a]];
            render();
          },
          'link',
        )
      : '';
  // UXP lays out block children like a flex row, so stack everything explicitly.
  el('content').innerHTML =
    '<div class="panel">' +
    (mode === glass ? head : '') +
    fields
      .map(
        ([key, label], i) =>
          `<div class="slot"><div class="layer"><div class="sheet"></div><div class="sheet front"></div></div><div class="info"><div class="label">${label}</div><div class="value" id="value${key}"></div></div>${i === 0 ? swap : ''}${button('bind' + key, refs[key] ? '换绑' : '绑定', () => bind(key), 'link action')}</div>`,
      )
      .join('') +
    (mode === shards ? head : '') +
    extra +
    '<div class="title">调整参数</div><div class="group">' +
    list.map((spec) => range(spec, p, events, preview.update)).join('') +
    details +
    '</div><div class="hint note">' +
    note +
    '</div>' +
    '</div>';
  for (const [key] of fields) {
    const ref = refs[key];
    el('value' + key).textContent = ref ? ref.name + '  #' + ref.id : '未绑定';
  }
  for (const [id, fn, event] of events)
    el(id).addEventListener(event || 'click', (e) => {
      if (!busy) fn(e);
    });
  el('apply').textContent = mode === glass ? '生成玻璃' : '生成破碎效果';
  el('live').style.display = 'flex';
  el('live').disabled = !ready;
  el('apply').disabled = !ready;
  preview.show(!el('apply').disabled);
  setStatus(el('apply').disabled ? '选中图层后点「绑定」' : '按原分辨率生成 · 可撤销');
}
function renderLens() {
  fields = [];
  el('live').style.display = 'none';
  el('apply').textContent = '创建外观图层';
  el('apply').disabled = false;
  lensPanel.stop();
  try {
    lensPanel.show(documentNow());
    syncLensChrome();
    setStatus(lensPanel.phase() === 'appearance' ? '移动或 Ctrl/⌘+T 调整外观' : '创建后可在画布上调整大小');
  } catch (e) {
    el('content').innerHTML =
      '<div class="panel"><div class="group"><div class="title">液态玻璃</div>' +
      '<div class="hint note">打开文档后，可在这里设置玻璃形状、尺寸和折射效果。</div></div></div>';
    el('apply').disabled = true;
    setStatus(e.message || String(e), true);
  }
}
function syncLensChrome() {
  const phase = lensPanel.phase();
  el('live').style.display = phase === 'appearance' ? 'flex' : 'none';
  el('live').disabled = false;
  el('apply').textContent = phase === 'appearance' ? '生成折射效果' : '创建外观图层';
}
let lensTimer;
function lensChanged(moving, key) {
  if (['bend', 'frost', 'dispersion', 'shadow'].includes(key)) return;
  if (mode !== LENS || lensPanel.phase() !== 'appearance') return;
  clearTimeout(lensTimer);
  lensTimer = setTimeout(
    () => {
      refreshLensAppearance();
    },
    moving ? 130 : 45,
  );
}
async function refreshLensAppearance() {
  if (mode !== LENS || lensPanel.phase() !== 'appearance') return;
  if (busy) return lensChanged();
  if (syncDocument()) return render();
  busy = true;
  try {
    await core.executeAsModal(
      async (ctx) => {
        await lensPanel.refreshAppearance(ctx);
      },
      { commandName: 'VecForge · 更新玻璃外观' },
    );
    setStatus('外观已更新');
  } catch (e) {
    setStatus(e.message || String(e), true);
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
      setStatus('正在生成折射效果…');
      let done = false;
      await core.executeAsModal(
        async (ctx) => {
          done = await lensPanel.finalize(ctx);
        },
        { commandName: 'VecForge · 生成液态玻璃' },
      );
      setStatus(done && lensPanel.phase() === 'idle' ? '折射已生成 · 可继续创建' : '已取消');
    } else {
      setStatus('正在创建磨砂外观…');
      let done = false;
      await core.executeAsModal(
        async (ctx) => {
          done = await lensPanel.createAppearance(ctx);
        },
        { commandName: 'VecForge · 创建玻璃外观' },
      );
      setStatus(done && lensPanel.phase() === 'appearance' ? '移动或 Ctrl/⌘+T 调整外观' : '已取消');
    }
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    busy = false;
    el('apply').disabled = false;
    syncLensChrome();
  }
}
async function adjustCanvas() {
  if (busy) return;
  if (syncDocument()) return render();
  const lens = mode === LENS;
  busy = true;
  cancelDrag();
  clearTimeout(lensTimer);
  el('live').disabled = el('apply').disabled = true;
  try {
    await preview.stop();
    const doc = documentNow();
    const check = () => {
      if (documentNow().id !== docID || doc.id !== docID) throw Error('文档已切换，请重新绑定。');
    };
    const chosen = await core.executeAsModal(
      async (ctx) => {
        check();
        const { inputs, settings } = lens
          ? await lensPanel.previewInput()
          : { inputs: resolve(), settings: states[mode] };
        return canvasPreview(ctx, doc, lens ? glass : mode, settings, inputs);
      },
      { commandName: 'VecForge · 画布预览', interactive: true },
    );
    if (!chosen) {
      setStatus('已取消 · 已恢复原图');
      return;
    }
    check();
    setStatus('正在按原分辨率生成…');
    const done = await core.executeAsModal(
      async (ctx) => {
        check();
        if (lens) {
          const saved = { ...lensPanel.params() };
          let committed = false;
          try {
            Object.assign(lensPanel.params(), chosen);
            committed = await lensPanel.finalize(ctx);
            return committed;
          } finally {
            if (!committed) Object.assign(lensPanel.params(), saved);
          }
        }
        await processEffect(ctx, mode, chosen, resolve());
        return !ctx.isCancelled;
      },
      { commandName: 'VecForge · ' + titles[lens ? glass : mode] },
    );
    if (done && !lens) {
      states[mode] = chosen;
      render();
    }
    setStatus(done ? '已生成 · 可撤销' : '已取消');
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    busy = false;
    el('live').disabled = el('apply').disabled = false;
    if (syncDocument()) render();
    else if (lens) syncLensChrome();
    else preview.show(true);
  }
}
el('live').addEventListener('click', adjustCanvas);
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
    cancelDrag();
    await preview.stop();
    const p = { ...states[mode] };
    setStatus('正在生成…');
    const done = await core.executeAsModal(
      async (ctx) => {
        const inputs = resolve();
        await processEffect(ctx, mode, p, inputs);
        return !ctx.isCancelled;
      },
      { commandName: 'VecForge · ' + titles[mode] },
    );
    setStatus(done ? '已生成 · 可撤销' : '已取消');
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    busy = false;
    el('apply').disabled = fields.some(([key]) => !bindings[mode][key]);
    preview.show(!el('apply').disabled);
  }
}
el('reset').addEventListener('click', () => {
  if (busy) return;
  if (mode === LENS) {
    if (syncDocument() || docID == null) return render();
    lensPanel.reset();
    lensChanged();
    return;
  }
  states[mode] = panelDefaults(mode);

  syncDocument();
  render();
});
el('apply').addEventListener('click', apply);
if (typeof ResizeObserver !== 'undefined' && el('workspace')) {
  const observer = new ResizeObserver(fitPanelHeight);
  observer.observe(el('workspace'));
} else if (typeof window !== 'undefined' && window.addEventListener) {
  window.addEventListener('resize', fitPanelHeight);
}
syncDocument();
fitPanelHeight();
render();
setInterval(() => {
  if (busy) return;
  if (syncDocument()) render();
  else if (mode === LENS && docID != null) {
    const before = lensPanel.phase();
    lensPanel.syncInfo();
    if (before !== lensPanel.phase()) {
      syncLensChrome();
      setStatus('外观已移除，可重新创建');
    }
  }
}, 800);
