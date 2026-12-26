// Rotate the screen in document coordinates so neighbouring selections share the same phase.
export const screenDefaults = { pitch: 10, tilt: -20, tone: 115, pattern: 0, paper: 0 };
export function screenPixels(src, w, h, left, top, p) {
  const out = new Uint8ClampedArray(src.length);
  const angle = (p.tilt * Math.PI) / 180,
    c = Math.cos(angle),
    s = Math.sin(angle);
  const pitch = p.pitch;
  const phase = (v) => v - Math.round(v / pitch) * pitch;
  const clip = (v) => Math.min(1, Math.max(0, v));
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const k = (y * w + x) * 4;
      if (!src[k + 3]) continue;
      const luminance = (src[k] * 0.299 + src[k + 1] * 0.587 + src[k + 2] * 0.114) / 255;
      const brightness = clip(0.5 + ((luminance - 0.5) * p.tone) / 100);
      const ink = p.paper === 1 ? brightness : 1 - brightness;
      const a = (left + x) * c + (top + y) * s,
        b = (top + y) * c - (left + x) * s;
      const dx = phase(a),
        dy = phase(b);
      let distance = Math.abs(dy),
        radius = (pitch * ink) / 2;
      if (p.pattern === 1) {
        distance = Math.hypot(dx, dy);
        radius = pitch * Math.sqrt(ink / Math.PI);
      } else if (p.pattern === 2) {
        distance = Math.min(Math.abs(dx), Math.abs(dy));
        radius = (pitch * (1 - Math.sqrt(1 - ink))) / 2;
      }
      const coverage = clip(radius - distance + 0.5) * clip(radius * 2);
      out[k + 3] = src[k + 3] * coverage;
      for (let channel = 0; channel < 3; channel++)
        out[k + channel] = p.paper === 2 ? src[k + channel] : p.paper === 1 ? 255 : 0;
    }
  return out;
}
