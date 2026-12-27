const { imaging } = require('photoshop');
const profile = 'sRGB IEC61966-2.1';

// Request only the layer's occupied portion. Photoshop may crop it further and
// reports the returned bounds in pyramid coordinates rather than document pixels.
async function thumbnail(doc, area, w, h, layer) {
  const b = layer ? layer.boundsNoEffects || layer.bounds : doc.selection.bounds;
  // Overview views may extend past the canvas. Sample only pixels inside it;
  // everything outside stays transparent and becomes pasteboard in the preview.
  const left = Math.max(area.left, Math.floor(b.left), 0),
    top = Math.max(area.top, Math.floor(b.top), 0);
  const right = Math.min(area.right, Math.ceil(b.right), doc.width),
    bottom = Math.min(area.bottom, Math.ceil(b.bottom), doc.height);
  const n = layer ? 4 : 1;
  const out = new Uint8Array(w * h * n);

  if (right <= left || bottom <= top) return out;
  const sx = w / (area.right - area.left),
    sy = h / (area.bottom - area.top);
  const options = {
    documentID: doc.id,
    sourceBounds: { left, top, right, bottom },
    targetSize: {
      width: Math.max(1, Math.round((right - left) * sx)),
      height: Math.max(1, Math.round((bottom - top) * sy)),
    },
  };
  const res = layer
    ? await imaging.getPixels({
        ...options,
        ...(layer.composite ? { applyAlpha: false } : { layerID: layer.id, applyAlpha: false }),
        colorSpace: 'RGB',
        colorProfile: profile,
        componentSize: 8,
      })
    : await imaging.getSelection(options);
  const image = res.imageData;
  if (!image) throw Error('无法读取缩略图，请检查图层。');
  try {
    const data = await image.getData({ chunky: true });
    const { components, width, height } = image;
    if ((layer && components < 3) || data.BYTES_PER_ELEMENT !== 1) throw Error('预览需要 RGB 8 位文档。');
    const m = 2 ** (res.level || 0),
      box = res.sourceBounds;
    const x0 = Math.round((box.left * m - area.left) * sx),
      y0 = Math.round((box.top * m - area.top) * sy);
    const x1 = Math.max(x0 + 1, Math.round(((box.right == null ? right : box.right * m) - area.left) * sx));
    const y1 = Math.max(y0 + 1, Math.round(((box.bottom == null ? bottom : box.bottom * m) - area.top) * sy));
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) {
      const row = Math.floor(((y - y0 + 0.5) * height) / (y1 - y0)) * width;
      for (let x = Math.max(0, x0); x < Math.min(w, x1); x++) {
        const k = (row + Math.floor(((x - x0 + 0.5) * width) / (x1 - x0))) * components,
          i = (y * w + x) * n;
        out[i] = data[k];
        if (layer) {
          out[i + 1] = data[k + 1];
          out[i + 2] = data[k + 2];
          out[i + 3] = components === 4 ? data[k + 3] : 255;
        }
      }
    }
    return out;
  } finally {
    image.dispose();
  }
}

export function frame(doc, area, preview) {
  const width = area.right - area.left,
    height = area.bottom - area.top;
  if (preview?.canvas) {
    if (width * height > 24000000) throw Error('处理区域超过 2400 万像素，请缩小范围。');
    preview.area = area;
  }
  const scale = preview
    ? Math.min(1, (preview.maxWidth || 480) / width, (preview.maxHeight || 360) / height)
    : 1;
  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale));
  const read = async (layer) => {
    const key = [area.left, area.top, width, height, w, h, layer?.id ?? 'mask'].join(',');
    if (!preview.cache.has(key)) {
      if (layer?.composite) preview.beforeComposite?.();
      const data = await thumbnail(doc, area, w, h, layer);
      if (preview.cache.size >= 6) preview.cache.delete(preview.cache.keys().next().value);
      preview.cache.set(key, data);
    }
    return preview.cache.get(key).slice();
  };
  return { w, h, scale, read };
}

export async function jpeg({ w, h, pixels, front, white, document: paper }) {
  const rgb = new Uint8Array(w * h * 3);
  for (let i = 0; i < w * h; i++) {
    const k = i * 4,
      opacity = pixels[k + 3] / 255,
      a = front ? front[k + 3] / 255 : 0;
    const x = i % w,
      y = Math.floor(i / w);
    const outside = paper && (x < paper.left || x >= paper.right || y < paper.top || y >= paper.bottom);
    let bg;
    if (white) bg = 250;
    else if (outside) bg = 17;
    else bg = (((i % w) >> 4) ^ (Math.floor(i / w) >> 4)) & 1 ? 52 : 39;
    for (let c = 0; c < 3; c++) {
      const v = pixels[k + c] * opacity + bg * (1 - opacity);
      rgb[i * 3 + c] = front ? v * (1 - a) + front[k + c] * a : v;
    }
  }
  const imageData = await imaging.createImageDataFromBuffer(rgb, {
    width: w,
    height: h,
    components: 3,
    chunky: true,
    colorSpace: 'RGB',
    colorProfile: profile,
  });
  try {
    return 'data:image/jpeg;base64,' + (await imaging.encodeImageData({ imageData, base64: true }));
  } finally {
    imageData.dispose();
  }
}

export function livePreview(el, render, bounds = [480, 360], afterFrame) {
  const cache = new Map();
  let timer,
    worker,
    closed = false,
    pending = false;
  const status = el('previewStatus'),
    img = el('previewImage');
  async function run() {
    while (pending && !closed) {
      pending = false;

      try {
        const detail = afterFrame && !draft;
        const result = await render({
          cache,
          original: el('original').checked,
          ...(detail ? { maxWidth: 1180, maxHeight: 616 } : {}),
        });
        if (closed) continue;
        const url = await jpeg(result);
        if (closed) continue;
        const fit = Math.min(bounds[0] / result.w, bounds[1] / result.h);
        img.style.width = Math.round(result.w * fit) + 'px';
        img.style.height = Math.round(result.h * fit) + 'px';
        img.src = url;
        img.style.display = 'block';
        afterFrame?.();
        status.textContent =
          result.message ||
          (el('original').checked ? '原图' : '效果') + ' · ' + result.w + ' × ' + result.h + ' 预览';
      } catch (e) {
        if (!closed) {
          img.style.display = 'none';
          status.textContent = '预览不可用 · ' + (e.message || String(e));
        }
      }
    }
  }
  let draft = false,
    settle;
  function update(moving = false) {
    if (closed) return;
    draft = !!afterFrame && moving === true;
    if (afterFrame) {
      clearTimeout(settle);
      if (draft) settle = setTimeout(() => update(), 190);
    }
    if (timer != null) return;
    timer = setTimeout(
      () => {
        timer = null;
        pending = true;
        if (!worker)
          worker = run().finally(() => {
            worker = null;
          });
      },
      draft ? 30 : 70,
    );
  }
  async function stop() {
    closed = true;
    clearTimeout(timer);
    clearTimeout(settle);
    await worker;
    cache.clear();
  }
  return { update, stop };
}

export async function layerIcon(doc, layer) {
  const b = layer.boundsNoEffects || layer.bounds;
  const width = b.right - b.left,
    height = b.bottom - b.top;
  if (width <= 0 || height <= 0) return;
  const scale = Math.min(32 / width, 32 / height, 1);
  const w = Math.max(1, Math.round(width * scale)),
    h = Math.max(1, Math.round(height * scale));
  return { w, h, url: await jpeg({ w, h, pixels: await thumbnail(doc, b, w, h, layer) }) };
}
