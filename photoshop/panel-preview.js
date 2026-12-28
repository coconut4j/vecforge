import { gesture } from './impact';
import { jpeg } from './preview';
import { createDragTracker } from './drag';

const el = (id) => document.getElementById(id);

// One worker per panel. Cache only source thumbnails, never effect results.
export function panelPreview(render, direction) {
  const stage = el('stage'),
    img = el('proof'),
    quality = el('quality');
  let active = false,
    folded = false,
    original = false,
    generation = 0;
  let cache = new Map(),
    timer,
    settle,
    worker,
    queued,
    size;
  let start,
    moved = false,
    drafting = false;
  const pointer = createDragTracker({
    onMove: (e) => {
      if (start) aim(e, true);
    },
    onEnd: (e, cancelled) => {
      if (start && !cancelled && e) aim(e, false);
      start = null;
    },
  });
  stage.addEventListener('pointerdown', (e) => {
    moved = false;
    if (!active || folded || original || !direction()) return;
    const rect = img.getBoundingClientRect();
    let focus;
    if (size?.box && rect.width && rect.height) {
      const { box, w, h } = size;
      const x = (((e.clientX - rect.left) * w) / rect.width - box.x) / box.w;
      const y = (((e.clientY - rect.top) * h) / rect.height - box.y) / box.h;
      if (x < 0 || x > 1 || y < 0 || y > 1) return;
      focus = { x, y, span: Math.max((box.w * rect.width) / w, (box.h * rect.height) / h) };
    }
    pointer.cancel();
    start = { x: e.clientX, y: e.clientY, focus };
    pointer.start(e, { surface: stage });
  });
  function aim(e, moving) {
    if (!start) return;
    const x = e.clientX - start.x,
      y = e.clientY - start.y;
    const f = start.focus;
    if (Math.hypot(x, y) < 5) {
      if (!moving && !moved && f && direction(gesture(f.x, f.y, 0, 0, f.span))) {
        moved = true;
        update();
      }
      return;
    }
    moved = true;
    direction(
      f ? gesture(f.x, f.y, x, y, f.span) : { angle: Math.round((Math.atan2(y, x) * 180) / Math.PI) },
    );
    update(moving);
  }
  function fit() {
    const height = el('workspace').getBoundingClientRect?.().height || 540;
    const h = Math.round(Math.min(360, Math.max(height * 0.24, height - 435), height * 0.42));
    stage.style.height = h + 'px';
    if (!size || !active || folded) return;
    const w = stage.getBoundingClientRect().width || 280;
    const scale = Math.min(w / size.w, h / size.h);
    img.style.width = Math.max(1, Math.round(size.w * scale)) + 'px';
    img.style.height = Math.max(1, Math.round(size.h * scale)) + 'px';
  }
  async function run() {
    while (queued) {
      const { id, draft } = queued;
      queued = null;
      try {
        const result = await render({
          cache,
          original,
          maxWidth: draft ? 180 : 720,
          maxHeight: draft ? 112 : 460,
        });
        if (id !== generation || queued) continue;
        const url = await jpeg(result);
        if (id !== generation || queued) continue;
        stage.style.display = 'flex';
        size = { w: result.w, h: result.h, box: result.box };
        fit();
        img.src = url;
        img.style.display = 'block';
        quality.textContent = original
          ? '原图'
          : draft
            ? '快速预览'
            : direction()
              ? '点按定位 · 拖动飞散'
              : '效果预览';
      } catch (e) {
        if (id !== generation || queued) continue;
        img.style.display = 'none';
        stage.style.display = 'none';
        quality.textContent = e.message || String(e);
      }
    }
  }
  function update(moving = false) {
    if (!active || folded || (original && moving)) return;
    clearTimeout(settle);
    if (moving) settle = setTimeout(() => update(), 160);
    drafting = moving;
    if (timer && moving) return;
    clearTimeout(timer);
    timer = setTimeout(
      () => {
        timer = null;
        queued = { id: generation, draft: drafting };
        if (!worker)
          worker = run().finally(() => {
            worker = null;
          });
      },
      moving ? 52 : 20,
    );
  }
  function stop(keepBackdrop = false) {
    generation++;
    pointer.cancel();
    start = null;
    moved = false;
    active = false;
    queued = null;
    clearTimeout(timer);
    clearTimeout(settle);
    timer = null;
    if (keepBackdrop) {
      for (const key of Array.from(cache.keys()))
        if (!key.endsWith(',visible')) cache.delete(key);
    } else cache = new Map();
    el('monitor').style.display = 'none';
    img.style.display = 'none';
    return worker;
  }
  function show(ready, keepOriginal = false, keepBackdrop = false) {
    stop(keepBackdrop);
    if (!ready) return;
    active = true;
    original = keepOriginal && original;
    el('compare').textContent = original ? '看效果' : '看原图';
    el('monitor').style.display = 'flex';
    stage.style.display = folded ? 'none' : 'flex';
    el('collapse').textContent = folded ? '展开' : '收起';
    quality.textContent = folded ? '预览已暂停' : '正在预览…';
    fit();
    update();
  }
  function compare() {
    if (folded) folded = false;
    original = !original;
    el('compare').textContent = original ? '看效果' : '看原图';
    stage.style.display = 'flex';
    el('collapse').textContent = '收起';
    generation++;
    queued = null;
    update();
  }
  el('compare').addEventListener('click', compare);
  stage.addEventListener('click', () => {
    if (!moved) compare();
    moved = false;
  });
  el('reload').addEventListener('click', () => {
    folded = false;
    show(true, true);
  });
  el('collapse').addEventListener('click', () => {
    folded = !folded;
    show(true, true);
  });
  return {
    show,
    stop,
    update,
    fit,
    hasBackdrop() {
      return Array.from(cache.keys()).some((key) => key.endsWith(',visible'));
    },
  };
}
