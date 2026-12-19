export type ParamControlType =
  | 'slider'
  | 'segmented'
  | 'select'
  | 'color'
  | 'boolean'
  | 'text'
  | 'seed'
  | 'image';

export type AestheticColorRole =
  | 'primary'
  | 'secondary'
  | 'tertiary'
  | 'accent'
  | 'ink'
  | 'sticker'
  | 'highlight'
  | 'shadow'
  | 'bg'
  | 'grid';

export interface SelectOption {
  label: string;
  value: string | number;
  /** Optional 24x24 SVG glyph used to render a visual picker button. */
  previewPath?: string;
}

export interface BaseParamDef {
  key: string;
  label: string;
  group?: string;
  type: ParamControlType;
  visibleWhen?: (params: Record<string, any>) => boolean;
  description?: string;
  /** If true, global randomize leaves this control untouched */
  skipRandomize?: boolean;
}

export interface SliderParamDef extends BaseParamDef {
  type: 'slider';
  min: number;
  max: number;
  step: number;
  unit?: string;
}

export interface SegmentedParamDef extends BaseParamDef {
  type: 'segmented';
  options: SelectOption[];
}

export interface SelectParamDef extends BaseParamDef {
  type: 'select';
  options: SelectOption[];
}

export interface ColorParamDef extends BaseParamDef {
  type: 'color';
  colorRole?: AestheticColorRole;
}

export interface BooleanParamDef extends BaseParamDef {
  type: 'boolean';
  /** Probability [0..1] of true when randomized */
  randomTrueProb?: number;
}

export interface TextParamDef extends BaseParamDef {
  type: 'text';
  placeholder?: string;
  quickValues?: SelectOption[];
}

export interface SeedParamDef extends BaseParamDef {
  type: 'seed';
}

export interface ImageParamDef extends BaseParamDef {
  type: 'image';
  accept?: string;
  /** Sampling grid resolution for the longest edge (default 192). */
  sampleResolution?: number;
}

export type ParamDef =
  | SliderParamDef
  | SegmentedParamDef
  | SelectParamDef
  | ColorParamDef
  | BooleanParamDef
  | TextParamDef
  | SeedParamDef
  | ImageParamDef;

export interface SampledImageData {
  url: string;
  name: string;
  width: number;
  height: number;
  /** Normalized brightness [0..1] in row-major aspect-preserved grid */
  gridWidth: number;
  gridHeight: number;
  luminance: Float32Array;
  alpha: Float32Array;
  /** Interleaved sRGB bytes [R, G, B, ...] of length gridWidth * gridHeight * 3 */
  rgb: Uint8ClampedArray;
}

export interface GeneratorInteractiveEvent {
  canvasWidth?: number;
  canvasHeight?: number;
  type: 'pointerdown' | 'pointermove' | 'pointerup';
  /** Coordinates in scene space (e.g. 0..width, 0..height) */
  x: number;
  y: number;
  isDragging: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface PresetItem {
  name: string;
  params: Record<string, any>;
  interactiveState?: Record<string, any>;
}

export interface ActionButtonDef {
  id: string;
  label: string;
  variant?: 'default' | 'danger' | 'primary';
}

export interface GeneratorContext {
  images: Record<string, SampledImageData | undefined>;
  interactiveState: Record<string, any>;
  /** Optional dynamic artboard width (defaults to 1000) */
  canvasWidth?: number;
  /** Optional dynamic artboard height (defaults to 1000) */
  canvasHeight?: number;
}

export interface RandomizeOptions {
  lockColors?: boolean;
  lockStructure?: boolean;
  /** When set (global palette is locked), every colour is drawn from this 5-colour palette. */
  palette?: string[] | null;
}

export interface GeneratorDefinition {
  id: string;
  name: string;
  enName: string;
  category: 'geometric' | 'tech' | 'interactive' | 'organic';
  categoryLabel: string;
  description: string;
  defaultWidth?: number;
  defaultHeight?: number;
  params: ParamDef[];
  defaultParams: Record<string, any>;
  presets?: PresetItem[];
  customActions?: ActionButtonDef[];
  interactionHint?: string;
  createInitialInteractiveState?: () => Record<string, any>;
  onAction?: (
    actionId: string,
    params: Record<string, any>,
    interactiveState: Record<string, any>
  ) => { params?: Record<string, any>; interactiveState?: Record<string, any> };
  onRandomize?: (
    nextParams: Record<string, any>,
    prevInteractiveState: Record<string, any>,
    rng: () => number,
    options?: RandomizeOptions
  ) => { params?: Record<string, any>; interactiveState?: Record<string, any> };
  onCanvasInteract?: (
    event: GeneratorInteractiveEvent,
    params: Record<string, any>,
    interactiveState: Record<string, any>
  ) => Record<string, any> | null;
  buildScene: (
    params: Record<string, any>,
    ctx: GeneratorContext
  ) => import('./scene').SceneBuilder;
}
