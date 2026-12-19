import { Pt } from '../core/curve';
import { clamp } from '../core/math';
import { GeneratorContext, GeneratorDefinition, GeneratorInteractiveEvent, ParamDef } from '../core/types';
import { SceneBuilder } from '../core/scene';

export function slider(key: string, label: string, min: number, max: number, step = 1): ParamDef {
  return { key, label, type: 'slider', min, max, step };
}

export function choice(key: string, label: string, entries: Record<string, string>): ParamDef {
  return { key, label, type: 'segmented', options: Object.entries(entries).map(([value, label]) => ({ value, label })) };
}

export function sceneFor(ctx: GeneratorContext) {
  return new SceneBuilder(ctx.canvasWidth ?? 1000, ctx.canvasHeight ?? 1000);
}

export function normalizedPointer(ev: GeneratorInteractiveEvent): Pt {
  return [clamp(ev.x / (ev.canvasWidth ?? 1000), 0, 1), clamp(ev.y / (ev.canvasHeight ?? 1000), 0, 1)];
}

export const ink: ParamDef = { key: 'ink', label: '主色', type: 'color', colorRole: 'primary' };
export const accent: ParamDef = { key: 'accent', label: '辅色', type: 'color', colorRole: 'secondary' };

/** Attach secondary-tab group names to a generator's controls. */
export function setParamGroups(generator: GeneratorDefinition, groups: Record<string, string>) {
  for (const def of generator.params) {
    const group = groups[def.key];
    if (group) def.group = group;
  }
}
