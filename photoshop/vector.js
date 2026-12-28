import { popStarClusterGenerator } from '../src/generators/popStarCluster';
import { dotMatrixGenerator } from '../src/generators/dotMatrix';
import { halftoneGenerator } from '../src/generators/halftone';
import { dashLineGenerator } from '../src/generators/dashLine';
import { raysGenerator } from '../src/generators/rays';
import { particleDriftGenerator } from '../src/generators/particleDrift';
import { focusBurstGenerator } from '../src/generators/focusBurst';
import { polyShardGenerator } from '../src/generators/polyShard';
import { createRng } from '../src/core/math';

const kinds = [
  [
    '波普圆点',
    halftoneGenerator,
    [
      ['spacing', '间距', 14, 86],
      ['maxRadius', '半径', 3, 28],
      ['scatterFloor', '保留 %', 2, 50],
    ],
  ],
  [
    '虚点线',
    dashLineGenerator,
    [
      ['strokeWidth', '线宽', 1, 25],
      ['dashLen', '段长', 5, 65],
      ['unitGap', '间隔', 3, 55],
      ['angle', '角度', -90, 90],
    ],
  ],
  [
    '点阵',
    dotMatrixGenerator,
    [
      ['spacing', '点距', 32, 74],
      ['dotSize', '底点大小', 2, 9],
      ['activeSize', '节点大小', 5, 16],
      ['lineWidth', '连线宽度', 1, 9],
    ],
  ],
  [
    '波普星带',
    popStarClusterGenerator,
    [
      ['starCount', '数量', 5, 30],
      ['starSize', '尺寸', 40, 168],
      ['beltSpread', '散落范围', 0, 180],
      ['outlineRings', '描边层数', 1, 4],
    ],
  ],
  [
    '放射线',
    raysGenerator,
    [
      ['count', '数量', 8, 180],
      ['innerRadius', '内径', 5, 320],
      ['randomLen', '随机 %', 0, 80],
    ],
  ],
  [
    '粒子飘带',
    particleDriftGenerator,
    [
      ['count', '数量', 12, 68],
      ['spread', '扩散', 30, 280],
      ['maxSize', '大小', 22, 78],
    ],
  ],
  [
    '漫画集中线',
    focusBurstGenerator,
    [
      ['lineCount', '线数', 12, 160],
      ['tonePitch', '点距', 15, 65],
      ['innerJagged', '锯齿', 0, 100],
    ],
  ],
  [
    '撞色碎片',
    polyShardGenerator,
    [
      ['knifeCount', '切割', 1, 3],
      ['explodeGap', '间隔', 0, 65],
      ['strokeWidth', '描边', 1, 16],
    ],
  ],
];
const colors = ['#ff4778', '#1a202b', '#ffffff', '#38bdf8', '#ffc837', '#96e3d0'];
const variants = [
  [
    ['左上', 'tl'],
    ['右下', 'br'],
    ['对角', 'diagonal'],
    ['四角', 'corners'],
  ],
  [
    ['直线', 'line'],
    ['多行', 'multiLine'],
    ['圆环', 'circle'],
    ['矩形', 'rect'],
  ],
  [
    ['圆点', 'circle'],
    ['方块', 'square'],
    ['十字', 'cross'],
    ['蜂窝', 'honeycomb'],
  ],
  [
    ['闪电', 'starLightning'],
    ['五星', 'popFive'],
    ['爆炸星', 'punkBurst'],
    ['甜心', 'sweetMix'],
  ],
];

function circuit(seed) {
  const gen = dotMatrixGenerator;
  return gen.onRandomize({ ...gen.defaultParams }, gen.defaultParams, createRng(seed)).interactiveState;
}

function matrixParams(variant, color, values) {
  const style = variants[2][variant][1];
  return {
    ...dotMatrixGenerator.defaultParams, ...values,
    layout: style === 'honeycomb' ? 'honeycomb' : 'matrix',
    dotShape: style === 'honeycomb' ? 'circle' : style,
    activeColor: color, baseColor: color, baseOpacity: 0.7,
  };
}

export function vectorSvg(index, seed, variant, color, parameters = {}, matrixState) {
  const [, generator] = kinds[index];
  const p = {
    ...generator.defaultParams,
    seed,
    showHandles: false,
    color,
    primaryColor: color,
    customC1: color,
    ...parameters,
  };
  if (generator === popStarClusterGenerator) p.popStyle = variants[index][variant][1];
  if (generator === raysGenerator && parameters.randomLen == null) p.randomLen = 35;
  if (index === 0)
    Object.assign(p, {
      gradType: 'scatter',
      scatterSeed: seed,
      origin: variants[0][variant][1],
      clipShape: 'all',
      minRadius: 2,
    });
  if (index === 1) {
    const random = createRng(seed);
    p.pattern =
      '- · ' +
      Array.from({ length: 15 }, () => ['-', '·', '·', '--', '---', '_'][Math.floor(random() * 6)]).join(' ');
    Object.assign(p, { carrier: variants[1][variant][1], colorMode: 'solid', alternateRows: false });
  }
  if (generator === particleDriftGenerator) p.palette = 'custom';
  if (generator === dotMatrixGenerator) {
    const state = matrixState || circuit(seed);
    return generator.buildScene(matrixParams(variant, color, parameters), {
      interactiveState: { ...state, pendingStartKey: null },
    }).toSvgString();
  }
  return generator.buildScene(p, { images: {}, canvasWidth: 1000, canvasHeight: 1000 }).toSvgString();
}

async function place(doc, svg, name) {
  const { storage } = require('uxp');
  const { action, app, core, constants } = require('photoshop');
  const fs = storage.localFileSystem;
  const dir = await fs.getTemporaryFolder();
  const file = await dir.createFile('VecForge-' + Date.now() + '.svg');
  try {
    await file.write(svg, { format: storage.formats.utf8 });
    const token = fs.createSessionToken(file);
    await core.executeAsModal(
      async (ctx) => {
        if (app.activeDocument.id !== doc.id) throw Error('文档已切换，请重新生成。');
        const history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name });
        let success = false;
        try {
          const before = doc.activeLayers[0]?.id;
          const [result] = await action.batchPlay(
            [
              {
                _obj: 'placeEvent',
                null: { _path: token, _kind: 'local' },
                linked: false,
                freeTransformCenterState: { _enum: 'quadCenterState', _value: 'QCSAverage' },
                _options: { dialogOptions: 'dontDisplay' },
              },
            ],
            {},
          );
          const layer = doc.activeLayers[0];
          if (
            result?._obj === 'error' ||
            !layer ||
            layer.id === before ||
            layer.kind !== constants.LayerKind.SMARTOBJECT
          )
            throw Error(result?.message || 'Photoshop 未能置入 SVG 智能对象。');
          layer.name = name;
          success = !ctx.isCancelled;
        } finally {
          await ctx.hostControl.resumeHistory(history, success);
        }
        if (!success) throw Error('已取消置入');
      },
      { commandName: name },
    );
  } finally {
    await file.delete().catch(() => {});
  }
}

export async function vectorDialog(doc) {
  const dialog = document.createElement('dialog');
  document.body.appendChild(dialog);
  const el = (key) => document.getElementById('svg-' + key);
  let index = 0,
    seed = 1 + Math.floor(Math.random() * 9999),
    variant = 0,
    color = colors[0],
    values = {},
    matrixState,
    tool = 'connect',
    chosen,
    timer;
  function svg() {
    return vectorSvg(index, seed, variant, color, values, matrixState);
  }
  function refresh() {
    clearTimeout(timer);
    el('image').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg());
    el('seed').textContent = '种子 ' + seed;
  }
  function draw() {
    clearTimeout(timer);
    const [, gen, list] = kinds[index];
    const matrix = gen === dotMatrixGenerator;
    const row = (items, active, prefix) => !items.length ? '' :
      '<div class="options">' +
      items
        .map(
          ([label], i) =>
            `<div class="chip ${i === active ? 'active' : ''}" style="${prefix === 'kind' ? 'width:21%' : ''}" id="svg-${prefix}${i}">${label}</div>`,
        )
        .join('') +
      '</div>';
    dialog.innerHTML = `<div class="dialog" style="width:340px">
    <div class="title">SVG 素材 · 嵌入智能对象</div>${row(kinds, index, 'kind')}
    <div style="display:flex;justify-content:center;align-items:center;background:#38383a;border-radius:10px;height:${matrix ? 240 : 164}px"><img id="svg-image" style="width:${matrix ? 240 : 160}px;height:${matrix ? 240 : 160}px"/></div>
    ${matrix ? '<div class="row"><div class="info hint" id="svg-guide"></div><div class="link" id="svg-tool"></div><div class="link" id="svg-clear">清空</div></div>' : ''}
    ${row(variants[index] || [], variant, 'variant')}
    <div class="row">${colors.map((c, i) => `<div id="svg-color${i}" class="swatch${color === c ? ' selected' : ''}" style="background:${c}"></div>`).join('')}</div>
    <div id="svg-tools">${list.map(([key, label, min, max]) => `<sp-slider id="svg-${key}" style="width:300px;flex-shrink:0" min="${min}" max="${max}" value="${values[key] ?? (key === 'randomLen' ? 35 : gen.defaultParams[key])}"><sp-label slot="label">${label}</sp-label></sp-slider>`).join('')}</div>
    <div class="row"><div id="svg-seed" class="hint"></div><div class="link" id="svg-next">换一组</div><div class="info"></div><sp-button id="svg-cancel">取消</sp-button><sp-button variant="cta" id="svg-place">置入图层</sp-button></div></div>`;
    const click = (id, fn) => el(id).addEventListener('click', fn);
    kinds.forEach((_, i) =>
      click('kind' + i, () => {
        if (i === index) return;
        matrixState = undefined;
        tool = 'connect';
        index = i;
        variant = 0;
        values = {};
        draw();
      }),
    );
    variants[index]?.forEach((_, i) =>
      click('variant' + i, () => {
        variant = i;
        draw();
      }),
    );
    colors.forEach((c, i) =>
      click('color' + i, () => {
        color = c;
        draw();
      }),
    );
    for (const [key] of list)
      for (const event of ['input', 'change'])
        el(key).addEventListener(event, () => {
          values[key] = Number(el(key).value);
          clearTimeout(timer);
          timer = setTimeout(refresh, 60);
        });
    if (matrix) {
      const guide = () => {
        el('guide').textContent = tool === 'erase' ? '点节点删除相连线段' :
          matrixState?.pendingStartKey ? '点击终点，再点起点取消' : '依次点两个节点连线';
        el('tool').textContent = tool === 'erase' ? '改为连线' : '改为擦除';
      };
      guide();
      click('tool', () => {
        tool = tool === 'connect' ? 'erase' : 'connect';
        if (matrixState) matrixState.pendingStartKey = null;
        guide();
      });
      click('clear', () => {
        matrixState = dotMatrixGenerator.onAction('clearAll').interactiveState;
        guide();
        refresh();
      });
      el('image').addEventListener('pointerdown', (e) => {
        const rect = el('image').getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const next = gen.onCanvasInteract({
          type: 'pointerdown',
          x: 1000 * (e.clientX - rect.left) / rect.width,
          y: 1000 * (e.clientY - rect.top) / rect.height,
        }, { ...matrixParams(variant, color, values), drawMode: tool }, matrixState || circuit(seed));
        if (!next) return;
        matrixState = next;
        guide();
        refresh();
      });
    }
    click('next', () => {
      matrixState = undefined;
      seed = (seed % 9999) + 1;
      if (matrix) return draw();
      refresh();
    });
    click('cancel', () => dialog.close());
    click('place', () => {
      chosen = svg();
      dialog.close();
    });
    refresh();
  }
  try {
    draw();
    await dialog.showModal();
  } finally {
    clearTimeout(timer);
    dialog.parentNode?.removeChild(dialog);
  }
  if (!chosen) return false;
  await place(doc, chosen, 'VecForge · ' + kinds[index][0] + ' #' + seed);
  return true;
}
