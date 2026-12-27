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
];

export function vectorSvg(index, seed, variant, color, parameters = {}) {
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
  if (index === 2 && parameters.randomLen == null) p.randomLen = 35;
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
  if (index === 3) p.palette = 'custom';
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
    chosen,
    timer;
  function svg() {
    return vectorSvg(index, seed, variant, color, values);
  }
  function refresh() {
    clearTimeout(timer);
    el('image').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg());
    el('seed').textContent = '种子 ' + seed;
  }
  function draw() {
    clearTimeout(timer);
    const [, gen, list] = kinds[index];
    const row = (items, active, prefix) =>
      '<div class="options">' +
      items
        .map(
          ([label], i) =>
            `<div class="chip ${i === active ? 'active' : ''}" style="${prefix === 'kind' ? 'width:29%' : ''}" id="svg-${prefix}${i}">${label}</div>`,
        )
        .join('') +
      '</div>';
    dialog.innerHTML = `<div style="display:flex;flex-direction:column;width:340px;padding:10px">
    <div class="title">SVG 素材 · 嵌入智能对象</div>${row(kinds, index, 'kind')}
    <div style="display:flex;justify-content:center;align-items:center;background:#52565e;height:155px"><img id="svg-image" style="width:150px;height:150px"/></div>
    ${row(variants[index] || [], variant, 'variant')}
    <div class="row">${colors.map((c, i) => `<div id="svg-color${i}" style="cursor:pointer;background:${c};height:20px;flex:1;margin:4px;border-radius:5px;border:2px solid ${color === c ? '#99ffe0' : '#42444a'}"></div>`).join('')}</div>
    ${list.map(([key, label, min, max]) => `<sp-slider id="svg-${key}" style="width:300px" min="${min}" max="${max}" value="${values[key] ?? (key === 'randomLen' ? 35 : gen.defaultParams[key])}"><sp-label slot="label">${label}</sp-label></sp-slider>`).join('')}
    <div class="row"><div id="svg-seed" class="hint"></div><div class="link" id="svg-next">换一组</div><div class="info"></div><sp-button id="svg-cancel">取消</sp-button><sp-button variant="cta" id="svg-place">置入图层</sp-button></div></div>`;
    const click = (id, fn) => el(id).addEventListener('click', fn);
    kinds.forEach((_, i) =>
      click('kind' + i, () => {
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
    click('next', () => {
      seed = (seed % 9999) + 1;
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
