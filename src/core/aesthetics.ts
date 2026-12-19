import { clamp, createRng, hexToRgb, rgbToHex } from './math';
import { AestheticColorRole, GeneratorDefinition, ParamDef, RandomizeOptions } from './types';

// ============================================================================
// 1. PERCEPTUAL COLOR SCIENCE & ILLUSTRATION SHADING HELPERS
// ============================================================================

export function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d + (gn < bn ? 6 : 0)) * 60;
  else if (max === gn) h = ((bn - rn) / d + 2) * 60;
  else h = ((rn - gn) / d + 4) * 60;
  return [h, s, l];
}

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = clamp(s, 0, 1);
  const ln = clamp(l, 0, 1);
  if (sn === 0) {
    const v = Math.round(ln * 255);
    return [v, v, v];
  }
  const hue2rgb = (p: number, q: number, t: number) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    Math.round(hue2rgb(p, q, hn + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hn) * 255),
    Math.round(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  return rgbToHex(r, g, b);
}

export function hexToHsl(hex: string): [number, number, number] {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHsl(r, g, b);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function shortestHueDelta(fromDeg: number, toDeg: number): number {
  return ((((toDeg - fromDeg) % 360) + 540) % 360) - 180;
}

/**
 * Illustration-grade Hue-Shifted Cool Shadow (冷暖推移阴影):
 * Shifts hue toward deep violet/cobalt (250°) — or warm amber-crimson for yellows —
 * while boosting chroma slightly instead of muddying with pure black (#000000)!
 */
export function hueShiftedShadow(baseHex: string, strength = 0.32): string {
  const [h, s, l] = hexToHsl(baseHex);
  if (s < 0.06) {
    return hslToHex(235, 0.08, clamp(l * (1 - strength * 1.1), 0.06, 0.85));
  }
  // Yellow/lime (40..95°) shifts toward warm burnt-amber/coral (18°) to avoid olive mud!
  const attractor = h >= 38 && h <= 98 ? 16 : 252;
  const delta = shortestHueDelta(h, attractor);
  const nextH = h + delta * clamp(strength * 0.68, 0.12, 0.38);
  const nextS = clamp(s + strength * 0.22, 0.18, 0.96);
  const nextL = clamp(l * (1 - strength * 0.92) - strength * 0.06, 0.08, 0.78);
  return hslToHex(nextH, nextS, nextL);
}

/**
 * Illustration-grade Warm Luminous Highlight (冷暖推移高光):
 * Shifts hue gently toward sunlit lemon/sky while lifting value cleanly.
 */
export function hueShiftedHighlight(baseHex: string, strength = 0.58): string {
  const [h, s, l] = hexToHsl(baseHex);
  if (s < 0.06) {
    return hslToHex(h, 0.02, clamp(l + (1 - l) * strength, 0.2, 0.99));
  }
  const attractor = h > 160 && h < 300 ? 190 : 52;
  const delta = shortestHueDelta(h, attractor);
  const nextH = h + delta * clamp(strength * 0.35, 0.08, 0.28);
  const nextS = clamp(s * (1 - strength * 0.32), 0.12, 0.95);
  const nextL = clamp(l + (0.97 - l) * strength, 0.45, 0.98);
  return hslToHex(nextH, nextS, nextL);
}

/**
 * Colored Dark Ink (日式插画有色深墨勾边):
 * Replaces dead #000000 with deep berry-plum, midnight navy, or espresso charcoal.
 */
export function tintedDarkInk(baseHex: string): string {
  const [h, s] = hexToHsl(baseHex);
  if (s < 0.08) return '#18181b';
  const delta = shortestHueDelta(h, 258);
  return hslToHex(h + delta * 0.32, clamp(s * 0.55 + 0.18, 0.24, 0.58), 0.12);
}

// ============================================================================
// 2. PROCEDURAL COLOR WHEEL HARMONY SYNTHESIZER + ANTI-REPEAT MEMORY
// ============================================================================

export interface AestheticColorScheme {
  name: string;
  archetype:
    | 'kiraMacaron'
    | 'cyberAcid'
    | 'mechaTactical'
    | 'risograph'
    | 'sunsetRace'
    | 'aurora'
    | 'editorialDuotone';
  colors: [string, string, string, string, string];
  primary: string;
  secondary: string;
  tertiary: string;
  accent: string;
  ink: string;
  sticker: string;
  highlight: string;
  shadow: string;
  bg: string;
  grid: string;
}

const ARCHETYPES: AestheticColorScheme['archetype'][] = [
  'kiraMacaron',
  'cyberAcid',
  'mechaTactical',
  'risograph',
  'sunsetRace',
  'aurora',
  'editorialDuotone',
];

let goldenHueCursor = Math.random() * 360;
let lastArchetypeIdx = -1;
const recentHistoryByKey = new Map<string, (string | number)[]>();

function rememberPick(bucketKey: string, val: string | number, maxKeep = 5) {
  const prev = recentHistoryByKey.get(bucketKey) || [];
  const next = [...prev.filter((x) => x !== val), val];
  if (next.length > maxKeep) next.shift();
  recentHistoryByKey.set(bucketKey, next);
}

export function pickNonRepeating<T extends string | number>(
  bucketKey: string,
  candidates: T[],
  currentVal: any,
  rng: () => number
): T {
  if (candidates.length === 0) return currentVal;
  if (candidates.length === 1) return candidates[0];

  const recent = recentHistoryByKey.get(bucketKey) || [];
  const maxAvoid = Math.max(1, Math.min(recent.length, candidates.length - 1));
  const avoidSet = new Set(recent.slice(-maxAvoid));
  if (currentVal !== undefined) avoidSet.add(currentVal);

  let pool = candidates.filter((c) => !avoidSet.has(c));
  if (pool.length === 0) {
    pool = candidates.filter((c) => c !== currentVal);
  }
  if (pool.length === 0) pool = candidates;

  const chosen = pool[Math.floor(rng() * pool.length)];
  rememberPick(bucketKey, chosen, Math.min(6, candidates.length - 1));
  return chosen;
}

/**
 * Synthesizes an infinite, non-repeating designer palette using golden-angle hue stepping
 * and 7 distinct graphic design color-harmony archetypes.
 */
export function synthesizeAestheticScheme(rng: () => number): AestheticColorScheme {
  // Advance hue by Golden Angle (137.5°) + subtle jitter so consecutive rolls ALWAYS feel fresh!
  goldenHueCursor = (goldenHueCursor + 137.508 + (rng() - 0.5) * 28 + 360) % 360;
  const h0 = goldenHueCursor;

  // Pick an archetype different from the last roll
  let archIdx = Math.floor(rng() * ARCHETYPES.length);
  if (archIdx === lastArchetypeIdx) {
    archIdx = (archIdx + 1 + Math.floor(rng() * (ARCHETYPES.length - 1))) % ARCHETYPES.length;
  }
  lastArchetypeIdx = archIdx;
  const archetype = ARCHETYPES[archIdx];

  if (archetype === 'kiraMacaron') {
    // Split-complementary / tetradic high-value candy pop (Itasha signature!)
    const c1 = hslToHex(h0, 0.92, 0.7);
    const c2 = hslToHex(h0 + 148, 0.88, 0.68);
    const c3 = hslToHex(h0 + 68, 0.94, 0.76);
    const c4 = hslToHex(h0 + 225, 0.84, 0.74);
    const c5 = hslToHex(h0 - 42, 0.9, 0.8);
    const ink = tintedDarkInk(c1);
    return {
      name: '甜酷马卡龙谐音',
      archetype,
      colors: [c1, c2, c3, c4, c5],
      primary: c1,
      secondary: c2,
      tertiary: c3,
      accent: c4,
      ink,
      sticker: '#ffffff',
      highlight: '#ffffff',
      shadow: hueShiftedShadow(c1, 0.36),
      bg: hslToHex(h0, 0.28, 0.11),
      grid: hslToHex(h0, 0.16, 0.36),
    };
  }

  if (archetype === 'cyberAcid') {
    // Electric Y2K high-chroma neon + chrome white on void black
    const c1 = hslToHex(h0, 0.96, 0.6);
    const c2 = hslToHex(h0 + 115, 0.95, 0.58);
    const c3 = '#f4f4f5';
    const c4 = hslToHex(h0 + 235, 0.94, 0.64);
    const c5 = hslToHex(h0 + 55, 0.96, 0.62);
    return {
      name: 'Y2K 酸性电光色轮',
      archetype,
      colors: [c1, c2, c4, c5, c3],
      primary: c1,
      secondary: c2,
      tertiary: c4,
      accent: c5,
      ink: '#09090b',
      sticker: '#f4f4f5',
      highlight: '#ffffff',
      shadow: hslToHex(h0 + 190, 0.85, 0.22),
      bg: '#09090b',
      grid: '#3f3f46',
    };
  }

  if (archetype === 'mechaTactical') {
    // 60-30-10 Mecha discipline: crisp architectural white/silver + graphite + 1 blazing accent
    const accent = hslToHex(h0, 0.94, 0.58);
    const subAccent = hslToHex(h0 + 32, 0.88, 0.66);
    const light = '#f4f4f5';
    const mid = '#a1a1aa';
    const dark = '#27272a';
    return {
      name: '机能重工单点强调',
      archetype,
      colors: [light, accent, mid, subAccent, dark],
      primary: light,
      secondary: accent,
      tertiary: subAccent,
      accent,
      ink: '#09090b',
      sticker: '#ffffff',
      highlight: '#ffffff',
      shadow: '#18181b',
      bg: '#141417',
      grid: '#52525b',
    };
  }

  if (archetype === 'risograph') {
    // Bauhaus / Risograph warm print aesthetics
    const c1 = hslToHex(h0, 0.78, 0.54);
    const c2 = hslToHex(h0 + 135, 0.68, 0.44);
    const c3 = hslToHex(42 + (rng() - 0.5) * 18, 0.9, 0.62);
    const c4 = hslToHex(h0 + 210, 0.55, 0.58);
    const cream = '#faf4e8';
    return {
      name: '包豪斯孔版印刷',
      archetype,
      colors: [c1, c2, c3, c4, cream],
      primary: c1,
      secondary: c3,
      tertiary: c2,
      accent: c4,
      ink: '#1c1917',
      sticker: '#faf4e8',
      highlight: '#fffbeb',
      shadow: hueShiftedShadow(c2, 0.4),
      bg: '#f5efe2',
      grid: '#78716c',
    };
  }

  if (archetype === 'sunsetRace') {
    // High-velocity motorsport livery: warm analogous sweep + sharp complementary spark
    const c1 = hslToHex(h0, 0.94, 0.58);
    const c2 = hslToHex(h0 + 38, 0.96, 0.64);
    const c3 = hslToHex(h0 + 185, 0.9, 0.58);
    const c4 = '#ffffff';
    const c5 = hslToHex(h0 - 25, 0.88, 0.5);
    return {
      name: '赛用涂装流线撞色',
      archetype,
      colors: [c1, c2, c3, c4, c5],
      primary: c1,
      secondary: c2,
      tertiary: c3,
      accent: c3,
      ink: '#121215',
      sticker: '#ffffff',
      highlight: '#ffffff',
      shadow: hueShiftedShadow(c1, 0.42),
      bg: '#121216',
      grid: '#52525b',
    };
  }

  if (archetype === 'aurora') {
    // Luminous analogous flow (35° steps) — gorgeous for gradients, waves, contours, rings
    const c1 = hslToHex(h0, 0.9, 0.66);
    const c2 = hslToHex(h0 + 52, 0.92, 0.62);
    const c3 = hslToHex(h0 + 104, 0.86, 0.68);
    const c4 = hslToHex(h0 - 40, 0.88, 0.74);
    const c5 = '#ffffff';
    return {
      name: '极光流体邻近渐变',
      archetype,
      colors: [c1, c2, c3, c4, c5],
      primary: c1,
      secondary: c3,
      tertiary: c2,
      accent: c4,
      ink: tintedDarkInk(c2),
      sticker: '#ffffff',
      highlight: hueShiftedHighlight(c1, 0.72),
      shadow: hueShiftedShadow(c2, 0.38),
      bg: hslToHex(h0 + 30, 0.35, 0.1),
      grid: hslToHex(h0 + 30, 0.2, 0.38),
    };
  }

  // editorialDuotone: Crisp Swiss high-contrast duotone
  const bold = hslToHex(h0, 0.9, 0.6);
  const crisp = '#f8fafc';
  const partner = hslToHex(h0 + 165, 0.88, 0.62);
  return {
    name: '瑞士高反差双色构成',
    archetype,
    colors: [crisp, bold, partner, hslToHex(h0, 0.85, 0.76), '#27272a'],
    primary: crisp,
    secondary: bold,
    tertiary: partner,
    accent: bold,
    ink: '#09090b',
    sticker: '#ffffff',
    highlight: '#ffffff',
    shadow: hueShiftedShadow(bold, 0.42),
    bg: '#09090b',
    grid: '#52525b',
  };
}

/**
 * Turn a locked global 5-colour palette into the same semantic colour-role
 * scheme used by every generator and by the randomizer.
 *
 * The five swatches use the semantics:
 *   [0] primary anchor, [1] light/tertiary companion, [2] deep/grid companion,
 *   [3] secondary anchor, [4] accent / contrast anchor.
 * Sticker + highlight always take the lightest swatch and ink + shadow the
 * darkest swatch, so no colours outside the five are introduced.
 */
export function schemeFromPalette(paletteColors: string[]): AestheticColorScheme {
  const colors = paletteColors.slice(0, 5);
  const hslLightness = (hex: string) => {
    const [r, g, b] = hexToRgb(hex);
    return (Math.max(r, g, b) + Math.min(r, g, b)) / 510;
  };
  // HSL lightness picks a gentle light swatch for sticker/highlight and a deep
  // swatch for ink/shadow. Using raw luminance would promote a neon contrast
  // green over the softer analogous tint, which makes borders look harsh.
  const byLum = [...colors].sort((a, b) => hslLightness(a) - hslLightness(b));
  const darkest = byLum[0] || '#111827';
  const lightest = byLum[byLum.length - 1] || '#ffffff';
  const secondDarkest = byLum.find((c) => c !== darkest) || colors[2] || darkest;
  return {
    name: '全局配色',
    archetype: 'risograph',
    colors: colors as AestheticColorScheme['colors'],
    primary: colors[0] || darkest,
    secondary: colors[3] || colors[1] || darkest,
    tertiary: colors[1] || colors[2] || darkest,
    accent: colors[4] || colors[2] || colors[0],
    ink: darkest,
    sticker: lightest,
    highlight: lightest,
    shadow: darkest,
    // Keep a separate background role so ink/outline stays distinct from the
    // plate it sits on (tactical labels, pixel bubbles, comic panels, etc.).
    bg: secondDarkest,
    grid: colors[2] || colors[1] || darkest,
  };
}

// ============================================================================
// 3. SEMANTIC COLOR ROLE INFERENCE & CURATED PARAMETER SAMPLING
// ============================================================================

function inferColorRole(key: string, colorOrderIdx: number): AestheticColorRole {
  const k = key.toLowerCase();
  if (k.includes('sticker')) return 'sticker';
  if (k.includes('highlight')) return 'highlight';
  if (k === 'sidedarkcolor') return 'shadow';
  if (k === 'sidelightcolor') return 'secondary';
  if (k.includes('shadow') && k !== 'shadowcolor') return 'shadow';
  if (k === 'shadowcolor') return 'shadow';
  if (k.includes('halo') || k.includes('ink') || k.includes('rim')) return 'ink';
  if (k.includes('outline') || k === 'strokecolor') return 'ink';
  if (k.includes('gridcolor') || k === 'basecolor') return 'grid';
  if (k === 'bgfill') return 'primary';
  if (k.includes('bg') || k.includes('platecolor')) return 'bg';
  if (k.includes('accent') || k.includes('selected') || k.includes('decor') || k.includes('starcolor')) {
    return 'accent';
  }
  if (k.includes('end') || k.includes('color2') || k === 'customc2') return 'secondary';
  if (k.includes('color3') || k === 'customc3' || k.includes('corecolor')) return 'tertiary';

  if (colorOrderIdx === 0) return 'primary';
  if (colorOrderIdx === 1) return 'secondary';
  if (colorOrderIdx === 2) return 'tertiary';
  return 'accent';
}

function resolveColorForParam(
  key: string,
  explicitRole: AestheticColorRole | undefined,
  colorOrderIdx: number,
  scheme: AestheticColorScheme,
  assignedPrimary?: string
): string {
  // Explicit custom palette slots C1..C5
  const customMatch = /^customc(\d)$/i.exec(key);
  if (customMatch) {
    const slot = (Number(customMatch[1]) - 1) % scheme.colors.length;
    return scheme.colors[slot];
  }
  if (/^customink$/i.test(key)) return scheme.ink;

  const role = explicitRole ?? inferColorRole(key, colorOrderIdx);
  switch (role) {
    case 'sticker':
      return scheme.sticker;
    case 'highlight':
      return scheme.highlight;
    case 'shadow':
      return scheme.shadow;
    case 'ink': {
      // If primary fill is dark (like archBadge bgFill), use bright contrasting stroke instead of dark ink!
      if (assignedPrimary && relativeLuminance(assignedPrimary) < 0.14) {
        return scheme.sticker;
      }
      return scheme.ink;
    }
    case 'bg':
      return scheme.bg;
    case 'grid':
      return scheme.grid;
    case 'primary':
      return scheme.primary;
    case 'secondary':
      return scheme.secondary;
    case 'tertiary':
      return scheme.tertiary;
    case 'accent':
      return scheme.accent;
  }
}

/**
 * Deterministically remap every colour parameter of a generator to the locked
 * global palette while leaving all structural parameters untouched.
 */
export function applyPaletteToGeneratorParams(
  generator: GeneratorDefinition,
  params: Record<string, any>,
  paletteColors: string[]
): Record<string, any> {
  if (!paletteColors || paletteColors.length < 5) return { ...params };
  const scheme = schemeFromPalette(paletteColors);
  const next: Record<string, any> = { ...params };
  let colorOrderIdx = 0;
  let assignedPrimary: string | undefined;
  for (const def of generator.params) {
    if (def.type !== 'color') continue;
    const col = resolveColorForParam(def.key, def.colorRole, colorOrderIdx, scheme, assignedPrimary);
    if (colorOrderIdx === 0 || def.key === 'bgFill' || def.key === 'fillColor' || def.key === 'frontColor') {
      assignedPrimary = col;
    }
    next[def.key] = col;
    colorOrderIdx++;
  }
  return next;
}

const RHYTHM_POOL = [
  '·', 'o', '-', '· o', 'o -- · --',
  '· - - · --',
  '- --',
  '· · ---',
  '| - - | --',
  '+ · -- ·',
  'o - o --',
  '- · - ---',
  '|| · -- ·',
  'o · - · --',
  '+ - - + ---',
];

function isColorRelatedParam(def: ParamDef): boolean {
  if (def.type === 'color') return true;
  const k = def.key.toLowerCase();
  return k === 'palette' || k === 'colormode' || k === 'colorscheme';
}

function isStructureRelatedParam(def: ParamDef): boolean {
  return !isColorRelatedParam(def);
}

function sampleAestheticSlider(
  def: Extract<ParamDef, { type: 'slider' }>,
  rng: () => number
): number {
  const { key, min, max, step } = def;
  const span = max - min;
  const k = key.toLowerCase();

  let raw: number;

  // 1. Harmonic Angle Snapping (42% snap to crisp 0°, ±15°, ±30°, ±45°, ±60°, ±90°)
  if (def.unit === '°' || k.includes('angle') || k.includes('rot') || k === 'tilt') {
    if (rng() < 0.45) {
      const snaps = [-90, -60, -45, -30, -15, 0, 15, 30, 45, 60, 90, 120, 180, 240, 270, 360].filter(
        (a) => a >= min && a <= max
      );
      if (snaps.length > 0) {
        raw = snaps[Math.floor(rng() * snaps.length)];
        const stepped = Math.round((raw - min) / step) * step + min;
        return Number(clamp(stepped, min, max).toFixed(4));
      }
    }
  }

  // 2. Intentional Zero / Clean-Edge Probability for gaps, corners, jitter, offsets
  if (
    min === 0 &&
    (k.includes('gap') ||
      k.includes('radius') ||
      k.includes('round') ||
      k.includes('jitter') ||
      k.includes('noise') ||
      k.includes('wave') ||
      k.includes('bevel') ||
      k.includes('slip'))
  ) {
    const roll = rng();
    if (roll < 0.28) {
      return 0; // Crisp seamless 8-bit / brutalist zero!
    } else if (roll < 0.82) {
      raw = min + span * (0.08 + rng() * 0.48);
    } else {
      raw = min + span * (0.56 + rng() * 0.36);
    }
  } else if (k.includes('scale') || k.includes('size') || k.includes('width') || k.includes('height')) {
    // Keep hero scale comfortably framed inside the 1000×1000 artboard (32%..82%)
    raw = min + span * (0.3 + rng() * 0.52);
  } else {
    // Expressive bimodal-friendly distribution (8%..92%) instead of narrow midrange mush
    raw = min + span * (0.08 + rng() * 0.84);
  }

  const stepped = Math.round((raw - min) / step) * step + min;
  return Number(clamp(stepped, min, max).toFixed(4));
}

function repairCoupledConstraints(defs: ParamDef[], next: Record<string, any>) {
  const defMap = new Map(defs.map((d) => [d.key, d]));
  const enforcePair = (loKey: string, hiKey: string, minGapRatio = 0.22) => {
    if (typeof next[loKey] === 'number' && typeof next[hiKey] === 'number') {
      const loDef = defMap.get(loKey);
      const hiDef = defMap.get(hiKey);
      const maxSpan =
        hiDef?.type === 'slider' && loDef?.type === 'slider'
          ? hiDef.max - loDef.min
          : 200;
      const minGap = Math.max(8, maxSpan * minGapRatio);
      if (next[loKey] > next[hiKey] - minGap) {
        const a = Math.min(next[loKey], next[hiKey]);
        const b = Math.max(next[loKey], next[hiKey]);
        next[loKey] = a;
        next[hiKey] = Math.max(b, a + minGap);
        if (hiDef?.type === 'slider') {
          next[hiKey] = clamp(
            Math.round(next[hiKey] / hiDef.step) * hiDef.step,
            hiDef.min,
            hiDef.max
          );
        }
        if (loDef?.type === 'slider') {
          next[loKey] = clamp(
            Math.round(Math.min(next[loKey], next[hiKey] - minGap * 0.5) / loDef.step) * loDef.step,
            loDef.min,
            loDef.max
          );
        }
      }
    }
  };

  enforcePair('minRadius', 'maxRadius', 0.28);
  enforcePair('innerRadius', 'outerRadius', 0.25);
  enforcePair('minHeight', 'maxHeight', 0.25);
  enforcePair('minOpacity', 'maxOpacity', 0.2);
  enforcePair('shortH', 'midH', 0.15);
  enforcePair('midH', 'longH', 0.15);
  enforcePair('whiteExpand', 'colorExpand', 0.16);
  enforcePair('colorExpand', 'orbitDist', 0.16);

  // Ensure extruded3d lighting hierarchy: frontColor brighter than sideDarkColor!
  if (typeof next.frontColor === 'string' && typeof next.sideDarkColor === 'string') {
    next.sideDarkColor = hueShiftedShadow(next.sideLightColor || next.frontColor, 0.42);
  }
}

/**
 * Full Aesthetic + Topological Randomizer!
 * Coordinates parameters, semantic color harmony, coupled constraints, AND generator interactiveState.
 */
export function randomizeGeneratorState(
  generator: GeneratorDefinition,
  currentParams: Record<string, any>,
  currentInteractiveState: Record<string, any>,
  hasUploadedImage: boolean,
  options?: RandomizeOptions
): {
  params: Record<string, any>;
  interactiveState: Record<string, any>;
  schemeName: string;
} {
  const seed = Math.floor(Math.random() * 999999) + 1;
  const rng = createRng(seed ^ Date.now());
  const scheme =
    options?.palette && options.palette.length >= 5
      ? schemeFromPalette(options.palette)
      : synthesizeAestheticScheme(rng);

  const next: Record<string, any> = { ...currentParams };
  const lockColors = Boolean(options?.lockColors);
  const lockStructure = Boolean(options?.lockStructure);

  // Independent secondary choices prevent equal-length menus cycling in lockstep.
  const menus = generator.params.filter(def =>
    (def.type === 'select' || def.type === 'segmented') && !def.skipRandomize &&
    (!def.visibleWhen || def.visibleWhen(currentParams)) &&
    !(lockColors && isColorRelatedParam(def)) && !(lockStructure && isStructureRelatedParam(def))
  );
  const anchor = menus[Math.floor(rng() * menus.length)];
  // Borrow a preset's proportions on some draws while varying its shapes and details.
  const presets = generator.presets ?? [];
  const proportions = presets.length && rng() < 0.35
    ? presets[Math.floor(rng() * presets.length)].params
    : undefined;

  let colorOrderIdx = 0;
  let assignedPrimaryColor: string | undefined;

  for (const def of generator.params) {
    if (def.skipRandomize) continue;
    if (lockColors && isColorRelatedParam(def)) continue;
    if (lockStructure && isStructureRelatedParam(def)) continue;

    if (def.type === 'slider') {
      const base = proportions?.[def.key] ?? generator.defaultParams[def.key];
      if (proportions && typeof base === 'number' && rng() < 0.72) {
        const drift = (rng() - 0.5) * 0.2 * (def.max - def.min);
        const steps = Math.round((base + drift - def.min) / def.step);
        next[def.key] = Number(clamp(def.min + steps * def.step, def.min, def.max).toFixed(4));
      } else {
        next[def.key] = sampleAestheticSlider(def, rng);
      }
    } else if (def.type === 'segmented' || def.type === 'select') {
      const validOpts = def.options.filter((o) => {
        if (!hasUploadedImage && (o.value === 'image' || o.value === 'upload')) return false;
        // In artType, keep word mode frequent so users don't get stuck on specimen sheets every other click
        if (generator.id === 'artType' && def.key === 'mode' && o.value !== 'word' && rng() < 0.65) {
          return false;
        }
        return true;
      });

      const candidates = (validOpts.length > 0 ? validOpts : def.options).map((o) => o.value);

      // If this is a 'palette' selector that supports 'custom', give 'custom' a 50% chance to unlock infinite color wheel palettes!
      if (def.key === 'palette' && candidates.includes('custom') && rng() < 0.52) {
        next[def.key] = 'custom';
      } else if (def !== anchor || (candidates.length > 2 && rng() < 0.3)) {
        next[def.key] = candidates[Math.floor(rng() * candidates.length)];
      } else {
        next[def.key] = pickNonRepeating(
          `${generator.id}:${def.key}`,
          candidates,
          currentParams[def.key],
          rng
        );
      }
    } else if (def.type === 'boolean') {
      const k = def.key.toLowerCase();
      // Preserve non-aesthetic UI/export helpers instead of scrambling user's guide visibility or background
      if (
        k.includes('guide') ||
        k.includes('handle') ||
        k === 'showbg' ||
        k === 'fillcanvasbg' ||
        k === 'seamlesstile' ||
        k === 'useluminance' ||
        k === 'showcore'
      ) {
        continue;
      }
      const prob = def.randomTrueProb ?? 0.55;
      next[def.key] = rng() < prob;
    } else if (def.type === 'text') {
      if (def.key === 'pattern') {
        next[def.key] = pickNonRepeating(
          `${generator.id}:pattern`,
          RHYTHM_POOL,
          currentParams[def.key],
          rng
        );
      } else if (def.quickValues && def.quickValues.length > 0) {
        next[def.key] = pickNonRepeating(
          `${generator.id}:${def.key}`,
          def.quickValues.map((q) => q.value),
          currentParams[def.key],
          rng
        );
      }
    } else if (def.type === 'seed') {
      next[def.key] = Math.floor(rng() * 99999) + 1;
    } else if (def.type === 'color') {
      const col = resolveColorForParam(
        def.key,
        def.colorRole,
        colorOrderIdx,
        scheme,
        assignedPrimaryColor
      );
      if (colorOrderIdx === 0 || def.key === 'bgFill' || def.key === 'fillColor' || def.key === 'frontColor') {
        assignedPrimaryColor = col;
      }
      next[def.key] = col;
      colorOrderIdx++;
    }
  }

  repairCoupledConstraints(generator.params, next);

  let nextInteractive = currentInteractiveState;
  if (generator.onRandomize) {
    const customRes = generator.onRandomize(next, currentInteractiveState, rng, options);
    if (customRes.params) {
      Object.assign(next, customRes.params);
    }
    if (!lockStructure && customRes.interactiveState !== undefined) {
      nextInteractive = customRes.interactiveState;
    }
  }

  // A locked global palette is authoritative: some generators' custom hooks and
  // repair rules derive tint/shade colours of their own. Remap those back to
  // the five locked swatches so random can never leak colours outside it.
  if (options?.palette && options.palette.length >= 5) {
    Object.assign(next, applyPaletteToGeneratorParams(generator, next, options.palette));
  }

  // Universal Aesthetic Fade-Out / Vignette Curation (when structure isn't locked!)
  if (!lockStructure) {
    const highFadeIds = new Set([
      'squareGrid',
      'polygonGrid',
      'dotMatrix',
      'halftone',
      'linePattern',
      'waveTexture',
      'contour',
      'barcode',
      'fakeCode',
      'rays',
      'concentricCircle',
      'scaleCircle',
      'ringArray',
      'particleDrift',
      'bauhausGrid',
      'panelSeam',
    ]);
    const midFadeIds = new Set([
      'liveryRibbon',
      'pixelIcon',
      'patternShatter',
      'plumpCharm',
      'shootingStar',
      'y2kRing',
      'hudLines',
      'slicedShape',
      'nestedPolygons',
      'globeSphere',
      'normalShape',
    ]);

    const fadeChance = highFadeIds.has(generator.id)
      ? 0.48
      : midFadeIds.has(generator.id)
        ? 0.22
        : 0;

    if (rng() < fadeChance) {
      const modePool =
        generator.id === 'waveTexture' || generator.id === 'barcode' || generator.id === 'plumpCharm'
          ? (['bilateral', 'linear', 'radial'] as const)
          : generator.id === 'squareGrid' || generator.id === 'contour' || generator.id === 'dotMatrix'
            ? (['radial', 'linear', 'radialHollow', 'bilateral'] as const)
            : (['linear', 'radial', 'bilateral'] as const);
      next._fadeMode = modePool[Math.floor(rng() * modePool.length)];
      const crispAngles = [90, -90, 0, 180, 45, -45, 135];
      next._fadeAngle = crispAngles[Math.floor(rng() * crispAngles.length)];
      next._fadeStart = [15, 25, 30, 40][Math.floor(rng() * 4)];
      next._fadeMinOpacity = 0;
      next._fadeRender =
        (generator.id === 'halftone' || generator.id === 'dotMatrix' || generator.id === 'particleDrift') &&
        rng() < 0.4
          ? 'itemAlpha'
          : 'mask';
    } else {
      next._fadeMode = 'none';
    }
  }

  // Custom generator hooks and coupled constraints can also modify locked fields.
  if (lockStructure || lockColors) {
    for (const def of generator.params) {
      if (isColorRelatedParam(def) ? lockColors : lockStructure) {
        next[def.key] = currentParams[def.key];
      }
    }
  }
  return {
    params: next,
    interactiveState: nextInteractive,
    schemeName: scheme.name,
  };
}
