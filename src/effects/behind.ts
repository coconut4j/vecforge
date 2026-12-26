import { H, W, sheet, wrap } from './vector';

export async function portrait(url: string) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const scale = Math.min((W * 0.63) / img.width, (H * 0.98) / img.height);
  const w = img.width * scale,
    h = img.height * scale;
  const c = sheet();
  c.drawImage(img, (W - w) / 2, H - h, w, h);
  const pixels = c.getImageData(0, 0, W, H).data;
  const distance = new Float32Array(W * H);
  let solid = 0;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (pixels[i * 4 + 3] >= 96) solid++;
      else distance[i] = W + H;
    }
  if (!solid || solid >= (Math.floor(w) - 1) * (Math.floor(h) - 1))
    throw Error('请上传已抠图、背景透明的立绘 PNG 或 WebP。');
  // Two chamfer passes approximate distance to the nearest opaque pixel, including gaps in hair.
  for (const step of [1, -1]) {
    for (let i = step > 0 ? 0 : distance.length - 1; i >= 0 && i < distance.length; i += step) {
      if (!distance[i]) continue;
      const x = i % W,
        row = i - step * W;
      let d = distance[i];
      if (x - step >= 0 && x - step < W) d = Math.min(d, distance[i - step] + 1);
      if (row >= 0 && row < distance.length) {
        d = Math.min(d, distance[row] + 1);
        if (x > 0) d = Math.min(d, distance[row - 1] + Math.SQRT2);
        if (x < W - 1) d = Math.min(d, distance[row + 1] + Math.SQRT2);
      }
      distance[i] = d;
    }
  }
  return { img, w, h, distance, preview: c.canvas.toDataURL() };
}

export const defaults = { bend: 78, reach: 225, lines: 19, width: 5, offset: 0 };

export function behind(subject: Awaited<ReturnType<typeof portrait>>, opts: typeof defaults, ink: string) {
  const { bend, reach, lines, width, offset } = opts;
  let path = '';
  for (let j = 0; j < lines; j++) {
    const t = (2 * j) / (lines - 1) - 1;
    const y = Math.round(H / 2 + t * 236);
    const amplitude = Math.tanh(t * 1.8) * bend * Math.min(1, reach / 220);
    for (let x = 40; x <= W - 40; x += 4) {
      const local = x - offset;
      const edge = Math.max(0, Math.min(W - 1, local));
      const d = subject.distance[y * W + edge] + Math.abs(local - edge);
      const f = Math.max(0, 1 - d / reach);
      const yy = y + amplitude * f * f * (3 - 2 * f);
      path += (x === 40 ? 'M' : 'L') + x + ' ' + yy.toFixed(1);
    }
  }
  return wrap(
    `<path fill="none" stroke="${ink}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" d="${path}"/>`,
  );
}
