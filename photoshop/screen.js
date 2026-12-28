// Above π/4 coverage a round dot crosses its square cell. Invert the
// circle/square intersection once so shadow tones keep their separation.
const dotRadius = new Float32Array(1025);
for (let i = 0; i < dotRadius.length; i++) {
  const ink = i / 1024;
  let lo = 0.5, hi = Math.SQRT1_2;
  if (ink <= Math.PI / 4) {
    dotRadius[i] = Math.sqrt(ink / Math.PI);
    continue;
  }
  for (let j = 0; j < 16; j++) {
    const r = (lo + hi) / 2;
    const segment = r * r * Math.acos(0.5 / r) - 0.5 * Math.sqrt(r * r - 0.25);
    if (Math.PI * r * r - 4 * segment < ink) lo = r;
    else hi = r;
  }
  dotRadius[i] = hi;
}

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
  // Integrate both edges, including the adjacent cell near solid black.
  const stripe = (d, r) =>
    clip(r + 0.5 - d) - clip(0.5 - r - d) + clip(r + 0.5 + d - pitch);
  const detail = clip((pitch - 1.5) / 1.5);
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
      let coverage = ink;
      if (detail && ink > 0 && ink < 1) {
        if (p.pattern === 1) {
          const r = pitch * dotRadius[Math.round(ink * 1024)];
          const edge = clip(r + 0.5 - Math.sqrt(dx * dx + dy * dy));
          coverage = Math.min(edge, ink * pitch * pitch);
        } else if (p.pattern === 2) {
          const r = (pitch * (1 - Math.sqrt(1 - ink))) / 2;
          coverage = 1 - (1 - stripe(Math.abs(dx), r)) * (1 - stripe(Math.abs(dy), r));
        } else {
          coverage = stripe(Math.abs(dy), pitch * ink / 2);
        }
        // Below three preview pixels per cell, fade to mean ink to prevent moiré.
        coverage = ink + detail * (coverage - ink);
      }
      out[k + 3] = src[k + 3] * coverage;
      for (let channel = 0; channel < 3; channel++)
        out[k + channel] = p.paper === 2 ? src[k + channel] : p.paper === 1 ? 255 : 0;
    }
  return out;
}
