import { itemGradient, type FadeAxis } from './itemFade';
import { clamp, DEG2RAD, fmt, hexToRgb } from './math';

export interface GradientStop {
  offset: number;
  color: string;
  opacity?: number;
}

export interface LinearGradientDef {
  type: 'linear';
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  stops: GradientStop[];
}

export interface RadialGradientDef {
  type: 'radial';
  id: string;
  cx: number;
  cy: number;
  r: number;
  stops: GradientStop[];
}

export type GradientDef = LinearGradientDef | RadialGradientDef;

export type SceneFadeMode = 'none' | 'linear' | 'bilateral' | 'radial' | 'radialHollow';
export type SceneFadeRenderStyle = 'mask' | 'itemAlpha' | 'dither' | 'itemGradient';

export interface SceneFadeSpec {
  mode: SceneFadeMode;
  itemDirection?: 'forward' | 'reverse' | 'angle';
  renderStyle?: SceneFadeRenderStyle;
  /** Direction angle in degrees (90 = fade downward, -90 = upward, 0 = rightward, 180 = leftward) */
  angle?: number;
  /** Percentage (0..85) of full-opacity solid region before fade starts */
  start?: number;
  /** Minimum opacity (0..60%) at the faded end */
  minOpacity?: number;
}

export interface ShapeTransform {
  translateX?: number;
  translateY?: number;
  rotateDeg?: number;
  rotateCx?: number;
  rotateCy?: number;
  scaleX?: number;
  scaleY?: number;
}

export interface ShapeStyle {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  opacity?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  lineCap?: 'butt' | 'round' | 'square';
  lineJoin?: 'miter' | 'round' | 'bevel';
  dashArray?: number[];
  fillRule?: 'nonzero' | 'evenodd';
  transform?: ShapeTransform;
  clipId?: string;
  fadeAxis?: FadeAxis;
  guideOnly?: boolean;
}

export interface TextSpec {
  content: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily?: string;
  fontWeight?: number | string;
  italic?: boolean;
  letterSpacing?: number;
  anchor?: 'start' | 'middle' | 'end';
}

export interface StencilKnockoutText extends TextSpec {
  transform?: ShapeTransform;
  /** Extra stroke expansion to widen stencil cutout */
  extraStrokeWidth?: number;
}

export interface PathItem {
  d: string;
  textSpec?: TextSpec;
  style: ShapeStyle;
  parts?: string[];
  fadeMask?: NonNullable<ReturnType<typeof itemGradient>>;
}

export interface ClipSpec {
  d: string;
  rule?: 'nonzero' | 'evenodd';
}

const DEFAULT_FONT_STACK =
  'system-ui, -apple-system, "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colorWithAlpha(color: string, alpha: number): string {
  if (alpha >= 0.999) return color;
  if (color.startsWith('#')) {
    const [r, g, b] = hexToRgb(color);
    return `rgba(${r}, ${g}, ${b}, ${fmt(alpha, 3)})`;
  }
  return color;
}

function grayHex(val01: number): string {
  const v = clamp(Math.round(val01 * 255), 0, 255);
  const h = v.toString(16).padStart(2, '0');
  return `#${h}${h}${h}`;
}

function smoothCosineFalloff(t: number): number {
  const u = clamp(t, 0, 1);
  return 0.5 + 0.5 * Math.cos(u * Math.PI);
}

function evalFadeAlphaAtPoint(
  x: number,
  y: number,
  width: number,
  height: number,
  spec: SceneFadeSpec
): number {
  if (!spec || spec.mode === 'none') return 1;
  const cx = width / 2;
  const cy = height / 2;
  const startFrac = clamp((spec.start ?? 25) / 100, 0, 0.88);
  const minAlpha = clamp((spec.minOpacity ?? 0) / 100, 0, 0.85);
  const span = Math.max(0.1, 1 - startFrac);

  if (spec.mode === 'linear') {
    const rad = ((spec.angle ?? 90) * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const halfSpan = Math.min(width, height) * 0.43;
    const s = ((x - cx) * ux + (y - cy) * uy + halfSpan) / (halfSpan * 2);
    const t = (s - startFrac) / span;
    return minAlpha + (1 - minAlpha) * smoothCosineFalloff(t);
  }

  if (spec.mode === 'bilateral') {
    const rad = ((spec.angle ?? 0) * Math.PI) / 180;
    const ux = Math.cos(rad);
    const uy = Math.sin(rad);
    const halfSpan = Math.min(width, height) * 0.43;
    const s = Math.abs((x - cx) * ux + (y - cy) * uy) / halfSpan;
    const t = (s - startFrac) / span;
    return minAlpha + (1 - minAlpha) * smoothCosineFalloff(t);
  }

  if (spec.mode === 'radial') {
    const maxR = Math.min(width, height) * 0.45;
    const dist = Math.hypot(x - cx, y - cy) / maxR;
    const t = (dist - startFrac) / span;
    return minAlpha + (1 - minAlpha) * smoothCosineFalloff(t);
  }

  const maxR = Math.min(width, height) * 0.45;
  const dist = Math.hypot(x - cx, y - cy) / maxR;
  const innerClear = startFrac * 0.65;
  const riseSpan = Math.max(0.18, 0.68 - innerClear * 0.45);
  const tRise = clamp((dist - innerClear) / riseSpan, 0, 1);
  const rise = 1 - smoothCosineFalloff(tRise);
  return minAlpha + (1 - minAlpha) * rise;
}

function formatTransformString(t?: ShapeTransform): string {
  if (!t) return '';
  const tf: string[] = [];
  if (t.translateX || t.translateY) {
    tf.push(`translate(${fmt(t.translateX ?? 0)} ${fmt(t.translateY ?? 0)})`);
  }
  if (t.rotateDeg) {
    if (t.rotateCx || t.rotateCy) {
      tf.push(`rotate(${fmt(t.rotateDeg)} ${fmt(t.rotateCx ?? 0)} ${fmt(t.rotateCy ?? 0)})`);
    } else {
      tf.push(`rotate(${fmt(t.rotateDeg)})`);
    }
  }
  if (t.scaleX !== undefined || t.scaleY !== undefined) {
    tf.push(`scale(${fmt(t.scaleX ?? 1)} ${fmt(t.scaleY ?? 1)})`);
  }
  return tf.join(' ');
}

function applyCanvasTransform(ctx: CanvasRenderingContext2D, t?: ShapeTransform) {
  if (!t) return;
  if (t.translateX || t.translateY) {
    ctx.translate(t.translateX ?? 0, t.translateY ?? 0);
  }
  if (t.rotateDeg) {
    const cx = t.rotateCx ?? 0;
    const cy = t.rotateCy ?? 0;
    if (cx || cy) {
      ctx.translate(cx, cy);
      ctx.rotate(t.rotateDeg * DEG2RAD);
      ctx.translate(-cx, -cy);
    } else {
      ctx.rotate(t.rotateDeg * DEG2RAD);
    }
  }
  if (t.scaleX !== undefined || t.scaleY !== undefined) {
    ctx.scale(t.scaleX ?? 1, t.scaleY ?? 1);
  }
}

function estimateItemCenter(
  item: PathItem,
  fallbackCx = 500,
  fallbackCy = 500
): [number, number] {
  if (item.textSpec) {
    const tx = item.style.transform?.translateX ?? 0;
    const ty = item.style.transform?.translateY ?? 0;
    return [item.textSpec.x + tx, item.textSpec.y + ty];
  }

  const d = item.d;
  const tf = item.style.transform;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const tokenRe = /[MLHVQCAZmlhvqcaz]|-?\d+(?:\.\d+)?/g;
  const tokens = d.match(tokenRe);
  if (tokens) {
    let cmd = 'M';
    let curX = fallbackCx;
    let curY = fallbackCy;
    let i = 0;
    const mark = (px: number, py: number) => {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    };

    while (i < tokens.length) {
      const tk = tokens[i];
      if (tk >= 'A' && tk <= 'z') {
        cmd = tk;
        i++;
        continue;
      }
      if (cmd === 'M' || cmd === 'L') {
        curX = parseFloat(tokens[i]);
        curY = parseFloat(tokens[i + 1] ?? String(curY));
        mark(curX, curY);
        i += 2;
      } else if (cmd === 'H') {
        curX = parseFloat(tokens[i]);
        mark(curX, curY);
        i += 1;
      } else if (cmd === 'V') {
        curY = parseFloat(tokens[i]);
        mark(curX, curY);
        i += 1;
      } else if (cmd === 'Q') {
        curX = parseFloat(tokens[i + 2] ?? String(curX));
        curY = parseFloat(tokens[i + 3] ?? String(curY));
        mark(curX, curY);
        i += 4;
      } else if (cmd === 'C') {
        curX = parseFloat(tokens[i + 4] ?? String(curX));
        curY = parseFloat(tokens[i + 5] ?? String(curY));
        mark(curX, curY);
        i += 6;
      } else if (cmd === 'A') {
        curX = parseFloat(tokens[i + 5] ?? String(curX));
        curY = parseFloat(tokens[i + 6] ?? String(curY));
        mark(curX, curY);
        i += 7;
      } else {
        i++;
      }
    }
  }

  let cx = minX <= maxX ? (minX + maxX) * 0.5 : fallbackCx;
  let cy = minY <= maxY ? (minY + maxY) * 0.5 : fallbackCy;
  if (tf) {
    cx += tf.translateX ?? 0;
    cy += tf.translateY ?? 0;
  }
  return [cx, cy];
}

let sharedItemCanvas: HTMLCanvasElement | null = null;
let sharedMaskCanvas: HTMLCanvasElement | null = null;

export class SceneBuilder {
  public width: number;
  public height: number;
  public backgroundColor?: string;
  private gradients: Map<string, GradientDef> = new Map();
  private localClips: Map<string, ClipSpec> = new Map();
  private items: PathItem[] = [];
  private clipSpec?: ClipSpec;
  private fadeSpec?: SceneFadeSpec;
  private knockoutTexts: StencilKnockoutText[] = [];
  private contentOffset: [number, number] = [0, 0];

  constructor(width = 1000, height = 1000) {
    this.width = width;
    this.height = height;
  }

  /**
   * Reframes a scene built for (oldW x oldH) into a new artboard (targetW x targetH)
   * by centering the artwork cleanly when dimensions differ.
   */
  reframe(targetW: number, targetH: number): this {
    if (this.width === targetW && this.height === targetH) return this;
    const dx = (targetW - this.width) / 2;
    const dy = (targetH - this.height) / 2;
    this.contentOffset = [this.contentOffset[0] + dx, this.contentOffset[1] + dy];
    this.width = targetW;
    this.height = targetH;
    return this;
  }

  getContentOffset(): [number, number] {
    return this.contentOffset;
  }

  setClipPath(d: string, rule: 'nonzero' | 'evenodd' = 'nonzero') {
    this.clipSpec = { d, rule };
  }

  addClipPath(id: string, d: string, rule: 'nonzero' | 'evenodd' = 'nonzero'): string {
    this.localClips.set(id, { d, rule });
    return id;
  }

  /**
   * Punches genuine transparent stencil holes through the scene's vector layers
   * in BOTH Canvas/PNG (`destination-out`) and exported SVG (`<mask>`).
   */
  addStencilKnockoutText(spec: StencilKnockoutText) {
    if (!spec.content) return;
    this.knockoutTexts.push(spec);
  }

  applyFadeParams(params: Record<string, any>) {
    if (!params._fadeMode || params._fadeMode === 'none') return;
    this.applyFade({
      mode: params._fadeMode,
      renderStyle: params._fadeRender ?? 'mask',
      itemDirection: params._fadeItemDirection ?? 'reverse',
      angle: params._fadeAngle ?? 90,
      start: params._fadeStart ?? 25,
      minOpacity: params._fadeMinOpacity ?? 0,
    });
  }

  private fadeEachItem(spec: SceneFadeSpec) {
    // Only split known batches. Compound paths may contain holes.
    this.items = this.items.flatMap(item =>
      item.parts ? item.parts.map(d => ({ d, style: item.style })) : [item]
    );
    const template = this.buildFadeGradientDescriptor(spec);
    const colors = new Map<string, GradientStop[]>();
    for (const [i, item] of this.items.entries()) {
      if (item.style.guideOnly) continue;
      const local = itemGradient(item, spec, template, 'item-fade-' + i);
      if (!local) continue;
      const { gradient } = local;
      const { fill, stroke } = item.style;
      const hasFill = fill && fill !== 'none';
      const paint = hasFill ? fill : stroke;
      if (!paint || paint === 'none') continue;
      // Solid shapes can use native paint directly, even in dense dot screens.
      // Mask existing gradients and combined fill/stroke as a single layer.
      if (paint.startsWith('#') && !(hasFill && stroke && stroke !== 'none')) {
        let stops = colors.get(paint);
        if (!stops) {
          stops = template.stops.map(stop => ({ ...stop, color: paint }));
          colors.set(paint, stops);
        }
        gradient.stops = stops;
        item.style = { ...item.style, [hasFill ? 'fill' : 'stroke']: 'url(#' + gradient.id + ')' };
      } else {
        item.fadeMask = local;
      }
      this.gradients.set(gradient.id, gradient);
    }
  }

  applyFade(spec: SceneFadeSpec) {
    if (!spec || spec.mode === 'none') {
      this.fadeSpec = undefined;
      return;
    }

    const renderStyle = spec.renderStyle ?? 'mask';
    if (renderStyle === 'mask') {
      this.fadeSpec = { ...spec, renderStyle: 'mask' };
      return;
    }

    this.fadeSpec = undefined;
    if (renderStyle === 'itemGradient') {
      this.fadeEachItem(spec);
      return;
    }
    const nextItems: PathItem[] = [];

    for (let idx = 0; idx < this.items.length; idx++) {
      const item = this.items[idx];
      if (item.style.guideOnly) {
        nextItems.push(item);
        continue;
      }

      const [px, py] = estimateItemCenter(item, this.width / 2, this.height / 2);
      const alpha = evalFadeAlphaAtPoint(px, py, this.width, this.height, spec);

      if (renderStyle === 'dither') {
        const qx = Math.round(px / 14);
        const qy = Math.round(py / 14);
        const spatialHash =
          Math.abs(Math.sin(qx * 12.9898 + qy * 78.233 + idx * 0.618034) * 43758.5453) % 1;
        // Keep text items readable instead of randomly dropping whole headlines
        if (!item.textSpec && alpha < 0.985 && spatialHash > alpha * 1.04) {
          continue;
        }
        const ditherOpacity = item.textSpec
          ? (item.style.opacity ?? 1) * alpha
          : (item.style.opacity ?? 1) * clamp(0.45 + alpha * 0.65, 0.25, 1);
        nextItems.push({
          ...item,
          style: { ...item.style, opacity: ditherOpacity },
        });
      } else {
        const combined = (item.style.opacity ?? 1) * alpha;
        if (combined <= 0.008) continue;
        nextItems.push({
          ...item,
          style: { ...item.style, opacity: combined },
        });
      }
    }

    this.items = nextItems;
  }

  addLinearGradient(
    id: string,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    stops: GradientStop[]
  ): string {
    this.gradients.set(id, { type: 'linear', id, x1, y1, x2, y2, stops });
    return `url(#${id})`;
  }

  addRadialGradient(
    id: string,
    cx: number,
    cy: number,
    r: number,
    stops: GradientStop[]
  ): string {
    this.gradients.set(id, { type: 'radial', id, cx, cy, r, stops });
    return `url(#${id})`;
  }

  pathBatch(parts: string[], style: ShapeStyle) {
    if (parts.length) this.items.push({ d: parts.join(' '), style, parts });
  }

  path(d: string, style: ShapeStyle) {
    if (!d) return;
    this.items.push({ d, style });
  }

  text(spec: TextSpec, style: ShapeStyle) {
    if (!spec.content) return;
    this.items.push({ d: '', textSpec: spec, style });
  }

  circle(cx: number, cy: number, r: number, style: ShapeStyle) {
    if (r <= 0.01) return;
    const d = [
      `M ${fmt(cx - r)} ${fmt(cy)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx + r)} ${fmt(cy)}`,
      `A ${fmt(r)} ${fmt(r)} 0 1 0 ${fmt(cx - r)} ${fmt(cy)}`,
      'Z',
    ].join(' ');
    this.path(d, style);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, style: ShapeStyle) {
    if (rx <= 0.01 || ry <= 0.01) return;
    const d = [
      `M ${fmt(cx - rx)} ${fmt(cy)}`,
      `A ${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx + rx)} ${fmt(cy)}`,
      `A ${fmt(rx)} ${fmt(ry)} 0 1 0 ${fmt(cx - rx)} ${fmt(cy)}`,
      'Z',
    ].join(' ');
    this.path(d, style);
  }

  rect(x: number, y: number, w: number, h: number, rx = 0, style: ShapeStyle = {}) {
    if (w <= 0.01 || h <= 0.01) return;
    const r = Math.min(Math.max(0, rx), w / 2, h / 2);
    if (r <= 0.05) {
      const d = `M ${fmt(x)} ${fmt(y)} H ${fmt(x + w)} V ${fmt(y + h)} H ${fmt(x)} Z`;
      this.path(d, style);
    } else {
      const d = [
        `M ${fmt(x + r)} ${fmt(y)}`,
        `H ${fmt(x + w - r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w)} ${fmt(y + r)}`,
        `V ${fmt(y + h - r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + w - r)} ${fmt(y + h)}`,
        `H ${fmt(x + r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x)} ${fmt(y + h - r)}`,
        `V ${fmt(y + r)}`,
        `A ${fmt(r)} ${fmt(r)} 0 0 1 ${fmt(x + r)} ${fmt(y)}`,
        'Z',
      ].join(' ');
      this.path(d, style);
    }
  }

  line(x1: number, y1: number, x2: number, y2: number, style: ShapeStyle) {
    this.path(`M ${fmt(x1)} ${fmt(y1)} L ${fmt(x2)} ${fmt(y2)}`, {
      ...style, fadeAxis: style.fadeAxis ?? [x1, y1, x2, y2],
    });
  }

  polyline(pts: [number, number][], closed: boolean, style: ShapeStyle) {
    if (pts.length < 2) return;
    const cmds = pts.map(
      (p, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(p[0])} ${fmt(p[1])}`
    );
    if (closed) cmds.push('Z');
    const first = pts[0], last = pts[pts.length - 1];
    this.path(cmds.join(' '), closed ? style : {
      ...style, fadeAxis: style.fadeAxis ?? [first[0], first[1], last[0], last[1]],
    });
  }

  private resolveCanvasPaint(
    ctx: CanvasRenderingContext2D,
    paint: string,
    alpha: number
  ): string | CanvasGradient {
    if (paint.startsWith('url(#') && paint.endsWith(')')) {
      const id = paint.slice(5, -1);
      const def = this.gradients.get(id);
      if (def) {
        const grad =
          def.type === 'linear'
            ? ctx.createLinearGradient(def.x1, def.y1, def.x2, def.y2)
            : ctx.createRadialGradient(def.cx, def.cy, 0, def.cx, def.cy, Math.max(0.01, def.r));
        for (const s of def.stops) {
          const stopAlpha = (s.opacity ?? 1) * alpha;
          grad.addColorStop(
            Math.max(0, Math.min(1, s.offset)),
            colorWithAlpha(s.color, stopAlpha)
          );
        }
        return grad;
      }
    }
    return colorWithAlpha(paint, alpha);
  }

  private buildFadeGradientDescriptor(spec: SceneFadeSpec): GradientDef {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const startFrac = clamp((spec.start ?? 25) / 100, 0, 0.88);
    const minAlpha = clamp((spec.minOpacity ?? 0) / 100, 0, 0.85);
    const span = Math.max(0.1, 1 - startFrac);
    const STEPS = 10;

    if (spec.mode === 'linear') {
      const rad = ((spec.angle ?? 90) * Math.PI) / 180;
      const halfSpan = Math.min(this.width, this.height) * 0.43;
      const x1 = cx - Math.cos(rad) * halfSpan;
      const y1 = cy - Math.sin(rad) * halfSpan;
      const x2 = cx + Math.cos(rad) * halfSpan;
      const y2 = cy + Math.sin(rad) * halfSpan;

      const stops: GradientStop[] = [{ offset: 0, color: grayHex(1), opacity: 1 }];
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const offset = clamp(startFrac + u * span, 0, 1);
        const a = minAlpha + (1 - minAlpha) * smoothCosineFalloff(u);
        stops.push({ offset, color: grayHex(a), opacity: a });
      }
      return { type: 'linear', id: 'scene-fade-grad', x1, y1, x2, y2, stops };
    }

    if (spec.mode === 'bilateral') {
      const rad = ((spec.angle ?? 0) * Math.PI) / 180;
      const halfSpan = Math.min(this.width, this.height) * 0.43;
      const x1 = cx - Math.cos(rad) * halfSpan;
      const y1 = cy - Math.sin(rad) * halfSpan;
      const x2 = cx + Math.cos(rad) * halfSpan;
      const y2 = cy + Math.sin(rad) * halfSpan;

      const stops: GradientStop[] = [];
      for (let i = STEPS; i >= 0; i--) {
        const u = i / STEPS;
        const distFromMid = startFrac + u * span;
        const offset = clamp(0.5 - distFromMid * 0.5, 0, 0.5);
        const a = minAlpha + (1 - minAlpha) * smoothCosineFalloff(u);
        stops.push({ offset, color: grayHex(a), opacity: a });
      }
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const distFromMid = startFrac + u * span;
        const offset = clamp(0.5 + distFromMid * 0.5, 0.5, 1);
        const a = minAlpha + (1 - minAlpha) * smoothCosineFalloff(u);
        stops.push({ offset, color: grayHex(a), opacity: a });
      }
      return { type: 'linear', id: 'scene-fade-grad', x1, y1, x2, y2, stops };
    }

    const maxR = Math.min(this.width, this.height) * 0.46;
    if (spec.mode === 'radial') {
      const stops: GradientStop[] = [{ offset: 0, color: grayHex(1), opacity: 1 }];
      for (let i = 0; i <= STEPS; i++) {
        const u = i / STEPS;
        const offset = clamp(startFrac + u * span, 0, 1);
        const a = minAlpha + (1 - minAlpha) * smoothCosineFalloff(u);
        stops.push({ offset, color: grayHex(a), opacity: a });
      }
      return { type: 'radial', id: 'scene-fade-grad', cx, cy, r: maxR, stops };
    }

    const innerClear = startFrac * 0.65;
    const riseSpan = Math.max(0.18, 0.68 - innerClear * 0.45);
    const stops: GradientStop[] = [{ offset: 0, color: grayHex(minAlpha), opacity: minAlpha }];
    for (let i = 0; i <= STEPS; i++) {
      const u = i / STEPS;
      const offset = clamp(innerClear + u * riseSpan, 0, 1);
      const a = minAlpha + (1 - minAlpha) * (1 - smoothCosineFalloff(u));
      stops.push({ offset, color: grayHex(a), opacity: a });
    }
    stops.push({ offset: 1, color: grayHex(1), opacity: 1 });
    return { type: 'radial', id: 'scene-fade-grad', cx, cy, r: maxR, stops };
  }

  private configureCanvasFont(ctx: CanvasRenderingContext2D, tSpec: TextSpec) {
    const italicPrefix = tSpec.italic ? 'italic ' : '';
    const weight = tSpec.fontWeight ?? 800;
    const family = tSpec.fontFamily || DEFAULT_FONT_STACK;
    ctx.font = `${italicPrefix}${weight} ${tSpec.fontSize}px ${family}`;
    ctx.textAlign =
      tSpec.anchor === 'start' ? 'left' : tSpec.anchor === 'end' ? 'right' : 'center';
    ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) {
      (ctx as any).letterSpacing = `${tSpec.letterSpacing ?? 0}px`;
    }
  }

  private drawItem(ctx: CanvasRenderingContext2D, item: PathItem) {
    const { d, textSpec, style } = item;
    const baseOpacity = style.opacity ?? 1;
    if (textSpec) {
      this.configureCanvasFont(ctx, textSpec);
      // Stroke first (paint-order: stroke fill) so outlines never eat into letter interiors!
      if (style.stroke && style.stroke !== 'none' && (style.strokeWidth ?? 1) > 0) {
        const strokeAlpha = baseOpacity * (style.strokeOpacity ?? 1);
        ctx.strokeStyle = this.resolveCanvasPaint(ctx, style.stroke, strokeAlpha);
        ctx.lineWidth = style.strokeWidth ?? 1;
        ctx.lineJoin = style.lineJoin ?? 'round';
        ctx.lineCap = style.lineCap ?? 'round';
        ctx.setLineDash(style.dashArray ?? []);
        ctx.strokeText(textSpec.content, textSpec.x, textSpec.y);
      }
      if (style.fill && style.fill !== 'none') {
        const fillAlpha = baseOpacity * (style.fillOpacity ?? 1);
        ctx.fillStyle = this.resolveCanvasPaint(ctx, style.fill, fillAlpha);
        ctx.fillText(textSpec.content, textSpec.x, textSpec.y);
      }
      return;
    }

    const path2d = new Path2D(d);

    if (style.fill && style.fill !== 'none') {
      const fillAlpha = baseOpacity * (style.fillOpacity ?? 1);
      ctx.fillStyle = this.resolveCanvasPaint(ctx, style.fill, fillAlpha);
      ctx.fill(path2d, style.fillRule ?? 'nonzero');
    }

    if (style.stroke && style.stroke !== 'none' && (style.strokeWidth ?? 1) > 0) {
      const strokeAlpha = baseOpacity * (style.strokeOpacity ?? 1);
      ctx.strokeStyle = this.resolveCanvasPaint(ctx, style.stroke, strokeAlpha);
      ctx.lineWidth = style.strokeWidth ?? 1;
      ctx.lineCap = style.lineCap ?? 'butt';
      ctx.lineJoin = style.lineJoin ?? 'miter';
      if (style.dashArray && style.dashArray.length > 0) {
        ctx.setLineDash(style.dashArray);
      } else {
        ctx.setLineDash([]);
      }
      ctx.stroke(path2d);
    }
  }

  private drawMaskedItem(ctx: CanvasRenderingContext2D, item: PathItem, mask: NonNullable<PathItem['fadeMask']>) {
    const { x, y, width, height } = mask.box;
    const mat = ctx.getTransform();
    const scale = Math.min(Math.hypot(mat.a, mat.b) || 1, 4096 / Math.max(width, height, 1));
    const canvas = sharedItemCanvas ??= document.createElement('canvas');
    const pixelW = Math.ceil(width * scale) + 4, pixelH = Math.ceil(height * scale) + 4;
    if (canvas.width !== pixelW) canvas.width = pixelW;
    if (canvas.height !== pixelH) canvas.height = pixelH;
    const layer = canvas.getContext('2d');
    if (!layer) return;
    layer.clearRect(0, 0, pixelW, pixelH);
    layer.save();
    layer.setTransform(scale, 0, 0, scale, 2 - x * scale, 2 - y * scale);
    this.drawItem(layer, item);
    layer.globalCompositeOperation = 'destination-in';
    layer.fillStyle = this.resolveCanvasPaint(layer, `url(#${mask.gradient.id})`, 1);
    layer.fillRect(x - 2 / scale, y - 2 / scale, canvas.width / scale, canvas.height / scale);
    layer.restore();
    ctx.drawImage(canvas, x - 2 / scale, y - 2 / scale, canvas.width / scale, canvas.height / scale);
  }

  private drawItemsList(
    ctx: CanvasRenderingContext2D,
    filter: 'all' | 'artworkOnly' | 'guidesOnly',
    hideGuides?: boolean
  ) {
    ctx.save();
    if (this.contentOffset[0] !== 0 || this.contentOffset[1] !== 0) {
      ctx.translate(this.contentOffset[0], this.contentOffset[1]);
    }
    if (this.clipSpec && filter !== 'guidesOnly') {
      const clipPath = new Path2D(this.clipSpec.d);
      ctx.clip(clipPath, this.clipSpec.rule ?? 'nonzero');
    }

    for (const item of this.items) {
      const { style } = item;
      if (hideGuides && style.guideOnly) continue;
      if (filter === 'artworkOnly' && style.guideOnly) continue;
      if (filter === 'guidesOnly' && !style.guideOnly) continue;

      const baseOpacity = style.opacity ?? 1;
      if (baseOpacity <= 0.001) continue;

      ctx.save();
      applyCanvasTransform(ctx, style.transform);

      if (style.clipId) {
        const cSpec = this.localClips.get(style.clipId);
        if (cSpec) {
          ctx.clip(new Path2D(cSpec.d), cSpec.rule ?? 'nonzero');
        }
      }

      if (item.fadeMask) this.drawMaskedItem(ctx, item, item.fadeMask);
      else this.drawItem(ctx, item);
      ctx.restore();
    }

    ctx.restore();
  }

  renderToCanvas(
    ctx: CanvasRenderingContext2D,
    customBg?: string,
    options?: { hideGuides?: boolean }
  ) {
    ctx.save();
    const bg = customBg ?? this.backgroundColor;
    if (bg) {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    const hasFadeMask = Boolean(this.fadeSpec && this.fadeSpec.mode !== 'none');
    const hasKnockouts = this.knockoutTexts.length > 0;
    const needsOffscreen = (hasFadeMask || hasKnockouts) && typeof document !== 'undefined';

    if (needsOffscreen) {
      const mat = ctx.getTransform();
      const pixelScale = clamp(Math.hypot(mat.a, mat.b) || 1, 0.5, 4);
      const offW = Math.round(this.width * pixelScale);
      const offH = Math.round(this.height * pixelScale);

      if (!sharedMaskCanvas) {
        sharedMaskCanvas = document.createElement('canvas');
      }
      if (sharedMaskCanvas.width !== offW || sharedMaskCanvas.height !== offH) {
        sharedMaskCanvas.width = offW;
        sharedMaskCanvas.height = offH;
      }

      const offCtx = sharedMaskCanvas.getContext('2d');
      if (offCtx) {
        offCtx.save();
        offCtx.setTransform(1, 0, 0, 1, 0, 0);
        offCtx.clearRect(0, 0, offW, offH);
        offCtx.scale(pixelScale, pixelScale);

        this.drawItemsList(offCtx, 'artworkOnly', options?.hideGuides);

        // Pass A: True Stencil Knockout punch-through (`destination-out`)
        if (hasKnockouts) {
          offCtx.save();
          offCtx.globalCompositeOperation = 'destination-out';
          offCtx.fillStyle = '#000000';
          offCtx.strokeStyle = '#000000';
          for (const kt of this.knockoutTexts) {
            offCtx.save();
            applyCanvasTransform(offCtx, kt.transform);
            this.configureCanvasFont(offCtx, kt);
            if (kt.extraStrokeWidth && kt.extraStrokeWidth > 0) {
              offCtx.lineWidth = kt.extraStrokeWidth;
              offCtx.lineJoin = 'round';
              offCtx.strokeText(kt.content, kt.x, kt.y);
            }
            offCtx.fillText(kt.content, kt.x, kt.y);
            offCtx.restore();
          }
          offCtx.restore();
        }

        // Pass B: Smooth Fade Mask (`destination-in`)
        if (hasFadeMask && this.fadeSpec) {
          const gradDef = this.buildFadeGradientDescriptor(this.fadeSpec);
          const maskGrad =
            gradDef.type === 'linear'
              ? offCtx.createLinearGradient(gradDef.x1, gradDef.y1, gradDef.x2, gradDef.y2)
              : offCtx.createRadialGradient(
                  gradDef.cx,
                  gradDef.cy,
                  0,
                  gradDef.cx,
                  gradDef.cy,
                  Math.max(1, gradDef.r)
                );

          for (const s of gradDef.stops) {
            maskGrad.addColorStop(
              clamp(s.offset, 0, 1),
              `rgba(0, 0, 0, ${fmt(s.opacity ?? 1, 3)})`
            );
          }

          offCtx.globalCompositeOperation = 'destination-in';
          offCtx.fillStyle = maskGrad;
          offCtx.fillRect(-200, -200, this.width + 400, this.height + 400);
        }

        offCtx.restore();
        ctx.drawImage(sharedMaskCanvas, 0, 0, this.width, this.height);
      } else {
        this.drawItemsList(ctx, 'artworkOnly', options?.hideGuides);
      }

      if (!options?.hideGuides) {
        this.drawItemsList(ctx, 'guidesOnly', false);
      }
    } else {
      this.drawItemsList(ctx, 'all', options?.hideGuides);
    }

    ctx.restore();
  }

  private formatSvgTextTag(
    tSpec: TextSpec,
    extraAttrs: string[],
    transformStr: string
  ): string {
    const attrs: string[] = [
      `x="${fmt(tSpec.x)}"`,
      `y="${fmt(tSpec.y)}"`,
      'dominant-baseline="central"',
      `text-anchor="${tSpec.anchor || 'middle'}"`,
      `font-family="${escapeXml(tSpec.fontFamily || DEFAULT_FONT_STACK)}"`,
      `font-size="${fmt(tSpec.fontSize)}"`,
      `font-weight="${tSpec.fontWeight ?? 800}"`,
    ];
    if (tSpec.italic) {
      attrs.push('font-style="italic"');
    }
    if (tSpec.letterSpacing) {
      attrs.push(`letter-spacing="${fmt(tSpec.letterSpacing)}"`);
    }
    attrs.push('paint-order="stroke fill"');
    attrs.push(...extraAttrs);
    if (transformStr) {
      attrs.push(`transform="${transformStr}"`);
    }
    return `<text ${attrs.join(' ')}>${escapeXml(tSpec.content)}</text>`;
  }

  toSvgString(customBg?: string): string {
    const lines: string[] = [];
    lines.push(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${this.width}" height="${this.height}" viewBox="0 0 ${this.width} ${this.height}" fill="none">`
    );

    const hasFadeMask = Boolean(this.fadeSpec && this.fadeSpec.mode !== 'none');
    const hasKnockouts = this.knockoutTexts.length > 0;
    const maskGradDef =
      hasFadeMask && this.fadeSpec ? this.buildFadeGradientDescriptor(this.fadeSpec) : null;

    const hasDefs =
      this.gradients.size > 0 ||
      this.localClips.size > 0 ||
      Boolean(this.clipSpec) ||
      hasFadeMask ||
      hasKnockouts;

    if (hasDefs) {
      lines.push('  <defs>');
      const allGradients = [...this.gradients.values()];
      if (maskGradDef) {
        allGradients.push(maskGradDef);
      }

      const itemMasks = new Set(this.items.flatMap(item => item.fadeMask ? [item.fadeMask.gradient.id] : []));
      for (const def of allGradients) {
        const isMaskGrad = def.id === 'scene-fade-grad' || itemMasks.has(def.id);
        if (def.type === 'linear') {
          lines.push(
            `    <linearGradient id="${escapeXml(def.id)}" gradientUnits="userSpaceOnUse" x1="${fmt(def.x1)}" y1="${fmt(def.y1)}" x2="${fmt(def.x2)}" y2="${fmt(def.y2)}">`
          );
          for (const s of def.stops) {
            const opAttr =
              !isMaskGrad && s.opacity !== undefined && s.opacity < 0.999
                ? ` stop-opacity="${fmt(s.opacity, 3)}"`
                : '';
            lines.push(
              `      <stop offset="${fmt(s.offset * 100, 1)}%" stop-color="${escapeXml(s.color)}"${opAttr} />`
            );
          }
          lines.push('    </linearGradient>');
        } else {
          lines.push(
            `    <radialGradient id="${escapeXml(def.id)}" gradientUnits="userSpaceOnUse" cx="${fmt(def.cx)}" cy="${fmt(def.cy)}" r="${fmt(def.r)}">`
          );
          for (const s of def.stops) {
            const opAttr =
              !isMaskGrad && s.opacity !== undefined && s.opacity < 0.999
                ? ` stop-opacity="${fmt(s.opacity, 3)}"`
                : '';
            lines.push(
              `      <stop offset="${fmt(s.offset * 100, 1)}%" stop-color="${escapeXml(s.color)}"${opAttr} />`
            );
          }
          lines.push('    </radialGradient>');
        }
      }

      if (hasKnockouts) {
        lines.push(
          `    <mask id="scene-stencil-mask" maskUnits="userSpaceOnUse" x="-200" y="-200" width="${this.width + 400}" height="${this.height + 400}">`
        );
        lines.push(
          `      <rect x="-200" y="-200" width="${this.width + 400}" height="${this.height + 400}" fill="#ffffff" />`
        );
        for (const kt of this.knockoutTexts) {
          const ktAttrs = ['fill="#000000"'];
          if (kt.extraStrokeWidth && kt.extraStrokeWidth > 0) {
            ktAttrs.push('stroke="#000000"', `stroke-width="${fmt(kt.extraStrokeWidth)}"`, 'stroke-linejoin="round"');
          }
          const tfStr = formatTransformString(kt.transform);
          lines.push(`      ${this.formatSvgTextTag(kt, ktAttrs, tfStr)}`);
        }
        lines.push('    </mask>');
      }

      for (const { fadeMask } of this.items) {
        if (!fadeMask) continue;
        const { box, gradient } = fadeMask;
        const region = `x="${fmt(box.x - 2)}" y="${fmt(box.y - 2)}" width="${fmt(box.width + 4)}" height="${fmt(box.height + 4)}"`;
        lines.push(`    <mask id="${gradient.id}-mask" maskUnits="userSpaceOnUse" ${region}><rect ${region} fill="url(#${gradient.id})" /></mask>`);
      }

      if (hasFadeMask) {
        lines.push(
          `    <mask id="scene-fade-mask" maskUnits="userSpaceOnUse" x="-200" y="-200" width="${this.width + 400}" height="${this.height + 400}">`
        );
        lines.push(
          `      <rect x="-200" y="-200" width="${this.width + 400}" height="${this.height + 400}" fill="url(#scene-fade-grad)" />`
        );
        lines.push('    </mask>');
      }

      if (this.clipSpec) {
        const ruleAttr =
          this.clipSpec.rule && this.clipSpec.rule !== 'nonzero'
            ? ` clip-rule="${this.clipSpec.rule}"`
            : '';
        lines.push(
          `    <clipPath id="scene-clip"><path d="${this.clipSpec.d}"${ruleAttr} /></clipPath>`
        );
      }
      for (const [cid, cSpec] of this.localClips.entries()) {
        const ruleAttr =
          cSpec.rule && cSpec.rule !== 'nonzero' ? ` clip-rule="${cSpec.rule}"` : '';
        lines.push(
          `    <clipPath id="${escapeXml(cid)}"><path d="${cSpec.d}"${ruleAttr} /></clipPath>`
        );
      }
      lines.push('  </defs>');
    }

    const bg = customBg ?? this.backgroundColor;
    if (bg) {
      lines.push(`  <rect width="${this.width}" height="${this.height}" fill="${escapeXml(bg)}" />`);
    }

    let indent = '  ';
    const hasOffset = this.contentOffset[0] !== 0 || this.contentOffset[1] !== 0;
    if (hasFadeMask) {
      lines.push(`${indent}<g mask="url(#scene-fade-mask)">`);
      indent += '  ';
    }
    if (hasKnockouts) {
      lines.push(`${indent}<g mask="url(#scene-stencil-mask)">`);
      indent += '  ';
    }
    if (hasOffset) {
      lines.push(
        `${indent}<g transform="translate(${fmt(this.contentOffset[0])} ${fmt(this.contentOffset[1])})">`
      );
      indent += '  ';
    }
    if (this.clipSpec) {
      lines.push(`${indent}<g clip-path="url(#scene-clip)">`);
      indent += '  ';
    }

    for (const item of this.items) {
      const { d, textSpec, style } = item;
      if (style.guideOnly) continue;

      const styleAttrs: string[] = [];
      if (item.fadeMask) styleAttrs.push(`mask="url(#${item.fadeMask.gradient.id}-mask)"`);
      if (style.fill && style.fill !== 'none') {
        styleAttrs.push(`fill="${escapeXml(style.fill)}"`);
        if (!textSpec && style.fillRule && style.fillRule !== 'nonzero') {
          styleAttrs.push(`fill-rule="${style.fillRule}"`);
        }
        if (style.fillOpacity !== undefined && style.fillOpacity < 0.999) {
          styleAttrs.push(`fill-opacity="${fmt(style.fillOpacity, 3)}"`);
        }
      } else {
        styleAttrs.push('fill="none"');
      }

      if (style.stroke && style.stroke !== 'none' && (style.strokeWidth ?? 1) > 0) {
        styleAttrs.push(`stroke="${escapeXml(style.stroke)}"`);
        styleAttrs.push(`stroke-width="${fmt(style.strokeWidth ?? 1)}"`);
        if (style.strokeOpacity !== undefined && style.strokeOpacity < 0.999) {
          styleAttrs.push(`stroke-opacity="${fmt(style.strokeOpacity, 3)}"`);
        }
        if (style.lineCap && style.lineCap !== 'butt') {
          styleAttrs.push(`stroke-linecap="${style.lineCap}"`);
        }
        if (style.lineJoin && style.lineJoin !== 'miter') {
          styleAttrs.push(`stroke-linejoin="${style.lineJoin}"`);
        }
        if (style.dashArray && style.dashArray.length > 0) {
          styleAttrs.push(`stroke-dasharray="${style.dashArray.map((n) => fmt(n)).join(' ')}"`);
        }
      }

      if (style.opacity !== undefined && style.opacity < 0.999) {
        styleAttrs.push(`opacity="${fmt(style.opacity, 3)}"`);
      }

      const transformStr = formatTransformString(style.transform);

      if (textSpec) {
        const tag = this.formatSvgTextTag(
          textSpec,
          styleAttrs,
          style.clipId ? '' : transformStr
        );
        if (style.clipId && this.localClips.has(style.clipId)) {
          const clipAttr = `clip-path="url(#${escapeXml(style.clipId)})"`;
          if (transformStr) {
            lines.push(`${indent}<g transform="${transformStr}"><g ${clipAttr}>${tag}</g></g>`);
          } else {
            lines.push(`${indent}<g ${clipAttr}>${tag}</g>`);
          }
        } else {
          lines.push(`${indent}${tag}`);
        }
        continue;
      }

      const attrs = [`d="${d}"`, ...styleAttrs];
      if (style.clipId && this.localClips.has(style.clipId)) {
        const clipAttr = `clip-path="url(#${escapeXml(style.clipId)})"`;
        if (transformStr) {
          lines.push(
            `${indent}<g transform="${transformStr}"><g ${clipAttr}><path ${attrs.join(' ')} /></g></g>`
          );
        } else {
          attrs.push(clipAttr);
          lines.push(`${indent}<path ${attrs.join(' ')} />`);
        }
      } else {
        if (transformStr) {
          attrs.push(`transform="${transformStr}"`);
        }
        lines.push(`${indent}<path ${attrs.join(' ')} />`);
      }
    }

    if (this.clipSpec) {
      indent = indent.slice(2);
      lines.push(`${indent}</g>`);
    }
    if (hasOffset) {
      indent = indent.slice(2);
      lines.push(`${indent}</g>`);
    }
    if (hasKnockouts) {
      indent = indent.slice(2);
      lines.push(`${indent}</g>`);
    }
    if (hasFadeMask) {
      indent = indent.slice(2);
      lines.push(`${indent}</g>`);
    }
    lines.push('</svg>');
    return lines.join('\n');
  }
}
