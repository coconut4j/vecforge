import { dragTransform, paintHandles, handles, maxRadius, radius, zoomView, panView } from './transform';
import { restoreGlass } from './glass-state';
import { position, canvas, focusBounds, lensBox, surround, expand } from './lens';
import { defaultGlass } from './glass-size';
import { glassSliders, defaults, titles, layout, processEffect } from './studio-model';
import { livePreview, layerIcon, frame } from './preview';
import { createDragTracker } from './drag';
const { app, core, constants } = require('photoshop');
const el = (id) => document.getElementById(id);
const violet = '#c0afff',
  muted = '#acaabb',
  raised = '#2b2a36';
const row = 'display:flex;flex-direction:row;align-items:center;';
const center = row + 'justify-content:center;';
const card = 'border-radius:9px;';
const grow = 'flex:1;min-width:0;';
const small = 'font-size:11px;color:' + muted + ';';
const bold = 'font-weight:bold;';
// Breathing room around the fitted document, as a fraction of its short side.
const fitMargin = 0.08;
const box = (content, style = '', id = '') =>
  `<div style="${style}"${id ? ' id="' + id + '"' : ''}>${content}</div>`;
const escape = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const gestures = [
  ['amount', '上下拖动调整波纹强度'],
  ['amount', '上下拖动调整置换强度'],
  ['angle', '左右拖动改变金属光向'],
  ['amount', '上下拖动调整文字变形'],
  ['lift', '上下拖动改变文字弧高'],
  ['pitch', '上下拖动调整网点间距'],
  ['sun', '左右拖动改变光源方向'],
  null,
  ['angle', '左右拖动改变飞散方向'],
];
const presets = {
  0: [
    ['涟漪', { amount: 23, cycles: 4 }],
    ['水波', { amount: 50, cycles: 2 }],
    ['震荡', { amount: 78, cycles: 7 }],
  ],
  1: [
    ['轻微', { amount: 20 }],
    ['强烈', { amount: 78 }],
    ['反向', { amount: -50 }],
  ],
  2: [
    ['薄银', { finish: 0, bevel: 4, contrast: 94 }],
    ['厚金', { finish: 1, bevel: 16, contrast: 120 }],
    ['冷钛', { finish: 3, bevel: 9, contrast: 142 }],
  ],
  3: [
    ['飘带', { style: 2, amount: 53, cycles: 2 }],
    ['上拱', { style: 1, amount: 65 }],
    ['透视', { style: 4, amount: 48 }],
  ],
  5: [
    ['细线', { pattern: 0, pitch: 6 }],
    ['漫画点', { pattern: 1, pitch: 12 }],
    ['交叉线', { pattern: 2, pitch: 9 }],
  ],
  4: [
    ['轻弧', { lift: 24, lead: 140, squeeze: 6 }],
    ['紧贴轮廓', { lift: 58, lead: 110, curve: 80 }],
    ['向下绕', { lift: -48, lead: 190 }],
  ],
  7: [
    ['清透', { bend: 14, frost: 0, dispersion: 3, shine: 92 }],
    ['磨砂', { bend: 8, frost: 22, dispersion: 1, shine: 70 }],
    ['棱彩', { bend: 22, frost: 2, dispersion: 28, shine: 135 }],
  ],
  8: [
    ['轻散', { count: 85, length: 22, turn: 18, spread: 10 }],
    ['爆裂', { count: 320, length: 72, turn: 95, spread: 68 }],
    ['逆风', { angle: 165, length: 60, spread: 23 }],
  ],
};
const guides = [
  '选择需要产生波纹的图像，调整波幅和方向。',
  '先选原图，再选一张提供明暗变化的置换图。',
  '选一个透明底的标志或字形，也可以先在 PS 画选区。',
  '选择一行文字或图案，然后选择变形方式。',
  '让文字横穿人物的轮廓。立绘需有透明背景，两层不必相邻。',
  '选择照片或插画，再试试圆点和交叉排线。',
  '选择透明人物和背景，让边缘光与背景产生互动。',
  '文字或图形决定外形，背景决定折射内容。也可直接选胶囊等形状。',
  '选择要打散的素材。想局部破碎，可在运行前用套索圈出范围。',
];
function layersOf(layers, path = '', out = []) {
  for (const layer of Array.from(layers)) {
    if (layer.kind === constants.LayerKind.GROUP) layersOf(layer.layers, path + layer.name + ' / ', out);
    else out.push({ layer, path });
  }
  return out;
}
function lensDefaults(doc, focus = canvas(doc)) {
  const width = focus.right - focus.left,
    height = focus.bottom - focus.top;
  const size = defaultGlass(width, height);
  const p = {
    ...defaults(7),
    shape: 5,
    pxWidth: size.width,
    pxHeight: size.height,
    roundness: 0,
    view: expand(focus, fitMargin),
    viewMode: 'focus',
  };
  position(p, doc, focus.cx ?? focus.left + width / 2, focus.cy ?? focus.top + height / 2);
  return p;
}
async function workspace(doc, state) {
  const dialog = document.createElement('dialog');
  dialog.style.padding = '0px';
  dialog.style.backgroundColor = '#17171e';
  dialog.style.borderRadius = '14px';
  let layers;
  function getLayers() {
    if (!layers) {
      const selected = new Set(Array.from(doc.activeLayers || []).map((l) => l.id));
      layers = layersOf(doc.layers)
        .map(({ layer, path }) => ({
          layer,
          path,
          name: layer.name,
          id: layer.id,
          visible: layer.visible,
          selected: selected.has(layer.id),
        }))
        .sort((a, b) => Number(b.selected) - Number(a.selected));
    }
    return layers;
  }
  const icons = new Map();
  let picking,
    request,
    events,
    drawing = 0,
    closed = false,
    jobs = Promise.resolve(),
    preview,
    drag,
    spaceDown = false;
  const dragPointer = createDragTracker({
    onMove: (e) => {
      if (drag) drag(e.clientX, e.clientY, e.shiftKey);
    },
    onEnd: () => {
      if (drag && isLens()) preview?.update();
      drag = null;
      const img = el('previewImage');
      if (img && spaceDown) img.style.cursor = 'grab';
    },
  });
  let mode = state.mode;
  let single = false;
  const btn = (id, label, fn, style = '') => {
    events.push([id, fn]);
    return box(label, 'cursor:pointer;' + style, id);
  };
  const chip = (id, label, fn, active = false) =>
    btn(
      id,
      label,
      fn,
      center +
        card +
        'padding:7px 8px;margin:2px;font-size:12px;flex-grow:1;' +
        (active
          ? 'background-color:' + violet + ';color:#20192f;' + bold
          : 'background-color:' + raised + ';color:#e3e0ef;'),
    );
  const group = (items) => box(items.join(''), row + 'flex-wrap:wrap;margin:3px -2px;');
  const label = (text) => box(text, small + bold + 'margin:14px 0 6px;');
  const refs = () => state.refs[mode];
  const params = () => state.params[mode];
  const isLens = () => mode === 7 && params().shape >= 5;
  const entry = () => isLens() && !state.editing;
  const selecting = () => !state.editing && mode !== 7;
  const setters = {};
  function choose(layer) {
    if (entry()) return openEditor(layer);
    if (fields.some(([key]) => key !== picking && refs()[key]?.id === layer.id)) return;
    state.message = '';
    state.original = false;
    refs()[picking] = layer;
    picking = null;
    if (selecting() && fields.every(([key]) => refs()[key])) return openEditor();
    draw();
  }
  function openEditor(source) {
    state.message = '';
    state.background = source;
    state.editing = true;
    state.original = false;
    request = { transition: true };
    dialog.close();
  }
  function syncGeometry(skip) {
    const p = params(),
      b = lensBox(p);
    const values = { pxWidth: p.pxWidth, pxHeight: p.pxHeight, posX: b.left, posY: b.top };
    if (p.shape === 6) values.cornerPx = radius(p);
    for (const [id, value] of Object.entries(values)) {
      if (id !== skip) el(id).value = String(value);
    }
    if (!state.original) paintHandles(el, p);
  }
  function previewScale() {
    const img = el('previewImage'),
      p = params();
    const width = img?.style.width ? parseFloat(img.style.width) : 0;
    const span = p?.view ? p.view.right - p.view.left : 0;
    return width && span ? (width / span) * 100 : 0;
  }
  function zoomLabel() {
    const z = previewScale();
    return z ? (z >= 10 ? Math.round(z) : z.toFixed(1)) + '%' : '—';
  }
  // Wheel zoom changes the view without rebuilding the dialog, so refresh the
  // zoom read-out and the overview chips in place.
  function syncViewUI() {
    if (el('zoomValue')) el('zoomValue').textContent = zoomLabel();
    const viewMode = params()?.viewMode;
    for (const id of ['focus', 'full', 'zoom']) {
      const node = el(id);
      if (!node) continue;
      const on = viewMode === id;
      node.style.backgroundColor = on ? violet : raised;
      node.style.color = on ? '#20192f' : '#e3e0ef';
      node.style.fontWeight = on ? 'bold' : 'normal';
    }
  }
  function zoomAt(factor, e) {
    if (drag) return;
    const img = el('previewImage');
    if (!img.style.width) return;
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const p = params();
    p.view = zoomView(
      doc,
      p.view,
      r,
      e?.clientX ?? r.left + r.width / 2,
      e?.clientY ?? r.top + r.height / 2,
      factor,
    );
    p.viewMode = 'custom';
    preview.update(true);
  }
  // Ctrl/⌘+1: one document pixel per screen pixel, centred on the current view.
  function zoomTo(percent) {
    if (drag) return;
    const img = el('previewImage');
    if (!img.style.width) return;
    const r = img.getBoundingClientRect();
    const p = params();
    const span = p.view.right - p.view.left;
    if (!r.width || !span) return;
    // The preview always fits the box, so a 100% view spans the displayed width.
    zoomAt((r.width * 100) / percent / span);
  }
  function setView(id) {
    const p = params();
    const focus = state.focus || canvas(doc);
    p.viewMode = id;
    if (id === 'focus') {
      position(p, doc, focus.cx ?? (focus.left + focus.right) / 2, focus.cy ?? (focus.top + focus.bottom) / 2);
      p.view = expand(focus, fitMargin);
    } else if (id === 'full') p.view = expand(canvas(doc), fitMargin);
    else p.view = expand(lensBox(p), 0.5);
    state.original = false;
    draw();
  }
  function settings() {
    if (selecting()) {
      const empty = () => '';
      const config = layout(mode, params(), empty, empty, empty);
      return { ...config, head: '', extra: '', list: [] };
    }
    if (entry()) {
      const active = doc.activeLayers?.length === 1 ? doc.activeLayers[0] : null;
      const current = active && active.kind !== constants.LayerKind.GROUP;
      const saved = current && restoreGlass(active);
      return {
        fields: [['background', '折射背景']],
        head:
          label('可见图层合成') +
          (saved
            ? chip(
                'refresh',
                '更新选中的玻璃',
                () => {
                  request = { refresh: active, saved };
                  dialog.close();
                },
                true,
              )
            : '') +
          chip('visible', '新建玻璃 · 取样可见画面', () => openEditor(null), !saved) +
          label('其他取样方式') +
          (current && !saved
            ? chip('current', '仅当前层 · ' + escape(active.name), () => openEditor(active))
            : '') +
          chip('single', single ? '返回可见画面' : '指定单个背景层', () => {
            single = !single;
            draw();
          }) +
          label('自定义轮廓') +
          chip('preset3', '用文字、图形层或 PS 选区', () => {
            params().shape = 0;
            picking = null;
            draw();
          }),
        extra: '',
        list: [],
        note: '保存的是当前效果。设计修改后，选中玻璃层重新运行脚本即可更新。',
      };
    }
    const p = params();
    const shapes =
      mode === 7
        ? group(
            (state.editing ? ['椭圆', '圆角矩形', '胶囊'] : ['椭圆', '圆角矩形', '胶囊', '其他形状']).map(
              (name, i) =>
                chip(
                  'preset' + i,
                  name,
                  () => {
                    p.shape = i === 3 ? 0 : i + 5;
                    p.roundness = i === 0 ? 0 : 45;
                    if (p.shape === 6 && p.cornerPx == null) p.cornerPx = radius(p);

                    state.original = false;
                    picking = null;
                    draw();
                  },
                  i === 3 ? !isLens() : p.shape === i + 5,
                ),
            ),
          )
        : '';
    if (isLens()) {
      const b = lensBox(p);
      const dimensions = [
        ['pxWidth', '宽', p.pxWidth],
        ['pxHeight', '高', p.pxHeight],
        ['posX', 'X', b.left],
        ['posY', 'Y', b.top],
        ...(p.shape === 6 ? [['cornerPx', '圆角', radius(p)]] : []),
      ].map(([key, name, value]) => {
        function edit(e) {
          const v = Number(e.target.value);
          if (e.target.value === '' || !Number.isFinite(v)) return;
          const n = Math.round(v);
          if (key === 'posX' || key === 'posY') {
            position(
              p,
              doc,
              key === 'posX' ? n + p.pxWidth / 2 : p.cx,
              key === 'posY' ? n + p.pxHeight / 2 : p.cy,
            );
          } else if (key === 'cornerPx') {
            p.cornerPx = Math.max(0, Math.min(n, maxRadius(p)));
          } else {
            p[key] = Math.max(1, Math.min(key === 'pxWidth' ? doc.width : doc.height, n));
            position(p, doc);
          }
          const box = lensBox(p);
          if (
            box.left < p.view.left ||
            box.right > p.view.right ||
            box.top < p.view.top ||
            box.bottom > p.view.bottom
          ) {
            p.view = surround(doc, box, 0.35);
            p.viewMode = 'custom';
          }
          syncGeometry(key);
          preview.update(true);
        }
        events.push(
          [key, edit, 'input'],
          [
            key,
            () => {
              if (p.shape === 6) p.cornerPx = radius(p);
              syncGeometry();
            },
            'blur',
          ],
        );
        return box(
          box(name + ' / px', small) +
            '<input type="text" id="' +
            key +
            '" value="' +
            value +
            '" style="width:116px;height:30px;background-color:#33313f;border:1px solid #524d65;border-radius:6px;color:#fafaff;padding:4px 8px;"/>',
          grow,
        );
      });
      return {
        fields: [],
        head:
          shapes +
          box(dimensions.slice(0, 2).join(''), row + 'margin-top:8px;') +
          box(dimensions.slice(2, 4).join(''), row + 'margin-top:6px;') +
          (p.shape === 6
            ? box(dimensions[4] + box('拖动绿色圆点', small + grow), row + 'margin-top:6px;')
            : p.shape === 5
              ? range(['roundness', '弧度 · 椭圆 → 方圆', 0, 100])
              : ''),
        extra: '',
        list: glassSliders.slice(1),
        note: state.existing
          ? '旧玻璃已排除。确认后将替换原层像素，保留图层位置。'
          : state.background
            ? '仅取样指定层，输出静态玻璃。'
            : '保存到文档顶层。选中结果再运行脚本可更新折射。',
      };
    }
    const config = layout(
      mode,
      params(),
      (key, items) =>
        group(
          items.map((v, i) =>
            chip(
              key + i,
              v,
              () => {
                params()[key] = i;
                picking = null;

                draw();
              },
              params()[key] === i,
            ),
          ),
        ),
      chip,
      draw,
    );
    config.head = shapes + config.head;
    return config;
  }
  let fields;
  function inputs() {
    if (isLens()) return { source: state.background, existing: state.existing };
    const result = {};
    for (const [key, name] of fields) {
      const layer = refs()[key];
      if (!layer) throw Error('请选择' + name);
      if (key === 'front' && !layer.visible) throw Error('请先在 PS 中显示人物图层。');
      if (Object.values(result).some((v) => v.id === layer.id)) throw Error('请为两个角色选择不同图层。');
      result[key] = layer;
    }
    return result;
  }
  function range([key, name, min, max]) {
    const v = params()[key];
    const set = (n) => {
      const value = Math.round(Math.max(min, Math.min(max, n)));
      params()[key] = value;
      el('num' + key).textContent = String(value);
      el('bar' + key).style.width = ((value - min) / (max - min)) * 100 + '%';
      preview?.update();
    };
    setters[key] = set;
    const step = (d) =>
      btn(
        (d < 0 ? 'minus' : 'plus') + key,
        d < 0 ? '−' : '+',
        () => set(params()[key] + d),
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
        dragPointer.cancel();
        drag = (x) => set(min + ((max - min) * (x - rect.left)) / rect.width);
        dragPointer.start(e, { surface: el('track' + key) });
        drag(e.clientX);
      },
      'pointerdown',
    ]);
    return box(
      box(box(name, grow + 'font-size:12px;') + box(v, bold + 'color:' + violet + ';', 'num' + key), row) +
        box(step(-1) + track + step(1), row + 'margin-top:3px;'),
      'margin-top:11px;',
    );
  }
  function draw() {
    dragPointer.cancel();
    drag = null;
    const version = ++drawing;
    events = [];
    const { head, extra, list, note, fields: roles } = settings();
    fields = roles;
    const missing = fields.find(([key]) => !refs()[key]);
    if (!picking) picking = missing?.[0] || (selecting() ? fields[0][0] : null);
    if (fields.length === 2 && refs()[fields[0][0]] && refs()[fields[0][0]].id === refs()[fields[1][0]]?.id) {
      delete refs()[fields[1][0]];
      picking = fields[1][0];
      return draw();
    }
    const target = fields.find(([key]) => key === picking);
    const ready = !missing && !target;
    const landing = entry() && !single;
    const items = target && !landing ? getLayers() : [];
    const nav = state.editing
      ? ''
      : [4, 7, 8, 6, 5, 2, 0, 1, 3]
          .map((i, k) =>
            btn(
              'tab' + i,
              box(
                '0' + (k + 1),
                'width:25px;font-size:10px;color:' + (i === mode ? violet : '#888696') + ';',
              ) + box(i === 1 ? '贴图置换' : titles[i]),
              () => {
                state.message = '';
                state.mode = mode = i;
                picking = null;

                state.original = false;
                el('settings').scrollTop = 0;
                draw();
              },
              row +
                card +
                'height:38px;padding:0 9px;margin-bottom:4px;' +
                (i === mode ? 'background-color:#39314f;color:#e2d9ff;' + bold : 'color:#cfccdb;'),
            ),
          )
          .join('');
    const slots = entry()
      ? ''
      : fields
          .map(([key, name], i) => {
            const layer = refs()[key];
            return btn(
              'pick' + key,
              box('0' + (i + 1) + '   ' + name, small + 'margin-bottom:4px;color:' + violet + ';') +
                box(
                  layer ? escape(layer.name) + '  ·  #' + layer.id : '点击选择图层',
                  bold + 'overflow:hidden;height:19px;',
                ),
              () => {
                picking = key;

                draw();
              },
              card +
                'margin-top:7px;padding:9px 11px;background-color:#292833;border:1px solid ' +
                (key === picking ? violet : '#3a3947') +
                ';',
            );
          })
          .join('');
    let stage;
    if (landing) {
      const selected = doc.activeLayers?.length === 1 ? restoreGlass(doc.activeLayers[0]) : null;
      stage =
        box(
          selected ? '已识别玻璃 · ' + selected.pxWidth + ' × ' + selected.pxHeight + ' px' : '当前可见画面',
          bold + 'color:' + violet + ';margin-bottom:8px;',
        ) +
        box(
          '<img id="previewImage" style="display:none"/>',
          center + card + 'height:258px;background-color:#111116;',
        ) +
        box('正在读取画面…', small + 'margin-top:5px;', 'previewStatus') +
        box(
          selected
            ? '更新时自动排除旧玻璃，按当前位置重算。取消会保留原图。'
            : '无需合并图层。设计改动后，选中玻璃层重新运行即可更新。',
          small + 'line-height:17px;margin-top:8px;',
        ) +
        box('请保留图层名末尾的 [VF1:…] 参数。', small + 'margin-top:4px;');
    } else if (target) {
      const rows = items
        .map(({ layer, path, name, id, visible, selected }, i) => {
          const used = fields.some(([key]) => key !== picking && refs()[key]?.id === id);
          const current = refs()[picking]?.id === id;
          return btn(
            'choose' + i,
            box(
              `<img id="thumb${i}" style="display:none"/>`,
              center + card + 'background-color:#17171d;width:38px;height:38px;margin-right:12px;',
            ) +
              box(
                box(escape(name), 'height:19px;overflow:hidden;' + bold) +
                  box(
                    (selected ? 'PS 已选  ' : '') + escape(path) + (visible ? '' : '已隐藏  ') + '#' + id,
                    small + 'height:15px;overflow:hidden;',
                  ),
                grow,
              ) +
              box(used ? '已占用' : current ? '已选择' : '选择  ›', 'color:' + violet + ';margin-left:8px;'),
            () => {
              choose(layer);
            },
            row +
              card +
              'height:47px;padding:0 12px;margin-top:5px;background-color:' +
              raised +
              ';' +
              (used ? 'opacity:0.45;' : ''),
          );
        })
        .join('');
      stage =
        box(
          box('选择' + target[1], bold + grow + 'font-size:15px;') + box(layers.length + ' 个图层', small),
          row + 'margin-bottom:6px;',
        ) +
        box(
          '<input type="text" id="search" placeholder="搜索图层名、组名或 #编号" style="width:280px;height:30px;background-color:#33313f;border:1px solid #524d65;border-radius:6px;color:#fafaff;padding:4px 8px;"/>' +
            box('已选层置顶', small + 'margin-left:10px;', 'hits') +
            (!missing
              ? chip('back', '返回预览', () => {
                  if (selecting()) return openEditor();
                  picking = null;
                  draw();
                })
              : ''),
          row,
        ) +
        box(rows, 'height:318px;overflow:auto;', 'layerList');
    } else {
      stage =
        box(
          box(
            isLens() ? escape(state.background?.name || '可见画面') : '实时预览',
            grow + bold + 'height:20px;overflow:hidden;',
          ) +
            (isLens()
              ? [
                  ['focus', '回到素材'],
                  ['full', '全图'],
                  ['zoom', '玻璃特写'],
                ]
                  .map(([id, name]) => chip(id, name, () => setView(id), params().viewMode === id))
                  .join('')
              : '') +
            chip(
              'compare',
              state.original ? '查看效果' : '对比原图',
              () => {
                state.original = !state.original;
                draw();
              },
              state.original,
            ),
          row,
        ) +
        box(
          box(
            '<img id="previewImage" draggable="false" style="display:none;cursor:move"/>' +
              (isLens() && !state.original && !state.hideHandles ? handles(params()) : ''),
            'position:relative;flex-shrink:0;',
            'imageFrame',
          ),
          center + card + 'height:314px;background-color:#111116;margin:8px 0;overflow:hidden;',
        ) +
        box(
          box('正在渲染…', small + grow, 'previewStatus') +
            (isLens() && !state.original
              ? btn(
                  'hideHandles',
                  state.hideHandles ? '显示边框' : '隐藏边框',
                  () => {
                    state.hideHandles = !state.hideHandles;
                    draw();
                  },
                  small + 'padding:4px 10px;',
                )
              : '') +
            (isLens()
              ? btn(
                  'zoomOut',
                  '−',
                  () => zoomAt(1.25),
                  center + 'width:32px;height:22px;background-color:#343041;',
                ) +
                box(zoomLabel(), small + bold + 'min-width:44px;text-align:center;', 'zoomValue') +
                btn(
                  'zoomIn',
                  '+',
                  () => zoomAt(0.8),
                  center + 'width:32px;height:22px;background-color:#343041;',
                ) +
                btn(
                  'zoom100',
                  '1:1',
                  () => zoomTo(100),
                  small + 'padding:3px 7px;margin-left:6px;background-color:#343041;border-radius:6px;',
                )
              : ''),
          row + 'flex-wrap:wrap;',
        );
      if (isLens()) {
        events.push([
          'imageFrame',
          (e) => {
            if (!e.deltaY) return;
            e.preventDefault?.();
            const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1;
            const steps = Math.max(-4, Math.min(4, (e.deltaY * unit) / 100));
            zoomAt(Math.pow(1.2, steps), e);
          },
          'wheel',
        ]);
        const start = (dir) => (e) => {
          e.preventDefault?.();
          const rect = el('previewImage').getBoundingClientRect();
          const transform = dragTransform(params(), doc, rect, dir, e);
          dragPointer.cancel();
          drag = (a, b, shift) => {
            transform(a, b, shift);
            syncGeometry();
            preview.update(true);
          };
          dragPointer.start(e, { surface: e.currentTarget || el('previewImage') });
          if (!dir) drag(e.clientX, e.clientY);
        };
        // Space + drag (or the middle mouse button) pans the view, like the
        // hand tool in Photoshop, without touching the glass geometry.
        const pan = (e) => {
          const start = { ...params().view };
          const rect = el('previewImage').getBoundingClientRect();
          dragPointer.cancel();
          drag = (x, y) => {
            params().view = panView(doc, start, rect, x - e.clientX, y - e.clientY);
            params().viewMode = 'custom';
            preview.update(true);
          };
          dragPointer.start(e, { surface: el('previewImage') });
          el('previewImage').style.cursor = 'grabbing';
        };
        events.push([
          'previewImage',
          (e) => {
            if (spaceDown || e.button === 1) {
              e.preventDefault?.();
              pan(e);
            } else if (!state.original) start('')(e);
          },
          'pointerdown',
        ]);
        if (!state.original && !state.hideHandles) {
          for (const d of ['n', 'e', 's', 'w']) {
            events.push(['edge' + d, start(d), 'pointerdown'], ['grip' + d, start(d), 'pointerdown']);
          }
          for (const d of ['nw', 'ne', 'sw', 'se', ...(params().shape === 6 ? ['radius'] : [])]) {
            events.push(['grip' + d, start(d), 'pointerdown']);
          }
        }
      }
    }
    const gesture = mode === 8 && params().type === 4 ? ['gap', '上下拖动改变轮廓间距'] : gestures[mode];
    if (ready && gesture && !state.original) {
      const [key] = gesture;
      const [, , min, max] = list.find(([k]) => k === key);
      events.push([
        'previewImage',
        (e) => {
          const start = params()[key],
            x0 = e.clientX,
            y0 = e.clientY;
          const horizontal = key === 'angle' || key === 'sun';
          dragPointer.cancel();
          drag = (x, y) => setters[key](start + ((horizontal ? x - x0 : y0 - y) * (max - min)) / 300);
          dragPointer.start(e, { surface: e.currentTarget || el('previewImage') });
          e.preventDefault?.();
        },
        'pointerdown',
      ]);
    }
    const active = doc.activeLayers?.length === 1 ? doc.activeLayers[0] : null;
    const shortcut =
      selecting() &&
      active &&
      active.kind !== constants.LayerKind.GROUP &&
      !fields.some(([key]) => key !== picking && refs()[key]?.id === active.id)
        ? chip('current', '用当前层 · ' + escape(active.name), () => choose(active), true)
        : '';
    const pair =
      selecting() && fields.length === 2 && doc.activeLayers?.length === 2
        ? items.filter((item) => item.selected)
        : [];
    const usePair =
      pair.length === 2
        ? chip(
            'usePair',
            '用 PS 已选两层 · 按从上到下顺序',
            () => {
              fields.forEach(([key], i) => {
                refs()[key] = pair[i].layer;
              });
              openEditor();
            },
            true,
          )
        : '';
    const swap =
      fields.length === 2 && ready
        ? chip('swap', '互换两层', () => {
            const [[a], [b]] = fields;
            const pair = refs();
            [pair[a], pair[b]] = [pair[b], pair[a]];
            state.original = false;
            draw();
          })
        : '';
    const quick =
      entry() || selecting()
        ? null
        : (mode === 8 && params().type === 4) || (mode === 7 && params().rim)
          ? null
          : presets[mode];
    const right =
      box(
        box(
          entry() ? '背景来源' : selecting() ? '需要 ' + fields.length + ' 个图层' : '效果设置',
          bold + grow + 'font-size:15px;',
        ) +
          (entry() || selecting()
            ? ''
            : btn(
                'reset',
                '重置参数',
                () => {
                  state.params[mode] = mode === 7 ? lensDefaults(doc, state.focus) : defaults(mode);
                  picking = null;
                  draw();
                },
                small + 'color:' + violet + ';',
              )),
        row,
      ) +
      head +
      slots +
      swap +
      (selecting()
        ? label('当前步骤 · ' + target[1]) +
          shortcut +
          usePair +
          box(
            '从列表中选择，选齐后自动打开预览。' + (fields.length === 2 ? '选反了可以在预览中互换。' : ''),
            small + 'line-height:18px;margin-top:10px;',
          )
        : '') +
      (quick
        ? label('快速预设') +
          group(
            quick.map(([title, p], i) =>
              chip('quick' + i, title, () => {
                Object.assign(params(), p);
                draw();
              }),
            ),
          )
        : '') +
      (entry() || selecting()
        ? ''
        : label(list.length > 4 ? '精细调整   ·   向下滚动查看更多' : '精细调整')) +
      extra +
      list.map(range).join('');
    const top = box(
      box(
        'VF',
        bold +
          card +
          center +
          'background-color:' +
          violet +
          ';color:#221c32;height:30px;width:34px;margin-right:10px;',
      ) +
        box('VecForge Studio', bold + 'font-size:16px;') +
        box('离线工作台', small + 'margin-left:10px;') +
        box(
          escape(doc.title || doc.name || '') + '   /   ' + doc.width + ' × ' + doc.height,
          small + grow + 'text-align:right;overflow:hidden;height:17px;margin:0 20px;',
        ) +
        btn('close', '关闭  ×', () => dialog.close(), small + 'padding:8px;'),
      row + 'height:58px;padding:0 17px;background-color:#22212b;',
    );
    const body = box(
      (state.editing
        ? ''
        : box(label('效果库') + nav, 'width:145px;padding:0 10px;height:494px;background-color:#1d1d26;')) +
        box(
          box(titles[mode], bold + 'font-size:21px;') +
            box(
              entry()
                ? single
                  ? '从列表选择一个单独取样的图层。'
                  : '新建时取样所有可见图层。选中已有玻璃，可重新计算折射和光影。'
                : isLens()
                  ? '拖内部移动，拖边框调整大小，Shift 拖角等比缩放。滚轮缩放；Alt/⌘+滚轮同效，Ctrl/⌘+0 全图，+1 为 100%，空格拖动平移。'
                  : ready && gesture
                    ? gesture[1] + '。' + guides[mode]
                    : guides[mode],
              small + 'line-height:17px;margin:6px 0 12px;min-height:34px;',
            ) +
            stage,
          grow + 'height:494px;padding:16px 20px;overflow:auto;',
        ) +
        box(
          right,
          'width:300px;height:494px;overflow:auto;background-color:#22212b;padding:15px;',
          'settings',
        ),
      row,
    );
    const bottom = box(
      box(
        box(
          state.message ||
            (landing ? '离线快照 · 手动更新' : missing ? '下一步 · 选择' + missing[1] : '输出到新图层'),
          bold + 'color:#d6cafa;',
        ) + box(note, small + 'margin-top:5px;'),
        grow,
      ) +
        (entry() || selecting()
          ? ''
          : state.editing
            ? btn(
                'return',
                state.existing ? '取消更新' : isLens() ? '换背景' : '返回选层',
                () => {
                  state.editing = false;
                  state.original = false;
                  request = { transition: true };
                  dialog.close();
                },
                center + card + 'width:95px;height:40px;margin-right:10px;background-color:#393646;',
              )
            : btn(
                'continue',
                state.keep ? '✓  生成后继续' : '○  生成后继续',
                () => {
                  state.keep = !state.keep;
                  draw();
                },
                'padding:10px;margin-right:9px;color:' + muted + ';',
              )) +
        (state.editing && !isLens()
          ? btn(
              'repeat',
              state.repeat ? '✓ 保存后继续' : '○ 保存后继续',
              () => {
                state.repeat = !state.repeat;
                draw();
              },
              small + 'padding:10px;',
            )
          : '') +
        (entry() || selecting()
          ? ''
          : btn(
              'apply',
              state.existing ? '更新原玻璃层' : state.editing ? '保存为新图层' : '生成新图层   →',
              () => {
                if (!ready) return;
                try {
                  request = { mode, p: { ...params() }, inputs: inputs() };
                  dialog.close();
                } catch (e) {
                  el('previewStatus').textContent = e.message;
                }
              },
              center +
                card +
                bold +
                'width:146px;height:40px;background-color:' +
                (ready ? violet : '#474452') +
                ';color:' +
                (ready ? '#1f1930' : '#aaa7b4') +
                ';',
            )),
      row + 'height:68px;padding:0 17px;background-color:#262531;',
    );
    const scroll = el('settings')?.scrollTop || 0;
    dialog.innerHTML = box(
      top + body + bottom,
      'width:940px;background-color:#17171e;color:#f5f4fc;font-size:13px;',
    );
    el('settings').scrollTop = scroll;
    for (const [id, fn, event] of events) {
      const element = el(id);
      element.addEventListener(event || 'click', fn);
      if (!event) {
        const opacity = element.style.opacity || '1';
        element.addEventListener('pointerenter', () => {
          element.style.opacity = String(Number(opacity) * 0.8);
        });
        element.addEventListener('pointerleave', () => {
          element.style.opacity = opacity;
        });
      }
    }
    if (preview) jobs = Promise.all([jobs, preview.stop()]).then(() => undefined);
    preview = null;
    if (landing) {
      preview = livePreview(
        (id) => (id === 'original' ? { checked: true } : el(id)),
        async (options) => {
          const bounds = canvas(doc);
          const { w, h, read } = frame(doc, bounds, options);
          return {
            w,
            h,
            pixels: await read({ id: 'visible', composite: true, bounds }),
            message: '当前画面 · ' + doc.width + ' × ' + doc.height + ' px',
          };
        },
        [440, 252],
      );
      preview.update();
    } else if (ready) {
      const original = state.original;
      preview = livePreview(
        (id) => (id === 'original' ? { checked: original } : el(id)),
        (options) => processEffect({}, mode, params(), inputs(), options),
        state.editing ? [590, 308] : [428, 308],
        isLens()
          ? () => {
              if (version !== drawing) return;
              const frame = el('imageFrame'),
                img = el('previewImage');
              if (!frame || !img) return;
              frame.style.width = img.style.width;
              frame.style.height = img.style.height;
              if (!state.original) paintHandles(el, params());
              syncViewUI();
            }
          : undefined,
      );
      preview.update();
    } else {
      const list = el('layerList');
      let shown = items.map((_, i) => i),
        generation = 0;
      function loadVisible() {
        const token = ++generation;
        const start = Math.max(0, Math.floor((list.scrollTop || 0) / 52) - 1);
        const indices = shown.slice(start, start + 10);
        jobs = jobs.then(async () => {
          for (const i of indices) {
            if (token !== generation) return;
            const { layer } = items[i];
            if (closed || version !== drawing) return;
            try {
              if (!icons.has(layer.id)) icons.set(layer.id, await layerIcon(doc, layer));
              const icon = icons.get(layer.id);
              if (closed || version !== drawing || !icon) continue;
              const img = el('thumb' + i);
              img.src = icon.url;
              img.style.width = icon.w + 'px';
              img.style.height = icon.h + 'px';
              img.style.display = 'block';
            } catch {
              /* A layer without a thumbnail remains selectable by name. */
            }
          }
        });
      }
      list.addEventListener('scroll', loadVisible);
      el('search').addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        shown = [];
        items.forEach(({ name, path, id }, i) => {
          const match = (path + name + ' #' + id).toLowerCase().includes(query);
          el('choose' + i).style.display = match ? 'flex' : 'none';
          if (match) shown.push(i);
        });
        list.scrollTop = 0;
        el('hits').textContent = shown.length + ' 个匹配';
        loadVisible();
      });
      loadVisible();
    }
  }
  document.body.appendChild(dialog);
  function typing(target) {
    const tag = target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  function keyDown(e) {
    if (!el('imageFrame') || !isLens() || typing(e.target)) return;
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key;
    if (mod && (key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
      e.preventDefault?.();
      setView('full');
    } else if (mod && (key === '1' || e.code === 'Digit1' || e.code === 'Numpad1')) {
      e.preventDefault?.();
      zoomTo(100);
    } else if (key === '+' || key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd') {
      e.preventDefault?.();
      zoomAt(1 / 1.2);
    } else if (key === '-' || key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
      e.preventDefault?.();
      zoomAt(1.2);
    } else if (key === ' ' || e.code === 'Space') {
      e.preventDefault?.();
      if (!spaceDown) {
        spaceDown = true;
        const img = el('previewImage');
        if (img) img.style.cursor = 'grab';
      }
    }
  }
  function releaseSpace(e) {
    if (e && e.type === 'keyup' && !(e.key === ' ' || e.code === 'Space')) return;
    spaceDown = false;
    const img = el('previewImage');
    if (img) img.style.cursor = state.original ? 'default' : 'move';
  }
  try {
    document.addEventListener?.('keydown', keyDown);
    document.addEventListener?.('keyup', releaseSpace);
    if (typeof window !== 'undefined') window.addEventListener?.('blur', releaseSpace);
    draw();
    await dialog.showModal();
    return request;
  } finally {
    closed = true;
    dragPointer.cancel();
    document.removeEventListener?.('keydown', keyDown);
    document.removeEventListener?.('keyup', releaseSpace);
    if (typeof window !== 'undefined') window.removeEventListener?.('blur', releaseSpace);
    await preview?.stop();
    await jobs;
    dialog.parentNode?.removeChild(dialog);
  }
}
async function refreshGlass(doc, state, layer, saved) {
  const name = 'VecForge · 更新液态玻璃';
  return core.executeAsModal(
    async (ctx) => {
      if (app.activeDocument.id !== doc.id) throw Error('文档已切换，请重新运行。');
      const history = await ctx.hostControl.suspendHistory({ documentID: doc.id, name });
      const visible = layer.visible;
      let commit = false;
      try {
        if (visible) layer.visible = false;
        const p = { ...defaults(7), ...saved, viewMode: 'zoom' };
        if (p.pxWidth > doc.width || p.pxHeight > doc.height) throw Error('玻璃尺寸超过当前画布。');
        position(p, doc);
        const focus = { ...lensBox(p), cx: p.cx, cy: p.cy };
        p.view = expand(focus, 0.65);
        const editing = {
          ...state,
          params: state.params.slice(),
          editing: true,
          background: null,
          existing: layer,
          original: false,
          focus,
          message: '重新计算 · 取样当前可见画面',
        };
        editing.params[7] = p;
        const job = await workspace(doc, editing);
        if (!job || job.transition || ctx.isCancelled) return;
        await processEffect(ctx, 7, job.p, job.inputs);
        if (ctx.isCancelled) return;
        layer.visible = visible;
        commit = true;
      } finally {
        await ctx.hostControl.resumeHistory(history, commit);
      }
    },
    { commandName: name, interactive: true },
  );
}
export async function openStudio() {
  const state = {
    mode: 7,
    params: titles.map((_, i) => defaults(i)),
    refs: titles.map(() => ({})),
    keep: true,
    original: false,
  };
  try {
    if (!app.documents.length) throw Error('请先打开有图层的 PSD 或图片。');
    const doc = app.activeDocument;
    if (doc.mode !== constants.DocumentMode.RGB || doc.bitsPerChannel !== constants.BitsPerChannelType.EIGHT)
      throw Error('请使用 RGB、8 位/通道的文档。');
    state.params[7] = lensDefaults(doc);
    do {
      const job = await workspace(doc, state);
      if (!job) return;
      if (job.refresh) return await refreshGlass(doc, state, job.refresh, job.saved);
      if (job.transition) {
        if (state.editing && state.mode === 7) {
          try {
            state.focus = await focusBounds(doc, state.background);
            state.params[7] = lensDefaults(doc, state.focus);
          } catch (e) {
            state.editing = false;
            state.message = e.message;
          }
        }
        continue;
      }
      try {
        const done = await core.executeAsModal(
          async (ctx) => {
            if (app.activeDocument.id !== doc.id) throw Error('文档已切换，请重新运行。');
            await processEffect(ctx, job.mode, job.p, job.inputs);
            return !ctx.isCancelled;
          },
          { commandName: 'VecForge · ' + titles[job.mode] },
        );
        if (state.editing) {
          if (!state.repeat || job.mode === 7) return;
          state.editing = false;
          state.refs[job.mode] = {};
        } else if (!state.keep) return;
        state.message = done ? '已生成「' + titles[job.mode] + '」 · 可继续选择效果' : '已取消生成';
        state.original = false;
      } catch (e) {
        await app.showAlert(e.message || String(e));
        state.message = '请调整图层或参数后重试。';
      }
    } while (true);
  } catch (e) {
    await app.showAlert('VecForge · ' + (e.message || String(e)));
  }
}
