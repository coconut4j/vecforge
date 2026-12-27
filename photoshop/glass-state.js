// Offline scripts have no persistent plugin storage. Keep a versioned recipe
// on the actual layer so it travels with the PSD and follows layer translations.
const fields = [
  ['shape', 5, 7],
  ['pxWidth', 1, 300000],
  ['pxHeight', 1, 300000],
  ['roundness', 0, 100],
  ['bend', -25, 25],
  ['depth', 1, 28],
  ['frost', 0, 40],
  ['dispersion', 0, 35],
  ['light', 0, 360],
  ['shine', 0, 200],
  ['shadow', 0, 90],
  ['dx', -600000, 600000],
  ['dy', -600000, 600000],
];
export function glassName(layer, p) {
  const b = layer.boundsNoEffects || layer.bounds;
  const recipe = {
    ...p,
    dx: Math.round(p.cx - p.pxWidth / 2 - b.left),
    dy: Math.round(p.cy - p.pxHeight / 2 - b.top),
  };
  const schema = p.shape === 6 && p.cornerPx != null ? [...fields, ['cornerPx', 0, 150000]] : fields;
  const encoded = schema.map(([key]) => recipe[key].toString(36)).join('.');
  return 'VecForge · 液态玻璃 ' + p.pxWidth + ' × ' + p.pxHeight + ' [VF1:' + encoded + ']';
}
export function restoreGlass(layer) {
  const match = layer?.name?.match(/\[VF1:([a-z0-9.\-]+)\]$/);
  if (!match) return null;
  const values = match[1].split('.');
  const schema = values.length === fields.length + 1 ? [...fields, ['cornerPx', 0, 150000]] : fields;
  if (values.length !== schema.length) return null;
  const p = {};
  for (const [i, [key, min, max]] of schema.entries()) {
    const n = parseInt(values[i], 36);
    if (!Number.isInteger(n) || n.toString(36) !== values[i] || n < min || n > max) return null;
    p[key] = n;
  }
  const b = layer.boundsNoEffects || layer.bounds;
  p.cx = b.left + p.dx + p.pxWidth / 2;
  p.cy = b.top + p.dy + p.pxHeight / 2;
  return p;
}
