import { vectorDialog } from './vector';
import { pathImpact } from './impact';
import { canvasPreview } from './canvas-preview';
import { panelPreview } from './panel-preview';
import { range, cancelDrag } from './panel-range';
import { defaults, titles, glass, shards, layout, processEffect } from './studio-model';
import { glassLooks, lensSliders, selectionGlassDefaults } from './panel-lens';
const { app, core, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const LENS = 'lens';
const states = titles.map((_, i) => panelDefaults(i));
states[LENS] = panelDefaults(LENS);
const bindings = titles.map(() => ({}));
let advanced = false;
const lensResults = new Map();
function panelDefaults(i) {
  if (i === LENS) return selectionGlassDefaults();
  return i === shards ? { ...defaults(i), glint: 55 } : defaults(i);
}
let mode = LENS,
  busy = false,
  docID,
  fields = [],
  lensKey = '';
const setStatus = (s, error = false) => {
  el('status').textContent = s;
  el('status').style.color = error ? '#ff9f94' : '#c7c7cc';
};
const preview = panelPreview(
  (options) => processEffect({}, engineMode(), states[mode], mode === LENS ? {} : resolve(), options),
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
    <div class="tab${mode === LENS ? ' current' : ''}" id="freeGlass">选区直出</div>
    <div class="tab${mode === glass ? ' current' : ''}" id="tab${glass}">高级取形</div>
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
  lensKey = '';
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
function engineMode() {
  return mode === LENS ? glass : mode;
}
function activeDocumentOrNull() {
  try {
    return app.documents.length ? app.activeDocument : null;
  } catch {
    return null;
  }
}
function lensSelectionKey(doc) {
  const b = doc?.selection?.bounds;
  if (!b || !(b.right > b.left) || !(b.bottom > b.top)) return '';
  return [doc.id, Math.floor(b.left), Math.floor(b.top), Math.ceil(b.right), Math.ceil(b.bottom)].join(':');
}
function lensInfo() {
  const doc = activeDocumentOrNull();
  if (!doc) return { doc: null, key: '', has: false, existing: null, label: '请先打开文档' };
  const key = lensSelectionKey(doc);
  if (!key) return { doc, key: '', has: false, existing: null, label: '当前没有选区' };
  const b = doc.selection.bounds;
  const saved = lensResults.get(doc.id + '|' + key);
  let existing = saved == null ? null : findLayer(doc.layers, saved);
  if (saved != null && !existing) lensResults.delete(doc.id + '|' + key);
  return {
    doc,
    key,
    has: true,
    existing: existing || null,
    label:
      '当前选区 ' +
      (Math.round(b.right) - Math.round(b.left)) +
      ' × ' +
      (Math.round(b.bottom) - Math.round(b.top)) +
      ' px · X ' +
      Math.round(b.left) +
      ' · Y ' +
      Math.round(b.top),
  };
}
function paintLensState(info, resetPreview = false) {
  if (mode !== LENS) return;
  const selection = el('lensSelection');
  if (selection) selection.textContent = info.label;
  el('live').style.display = 'flex';
  el('live').disabled = !info.has;
  el('apply').disabled = !info.has;
  el('apply').textContent = info.existing ? '更新当前玻璃' : '生成选区玻璃';
  if (!resetPreview) return;
  lensKey = info.key;
  const canPreview = info.has && (!info.existing || preview.hasBackdrop());
  preview.show(canPreview, false, false);
  if (canPreview) preview.update(false);
  setStatus(
    info.has
      ? info.existing
        ? canPreview
          ? '当前选区已有玻璃 · 调参后点「更新当前玻璃」'
          : '当前选区已有结果 · 调参后点「更新当前玻璃」；需要预览时点「画布预览」'
        : '选区已就绪 · 调参后直接计算，可反复生成'
      : '在 PS 里建立任意形状选区（矩形、椭圆、套索等）',
  );
}
function syncLensSelection(force = false) {
  if (mode !== LENS || busy) return false;
  const info = lensInfo();
  if (!force && info.key === lensKey) {
    const label = info.existing ? '更新当前玻璃' : '生成选区玻璃';
    if (el('apply').textContent !== label) el('apply').textContent = label;
    return false;
  }
  paintLensState(info, true);
  return true;
}
function render() {
  const lens = mode === LENS ? lensInfo() : null;
  const keepBackdrop = !!lens?.existing && preview.hasBackdrop();
  const canPreview = !lens || !lens.existing || keepBackdrop;
  cancelDrag();
  preview.stop(keepBackdrop);
  drawTabs();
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
  const config =
    mode === LENS
      ? {
          head: '',
          extra: '',
          list: lensSliders,
          note: '直接把 PS 当前选区作为玻璃轮廓：矩形、椭圆、套索、钢笔等任意形状都可以。改选区后点生成；同一选区调参可反复更新，不再创建或拖动磨砂外观层。',
          fields: [],
        }
      : layout(mode, p, mode === shards ? () => '' : options, button, render);
  let { head, extra, list, note } = config;
  let details = '';
  if (mode === glass || mode === LENS) {
    head = '<div class="options quick">' + glassLooks.map(([name, values], i) =>
      button('look' + i, name, () => { Object.assign(p, values); render(); }),
    ).join('') + '</div>' + head;
  }
  if (mode === LENS) head = '<div class="hint" id="lensSelection">' + lens.label + '</div>' + head;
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
    (mode === glass || mode === LENS ? head : '') +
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
  if (mode === LENS) el('lensSelection').textContent = lens.label;
  el('apply').textContent =
    mode === LENS ? (lens?.existing ? '更新当前玻璃' : '生成选区玻璃') : mode === glass ? '生成玻璃' : '生成破碎效果';
  el('live').style.display = 'flex';
  const available = ready && (!lens || lens.has);
  el('live').disabled = !available;
  el('apply').disabled = !available;
  preview.show(available && canPreview, false, keepBackdrop);
  if (mode === LENS) {
    lensKey = lens.key;
    setStatus(
      lens.has
        ? lens.existing
          ? canPreview
            ? '当前选区已有玻璃 · 调参后点「更新当前玻璃」'
            : '已生成结果 · 调参后点「更新当前玻璃」；需要预览时点「画布预览」'
          : '选区已就绪 · 调参后直接计算，可反复生成'
        : '在 PS 里建立任意形状选区（矩形、椭圆、套索等）',
    );
  } else setStatus(el('apply').disabled ? '选中图层后点「绑定」' : '按原分辨率生成 · 可撤销');
}
async function adjustCanvas() {
  if (busy) return;
  if (syncDocument()) return render();
  if (mode === LENS && !lensInfo().has) {
    setStatus('请先在 PS 里建立任意形状选区，再生成玻璃。', true);
    return;
  }
  const lens = mode === LENS;
  busy = true;
  cancelDrag();
  el('live').disabled = el('apply').disabled = true;
  try {
    await preview.stop(lens);
    const doc = documentNow();
    const check = () => {
      if (documentNow().id !== docID || doc.id !== docID) throw Error('文档已切换，请重新绑定。');
    };
    const chosen = await core.executeAsModal(
      async (ctx) => {
        check();
        const inputs = lens ? lensInfo().existing ? { existing: lensInfo().existing } : {} : resolve();
        return canvasPreview(ctx, doc, engineMode(), { ...states[mode] }, inputs);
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
        const inputs = lens ? (lensInfo().existing ? { existing: lensInfo().existing } : {}) : resolve();
        await processEffect(ctx, engineMode(), chosen, inputs);
        return !ctx.isCancelled;
      },
      { commandName: 'VecForge · ' + titles[lens ? glass : mode] },
    );
    if (done) {
      if (lens) {
        const info = lensInfo();
        const layer = info.existing || info.doc.layers[0];
        if (info.has && layer) {
          lensResults.set(info.doc.id + '|' + info.key, layer.id);
          lensKey = info.key;
        }
        states[mode] = chosen;
        paintLensState(lensInfo(), false);
      } else {
        states[mode] = chosen;
        render();
      }
    }
    setStatus(done ? (lens ? '已生成 · 调参后可更新或继续画布预览' : '已生成 · 可撤销') : '已取消');
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    busy = false;
    if (syncDocument()) render();
    else if (lens) {
      const info = lensInfo();
      paintLensState(info, false);
      el('live').disabled = el('apply').disabled = !info.has;
      preview.show(info.has && preview.hasBackdrop(), false, preview.hasBackdrop());
    } else preview.show(true);
  }
}
el('live').addEventListener('click', adjustCanvas);
async function apply() {
  if (busy) return;
  if (syncDocument()) {
    render();
    return;
  }
  if (mode === LENS && !lensInfo().has) {
    setStatus('请先在 PS 里建立任意形状选区，再生成玻璃。', true);
    return;
  }
  const lens = mode === LENS;
  busy = true;
  el('apply').disabled = true;
  try {
    cancelDrag();
    await preview.stop(lens);
    const p = { ...states[mode] };
    const infoBefore = lens ? lensInfo() : null;
    setStatus(lens ? '正在按当前选区计算…' : '正在生成…');
    const done = await core.executeAsModal(
      async (ctx) => {
        const inputs = lens ? (infoBefore.existing ? { existing: infoBefore.existing } : {}) : resolve();
        await processEffect(ctx, engineMode(), p, inputs);
        return !ctx.isCancelled;
      },
      { commandName: 'VecForge · ' + titles[engineMode()] },
    );
    if (done && lens) {
      const info = lensInfo();
      const layer = info.existing || info.doc.layers[0];
      if (info.has && layer) {
        lensResults.set(info.doc.id + '|' + info.key, layer.id);
        lensKey = info.key;
      }
      setStatus('已生成 · 调参后点「更新当前玻璃」覆盖同一层');
    } else setStatus(done ? '已生成 · 可撤销' : '已取消');
  } catch (e) {
    setStatus(e.message || String(e), true);
  } finally {
    busy = false;
    if (syncDocument()) {
      render();
    } else if (lens) {
      const info = lensInfo();
      const ready = fields.every(([key]) => bindings[mode][key]) && info.has;
      el('live').disabled = el('apply').disabled = !ready;
      paintLensState(info, false);
      const canPreview = ready && (!info.existing || preview.hasBackdrop());
      preview.show(canPreview, false, preview.hasBackdrop());
      if (info.existing && !preview.hasBackdrop())
        setStatus('已生成 · 调参后点「更新当前玻璃」；需要预览时点「画布预览」');
    } else {
      el('apply').disabled = fields.some(([key]) => !bindings[mode][key]);
      preview.show(!el('apply').disabled);
    }
  }
}
el('reset').addEventListener('click', () => {
  if (busy) return;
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
  else if (mode === LENS) syncLensSelection();
}, 300);
