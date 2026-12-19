import { clamp, rgbToHex } from './math';

/**
 * Global 5-colour palette engine.
 *
 * The palette is always exactly five swatches. The user can supply 1–5 seed
 * colours; missing slots are completed with perceptual light/dark analogues
 * and clearly separated contrast colours. Saved palettes and the global lock
 * are persisted in localStorage.
 */

export interface GlobalPalette {
  id: string;
  name: string;
  colors: string[];
  seedColors: string[];
  createdAt: number;
}

export interface GlobalPaletteState {
  palettes: GlobalPalette[];
  activeId: string | null;
  locked: boolean;
}

export const PALETTE_STORAGE_KEY = 'vecforge-global-palettes-v1';

export function emptyPaletteState(): GlobalPaletteState {
  return { palettes: [], activeId: null, locked: false };
}

export function normalizeHexColor(input: string): string | null {
  let s = String(input ?? '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    s = s.split('').map((ch) => ch + ch).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return `#${s.toLowerCase()}`;
}

type Hsl = [number, number, number];

function rgbToHslLocal(r: number, g: number, b: number): Hsl {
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

function hexToHslLocal(hex: string): Hsl {
  const h = hex.replace('#', '');
  return rgbToHslLocal(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
}

function hslToHexLocal(h: number, s: number, l: number): string {
  const hue = (((h % 360) + 360) % 360) / 360;
  const sat = clamp(s, 0, 1);
  const lig = clamp(l, 0, 1);
  if (sat <= 0.0001) {
    const v = Math.round(lig * 255);
    return rgbToHex(v, v, v);
  }
  const hue2rgb = (p: number, q: number, tRaw: number) => {
    let t = tRaw;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  const q = lig < 0.5 ? lig * (1 + sat) : lig + sat - lig * sat;
  const p = 2 * lig - q;
  return rgbToHex(
    Math.round(hue2rgb(p, q, hue + 1 / 3) * 255),
    Math.round(hue2rgb(p, q, hue) * 255),
    Math.round(hue2rgb(p, q, hue - 1 / 3) * 255)
  );
}

function lumOf(hex: string): number {
  const [, , l] = hexToHslLocal(hex);
  return l;
}

function rotateHue(h: number, delta: number): number {
  return (((h + delta) % 360) + 360) % 360;
}

/** Signed shortest hue delta from a to b, in [-180, 180]. */
function shortestDelta(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

function distinctColor(candidate: string, existing: string[]): string {
  let color = candidate;
  let tries = 0;
  while (existing.includes(color) && tries < 16) {
    const [h, s, l] = hexToHslLocal(color);
    color = hslToHexLocal(h + (tries % 2 === 0 ? 7 : -7) * (1 + Math.floor(tries / 2)), s, clamp(l + (tries % 2 === 0 ? -0.035 : 0.035), 0.05, 0.95));
    tries++;
  }
  return color;
}

function analogTone(seed: string, hueShift: number, mode: 'light' | 'dark' | 'auto'): string {
  const [h, s, l] = hexToHslLocal(seed);
  const hue = rotateHue(s < 0.08 && mode !== 'auto' ? 214 + (l - 0.5) * 60 : h, hueShift);
  const sat = s < 0.08 ? 0.16 : clamp(s * (mode === 'dark' ? 0.78 : 0.82) + 0.04, 0.2, 0.9);
  let light: number;
  if (mode === 'light') light = clamp(l + (0.93 - l) * 0.4, 0.24, 0.92);
  else if (mode === 'dark') light = clamp(l * 0.55 - 0.01, 0.09, 0.64);
  else light = clamp(l + (l < 0.55 ? 0.16 : -0.16), 0.12, 0.9);
  return hslToHexLocal(hue, sat, light);
}

function contrastTone(seed: string, hueShift: number, soft = false): string {
  const [h, s, l] = hexToHslLocal(seed);
  const baseHue = s < 0.08 ? 214 : h;
  const sat = s < 0.08 ? 0.55 : clamp(s * 0.62 + 0.16, 0.44, 0.78);
  const light = soft
    ? clamp(0.82 - (l - 0.5) * 0.08, 0.72, 0.88)
    : clamp(l * 0.74 + 0.13, 0.36, 0.62);
  return hslToHexLocal(rotateHue(baseHue, hueShift), sat, light);
}

/** A vivid random seed colour for the “随机一套” action. */
export function randomSeedHex(): string {
  const h = Math.floor(Math.random() * 360);
  const s = 0.58 + Math.random() * 0.34;
  const l = 0.42 + Math.random() * 0.24;
  return hslToHexLocal(h, s, l);
}

/**
 * Complete a palette to exactly five colours.
 *  1 seed  → seed + 2 analogous (light/deep) + 2 contrast colours
 *  2 seeds → both kept; completion depends on how close their hues are:
 *            close (≤45°):  + 1 analogous + 2 contrasts (3 analogous + 2 contrasts)
 *            mid          :  + 2 analogous companions + 1 stronger contrast
 *            far (≥110°)  :  + 2 analogous companions + 1 soft light bridge
 *  3–4 seeds → keep all seeds + derived dark/contrast tones
 *  5 seeds → used as-is
 */
export function derivePalette(seedInputs: string[]): string[] {
  const seeds = seedInputs
    .map((c) => normalizeHexColor(c))
    .filter((c): c is string => Boolean(c))
    .slice(0, 5);
  if (seeds.length === 0) seeds.push(randomSeedHex());
  if (seeds.length >= 5) return seeds.slice(0, 5);
  if (seeds.length === 4) {
    const filler = distinctColor(contrastTone(seeds[0], 168), seeds);
    return [...seeds, filler];
  }
  if (seeds.length === 3) {
    const deep = distinctColor(analogTone(seeds[0], -16, 'dark'), seeds);
    const contrast = distinctColor(contrastTone(seeds[0], 170), [...seeds, deep]);
    return [...seeds, deep, contrast];
  }
  if (seeds.length === 1) {
    const seed = seeds[0];
    const [h, s, l] = hexToHslLocal(seed);
    const hue = s < 0.08 ? 214 + (l - 0.5) * 80 : h;
    const light = analogTone(seed, 12, 'light');
    const deep = hslToHexLocal(rotateHue(hue, -16), s < 0.08 ? 0.18 : clamp(s * 0.78 + 0.03, 0.22, 0.82), clamp(l * 0.55 - 0.01, 0.09, 0.64));
    const cA = contrastTone(seed, 180);
    const cB = contrastTone(seed, 120);
    const base = [seed];
    const l1 = distinctColor(light, base); base.push(l1);
    const l2 = distinctColor(deep, base); base.push(l2);
    const l3 = distinctColor(cA, base); base.push(l3);
    const l4 = distinctColor(cB, base); base.push(l4);
    return base;
  }

  // Two seeds: classify their hue relationship and keep both as primary/secondary.
  const [c1, c2] = seeds;
  const [h1, s1, l1] = hexToHslLocal(c1);
  const [h2, s2, l2] = hexToHslLocal(c2);
  const delta = shortestDelta(h1, h2);
  const distance = Math.abs(delta);

  if (distance <= 45) {
    // Analogous pair: add a third step between/around them, then two contrasts.
    const avgH = rotateHue(h1, delta / 2);
    const avgS = clamp((s1 + s2) / 2, 0.18, 0.95);
    const avgL = (l1 + l2) / 2;
    let third = hslToHexLocal(avgH, clamp(avgS * 0.9, 0.12, 0.95), clamp(avgL < 0.55 ? avgL + 0.22 : avgL - 0.22, 0.12, 0.9));
    third = distinctColor(third, seeds);
    const cA = distinctColor(contrastTone(c1, 180), [...seeds, third]);
    const cB = distinctColor(contrastTone(c2, 120), [...seeds, third, cA]);
    // Semantic order used by the global scheme builder: primary, tertiary, deep, secondary, accent.
    return [c1, third, cB, c2, cA];
  }

  // Mid / far pair: each seed gets a neighbouring analogous companion.
  const dir = delta >= 0 ? 1 : -1;
  const a1 = analogTone(c1, -dir * 22, l1 < 0.72 ? 'light' : 'dark');
  const a2 = analogTone(c2, dir * 22, l2 > 0.4 ? 'dark' : 'light');
  const comps = [distinctColor(a1, seeds), distinctColor(a2, seeds)].sort((a, b) => lumOf(b) - lumOf(a));
  const lightOne = comps[0];
  const darkOne = comps[1];
  if (distance >= 110) {
    // Already a contrast pair: add one soft bridge / highlight hue.
    const bridge = distinctColor(
      hslToHexLocal(rotateHue(h1, delta / 2), clamp(Math.min(s1, s2) * 0.55 + 0.22, 0.24, 0.62), 0.82),
      [...seeds, lightOne, darkOne]
    );
    return [c1, lightOne, darkOne, c2, bridge];
  }
  // Mid-distance: add a stronger contrast accent.
  const accent = distinctColor(contrastTone(c1, 180), seeds);
  return [c1, lightOne, darkOne, c2, accent];
}

function autoPaletteName(seeds: string[]): string {
  if (seeds.length === 1) return `单色衍生 · ${seeds[0].toUpperCase()}`;
  return `${seeds.length} 色种子 · ${seeds.slice(0, 2).map((c) => c.toUpperCase()).join(' + ')}${seeds.length > 2 ? ' …' : ''}`;
}

export function createGlobalPalette(name: string, seedInputs: string[]): GlobalPalette {
  const seeds = seedInputs
    .map((c) => normalizeHexColor(c))
    .filter((c): c is string => Boolean(c))
    .slice(0, 5);
  if (seeds.length === 0) seeds.push(randomSeedHex());
  return {
    id: `pal-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || autoPaletteName(seeds),
    colors: derivePalette(seeds),
    seedColors: seeds,
    createdAt: Date.now(),
  };
}

function sanitizeLoadedState(raw: any): GlobalPaletteState {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.palettes)) return emptyPaletteState();
  const palettes: GlobalPalette[] = [];
  for (const item of raw.palettes) {
    if (!item || !Array.isArray(item.colors)) continue;
    const colors = item.colors.map((c: any) => normalizeHexColor(String(c)));
    if (colors.length !== 5 || colors.some((c: string | null) => !c)) continue;
    const seeds = Array.isArray(item.seedColors)
      ? item.seedColors.map((c: any) => normalizeHexColor(String(c))).filter((c: string | null): c is string => Boolean(c))
      : [];
    const id = typeof item.id === 'string' && item.id ? item.id : `pal-${Date.now().toString(36)}-${palettes.length}`;
    palettes.push({
      id,
      name: typeof item.name === 'string' && item.name.trim() ? item.name : '自定义配色',
      colors,
      seedColors: seeds.length ? seeds : [colors[0]],
      createdAt: typeof item.createdAt === 'number' ? item.createdAt : Date.now(),
    });
  }
  const activeId = typeof raw.activeId === 'string' && palettes.some((p) => p.id === raw.activeId) ? raw.activeId : null;
  return { palettes, activeId, locked: Boolean(raw.locked) && Boolean(activeId) };
}

export function loadPaletteState(): GlobalPaletteState {
  try {
    const raw = window.localStorage.getItem(PALETTE_STORAGE_KEY);
    if (!raw) return emptyPaletteState();
    return sanitizeLoadedState(JSON.parse(raw));
  } catch {
    return emptyPaletteState();
  }
}

export function savePaletteState(state: GlobalPaletteState): void {
  try {
    window.localStorage.setItem(PALETTE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore quota / privacy mode errors; in-memory state still works.
  }
}
