import { popStarClusterGenerator } from '../src/generators/popStarCluster';
import { dotMatrixGenerator } from '../src/generators/dotMatrix';
import { halftoneGenerator } from '../src/generators/halftone';
import { dashLineGenerator } from '../src/generators/dashLine';
import { raysGenerator } from '../src/generators/rays';
import { particleDriftGenerator } from '../src/generators/particleDrift';
import { focusBurstGenerator } from '../src/generators/focusBurst';
import { polyShardGenerator } from '../src/generators/polyShard';
import { randomizeGeneratorState } from '../src/core/aesthetics';

export const generators = [
  halftoneGenerator,
  dashLineGenerator,
  dotMatrixGenerator,
  popStarClusterGenerator,
  raysGenerator,
  particleDriftGenerator,
  focusBurstGenerator,
  polyShardGenerator,
];
export const names = [
  '波普圆点',
  '虚点线',
  '点阵',
  '波普星带',
  '放射线',
  '粒子飘带',
  '漫画集中线',
  '撞色碎片',
];
export const boards = [
  ['1:1', 1000, 1000],
  ['2:1', 1800, 900],
  ['3:1', 2100, 700],
  ['16:9', 1600, 900],
  ['3:4', 900, 1200],
];
const fadeDefaults = {
  _fadeMode: 'none',
  _fadeRender: 'mask',
  _fadeItemDirection: 'reverse',
  _fadeAngle: 90,
  _fadeStart: 25,
  _fadeMinOpacity: 0,
};
const menu = (key, label, choices) => ({
  type: 'segmented',
  key,
  label,
  options: choices.map(([value, label]) => ({ value, label })),
});
const range = (key, label, min, max) => ({ type: 'slider', key, label, min, max, step: 5 });
export function fadeControls(p) {
  const controls = [
    menu('_fadeMode', '渐隐范围', [
      ['none', '关闭'],
      ['linear', '单向'],
      ['bilateral', '两端'],
      ['radial', '四周'],
      ['radialHollow', '镂空'],
    ]),
    menu('_fadeRender', '渐隐方式', [
      ['mask', '整体羽化'],
      ['itemGradient', '逐个渐变'],
      ['itemAlpha', '图元渐隐'],
      ['dither', '稀疏消散'],
    ]),
  ];
  if (p._fadeMode === 'none') return controls;
  if (['linear', 'bilateral'].includes(p._fadeMode)) {
    if (p._fadeRender === 'itemGradient') {
      const modes =
        p._fadeMode === 'linear'
          ? [
              ['reverse', '由淡到浓'],
              ['forward', '由浓到淡'],
            ]
          : [['reverse', '跟随图形']];
      controls.push(menu('_fadeItemDirection', '图形方向', [...modes, ['angle', '自定角度']]));
    }
    if (p._fadeRender !== 'itemGradient' || p._fadeItemDirection === 'angle')
      controls.push(range('_fadeAngle', '渐隐角度 °', -180, 180));
  }
  controls.push(
    range('_fadeStart', p._fadeMode === 'radialHollow' ? '中心镂空半径 %' : '清晰保留区域 %', 0, 80),
    range('_fadeMinOpacity', '末端不透明度 %', 0, 50),
  );
  return controls;
}

export function initial(gen, preset, previous) {
  return {
    params: { ...fadeDefaults, ...gen.defaultParams, ...preset?.params },
    interactiveState: preset?.interactiveState
      ? JSON.parse(JSON.stringify(preset.interactiveState))
      : (previous?.interactiveState ?? gen.createInitialInteractiveState?.() ?? {}),
    images: previous?.images ?? {},
  };
}
export function randomize(gen, state, locks) {
  const result = randomizeGeneratorState(
    gen,
    state.params,
    state.interactiveState,
    Object.values(state.images).some(Boolean),
    locks,
  );
  return { ...state, params: result.params, interactiveState: result.interactiveState };
}

export function buildVector(gen, state, board, preview = false) {
  const [, canvasWidth, canvasHeight] = board;
  const interactiveState =
    !preview && gen === dotMatrixGenerator
      ? { ...state.interactiveState, pendingStartKey: null }
      : state.interactiveState;
  const scene = gen.buildScene(state.params, {
    interactiveState,
    images: state.images,
    canvasWidth,
    canvasHeight,
  });
  scene.reframe(canvasWidth, canvasHeight);
  if (preview) state.offset = scene.getContentOffset();
  scene.applyFadeParams(state.params);
  const svg = scene.toSvgString();
  // The web canvas draws handles separately. SceneBuilder omits these in SVG,
  // so serialize only those paths as a preview overlay outside masks and clips.
  if (preview) {
    const handles = scene.items.filter((item) => item.style.guideOnly);
    if (handles.length) {
      const overlay = new scene.constructor(canvasWidth, canvasHeight);
      overlay.items = handles.map((item) => ({ ...item, style: { ...item.style, guideOnly: false } }));
      const [x, y] = scene.getContentOffset();
      const body = overlay.toSvgString().replace(/^<svg[^>]*>|<\/svg>$/g, '');
      return svg.replace('</svg>', () => `<g transform="translate(${x} ${y})">${body}</g></svg>`);
    }
  }
  return svg;
}
