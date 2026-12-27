import { generate, parameters } from './engine';
import { apply as effect, names, sliders, screens, controls, interaction, recipes } from './effects';
import { apply as burst, sliders as burstSliders } from './burst';
import { preset } from '../src/burst/geometry';
import { initial, finishes, styles } from '../src/effects/kernel';
import { interactionDefaults, passes, tints } from './interaction';
import { screenDefaults } from './screen';
import { wrapDefaults } from './wrap';
const { app, core, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const glass = 7,
  shards = 8;
const titles = [...names, '液态玻璃', '破碎效果'];
const shapes = ['custom', 'selection', 'pill', 'drop', 'liquid'];
const kinds = ['triangle', 'block', 'strip', 'trail', 'pulse'];
const glassSliders = [
  ['size', '大小 %', 20, 140],
  ['bend', '折射 %', -25, 25],
  ['depth', '边缘厚度 %', 1, 28],
  ['frost', '磨砂 ‰', 0, 40],
  ['dispersion', '色散 %', 0, 35],
  ['light', '光向 °', 0, 360],
  ['shine', '高光 %', 0, 200],
  ['shadow', '投影 %', 0, 90],
];
function defaults(mode) {
  if (mode === glass)
    return {
      shape: 0,
      rim: 0,
      size: 100,
      bend: 13,
      depth: 11,
      frost: 0,
      dispersion: 4,
      light: 235,
      shine: 85,
      shadow: 38,
    };
  if (mode === shards) return { ...preset, type: 0, only: 0 };
  return { ...initial, ...wrapDefaults, ...interactionDefaults, ...screenDefaults };
}
const states = titles.map((_, i) => defaults(i));
const bindings = titles.map(() => ({}));
let mode = 4,
  busy = false,
  docID,
  fields = [];
const status = (s, error = false) => {
  el('status').textContent = s;
  el('status').style.color = error ? '#ffac99' : '#96e3d0';
};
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
  el('tabs').innerHTML = [4, glass, shards, 6, 5, 2, 0, 1, 3]
    .map((i) =>
      button(
        'tab' + i,
        i === 1 ? '贴图置换' : titles[i],
        () => {
          mode = i;
          syncDocument();
          render();
          el('content').scrollTop = 0;
        },
        mode === i ? 'tab active' : 'tab',
      ),
    )
    .join('');
  let head = '',
    extra = '',
    list = sliders.slice(0, 4),
    note = '新图层放在素材上方。有选区时只处理选区。';
  fields = [['source', '素材图层']];
  switch (mode) {
    case 1:
      fields.push(['map', '置换图']);
      break;
    case 2:
      list = sliders.slice(3);
      extra = options('finish', finishes);
      break;
    case 3:
      list = sliders.slice(0, 3);
      extra = options('style', styles);
      break;
    case 4:
      fields = [
        ['front', '立绘 · 透明背景'],
        ['source', '文字或图案'],
      ];
      list = controls;
      note = '新文字放在立绘下方。无选区时隐藏原文字，有选区时保留。';
      break;
    case 5:
      list = screens;
      extra =
        options('pattern', ['平行线', '圆点', '交叉排线']) + options('paper', ['黑线', '白线', '原图色']);
      break;
    case 6:
      fields = [
        ['front', '人物 · 透明背景'],
        ['source', '背景'],
      ];
      list = interaction;
      extra =
        '<div class="options">' +
        recipes
          .map(([name, values], i) =>
            button('recipe' + i, name, () => {
              Object.assign(p, values);
              render();
            }),
          )
          .join('') +
        '</div>' +
        options('pass', passes) +
        '<div class="hint">轮廓光颜色</div>' +
        options('tint', tints);
      note = '合成层放在人物上方。背景有透明区域时，完整合成会隐藏两张原层。';
      break;
    case glass:
      head =
        '<div class="title">玻璃形状</div>' +
        options('shape', ['图层轮廓', '当前选区', '胶囊', '圆透镜', '水滴']) +
        options('rim', ['背景折射', '仅透明质感']);
      fields = p.shape === 0 ? [['silhouette', '玻璃轮廓 · 文字或图形']] : [];
      if (!p.rim) fields.push(['source', '折射背景 · 建议用实底图']);
      else if (p.shape !== 0) fields.push(['source', '放置基准 · 不取色']);
      list = glassSliders.filter(
        ([key]) =>
          !(key === 'size' && p.shape < 2) &&
          !(p.rim && ['bend', 'frost', 'dispersion', 'shadow'].includes(key)),
      );
      note =
        p.shape === 0
          ? p.rim
            ? '质感叠在轮廓层上方，保留原层。'
            : '只折射指定背景。结果放在轮廓层上方，隐藏原轮廓。'
          : p.rim
            ? '透明质感放在基准层上方。'
            : '玻璃放在指定背景上方，透明部分按白色处理。';
      break;
    case shards:
      head =
        options('type', ['三角破碎', '方块破碎', '横切片', '取色拖尾', '轮廓扩散']) +
        options('only', ['完整效果', '仅特效']);
      fields = [['source', '破碎素材 · 按透明度取形']];
      list = burstSliders.filter((_, i) =>
        p.type === 4 ? i >= 7 : p.type === 3 ? [0, 1, 2, 4, 6, 10].includes(i) : i < 7 || i === 10,
      );
      note =
        '新层放在素材上方。' +
        (p.only ? '只输出特效，保留原层。' : '有选区时仅处理局部并保留原层，无选区时隐藏原层。');
      break;
  }
  el('content').innerHTML =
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
      .join('');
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
async function apply() {
  if (busy) return;
  if (syncDocument()) {
    render();
    return;
  }
  busy = true;
  el('apply').disabled = true;
  try {
    const p = { ...states[mode] };
    const optics = mode === glass ? parameters(shapes[p.shape], p) : null;
    status('正在生成…');
    const done = await core.executeAsModal(
      async (ctx) => {
        const inputs = resolve();
        if (mode === glass) {
          if (p.shape === 1 && !app.activeDocument.selection?.bounds) throw Error('请先在画布建立局部选区。');
          await generate(ctx, p.rim ? 'rim' : 'layer', optics.shape, optics.p, inputs);
        } else if (mode === shards) {
          if (p.type < 3) p.kind = kinds[p.type];
          else p.mode = kinds[p.type];
          await burst(ctx, p, !!p.only, inputs.source);
        } else await effect(ctx, mode, p, null, inputs);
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
  states[mode] = defaults(mode);
  bindings[mode] = {};
  syncDocument();
  render();
});
el('apply').addEventListener('click', apply);
syncDocument();
render();
setInterval(() => {
  if (!busy && syncDocument()) render();
}, 800);
