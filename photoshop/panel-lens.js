// Liquid glass preview for the persistent UXP panel. Shares the lens, optics
// and transform code with the offline Studio window.
import { lens, position, canvas, lensBox, expand, focusBounds, surround } from './lens';
import { defaultGlass } from './glass-size';
import { livePreview } from './preview';
import { handles, paintHandles, dragTransform, zoomView, panView, maxRadius, radius } from './transform';
import { defaults, glassSliders } from './studio-model';

const violet = '#c0afff',
  muted = '#acaabb',
  raised = '#2b2a36';
const row = 'display:flex;flex-direction:row;align-items:center;';
const center = row + 'justify-content:center;';
const card = 'border-radius:9px;';
const grow = 'flex:1;min-width:0;';
const small = 'font-size:11px;color:' + muted + ';';
const bold = 'font-weight:bold;';
const fitMargin = 0.08;
const column = 'display:flex;flex-direction:column;';
const box = (content, style = '', id = '') =>
  `<div style="${style}"${id ? ' id="' + id + '"' : ''}>${content}</div>`;
const shapes = ['椭圆', '圆角矩形', '胶囊'];

export function lensDefaults(doc, focus = canvas(doc)) {
  const width = focus.right - focus.left,
    height = focus.bottom - focus.top;
  const size = defaultGlass(width, height);
  const p = {
    ...defaults(7),
    shape: 5,
    pxWidth: size.width,
    pxHeight: size.height,
    ...(size.scaled ? { autoScaled: true } : {}),
    roundness: 0,
    view: expand(focus, fitMargin),
    viewMode: 'focus',
  };
  position(p, doc, focus.cx ?? focus.left + width / 2, focus.cy ?? focus.top + height / 2);
  return p;
}

export function createLensPanel() {
  let p = null,
    doc = null,
    docId,
    focus = null,
    preview = null,
    drag = null,
    spaceDown = false,
    original = false,
    hideHandles = false,
    active = false,
    root = null,
    bound = false,
    listening = false,
    touched = false,
    generation = 0,
    drawing = 0,
    bounds = [300, 218];
  const el = (id) => document.getElementById(id);

  function previewScale() {
    const img = el('previewImage');
    const width = img?.style.width ? parseFloat(img.style.width) : 0;
    const span = p?.view ? p.view.right - p.view.left : 0;
    return width && span ? (width / span) * 100 : 0;
  }
  function zoomLabel() {
    const z = previewScale();
    return z ? (z >= 10 ? Math.round(z) : z.toFixed(1)) + '%' : '—';
  }
  function syncViewUI() {
    if (el('zoomValue')) el('zoomValue').textContent = zoomLabel();
    const viewMode = p?.viewMode;
    for (const id of ['focus', 'full', 'zoom']) {
      const node = el('lensv_' + id);
      if (!node) continue;
      const on = viewMode === id;
      node.style.backgroundColor = on ? violet : raised;
      node.style.color = on ? '#20192f' : '#e3e0ef';
      node.style.fontWeight = on ? 'bold' : 'normal';
    }
  }
  function zoomAt(factor, e) {
    if (drag || !p) return;
    const img = el('previewImage');
    if (!img?.style.width) return;
    const r = img.getBoundingClientRect();
    if (!r.width || !r.height) return;
    touched = true;
    p.view = zoomView(
      doc,
      p.view,
      r,
      e?.clientX ?? r.left + r.width / 2,
      e?.clientY ?? r.top + r.height / 2,
      factor,
    );
    p.viewMode = 'custom';
    preview?.update(true);
  }
  function zoomTo(percent) {
    if (drag || !p) return;
    const img = el('previewImage');
    if (!img?.style.width) return;
    const r = img.getBoundingClientRect();
    const span = p.view.right - p.view.left;
    if (!r.width || !span) return;
    zoomAt((r.width * 100) / percent / span);
  }
  function setView(id) {
    if (!p) return;
    touched = true;
    p.viewMode = id;
    if (id === 'focus') {
      const f = focus || canvas(doc);
      position(p, doc, f.cx ?? (f.left + f.right) / 2, f.cy ?? (f.top + f.bottom) / 2);
      p.view = expand(f, fitMargin);
    } else if (id === 'full') p.view = expand(canvas(doc), fitMargin);
    else p.view = expand(lensBox(p), 0.5);
    original = false;
    draw();
  }
  function setShape(i) {
    if (!p) return;
    touched = true;
    p.shape = i + 5;
    p.roundness = i === 0 ? 0 : 45;
    if (p.shape === 6 && p.cornerPx == null) p.cornerPx = radius(p);
    original = false;
    draw();
  }
  function syncGeometry(skip) {
    if (!p) return;
    const b = lensBox(p);
    const values = { lensWidth: p.pxWidth, lensHeight: p.pxHeight, lensX: b.left, lensY: b.top };
    if (p.shape === 6) values.lensCorner = radius(p);
    for (const [id, value] of Object.entries(values)) {
      if (id !== skip && el(id)) el(id).value = String(value);
    }
    if (!original) paintHandles(el, p);
  }
  function typing(target) {
    const tag = target?.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }
  function keyDown(e) {
    if (!active || !p || !el('imageFrame') || typing(e.target)) return;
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
    if (img) img.style.cursor = original ? 'default' : 'move';
  }
  function listen(on) {
    if (on === listening) return;
    listening = on;
    if (on) {
      document.addEventListener?.('keydown', keyDown);
      document.addEventListener?.('keyup', releaseSpace);
      if (typeof window !== 'undefined') window.addEventListener?.('blur', releaseSpace);
    } else {
      document.removeEventListener?.('keydown', keyDown);
      document.removeEventListener?.('keyup', releaseSpace);
      if (typeof window !== 'undefined') window.removeEventListener?.('blur', releaseSpace);
    }
  }
  function bindRoot() {
    if (bound || !root) return;
    bound = true;
    root.addEventListener('pointermove', (e) => {
      if (active && drag) drag(e.clientX, e.clientY, e.shiftKey);
    });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave'])
      root.addEventListener(type, () => {
        if (!active) return;
        if (drag && preview) preview.update();
        drag = null;
        const img = el('previewImage');
        if (img && spaceDown) img.style.cursor = 'grab';
      });
  }
  function startPreview(version) {
    if (preview) preview.stop();
    preview = livePreview(
      (id) => (id === 'original' ? { checked: original } : el(id)),
      (options) => lens({}, p, options, null),
      bounds,
      () => {
        if (!active || version !== drawing) return;
        const frame = el('imageFrame'),
          img = el('previewImage');
        if (!frame || !img) return;
        frame.style.width = img.style.width;
        frame.style.height = img.style.height;
        if (!original) paintHandles(el, p);
        syncViewUI();
      },
    );
    preview.update();
  }
  function draw() {
    if (!active || !p || !root) return;
    drag = null;
    const version = ++drawing;
    const events = [];
    const btn = (id, label, fn, style = '') => {
      events.push([id, fn]);
      return box(label, 'cursor:pointer;' + style, id);
    };
    const chip = (id, label, fn, on = false) =>
      btn(
        id,
        label,
        fn,
        center +
          card +
          'padding:5px 6px;margin:2px;font-size:11px;flex-grow:1;' +
          (on ? 'background-color:' + violet + ';color:#20192f;' + bold : 'background-color:' + raised + ';color:#e3e0ef;'),
      );
    const range = ([key, name, min, max]) => {
      const v = p[key];
      const set = (n) => {
        const value = Math.round(Math.max(min, Math.min(max, n)));
        p[key] = value;
        touched = true;
        if (el('num' + key)) el('num' + key).textContent = String(value);
        if (el('bar' + key)) el('bar' + key).style.width = ((value - min) / (max - min)) * 100 + '%';
        preview?.update(true);
      };
      const step = (d) =>
        btn(
          (d < 0 ? 'minus' : 'plus') + key,
          d < 0 ? '−' : '+',
          () => set(p[key] + d),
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
          if (!rect.width) return;
          drag = (x) => set(min + ((max - min) * (x - rect.left)) / rect.width);
          drag(e.clientX);
        },
        'pointerdown',
      ]);
      return box(
        box(box(name, grow + 'font-size:12px;') + box(v, bold + 'color:' + violet + ';', 'num' + key), row) +
          box(step(-1) + track + step(1), row + 'margin-top:3px;'),
        column + 'margin-top:9px;',
      );
    };
    const b = lensBox(p);
    const dims = [
      ['lensWidth', '宽', p.pxWidth],
      ['lensHeight', '高', p.pxHeight],
      ['lensX', 'X', b.left],
      ['lensY', 'Y', b.top],
      ...(p.shape === 6 ? [['lensCorner', '圆角', radius(p)]] : []),
    ].map(([key, name, value]) => {
      function edit(e) {
        const v = Number(e.target.value);
        if (e.target.value === '' || !Number.isFinite(v)) return;
        const n = Math.round(v);
        touched = true;
        if (key === 'lensX' || key === 'lensY') {
          position(
            p,
            doc,
            key === 'lensX' ? n + p.pxWidth / 2 : p.cx,
            key === 'lensY' ? n + p.pxHeight / 2 : p.cy,
          );
        } else if (key === 'lensCorner') {
          p.cornerPx = Math.max(0, Math.min(n, maxRadius(p)));
        } else {
          p[key === 'lensWidth' ? 'pxWidth' : 'pxHeight'] = Math.max(
            1,
            Math.min(key === 'lensWidth' ? doc.width : doc.height, n),
          );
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
        preview?.update(true);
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
          '" style="width:112px;height:27px;background-color:#33313f;border:1px solid #524d65;border-radius:6px;color:#fafaff;padding:3px 7px;"/>',
        column + grow,
      );
    });

    const html =
      '<div style="' +
      row +
      'flex-wrap:wrap;margin:0 -2px 4px;">' +
      [
        ['focus', '回到素材'],
        ['full', '全图'],
        ['zoom', '玻璃特写'],
      ]
        .map(([id, name]) => chip('lensv_' + id, name, () => setView(id), p.viewMode === id))
        .join('') +
      chip(
        'lenscompare',
        original ? '查看效果' : '对比原图',
        () => {
          touched = true;
          original = !original;
          draw();
        },
        original,
      ) +
      '</div>' +
      box(
        box(
          '<img id="previewImage" draggable="false" style="display:none;cursor:move"/>' +
            (original || hideHandles ? '' : handles(p)),
          'position:relative;flex-shrink:0;',
          'imageFrame',
        ),
        center + card + 'height:' + (bounds[1] + 2) + 'px;background-color:#111116;overflow:hidden;',
      ) +
      box(
        box('正在渲染…', small + grow, 'previewStatus') +
          btn(
            'lenshide',
            hideHandles ? '显示边框' : '隐藏边框',
            () => {
              hideHandles = !hideHandles;
              draw();
            },
            small + 'padding:3px 7px;',
          ) +
          btn(
            'lenszo',
            '−',
            () => zoomAt(1.25),
            center + 'width:26px;height:22px;background-color:#343041;border-radius:6px;',
          ) +
          box(zoomLabel(), small + bold + 'min-width:40px;text-align:center;', 'zoomValue') +
          btn(
            'lenszi',
            '+',
            () => zoomAt(0.8),
            center + 'width:26px;height:22px;background-color:#343041;border-radius:6px;',
          ) +
          btn(
            'lensz1',
            '1:1',
            () => zoomTo(100),
            small + 'padding:3px 6px;margin-left:4px;background-color:#343041;border-radius:6px;',
          ),
        row + 'flex-wrap:wrap;margin:6px 0 8px;',
      ) +
      '<div class="title">形状</div>' +
      '<div class="options">' +
      shapes.map((name, i) => chip('lensshape' + i, name, () => setShape(i), p.shape === 5 + i)).join('') +
      '</div>' +
      box(dims.slice(0, 2).join(''), row + 'margin-top:6px;') +
      box(dims.slice(2, 4).join(''), row + 'margin-top:6px;') +
      (p.shape === 6
        ? box(dims[4] + box('拖动绿色圆点可调圆角', small + grow), row + 'margin-top:6px;')
        : p.shape === 5
          ? range(['roundness', '弧度 · 椭圆 → 方圆', 0, 100])
          : '') +
      '<div class="title">精细调整</div>' +
      glassSliders.slice(1).map(range).join('');

    root.innerHTML = '<div style="' + column + 'width:100%;">' + html + '</div>';
    for (const [id, fn, event] of events) el(id).addEventListener(event || 'click', fn);

    if (isLens()) {
      eventsWheel();
      eventsPointer();
    }
    startPreview(version);
  }
  function isLens() {
    return !!p && p.shape >= 5;
  }
  function eventsWheel() {
    el('imageFrame').addEventListener('wheel', (e) => {
      if (!e.deltaY) return;
      e.preventDefault?.();
      const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 100 : 1;
      const steps = Math.max(-4, Math.min(4, (e.deltaY * unit) / 100));
      zoomAt(Math.pow(1.2, steps), e);
    });
  }
  function eventsPointer() {
    const start = (dir) => (e) => {
      e.preventDefault?.();
      touched = true;
      const rect = el('previewImage').getBoundingClientRect();
      const transform = dragTransform(p, doc, rect, dir, e);
      drag = (a, b, shift) => {
        transform(a, b, shift);
        syncGeometry();
        preview?.update(true);
      };
      if (!dir) drag(e.clientX, e.clientY);
    };
    const pan = (e) => {
      const startView = { ...p.view };
      const rect = el('previewImage').getBoundingClientRect();
      drag = (x, y) => {
        p.view = panView(doc, startView, rect, x - e.clientX, y - e.clientY);
        p.viewMode = 'custom';
        preview?.update(true);
      };
      el('previewImage').style.cursor = 'grabbing';
    };
    el('previewImage').addEventListener('pointerdown', (e) => {
      if (spaceDown || e.button === 1) {
        e.preventDefault?.();
        pan(e);
      } else if (!original) start('')(e);
    });
    if (!original && !hideHandles) {
      for (const d of ['n', 'e', 's', 'w']) {
        el('edge' + d).addEventListener('pointerdown', start(d));
        el('grip' + d).addEventListener('pointerdown', start(d));
      }
      for (const d of ['nw', 'ne', 'sw', 'se', ...(p.shape === 6 ? ['radius'] : [])]) {
        el('grip' + d).addEventListener('pointerdown', start(d));
      }
    }
  }
  function show(nextDoc) {
    if (!nextDoc) return;
    doc = nextDoc;
    root = el('content');
    bindRoot();
    active = true;
    listen(true);
    if (docId !== doc.id || !p) {
      docId = doc.id;
      generation++;
      touched = false;
      p = lensDefaults(doc);
      focus = canvas(doc);
      original = false;
      hideHandles = false;
      drag = null;
      spaceDown = false;
      // #content has 12px padding on each side; clientWidth includes it.
      const width = root?.clientWidth ? root.clientWidth - 24 : 300;
      bounds = [Math.max(160, Math.min(420, width)), 218];
      const token = generation;
      draw();
      focusBounds(doc, null)
        .then((found) => {
          if (!active || touched || token !== generation) return;
          focus = found;
          p = lensDefaults(doc, found);
          draw();
        })
        .catch(() => {});
    } else draw();
  }
  function stop() {
    active = false;
    drag = null;
    generation++;
    drawing++;
    if (preview) {
      preview.stop();
      preview = null;
    }
    listen(false);
  }
  function afterApply(nextDoc) {
    if (nextDoc) doc = nextDoc;
    if (!doc) return;
    generation++;
    touched = true;
    // Keep the look (shape + optics) for the next piece, reset only geometry.
    const next = lensDefaults(doc);
    if (p)
      for (const key of [
        'shape',
        'roundness',
        'cornerPx',
        'bend',
        'depth',
        'frost',
        'dispersion',
        'light',
        'shine',
        'shadow',
      ])
        if (p[key] != null) next[key] = p[key];
    if (next.shape === 6) next.cornerPx = Math.min(next.cornerPx ?? radius(next), maxRadius(next));
    p = next;
    focus = canvas(doc);
    original = false;
    draw();
  }
  function reset() {
    if (!doc) return;
    generation++;
    touched = true;
    p = lensDefaults(doc);
    focus = canvas(doc);
    original = false;
    hideHandles = false;
    draw();
  }
  return { show, stop, afterApply, reset, params: () => p, isActive: () => active };
}
