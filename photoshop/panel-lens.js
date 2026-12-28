// Selection-first liquid glass for the persistent panel.
// The Photoshop rectangular/elliptical marquee supplies the geometry, so no
// frosted appearance layer has to be created, moved or scaled before rendering.
import { defaults, glassSliders } from './studio-model';

export const glassLooks = [
  ['清透', { bend: 13, depth: 11, frost: 0, dispersion: 4, light: 235, shine: 85, shadow: 38 }],
  ['磨砂', { bend: 8, depth: 16, frost: 28, dispersion: 1, light: 220, shine: 62, shadow: 25 }],
  ['水晶', { bend: 22, depth: 21, frost: 0, dispersion: 18, light: 250, shine: 158, shadow: 48 }],
];

// size is derived from the marquee; shape and rim are implied by selection mode.
export const lensSliders = glassSliders.slice(1);

export function selectionGlassDefaults() {
  return { ...defaults(7), shape: 1, rim: 0 };
}
