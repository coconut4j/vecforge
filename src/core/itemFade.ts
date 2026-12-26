import { svgPathBbox } from 'svg-path-bbox';
import type { GradientDef, PathItem, SceneFadeSpec } from './scene';

export type FadeAxis = [x1: number, y1: number, x2: number, y2: number];

export function itemGradient(item: PathItem, spec: SceneFadeSpec, template: GradientDef, id: string) {
  const { style, textSpec: text } = item;
  // Some generators batch straight lines as SVG commands.
  const line = !style.fadeAxis && /^M ([-.\d]+) ([-.\d]+) L ([-.\d]+) ([-.\d]+)$/.exec(item.d);
  const axis = style.fadeAxis ?? (line ? line.slice(1).map(Number) : undefined);
  const pad = style.stroke && style.stroke !== 'none' ? (style.strokeWidth ?? 1) / 2 : 0;
  let bounds;
  if (text) {
    const w = Array.from(text.content).length * (text.fontSize + (text.letterSpacing ?? 0));
    const left = text.x - (text.anchor === 'start' ? 0 : text.anchor === 'end' ? w : w / 2);
    bounds = [left, text.y - text.fontSize / 2, left + w, text.y + text.fontSize / 2];
  } else {
    bounds = svgPathBbox(item.d);
  }
  if (!bounds.every(Number.isFinite)) return;
  const [left, top, right, bottom] = bounds;
  let cx = (left + right) / 2, cy = (top + bottom) / 2;
  const w = right - left, h = bottom - top;
  const box = { x: left - pad, y: top - pad, width: w + 2 * pad, height: h + 2 * pad };
  if (template.type === 'radial') {
    return { box, gradient: { ...template, id, cx, cy, r: Math.max(0.01, w / 2 + pad, h / 2 + pad) } };
  }

  // Work in local coordinates, so rotations and scaling carry the fade with the shape.
  let angle = (spec.angle ?? 90) * Math.PI / 180;
  let span;
  if (spec.itemDirection !== 'angle') {
    angle = h > w ? Math.PI / 2 : 0;
    if (axis) {
      const [x1, y1, x2, y2] = axis;
      const len = Math.hypot(x2 - x1, y2 - y1);
      if (len > 0.01) {
        angle = Math.atan2(y2 - y1, x2 - x1);
        cx = (x1 + x2) / 2;
        cy = (y1 + y2) / 2;
        span = len / 2 + (style.lineCap === 'round' || style.lineCap === 'square' ? pad : 0);
      }
    }
    if (spec.itemDirection !== 'forward') angle += Math.PI;
  }
  const ux = Math.cos(angle), uy = Math.sin(angle);
  const radius = span ?? Math.max(0.01, (Math.abs(ux) * w + Math.abs(uy) * h) / 2 + pad);
  const dx = ux * radius, dy = uy * radius;
  return { box, gradient: { ...template, id, x1: cx - dx, y1: cy - dy, x2: cx + dx, y2: cy + dy } };
}
