import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Copy,
  Download,
  Image as ImageIcon,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Shuffle,
  Code2,
  Check,
  Undo2,
  Redo2,
  Palette,
  Shapes,
  Layers,
} from 'lucide-react';
import {
  copyScenePngToClipboard,
  copyTextToClipboard,
  downloadSceneAsPng,
  downloadSvgFile,
} from '../core/exporter';
import { SceneBuilder } from '../core/scene';

interface ExportToolbarProps {
  generatorId: string;
  scene: SceneBuilder;
  zoom: number;
  sidebarCollapsed: boolean;
  exportSolidBg?: string;
  lockColors: boolean;
  lockStructure: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleLockColors: () => void;
  onToggleLockStructure: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleSidebar: () => void;
  onRandomize: () => void;
  onReset: () => void;
  onResetZoom: () => void;
  composerCount: number;
  isEditingComposerLayer: boolean;
  onSendToComposer: () => void;
  onToast: (msg: string) => void;
}

export const ExportToolbar: React.FC<ExportToolbarProps> = ({
  generatorId,
  scene,
  zoom,
  sidebarCollapsed,
  exportSolidBg,
  lockColors,
  lockStructure,
  canUndo,
  canRedo,
  onToggleLockColors,
  onToggleLockStructure,
  onUndo,
  onRedo,
  onToggleSidebar,
  onRandomize,
  onReset,
  onResetZoom,
  composerCount,
  isEditingComposerLayer,
  onSendToComposer,
  onToast,
}) => {
  const [svgOpen, setSvgOpen] = useState(false);
  const [pngMenuOpen, setPngMenuOpen] = useState(false);
  const [svgCode, setSvgCode] = useState('');
  const [copiedSvg, setCopiedSvg] = useState(false);
  const [includeBgInExport, setIncludeBgInExport] = useState(false);

  const svgPopRef = useRef<HTMLDivElement | null>(null);
  const pngPopRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (svgOpen) {
      setSvgCode(scene.toSvgString(includeBgInExport ? exportSolidBg : undefined));
    }
  }, [svgOpen, scene, includeBgInExport, exportSolidBg]);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (svgPopRef.current && !svgPopRef.current.contains(e.target as Node)) {
        setSvgOpen(false);
      }
      if (pngPopRef.current && !pngPopRef.current.contains(e.target as Node)) {
        setPngMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const filenameBase = `vector-${generatorId}-${Date.now().toString().slice(-5)}`;

  const handleCopySvg = async () => {
    const code = svgCode || scene.toSvgString(includeBgInExport ? exportSolidBg : undefined);
    const ok = await copyTextToClipboard(code);
    if (ok) {
      setCopiedSvg(true);
      setTimeout(() => setCopiedSvg(false), 1800);
      onToast('已复制 SVG 到剪贴板（可直接 Ctrl/Cmd+V 粘贴至 Figma）');
    } else {
      onToast('复制失败，请手动全选代码复制');
    }
  };

  const handleSaveSvg = () => {
    const code = svgCode || scene.toSvgString(includeBgInExport ? exportSolidBg : undefined);
    downloadSvgFile(code, `${filenameBase}.svg`);
    onToast('已导出 SVG 矢量文件');
    setSvgOpen(false);
  };

  const handleExportPng = async (scale: number) => {
    const bg = includeBgInExport ? exportSolidBg : undefined;
    const ok = await downloadSceneAsPng(scene, `${filenameBase}@${scale}x.png`, scale, bg);
    if (ok) {
      onToast(
        `已保存 ${scale}x 高清 PNG (${scene.width * scale}×${scene.height * scale})`
      );
    } else {
      onToast('图片导出失败');
    }
    setPngMenuOpen(false);
  };

  const handleCopyPng = async () => {
    const bg = includeBgInExport ? exportSolidBg : undefined;
    const ok = await copyScenePngToClipboard(scene, 2, bg);
    if (ok) {
      onToast('已复制 2x 透明 PNG 到剪贴板');
    } else {
      onToast('当前环境不支持直接写入图片剪贴板，请使用保存图片');
    }
    setPngMenuOpen(false);
  };

  const svgSizeKb = svgCode ? (new Blob([svgCode]).size / 1024).toFixed(1) : '0.0';

  return (
    <div className="absolute top-3.5 right-4 z-20 flex items-center gap-1.5 flex-wrap justify-end">
      {/* Collapse / Expand Sidebar */}
      <button
        type="button"
        onClick={onToggleSidebar}
        className="h-8 px-2.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs text-zinc-200 flex items-center gap-1.5 backdrop-blur-md shadow-md transition-colors cursor-pointer"
      >
        {sidebarCollapsed ? (
          <>
            <PanelLeftOpen className="w-3.5 h-3.5 text-indigo-400" />
            <span>展开面板</span>
          </>
        ) : (
          <>
            <PanelLeftClose className="w-3.5 h-3.5 text-zinc-400" />
            <span>收起面板</span>
          </>
        )}
      </button>

      {/* Undo / Redo History Group */}
      <div className="flex items-center rounded-lg bg-zinc-900/90 border border-zinc-700/80 backdrop-blur-md shadow-md overflow-hidden">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="撤回上一步灵感/参数 (Ctrl/Cmd + Z)"
          className={`h-8 px-2 flex items-center justify-center transition-colors ${
            canUndo
              ? 'text-zinc-200 hover:bg-zinc-800 cursor-pointer'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <div className="w-px h-4 bg-zinc-800" />
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          title="重做下一步 (Ctrl/Cmd + Shift + Z)"
          className={`h-8 px-2 flex items-center justify-center transition-colors ${
            canRedo
              ? 'text-zinc-200 hover:bg-zinc-800 cursor-pointer'
              : 'text-zinc-600 cursor-not-allowed'
          }`}
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Aesthetic Randomize Group: [Randomize] + [Lock Color] + [Lock Structure] */}
      <div className="flex items-center rounded-lg bg-zinc-900/95 border border-zinc-700/85 backdrop-blur-md shadow-md overflow-hidden">
        <button
          type="button"
          onClick={onRandomize}
          title="策展式美学随机 (快捷键 R)"
          className="h-8 px-2.5 hover:bg-indigo-500/20 text-xs font-medium text-zinc-100 flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Shuffle className="w-3.5 h-3.5 text-indigo-400" />
          <span>随机灵感</span>
        </button>
        <div className="w-px h-4 bg-zinc-800" />
        <button
          type="button"
          onClick={onToggleLockColors}
          title={lockColors ? '已锁定配色：随机时仅变换造型与构图' : '点击锁定当前配色，随机时只换造型'}
          className={`h-8 px-2 text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
            lockColors
              ? 'bg-amber-500/20 text-amber-300 font-medium'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <Palette className="w-3 h-3" />
          <span>{lockColors ? '锁色中' : '锁色'}</span>
        </button>
        <div className="w-px h-4 bg-zinc-800" />
        <button
          type="button"
          onClick={onToggleLockStructure}
          title={lockStructure ? '已锁定构图：随机时仅切换美学配色' : '点击锁定当前图形结构，随机时只换配色'}
          className={`h-8 px-2 text-[11px] flex items-center gap-1 transition-colors cursor-pointer ${
            lockStructure
              ? 'bg-emerald-500/20 text-emerald-300 font-medium'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-800'
          }`}
        >
          <Shapes className="w-3 h-3" />
          <span>{lockStructure ? '锁形中' : '锁形'}</span>
        </button>
      </div>

      {/* Reset */}
      <button
        type="button"
        onClick={onReset}
        className="h-8 px-2.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs text-zinc-200 flex items-center gap-1.5 backdrop-blur-md shadow-md transition-colors cursor-pointer"
      >
        <RotateCcw className="w-3.5 h-3.5 text-zinc-400" />
        <span>重置</span>
      </button>

      {/* Zoom Badge (click to reset 1x) */}
      <button
        type="button"
        onClick={onResetZoom}
        title="点击重置视图缩放 (Ctrl/Cmd + 1)"
        className="h-8 px-2.5 rounded-lg bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-700/80 text-xs font-mono text-zinc-300 backdrop-blur-md shadow-md transition-colors cursor-pointer"
      >
        {zoom.toFixed(1)}×
      </button>

      {/* Send to Multi-Layer Composer! */}
      <button
        type="button"
        onClick={onSendToComposer}
        title="将当前调好的矢量素材作为一个独立图层送入多层拼装叠放台"
        className="h-8 px-3 rounded-lg bg-emerald-600/90 hover:bg-emerald-500 border border-emerald-400/30 text-xs font-medium text-white flex items-center gap-1.5 backdrop-blur-md shadow-md transition-colors cursor-pointer"
      >
        <Layers className="w-3.5 h-3.5" />
        <span>
          {isEditingComposerLayer
            ? '✓ 同步回拼装台'
            : `+ 送入拼装台 (${composerCount})`}
        </span>
      </button>

      {/* Export SVG Dropdown */}
      <div ref={svgPopRef} className="relative">
        <button
          type="button"
          onClick={() => {
            setSvgOpen((v) => !v);
            setPngMenuOpen(false);
          }}
          className="h-8 px-3 rounded-lg bg-zinc-900/95 hover:bg-zinc-800 border border-zinc-700 text-xs font-medium text-white flex items-center gap-1.5 backdrop-blur-md shadow-md transition-colors cursor-pointer"
        >
          <Code2 className="w-3.5 h-3.5 text-sky-400" />
          <span>导出 SVG</span>
          <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform ${svgOpen ? 'rotate-180' : ''}`} />
        </button>

        {svgOpen && (
          <div className="absolute right-0 mt-2 w-[380px] rounded-2xl bg-zinc-900/98 border border-zinc-700/90 shadow-2xl backdrop-blur-xl p-3.5 space-y-3 z-30">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-zinc-200">SVG 矢量源码预览</span>
              <span className="text-[11px] font-mono text-zinc-400">{svgSizeKb} KB</span>
            </div>

            <div className="max-h-48 overflow-auto rounded-xl bg-zinc-950 border border-zinc-800 p-2.5">
              <pre className="text-[11px] leading-relaxed font-mono text-zinc-300 whitespace-pre-wrap break-all select-all">
                {svgCode}
              </pre>
            </div>

            {exportSolidBg && (
              <label className="flex items-center gap-2 text-xs text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeBgInExport}
                  onChange={(e) => setIncludeBgInExport(e.target.checked)}
                  className="rounded border-zinc-700"
                />
                <span>导出时包含当前纯色背景 ({exportSolidBg})</span>
              </label>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopySvg}
                className="flex-1 h-8 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-xs font-medium text-zinc-100 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {copiedSvg ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSvg ? '已复制' : '复制代码 (粘贴 Figma)'}</span>
              </button>
              <button
                type="button"
                onClick={handleSaveSvg}
                className="flex-1 h-8 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-xs font-medium text-white flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>保存 .svg</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Save PNG Split Button */}
      <div ref={pngPopRef} className="relative flex items-center">
        <button
          type="button"
          onClick={() => handleExportPng(2)}
          className="h-8 pl-3 pr-2.5 rounded-l-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center gap-1.5 shadow-md transition-colors cursor-pointer"
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>保存图片</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setPngMenuOpen((v) => !v);
            setSvgOpen(false);
          }}
          aria-label="选择图片导出分辨率"
          className="h-8 px-1.5 rounded-r-lg bg-indigo-600 hover:bg-indigo-500 border-l border-indigo-400/30 text-white flex items-center shadow-md transition-colors cursor-pointer"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>

        {pngMenuOpen && (
          <div className="absolute right-0 top-full mt-2 w-56 rounded-xl bg-zinc-900 border border-zinc-700/90 shadow-2xl p-1.5 z-30 space-y-0.5">
            {[
              { scale: 1, label: '导出 1x 标准透明 PNG', sub: `${scene.width}×${scene.height}` },
              { scale: 2, label: '导出 2x 高清透明 PNG', sub: `${scene.width * 2}×${scene.height * 2}` },
              { scale: 4, label: '导出 4x 超清印刷 PNG', sub: `${scene.width * 4}×${scene.height * 4}` },
            ].map((opt) => (
              <button
                key={opt.scale}
                type="button"
                onClick={() => handleExportPng(opt.scale)}
                className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-800 text-left flex items-center justify-between text-xs text-zinc-200 transition-colors cursor-pointer"
              >
                <span>{opt.label}</span>
                <span className="text-[10px] font-mono text-zinc-500">{opt.sub}</span>
              </button>
            ))}
            <div className="border-t border-zinc-800 my-1" />
            <button
              type="button"
              onClick={handleCopyPng}
              className="w-full px-2.5 py-2 rounded-lg hover:bg-zinc-800 text-left flex items-center gap-2 text-xs text-sky-300 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>复制 2x PNG 到剪贴板</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
