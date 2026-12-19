import React, { useEffect, useState } from 'react';
import { Dice5, Upload, Trash2, Sparkles, BookmarkPlus, X, Blend, Ratio } from 'lucide-react';
import { GeneratorDefinition, ParamDef, PresetItem, SampledImageData } from '../core/types';
import { SceneFadeMode, SceneFadeRenderStyle } from '../core/scene';
import { loadAndSampleImage } from '../core/exporter';
import { ARTBOARD_PRESETS, ArtboardPreset } from './ComposerView';

export type CanvasTheme = 'checker-dark' | 'checker-light' | 'solid-dark' | 'solid-light';

interface ParamSidebarProps {
  generator: GeneratorDefinition;
  params: Record<string, any>;
  images: Record<string, SampledImageData | undefined>;
  customPresets: PresetItem[];
  collapsed: boolean;
  canvasTheme: CanvasTheme;
  artboard: ArtboardPreset;
  onChangeArtboard: (ab: ArtboardPreset) => void;
  onChangeParam: (key: string, value: any) => void;
  onApplyPreset: (preset: PresetItem) => void;
  onSaveCustomPreset: (name: string) => void;
  onDeleteCustomPreset: (index: number) => void;
  onUploadImage: (key: string, data: SampledImageData | undefined) => void;
  onTriggerAction: (actionId: string) => void;
  onChangeCanvasTheme: (theme: CanvasTheme) => void;
  onToast: (msg: string) => void;
}

const QUICK_SWATCHES = [
  '#ffffff',
  '#f4f4f5',
  '#fb7185',
  '#f43f5e',
  '#f97316',
  '#facc15',
  '#34d399',
  '#38bdf8',
  '#6366f1',
  '#c084fc',
  '#2e1065',
  '#18181b',
];

export const ParamSidebar: React.FC<ParamSidebarProps> = ({
  generator,
  params,
  images,
  customPresets,
  collapsed,
  canvasTheme,
  artboard,
  onChangeArtboard,
  onChangeParam,
  onApplyPreset,
  onSaveCustomPreset,
  onDeleteCustomPreset,
  onUploadImage,
  onTriggerAction,
  onChangeCanvasTheme,
  onToast,
}) => {
  const [namingPreset, setNamingPreset] = useState(false);
  const [presetDraftName, setPresetDraftName] = useState('');
  const [activeParamGroup, setActiveParamGroup] = useState<string | null>(null);

  useEffect(() => {
    setActiveParamGroup(null);
  }, [generator.id]);

  if (collapsed) return null;

  const visibleParams = generator.params.filter((def) =>
    def.visibleWhen ? def.visibleWhen(params) : true
  );
  const groupNames = Array.from(
    new Set(visibleParams.map((def) => def.group).filter((g): g is string => Boolean(g)))
  );
  const hasParamGroups = groupNames.length > 1;
  const currentParamGroup = hasParamGroups
    ? activeParamGroup && groupNames.includes(activeParamGroup)
      ? activeParamGroup
      : groupNames[0]
    : null;
  const shownParams = hasParamGroups
    ? visibleParams.filter((def) => def.group === currentParamGroup)
    : visibleParams;

  const handleFileChange = async (
    key: string,
    e: React.ChangeEvent<HTMLInputElement>,
    sampleResolution?: number
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const sampled = await loadAndSampleImage(file, sampleResolution ?? 192);
      onUploadImage(key, sampled);
      onToast(`已加载采样图：${file.name}`);
    } catch {
      onToast('无法读取该图片，请重试');
    }
    e.target.value = '';
  };

  const submitCustomPreset = () => {
    const trimmed = presetDraftName.trim() || `收藏灵感 #${customPresets.length + 1}`;
    onSaveCustomPreset(trimmed);
    setPresetDraftName('');
    setNamingPreset(false);
  };

  const renderControl = (def: ParamDef) => {
    const val = params[def.key] ?? generator.defaultParams[def.key];

    switch (def.type) {
      case 'slider':
        return (
          <div key={def.key} className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-zinc-300 font-medium">{def.label}</span>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  min={def.min}
                  max={def.max}
                  step={def.step}
                  value={val}
                  onChange={(e) => {
                    const num = Number(e.target.value);
                    if (!isNaN(num)) onChangeParam(def.key, num);
                  }}
                  className="w-16 text-right px-1.5 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/70 text-zinc-100 font-mono text-[11px] focus:outline-none focus:border-indigo-500"
                />
                {def.unit && <span className="text-[11px] text-zinc-500">{def.unit}</span>}
              </div>
            </div>
            <input
              type="range"
              min={def.min}
              max={def.max}
              step={def.step}
              value={val}
              onChange={(e) => onChangeParam(def.key, Number(e.target.value))}
              className="w-full block"
            />
          </div>
        );

      case 'segmented':
        {
          const hasPreviews = def.options.some((opt) => Boolean(opt.previewPath));
          return (
            <div key={def.key} className="space-y-1.5">
              <div className="text-xs text-zinc-300 font-medium">{def.label}</div>
              <div
                className="grid gap-1 p-1 rounded-lg bg-zinc-950/90 border border-zinc-800/90"
                style={{
                  gridTemplateColumns: `repeat(${Math.min(4, def.options.length)}, minmax(0, 1fr))`,
                }}
              >
                {def.options.map((opt) => {
                  const active = val === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      title={opt.label}
                      onClick={() => onChangeParam(def.key, opt.value)}
                      className={`${
                        hasPreviews
                          ? 'py-1.5 px-1 flex flex-col items-center justify-center gap-1'
                          : 'px-2 py-1'
                      } rounded-md text-[11px] font-medium transition-all cursor-pointer min-w-0 ${
                        active
                          ? 'bg-indigo-500 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                      }`}
                    >
                      {hasPreviews && opt.previewPath && (
                        <svg viewBox="0 0 24 24" className="w-5 h-5 shrink-0" aria-hidden="true">
                          <path d={opt.previewPath} fill="currentColor" />
                        </svg>
                      )}
                      <span className="block truncate max-w-full leading-none">{opt.label}</span>
                    </button>
                  );
                })}
              </div>
              {def.description && (
                <p className="text-[11px] leading-relaxed text-zinc-500">{def.description}</p>
              )}
            </div>
          );
        }

      case 'select':
        return (
          <div key={def.key} className="space-y-1.5">
            <div className="text-xs text-zinc-300 font-medium">{def.label}</div>
            <select
              value={val}
              onChange={(e) => onChangeParam(def.key, e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-100 focus:outline-none focus:border-indigo-500"
            >
              {def.options.map((opt) => (
                <option key={String(opt.value)} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
            {def.description && (
              <p className="text-[11px] leading-relaxed text-zinc-500">{def.description}</p>
            )}
          </div>
        );

      case 'boolean':
        return (
          <div key={def.key} className="flex items-center justify-between py-0.5">
            <span className="text-xs text-zinc-300 font-medium">{def.label}</span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(val)}
              onClick={() => onChangeParam(def.key, !val)}
              className={`w-9 h-5 rounded-full transition-colors relative cursor-pointer ${
                val ? 'bg-indigo-500' : 'bg-zinc-700'
              }`}
            >
              <span
                className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                  val ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        );

      case 'color':
        return (
          <div key={def.key} className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-300 font-medium">{def.label}</span>
              <div className="flex items-center gap-1.5">
                <input
                  type="color"
                  value={val}
                  onChange={(e) => onChangeParam(def.key, e.target.value)}
                  className="w-6 h-6 rounded cursor-pointer border border-zinc-700 bg-transparent p-0"
                />
                <input
                  type="text"
                  value={val}
                  onChange={(e) => onChangeParam(def.key, e.target.value)}
                  className="w-20 px-1.5 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/70 text-[11px] font-mono text-zinc-200 uppercase focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              {QUICK_SWATCHES.map((sw) => (
                <button
                  key={sw}
                  type="button"
                  onClick={() => onChangeParam(def.key, sw)}
                  title={sw}
                  className={`w-4 h-4 rounded-full border transition-transform hover:scale-115 cursor-pointer ${
                    String(val).toLowerCase() === sw
                      ? 'border-indigo-400 scale-115 ring-2 ring-indigo-500/40'
                      : 'border-zinc-700'
                  }`}
                  style={{ backgroundColor: sw }}
                />
              ))}
            </div>
          </div>
        );

      case 'text':
        return (
          <div key={def.key} className="space-y-1.5">
            <div className="text-xs text-zinc-300 font-medium">{def.label}</div>
            <input
              type="text"
              value={val}
              placeholder={def.placeholder}
              onChange={(e) => onChangeParam(def.key, e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-zinc-800 text-xs font-mono text-zinc-100 focus:outline-none focus:border-indigo-500"
            />
            {def.description && (
              <p className="text-[11px] leading-relaxed text-zinc-500">{def.description}</p>
            )}
            {def.quickValues && def.quickValues.length > 0 && (
              <div className="flex flex-wrap gap-1 pt-0.5">
                {def.quickValues.map((qv) => (
                  <button
                    key={String(qv.value)}
                    type="button"
                    onClick={() => onChangeParam(def.key, qv.value)}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border transition-colors cursor-pointer ${
                      val === qv.value
                        ? 'bg-indigo-500/20 border-indigo-500 text-indigo-200'
                        : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                    }`}
                  >
                    {qv.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        );

      case 'seed':
        return (
          <div key={def.key} className="flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-300 font-medium">{def.label}</span>
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-mono text-zinc-400 bg-zinc-950 px-2 py-1 rounded border border-zinc-800">
                #{val}
              </span>
              <button
                type="button"
                onClick={() => onChangeParam(def.key, Math.floor(Math.random() * 99999) + 1)}
                className="px-2.5 py-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200 flex items-center gap-1 cursor-pointer transition-colors"
              >
                <Dice5 className="w-3.5 h-3.5 text-indigo-400" />
                换个种子
              </button>
            </div>
          </div>
        );

      case 'image': {
        const imgData = images[def.key];
        return (
          <div key={def.key} className="space-y-2 p-2.5 rounded-xl bg-zinc-950/70 border border-zinc-800">
            <div className="flex items-center justify-between">
              <span className="text-xs text-zinc-300 font-medium">{def.label}</span>
              {imgData && (
                <button
                  type="button"
                  onClick={() => onUploadImage(def.key, undefined)}
                  className="text-[11px] text-rose-400 hover:text-rose-300 flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  移除
                </button>
              )}
            </div>
            {imgData ? (
              <div className="flex items-center gap-2.5">
                <img
                  src={imgData.url}
                  alt={imgData.name}
                  className="w-12 h-12 rounded-lg object-cover border border-zinc-700 bg-zinc-900"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs text-zinc-200 truncate">{imgData.name}</div>
                  <div className="text-[11px] text-zinc-500">
                    {imgData.width} × {imgData.height}px · 真彩采样
                  </div>
                </div>
              </div>
            ) : (
              <label className="flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg border border-dashed border-zinc-700 hover:border-indigo-500 text-xs text-zinc-400 hover:text-zinc-200 cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>点击上传本地图片采样</span>
                <input
                  type="file"
                  accept={def.accept || 'image/*'}
                  onChange={(e) => handleFileChange(def.key, e, def.sampleResolution)}
                  className="hidden"
                />
              </label>
            )}
            {def.description && (
              <p className="text-[11px] leading-relaxed text-zinc-500">{def.description}</p>
            )}
          </div>
        );
      }
    }
  };

  const hasBuiltInPresets = Boolean(generator.presets && generator.presets.length > 0);

  return (
    <aside className="w-[310px] shrink-0 h-full bg-zinc-900/95 border-r border-zinc-800/90 flex flex-col select-none z-10">
      {/* Generator Header Info */}
      <div className="px-4 py-3.5 border-b border-zinc-800/80">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">{generator.name}</h2>
            <p className="text-[11px] font-mono text-zinc-500">{generator.enName}</p>
          </div>
          <span className="text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-400">
            {generator.categoryLabel}
          </span>
        </div>
      </div>

      {/* Scrollable Controls */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
        {/* Flexible Artboard Aspect Ratio Switcher (1:1 / 2:1 / 3:1 Ultra-Wide / 16:9 / 3:4) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="flex items-center gap-1 text-zinc-400 font-medium">
              <Ratio className="w-3.5 h-3.5 text-indigo-400" />
              画幅尺寸比例 (支持超长横条去 PS 拼贴)
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              {artboard.width}×{artboard.height}
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800/90">
            {ARTBOARD_PRESETS.map((ab) => {
              const active = artboard.id === ab.id;
              return (
                <button
                  key={ab.id}
                  type="button"
                  title={ab.label}
                  onClick={() => onChangeArtboard(ab)}
                  className={`py-1 rounded-md text-[11px] font-mono font-medium transition-all cursor-pointer ${
                    active
                      ? 'bg-indigo-500 text-white shadow-sm'
                      : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                  }`}
                >
                  {ab.id}
                </button>
              );
            })}
          </div>
        </div>

        {/* Built-in + User Saved Presets */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 text-[11px] font-medium text-zinc-400 uppercase tracking-wider">
              <Sparkles className="w-3 h-3 text-indigo-400" />
              <span>风格预设与本地收藏</span>
            </div>
            <button
              type="button"
              onClick={() => setNamingPreset((v) => !v)}
              className="text-[11px] text-indigo-400 hover:text-indigo-300 flex items-center gap-1 cursor-pointer transition-colors"
            >
              <BookmarkPlus className="w-3 h-3" />
              <span>收藏当前</span>
            </button>
          </div>

          {namingPreset && (
            <div className="flex items-center gap-1.5 p-1.5 rounded-lg bg-zinc-950 border border-indigo-500/40">
              <input
                type="text"
                autoFocus
                value={presetDraftName}
                placeholder="输入收藏预设名称..."
                onChange={(e) => setPresetDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') submitCustomPreset();
                  if (e.key === 'Escape') setNamingPreset(false);
                }}
                className="flex-1 min-w-0 px-2 py-1 rounded bg-zinc-900 text-xs text-zinc-100 focus:outline-none"
              />
              <button
                type="button"
                onClick={submitCustomPreset}
                className="px-2.5 py-1 rounded bg-indigo-500 hover:bg-indigo-400 text-[11px] font-medium text-white cursor-pointer"
              >
                保存
              </button>
            </div>
          )}

          {(hasBuiltInPresets || customPresets.length > 0) && (
            <div className="flex flex-wrap gap-1.5">
              {customPresets.map((preset, idx) => (
                <div
                  key={`custom-${idx}-${preset.name}`}
                  className="group inline-flex items-center rounded-md bg-amber-500/12 hover:bg-amber-500/22 border border-amber-500/35 text-[11px] text-amber-200 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onApplyPreset(preset)}
                    className="pl-2.5 pr-1.5 py-1 cursor-pointer"
                  >
                    ★ {preset.name}
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPreset(idx)}
                    title="删除该收藏预设"
                    className="pr-1.5 py-1 text-amber-400/60 hover:text-rose-400 cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}

              {generator.presets?.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className="px-2.5 py-1 rounded-md bg-zinc-800/90 hover:bg-indigo-500/20 border border-zinc-700/70 hover:border-indigo-500/50 text-[11px] text-zinc-200 hover:text-indigo-200 transition-colors cursor-pointer"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Custom Interactive Actions */}
        {generator.customActions && generator.customActions.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {generator.customActions.map((act) => (
              <button
                key={act.id}
                type="button"
                onClick={() => onTriggerAction(act.id)}
                className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                  act.variant === 'primary'
                    ? 'bg-indigo-500/15 hover:bg-indigo-500/25 border-indigo-500/40 text-indigo-200'
                    : act.variant === 'danger'
                      ? 'bg-rose-500/10 hover:bg-rose-500/20 border-rose-500/30 text-rose-300'
                      : 'bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-200'
                }`}
              >
                {act.label}
              </button>
            ))}
          </div>
        )}

        {/* Universal Fade & Vignette Dissolve Engine (works across all 32 generators!) */}
        {(() => {
          const fadeMode = (params._fadeMode || 'none') as SceneFadeMode;
          const fadeRender = (params._fadeRender || 'mask') as SceneFadeRenderStyle;
          const fadeAngle = params._fadeAngle ?? 90;
          const fadeStart = params._fadeStart ?? 25;
          const fadeMin = params._fadeMinOpacity ?? 0;

          return (
            <div
              className={`p-2.5 rounded-xl border transition-colors space-y-2.5 ${
                fadeMode !== 'none'
                  ? 'bg-indigo-950/25 border-indigo-500/40'
                  : 'bg-zinc-950/60 border-zinc-800/90'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-200">
                  <Blend className="w-3.5 h-3.5 text-sky-400" />
                  <span>渐隐与边缘消散</span>
                </div>
                {fadeMode !== 'none' && (
                  <button
                    type="button"
                    onClick={() => onChangeParam('_fadeMode', 'none')}
                    className="text-[11px] text-zinc-400 hover:text-zinc-200 cursor-pointer"
                  >
                    关闭渐隐
                  </button>
                )}
              </div>

              <div className="grid grid-cols-5 gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800/90">
                {(
                  [
                    { id: 'none', label: '关闭' },
                    { id: 'linear', label: '单向' },
                    { id: 'bilateral', label: '两端' },
                    { id: 'radial', label: '四周' },
                    { id: 'radialHollow', label: '镂空' },
                  ] as const
                ).map((m) => {
                  const active = fadeMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => onChangeParam('_fadeMode', m.id)}
                      className={`py-1 rounded-md text-[11px] font-medium transition-all cursor-pointer ${
                        active
                          ? 'bg-indigo-500 text-white shadow-sm'
                          : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {fadeMode !== 'none' && (
                <div className="space-y-2.5 pt-1">
                  {/* Fade Texture / SVG Render Strategy */}
                  <div className="space-y-1">
                    <div className="text-[11px] text-zinc-400">消散质感（均支持矢量 SVG / PNG 导出）</div>
                    <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-zinc-950 border border-zinc-800/90">
                      {(
                        [
                          { id: 'mask', label: '丝滑羽化' },
                          { id: 'itemAlpha', label: '图元渐隐' },
                          { id: 'dither', label: '稀疏消散' },
                        ] as const
                      ).map((rs) => (
                        <button
                          key={rs.id}
                          type="button"
                          onClick={() => onChangeParam('_fadeRender', rs.id)}
                          className={`py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                            fadeRender === rs.id
                              ? 'bg-sky-500/25 border border-sky-500/50 text-sky-200'
                              : 'text-zinc-400 hover:text-zinc-200'
                          }`}
                        >
                          {rs.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Quick Direction Presets + Angle Slider for Linear & Bilateral */}
                  {(fadeMode === 'linear' || fadeMode === 'bilateral') && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">
                          {fadeMode === 'linear' ? '单向渐隐朝向' : '两端渐隐轴向'}
                        </span>
                        <span className="font-mono text-zinc-300">{fadeAngle}°</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(fadeMode === 'linear'
                          ? [
                              { label: '↓ 向下', deg: 90 },
                              { label: '↑ 向上', deg: -90 },
                              { label: '→ 向右', deg: 0 },
                              { label: '← 向左', deg: 180 },
                              { label: '↘ 右下', deg: 45 },
                              { label: '↖ 左上', deg: -135 },
                            ]
                          : [
                              { label: '↔ 左右两端', deg: 0 },
                              { label: '↕ 上下两端', deg: 90 },
                              { label: '⤡ 斜向两端', deg: 45 },
                              { label: '⤢ 反斜两端', deg: -45 },
                            ]
                        ).map((dir) => (
                          <button
                            key={dir.label}
                            type="button"
                            onClick={() => onChangeParam('_fadeAngle', dir.deg)}
                            className={`px-2 py-0.5 rounded text-[11px] border transition-colors cursor-pointer ${
                              fadeAngle === dir.deg
                                ? 'bg-indigo-500/25 border-indigo-500 text-indigo-200'
                                : 'bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                            }`}
                          >
                            {dir.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="range"
                        min={-180}
                        max={180}
                        step={5}
                        value={fadeAngle}
                        onChange={(e) => onChangeParam('_fadeAngle', Number(e.target.value))}
                        className="w-full block"
                      />
                    </div>
                  )}

                  {/* Solid Core Start Ratio */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">
                        {fadeMode === 'radialHollow' ? '中心镂空半径' : '清晰保留区占比'}
                      </span>
                      <span className="font-mono text-zinc-300">{fadeStart}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={fadeStart}
                      onChange={(e) => onChangeParam('_fadeStart', Number(e.target.value))}
                      className="w-full block"
                    />
                  </div>

                  {/* Minimum Tail Opacity */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-zinc-400">消散末端保留透明度</span>
                      <span className="font-mono text-zinc-300">{fadeMin}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={50}
                      step={5}
                      value={fadeMin}
                      onChange={(e) => onChangeParam('_fadeMinOpacity', Number(e.target.value))}
                      className="w-full block"
                    />
                  </div>
                </div>
              )}
            </div>
          );
        })()}

        {/* Dynamic Parameter Controls · secondary tabs when a generator defines groups */}
        {hasParamGroups && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-medium text-zinc-400 tracking-wide">参数分类</div>
            <div
              className="grid gap-1 p-1 rounded-lg bg-zinc-950/90 border border-zinc-800/90"
              style={{
                gridTemplateColumns: `repeat(${Math.min(4, groupNames.length)}, minmax(0, 1fr))`,
              }}
            >
              {groupNames.map((groupName) => {
                const active = currentParamGroup === groupName;
                return (
                  <button
                    key={groupName}
                    type="button"
                    onClick={() => setActiveParamGroup(groupName)}
                    className={`px-2 py-1.5 rounded-md text-[11px] font-medium transition-all cursor-pointer truncate ${
                      active
                        ? 'bg-indigo-500 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800/60'
                    }`}
                  >
                    {groupName}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="space-y-4">{shownParams.map(renderControl)}</div>

        {/* Preview Background Switcher */}
        <div className="pt-3 border-t border-zinc-800/80 space-y-2">
          <div className="text-[11px] text-zinc-400 font-medium">预览底色（默认导出透明底）</div>
          <div className="grid grid-cols-4 gap-1.5">
            {(
              [
                { id: 'checker-dark', label: '深色透明' },
                { id: 'checker-light', label: '浅色透明' },
                { id: 'solid-dark', label: '纯黑底' },
                { id: 'solid-light', label: '纯白底' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeCanvasTheme(item.id)}
                className={`py-1 px-1.5 rounded text-[11px] border transition-colors cursor-pointer ${
                  canvasTheme === item.id
                    ? 'bg-zinc-800 border-indigo-500 text-white'
                    : 'bg-zinc-950/60 border-zinc-800 text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
