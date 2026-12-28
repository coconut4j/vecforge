// All distances are relative to the height of the source strip, independent of document DPI.
export const wrapDefaults = { lift: 45, lead: 180, curve: 50, squeeze: 16 };

export function pair(doc) {
  const selected = Array.from(doc.activeLayers);
  if (!selected.length || selected.length > 2) throw Error('选中下层 A，或同时选中相邻的 A 和 B。');
  const layers = Array.from(selected[0].parent?.layers ?? doc.layers);
  const indices = selected.map((l) => layers.findIndex((s) => s.id === l.id));
  const i = Math.max(...indices);
  if (i < 1 || (indices.length === 2 && Math.min(...indices) !== i - 1))
    throw Error('请将透明立绘 B 放在素材 A 正上方，两层位于同一组。');
  const source = layers[i],
    front = layers[i - 1];
  if (!front.visible) throw Error('请先显示上方立绘图层。');
  return { source, front };
}

// Project the silhouette across the text band. Use a single transform per column
// so the top and bottom of each glyph follow the same baseline.
export function wrapStrip(src, map, w, h, top, height, p) {
  const distance = new Int32Array(w);
  const reach = Math.max(1, (height * p.lead) / 100);
  let occupied = 0;
  for (let x = 0; x < w; x++) {
    let hits = 0;
    for (let y = top; y < top + height; y++) {
      if (map[(y * w + x) * 4 + 3] >= 96) hits++;
    }
    if (hits >= Math.max(1, height * 0.05)) occupied++;
    else distance[x] = x ? distance[x - 1] + 1 : w + Math.ceil(reach);
  }
  if (!occupied) throw Error('立绘未覆盖文字所在的横带，请检查两层位置和透明度。');
  if (occupied === w) throw Error('未找到立绘左右边缘，请使用透明背景立绘，让素材伸出人物轮廓。');
  for (let x = w - 2; x >= 0; x--) distance[x] = Math.min(distance[x], distance[x + 1] + 1);

  const out = new Uint8ClampedArray(src.length);
  const mid = top + (height - 1) / 2;
  const power = 2 ** ((p.curve - 50) / 50);
  for (let x = 0; x < w; x++) {
    const t = Math.max(0, 1 - distance[x] / reach);
    const f = (t * t * (3 - 2 * t)) ** power;
    const shift = (height * p.lift * f) / 100,
      scale = 1 - (p.squeeze * f) / 100;
    for (let y = 0; y < h; y++) {
      const v = mid + (y - mid + shift) / scale;
      // Integrate the projected pixel footprint. At 70% squeeze a point
      // sample can skip two complete rows, erasing fine horizontal strokes.
      const start = v + 0.5 - 0.5 / scale, end = v + 0.5 + 0.5 / scale;
      let alpha = 0, red = 0, green = 0, blue = 0;
      for (let row = Math.max(0, Math.floor(start)); row < Math.min(h, end); row++) {
        const i = (row * w + x) * 4;
        const weight = (Math.min(end, row + 1) - Math.max(start, row)) * src[i + 3];
        alpha += weight;
        red += src[i] * weight;
        green += src[i + 1] * weight;
        blue += src[i + 2] * weight;
      }
      if (!alpha) continue;
      const k = (y * w + x) * 4;
      out[k + 3] = alpha * scale;
      out[k] = red / alpha;
      out[k + 1] = green / alpha;
      out[k + 2] = blue / alpha;
    }
  }
  return out;
}
