// Shared size helpers for the liquid-glass lens (offline Studio and UXP panel).
export const pixelLimit = 24000000;

// Padded processing region for default optics (bend 13%, dispersion 4%, frost 0
// → the 25% short-side margin wins). Mirrors the pad calculation in lens().
export function glassRegion(w, h) {
  const pad = Math.ceil(Math.min(w, h) * 0.25) + 4;
  return { pad, width: w + pad * 2, height: h + pad * 2, pixels: (w + pad * 2) * (h + pad * 2) };
}

// Default ellipse is 30% × 20% of the content. On huge canvases (banners,
// 400 MP posters…) that default would exceed the 24 MP processing budget, so
// shrink both sides proportionally until the padded region fits.
export function defaultGlass(width, height) {
  let w = Math.max(1, Math.round(width * 0.3));
  let h = Math.max(1, Math.round(height * 0.2));
  const initial = glassRegion(w, h).pixels;
  const budget = Math.floor(pixelLimit * 0.9);
  if (initial > budget) {
    const k = Math.sqrt(budget / initial);
    w = Math.max(1, Math.floor(w * k));
    h = Math.max(1, Math.floor(h * k));
    while (glassRegion(w, h).pixels > budget && (w > 1 || h > 1)) {
      w = Math.max(1, Math.floor(w * 0.995));
      h = Math.max(1, Math.floor(h * 0.995));
    }
  }
  return { width: w, height: h, scaled: initial > budget };
}
