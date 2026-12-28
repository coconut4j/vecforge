import { lens } from './lens';
import { generate, parameters } from './engine';
import { apply as effect, names, sliders, screens, controls, interaction, recipes } from './effects';
import { apply as burst, sliders as burstSliders } from './burst';
import { preset } from '../src/burst/geometry';
import { initial, finishes, styles } from '../src/effects/kernel';
import { interactionDefaults, passes, tints } from './interaction';
import { screenDefaults } from './screen';
import { wrapDefaults } from './wrap';
const glass = 7,
  shards = 8;
const titles = [...names, '液态玻璃', '破碎效果'];
const shapes = ['custom', 'selection', 'pill', 'drop', 'liquid'];
const kinds = ['triangle', 'block', 'strip', 'trail', 'pulse'];
export const glassSliders = [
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

export { defaults, titles, glass, shards };
export function layout(mode, p, options, button, render) {
  let head = '',
    extra = '',
    list = sliders.slice(0, 4),
    note = '新图层放在素材上方。有选区时只处理选区。';
  let fields = [['source', '素材图层']];
  if ([0, 1, 3].includes(mode)) note = '无选区时隐藏原层，有选区时保留原层。';
  switch (mode) {
    case 1:
      fields = [
        ['source', '原图 · 需要变形的素材'],
        ['map', '置换图 · 明暗控制位移'],
      ];
      list = [sliders[0], sliders[3]];
      break;
    case 0:
      fields = [['source', '需要波纹的图像']];
      break;
    case 2:
      fields = [['source', '透明底字形或标志']];
      list = [
        ['amount', '反射强度 %', -95, 95],
        ['phase', '反射相位 °', 0, 360],
        sliders[3],
        ...sliders.slice(4),
      ];
      extra = options('finish', finishes);
      break;
    case 3:
      fields = [['source', '文字或图案']];
      list = sliders.slice(0, p.style === 0 || p.style === 2 ? 3 : 1);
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
      fields = [['source', '照片或插画']];
      list = screens;
      extra =
        options('pattern', ['平行线', '圆点', '交叉排线']) + options('paper', ['黑线', '白线', '原图色']);
      break;
    case 6:
      fields = [
        ['front', '人物 · 透明背景'],
        ['source', '背景'],
      ];
      const lighting = p.pass === 0 || p.pass === 1;
      list = interaction.filter(([key]) => {
        if (p.pass === 0 || key === 'reachPx') return true;
        if (p.pass === 2) return key === 'drift';
        if (p.pass === 3) return key === 'bleed';
        return ['sun', 'glow', 'cast'].includes(key);
      });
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
        (lighting ? '<div class="hint">轮廓光颜色</div>' + options('tint', tints) : '');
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

  return { fields, head, extra, list, note };
}
export function processEffect(ctx, mode, settings, inputs, preview) {
  const p = { ...settings };
  if (mode === glass && p.shape >= 5) return lens(ctx, p, preview, inputs.source, inputs.existing);
  if (mode === glass) {
    const optics = parameters(shapes[p.shape], p);
    return generate(ctx, p.rim ? 'rim' : 'layer', optics.shape, optics.p, inputs, preview);
  }
  if (mode === shards) {
    if (p.type < 3) p.kind = kinds[p.type];
    else p.mode = kinds[p.type];
    return burst(ctx, p, !!p.only, inputs.source, preview);
  }
  return effect(ctx, mode, p, preview, inputs);
}
