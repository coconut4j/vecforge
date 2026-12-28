import { generators, names, initial, randomize, buildVector, boards, fadeControls } from './vector-model';
import { frame } from './preview';
import { createDragTracker } from './drag';

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;');
const el = (key) => document.getElementById('svg-' + key);
const listen = (id, fn, event = 'click') => el(id).addEventListener(event, fn);

// A layer or an open PS document replaces the web canvas image sampler.
async function sample(doc, layer, size = 192) {
  const b = layer
    ? layer.boundsNoEffects || layer.bounds
    : { left: 0, top: 0, right: doc.width, bottom: doc.height };
  const area = {
    left: Math.max(0, Math.floor(b.left)),
    top: Math.max(0, Math.floor(b.top)),
    right: Math.min(doc.width, Math.ceil(b.right)),
    bottom: Math.min(doc.height, Math.ceil(b.bottom)),
  };
  if (area.right <= area.left || area.bottom <= area.top) throw Error('请选取画布内有内容的图层');
  const { read, w, h } = frame(doc, area, { maxWidth: size, maxHeight: size, cache: new Map() });
  const pixels = await read(layer || { bounds: area, composite: true });
  const luminance = new Float32Array(w * h),
    alpha = new Float32Array(w * h),
    rgb = new Uint8ClampedArray(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const k = 4 * i;
    rgb[3 * i] = pixels[k];
    rgb[3 * i + 1] = pixels[k + 1];
    rgb[3 * i + 2] = pixels[k + 2];
    luminance[i] = (0.2126 * pixels[k] + 0.7152 * pixels[k + 1] + 0.0722 * pixels[k + 2]) / 255;
    alpha[i] = pixels[k + 3] / 255;
  }
  return {
    name: layer?.name || doc.name,
    width: area.right - area.left,
    height: area.bottom - area.top,
    gridWidth: w,
    gridHeight: h,
    luminance,
    alpha,
    rgb,
  };
}

// Open only the user-picked image and never close a pre-existing document.
async function sampleFile(size) {
  const { app, core } = require('photoshop');
  const entry = await require('uxp').storage.localFileSystem.getFileForOpening({
    types: ['png', 'jpg', 'jpeg', 'webp', 'svg'],
  });
  if (!entry) return;
  return core.executeAsModal(
    async () => {
      const previous = app.activeDocument;
      const existing = new Set(Array.from(app.documents, (d) => d.id));
      let source;
      try {
        source = await app.open(entry);
        return await sample(source, null, size);
      } finally {
        if (source && !existing.has(source.id)) await source.closeWithoutSaving();
        if (app.activeDocument.id !== previous.id) app.activeDocument = previous;
      }
    },
    { commandName: 'VecForge · 采样图片' },
  );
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
  const sessions = generators.map((gen) => ({ state: initial(gen), past: [], future: [] }));
  const locks = { lockColors: false, lockStructure: false };
  let index = 0,
    board = 0,
    page = 0,
    chosen,
    pending,
    drag,
    closed = false,
    sampling = false;
  const session = () => sessions[index];
  const gen = () => generators[index];
  const state = () => session().state;
  const status = (text) => {
    if (!closed) el('message').textContent = text;
  };
  function checkpoint() {
    const { past, future } = session();
    past.push({ ...state(), params: { ...state().params } });
    if (past.length > 32) past.shift();
    future.length = 0;
  }
  function history(undo) {
    const { past, future } = session();
    const [from, to] = undo ? [past, future] : [future, past];
    if (!from.length) return;
    to.push(state());
    session().state = from.pop();
    refresh();
  }

  // Keep the same image and slider nodes for the whole gesture. Coalesce heavy
  // SVG work, never the path samples supplied to the generator.
  let settle;
  function paint(draft = false) {
    clearTimeout(settle);
    settle = null;
    clearTimeout(pending);
    pending = null;
    if (closed) return;
    try {
      const fast =
        draft &&
        page !== 1 &&
        state().params._fadeRender === 'itemGradient' &&
        state().params._fadeMode !== 'none' &&
        ['halftone', 'focusBurst', 'popStarCluster'].includes(gen().id);
      const current = state();
      const renderState = fast ? { ...current, params: { ...current.params, _fadeMode: 'none' } } : current;
      const svg = buildVector(gen(), renderState, boards[board], true);
      if (fast) settle = setTimeout(paint, 110);
      el('image').src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
      status(
        fast ? '快速预览 · 停下后细化逐个渐变' : gen().interactionHint || '调整右侧参数，预览会实时更新。',
      );
    } catch (error) {
      status(error.message || String(error));
    }
  }
  function schedule() {
    if (pending == null) pending = setTimeout(() => paint(true), 16);
  }
  function setValue(key, value) {
    const p = state().params;
    if (key === 'drawMode' && state().interactiveState.pendingStartKey)
      state().interactiveState = { ...state().interactiveState, pendingStartKey: null };
    p[key] = value;
    if (key === '_fadeRender' && p._fadeMode === 'none') p._fadeMode = 'linear';
    if (key === '_fadeMode' && value === 'bilateral' && p._fadeItemDirection === 'forward')
      p._fadeItemDirection = 'reverse';
  }
  function change(key, value) {
    checkpoint();
    setValue(key, value);
    refresh();
  }
  function shuffle() {
    checkpoint();
    session().state = randomize(gen(), state(), locks);
    refresh();
  }
  function tools(reset = false) {
    const events = [];
    const p = state().params;
    const root = el('tools');
    const scroll = reset ? 0 : root.scrollTop;
    const visible = () => gen().params.filter((def) => !def.visibleWhen || def.visibleWhen(p));
    const visibleKeys = visible().map((def) => def.key).join(',');
    const button = (key, label, fn, active = false) => {
      events.push([key, fn]);
      return `<div class="chip${active ? ' active' : ''}" id="svg-${key}">${esc(label)}</div>`;
    };
    const row = (items) => (items.length ? '<div class="options">' + items.join('') + '</div>' : '');
    function field(def) {
      const { key, type, label } = def;
      const value = p[key];
      const heading = `<div class="v-label">${esc(label)}${def.unit ? " " + esc(def.unit) : ""}</div>`;
      if (type === 'boolean')
        return button(key, (value ? '✓  ' : '○  ') + label, () => change(key, !value), value);
      if (type === 'segmented' || type === 'select')
        return (
          heading +
          row(
            def.options.map((o, i) =>
              button(key + '-' + i, o.label, () => change(key, o.value), value === o.value),
            ),
          )
        );
      if (type === 'image') {
        const sources = Array.from(require('photoshop').app.documents);
        const pick = async (source, layer) => {
          if (sampling) return;
          sampling = true;
          el('place').disabled = true;
          const target = state();
          try {
            const data = source
              ? await sample(source, layer, def.sampleResolution)
              : await sampleFile(def.sampleResolution);
            if (!data || closed || target !== state()) return;
            checkpoint();
            target.images = { ...target.images, [key]: data };
            refresh();
          } catch (e) {
            status(e.message);
          } finally {
            sampling = false;
            if (!closed) el('place').disabled = false;
          }
        };
        const buttons = sources.map((source, i) =>
          button(key + '-doc' + i, source.name || '当前画布', () => pick(source)),
        );
        if (doc.activeLayers.length === 1)
          buttons.unshift(button(key + '-layer', '当前图层', () => pick(doc, doc.activeLayers[0])));
        buttons.unshift(button(key + '-file', '选择图片…', () => pick()));
        if (state().images[key])
          buttons.push(
            button(key + '-clear', '移除', () => {
              checkpoint();
              state().images = { ...state().images, [key]: undefined };
              refresh();
            }),
          );
        return (
          heading +
          '<div class="hint">' +
          esc(state().images[key]?.name || '从当前图层或已打开的文档采样') +
          '</div>' +
          row(buttons)
        );
      }
      const input = `<input class="${type === 'text' ? 'v-text' : 'v-value'}" type="text" id="svg-${key}" value="${esc(value)}"/>`;
      let editing = false;
      function update(next, last) {
        if (next !== p[key]) {
          if (!editing) checkpoint();
          editing = true;
          setValue(key, next);
          schedule();
        }
        if (last) {
          editing = false;
          if (pending != null || settle != null) paint();
          if (page === 0 && visible().map((def) => def.key).join(',') !== visibleKeys) tools();
        }
      }
      if (type === 'slider' || type === 'seed') {
        const { min = 0, max = 99999999, step = 1 } = def;
        const slider = type === 'slider';
        const track = 'track-' + key;
        const fromTick = (tick) => Math.min(max, Number((min + tick * step).toFixed(6)));
        if (slider)
          for (const event of ['input', 'change']) {
            events.push([
              track,
              () => {
                const next = fromTick(Number(el(track).value));
                el(key).value = String(next);
                update(next, event === 'change');
              },
              event,
            ]);
          }
        events.push([
          key,
          () => {
            const n = Number(el(key).value);
            const tick = Math.round((Math.min(max, Math.max(min, n)) - min) / step);
            const next = Number.isFinite(n) && el(key).value.trim() ? fromTick(tick) : p[key];
            el(key).value = String(next);
            if (slider) el(track).value = Math.round((next - min) / step);
            update(next, true);
          },
          'change',
        ]);
        const control = slider
          ? `<sp-slider id="svg-${track}" min="0" max="${Math.round((max - min) / step)}" value="${Math.round((value - min) / step)}" show-value="false"></sp-slider>`
          : button('random-' + key, '换种子', () => change(key, Math.floor(Math.random() * 999999)));
        return `<div class="row"><div class="info">${heading}</div>${input}</div>${control}`;
      }
      for (const event of ['input', 'change'])
        events.push([
          key,
          () => {
            let next = el(key).value;
            if (type === 'color') {
              if (!/^#?[0-9a-f]{6}$/i.test(next)) {
                if (event === 'change') {
                  el(key).value = p[key];
                  editing = false;
                }
                return;
              }
              next = '#' + next.replace('#', '');
              el('swatch-' + key).style.backgroundColor = next;
              if (event === 'change') el(key).value = next;
            }
            update(next, event === 'change');
          },
          event,
        ]);
      if (type === 'color') {
        const palette = ['#ff4778', '#ffc837', '#5fe1be', '#38bdf8', '#9469ff', '#ffffff', '#17171a'];
        return (
          `<div class="row"><div class="info">${heading}</div><div class="v-color" id="svg-swatch-${key}" style="background:${value}"></div>${input}</div>` +
          '<div class="row">' +
          palette
            .map((color, i) => {
              events.push([key + '-color' + i, () => change(key, color)]);
              return `<div class="swatch" style="background:${color}" id="svg-${key}-color${i}"></div>`;
            })
            .join('') +
          '</div>'
        );
      }
      return (
        heading +
        input +
        row(
          (def.quickValues || []).map((o, i) =>
            button(key + '-quick' + i, o.label, () => change(key, o.value)),
          ),
        )
      );
    }
    let markup;
    if (page === 2) {
      markup =
        (gen().presets || [])
          .map((preset, i) =>
            button('preset' + i, preset.name, () => {
              checkpoint();
              session().state = initial(gen(), preset, state());
              refresh();
            }),
          )
          .join('') || '<div class="hint note">此生成器没有预设，可用左侧操作调整图形。</div>';
    } else {
      const defs = page === 1 ? fadeControls(p) : visible();
      markup = defs
        .map(
          (def) =>
            '<div class="v-field">' +
            field(def) +
            (def.description ? '<div class="hint">' + esc(def.description) + '</div>' : '') +
            '</div>',
        )
        .join('');
    }
    root.innerHTML = markup;
    for (const args of events) listen(...args);
    root.scrollTop = scroll;
  }

  const chip = (id, label, active) =>
    `<div class="chip${active ? ' active' : ''}" id="svg-${id}">${esc(label)}</div>`;
  function tabs() {
    const pages = ['参数', '渐隐', '预设'];
    el('pages').innerHTML = pages.map((label, i) => chip('page' + i, label, page === i)).join('');
    pages.forEach((_, i) =>
      listen('page' + i, () => {
        page = i;
        tabs();
        tools(true);
      }),
    );
  }
  let zoom = 1,
    ox = 0,
    oy = 0;
  function fit(reset = false) {
    if (reset) {
      zoom = 1;
      ox = oy = 0;
    }
    const [, w, h] = boards[board];
    const size = 360 * zoom;
    const width = Math.round((size * w) / Math.max(w, h)),
      height = Math.round((size * h) / Math.max(w, h));
    const limit = (value, extent) => Math.max(-extent / 2, Math.min(extent / 2, value));
    ox = limit(ox, width);
    oy = limit(oy, height);
    const style = el('image').style;
    style.width = width + 'px';
    style.height = height + 'px';
    style.left = (360 - width) / 2 + ox + 'px';
    style.top = (360 - height) / 2 + oy + 'px';
    el('fit').textContent = Math.round(zoom * 100) + '%';
  }
  function refresh(reset = false) {
    drag = null;
    if (reset) {
      page = 0;
      el('kinds').innerHTML = names.map((name, i) => chip('kind' + i, name, i === index)).join('');
      names.forEach((_, i) =>
        listen('kind' + i, () => {
          if (i === index) return;
          index = i;
          refresh(true);
        }),
      );
      el('boards').innerHTML = boards.map(([label], i) => chip('board' + i, label, i === board)).join('');
      boards.forEach((_, i) =>
        listen('board' + i, () => {
          board = i;
          refresh(true);
        }),
      );
      const actions = gen().customActions || [];
      el('actions').innerHTML = actions.map((a) => chip('action-' + a.id, a.label)).join('');
      actions.forEach((a) =>
        listen('action-' + a.id, () => {
          checkpoint();
          Object.assign(state(), gen().onAction(a.id, state().params, state().interactiveState));
          refresh();
        }),
      );
      fit(true);
      tabs();
    }
    tools(reset);
    paint();
  }
  function pointer(type, e) {
    if (type === 'pointerdown') {
      if (e.button != null && e.button !== 0 && e.button !== 1) return;
      const rect = el('image').getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const pan = e.button === 1 || space;
      if (!pan && !gen().onCanvasInteract) return;
      pointerTracker?.cancel();
      drag = { rect, pan, id: e.pointerId, x: e.clientX - ox, y: e.clientY - oy };
      pointerTracker.start(e, { surface: el('image') });
    }
    if (!drag || drag.id !== e.pointerId) return;
    const end = type === 'pointerup';
    if (drag.pan) {
      ox = e.clientX - drag.x;
      oy = e.clientY - drag.y;
      fit();
    } else {
      const { rect } = drag;
      const [, canvasWidth, canvasHeight] = boards[board];
      const [dx, dy] = state().offset || [0, 0];
      const event = {
        type,
        canvasWidth,
        canvasHeight,
        isDragging: !end,
        shiftKey: !!e.shiftKey,
        altKey: !!e.altKey,
        x: ((e.clientX - rect.left) * canvasWidth) / rect.width - dx,
        y: ((e.clientY - rect.top) * canvasHeight) / rect.height - dy,
      };
      const next = gen().onCanvasInteract(event, state().params, state().interactiveState);
      if (next) {
        if (!drag.changed) checkpoint();
        drag.changed = true;
        state().interactiveState = next;
        schedule();
      }
      if (end && (pending != null || settle != null)) paint();
    }
    if (end) drag = null;
  }
  let space = false;
  let pointerTracker;
  function keyboard(e) {
    if (e.type === 'keyup') {
      if (e.key === ' ') space = false;
      return;
    }
    if (/input|textarea/i.test(e.target?.tagName || '')) return;
    const key = e.key?.toLowerCase();
    if (key === ' ') space = true;
    else if ((e.metaKey || e.ctrlKey) && (key === 'z' || key === 'y')) history(key === 'z' && !e.shiftKey);
    else if (key === 'r' && !e.metaKey && !e.ctrlKey && !e.altKey) shuffle();
    else return;
    e.preventDefault();
  }
  try {
    pointerTracker = createDragTracker({
      onMove: (e) => pointer('pointermove', e),
      onEnd: (e, cancelled) => {
        if (e && !cancelled) pointer('pointerup', e);
        else if (drag) {
          drag = null;
          if (pending != null || settle != null) paint();
        }
      },
    });
    dialog.innerHTML = `<div class="dialog" style="width:724px">
      <div class="options" id="svg-kinds"></div>
      <div class="row" style="align-items:flex-start">
        <div class="v-stack" style="width:360px">
          <div class="options" id="svg-boards"></div>
          <div id="svg-stage"><img id="svg-image" draggable="false"/></div>
          <div class="row"><div class="link" id="svg-out">−</div><div class="link" id="svg-fit"></div>
            <div class="link" id="svg-in">＋</div><div class="info hint">空格拖动画布</div>
            <div class="link" id="svg-undo">撤销</div><div class="link" id="svg-redo">重做</div></div>
          <div class="hint" id="svg-message"></div>
          <div class="options quick" id="svg-actions"></div>
        </div>
        <div class="v-stack" style="flex:1;margin-left:14px;min-width:0">
          <div class="options" id="svg-pages"></div><div id="svg-tools"></div>
        </div>
      </div>
      <div class="row" style="margin-top:10px">
        <div class="link" id="svg-reset">重置</div>
        <div class="link action" id="svg-next">随机生成</div>
        <div class="link" id="svg-lockColors">锁定配色</div>
        <div class="link" id="svg-lockStructure">锁定结构</div>
        <div class="info"></div><sp-button id="svg-cancel">取消</sp-button>
        <sp-button id="svg-place" variant="cta" style="margin-left:8px">置入智能对象</sp-button>
      </div></div>`;
    document.addEventListener('keydown', keyboard);
    document.addEventListener('keyup', keyboard);
    listen('image', (e) => pointer('pointerdown', e), 'pointerdown');
    listen('out', () => {
      zoom = Math.max(0.5, zoom / 1.25);
      fit();
    });
    listen('in', () => {
      zoom = Math.min(5, zoom * 1.25);
      fit();
    });
    listen('fit', () => fit(true));
    listen(
      'stage',
      (e) => {
        e.preventDefault?.();
        zoom = Math.min(5, Math.max(0.5, zoom * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
        fit();
      },
      'wheel',
    );
    listen('undo', () => history(true));
    listen('redo', () => history(false));
    listen('reset', () => {
      checkpoint();
      session().state = initial(gen());
      refresh();
    });
    listen('next', shuffle);
    for (const [key, label] of [
      ['lockColors', '锁定配色'],
      ['lockStructure', '锁定结构'],
    ])
      listen(key, () => {
        locks[key] = !locks[key];
        el(key).textContent = (locks[key] ? '✓ ' : '') + label;
      });
    listen('cancel', () => dialog.close());
    listen('place', () => {
      if (sampling) return;
      try {
        chosen = buildVector(gen(), state(), boards[board]);
        dialog.close();
      } catch (error) {
        status(error.message);
      }
    });
    refresh(true);
    await dialog.showModal();
  } finally {
    closed = true;
    pointerTracker?.cancel();
    clearTimeout(pending);
    clearTimeout(settle);
    document.removeEventListener('keydown', keyboard);
    document.removeEventListener('keyup', keyboard);
    dialog.parentNode?.removeChild(dialog);
  }
  if (!chosen) return false;
  await place(doc, chosen, 'VecForge · ' + names[index]);
  return true;
}
