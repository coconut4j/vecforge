import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Zap, Upload, Shuffle } from 'lucide-react';
import { blob, compose, prepare, sample, type Art } from './svg';
import { preset, type Settings } from './geometry';
import { downloadBlobFile } from '../core/exporter';
import '../glass/glass.css';

export function BurstView({ source, onBack }: { source?: string; onBack: () => void }) {
  const [art, setArt] = useState<Art>(),
    [p, set] = useState(preset),
    [error, warn] = useState(''),
    [only, solo] = useState(false),
    [url, show] = useState(''),
    [bg, tone] = useState('#111323');
  const [zoom, scale] = useState(90);
  const [input, load] = useState<File | string>(source || sample);
  useEffect(() => {
    let active = true;
    warn('');
    setArt(undefined);
    prepare(input)
      .then((a) => {
        if (active) setArt(a);
      })
      .catch((e) => {
        if (active) warn(e.message);
      });
    return () => {
      active = false;
    };
  }, [input]);
  const output = useMemo(() => (art ? compose(art, p, only, zoom) : ''), [art, p, only, zoom]);
  useEffect(() => {
    if (!output) {
      show('');
      return;
    }
    const src = URL.createObjectURL(blob(output));
    show(src);
    return () => URL.revokeObjectURL(src);
  }, [output]);
  const patch = (values: Partial<Settings>) => set((old) => ({ ...old, ...values }));
  const slider = (key: keyof Settings, name: string, min: number, max: number, unit = '') => (
    <label className="range">
      {name}
      <input
        aria-label={name}
        type="range"
        min={min}
        max={max}
        value={Number(p[key])}
        onChange={(e) => patch({ [key]: Number(e.target.value) })}
      />
      <output>
        {p[key]}
        {unit}
      </output>
    </label>
  );
  async function png() {
    const exportUrl = URL.createObjectURL(blob(output));
    try {
      const img = new Image();
      img.src = exportUrl;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 2800;
      c.height = 1800;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => (b ? downloadBlobFile(b, 'vecforge-' + p.mode + '.png') : warn('导出失败')));
    } catch {
      warn('无法生成 PNG，请尝试简化原图。');
    } finally {
      URL.revokeObjectURL(exportUrl);
    }
  }
  return (
    <div className="glass-lab">
      <header>
        <button onClick={onBack}>
          <ArrowLeft size={14} />
          返回
        </button>
        <Zap size={18} color="#9bdcff" />
        <h1>轮廓与破碎工坊</h1>
        <button
          className="ml-auto"
          onClick={() => {
            set(preset);
            solo(false);
            scale(90);
          }}
        >
          重置
        </button>
      </header>
      <main>
        <section>
          <div className="tools">
            <label className="upload">
              <Upload size={15} />
              导入 SVG / PNG
              <input
                className="sr-only"
                type="file"
                accept=".svg,.png,.jpg,.jpeg,.webp"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) load(file);
                  e.target.value = '';
                }}
              />
            </label>
            <button onClick={() => load(sample)}>示例</button>
            {source && <button onClick={() => load(source)}>当前素材</button>}
            <input
              type="color"
              aria-label="预览背景"
              value={bg}
              onChange={(e) => tone(e.target.value)}
            />
          </div>
          <div className="stage">
            {url && art ? (
              <img
                src={url}
                alt="效果预览"
                style={{ width: 'min(100cqw,155.555cqh)', background: bg, borderRadius: 12 }}
              />
            ) : (
              <div role="alert">{error || '正在读取素材…'}</div>
            )}
          </div>
          <div className="tools">
            <button aria-pressed={!only} onClick={() => solo(false)}>
              完整效果
            </button>
            <button aria-pressed={only} onClick={() => solo(true)}>
              仅特效
            </button>
          </div>
          <p>
            {art?.isVector ? 'SVG 矢量源' : '位图源 · SVG 合成中保留位图'} · 背景仅供预览 · 画框外会裁切
          </p>
          {error && art && <p role="alert">{error}</p>}
        </section>
        <aside>
          <h2>效果</h2>
          <div className="tools">
            {Object.entries({ shards: '定向破碎', trail: '取色拖尾', pulse: '轮廓扩散' }).map(
              ([id, name]) => (
                <button
                  key={id}
                  aria-pressed={p.mode === id}
                  onClick={() => patch({ mode: id as Settings['mode'] })}
                >
                  {name}
                </button>
              ),
            )}
          </div>
          {p.mode === 'shards' && (
            <>
              <h2>切片形状</h2>
              <div className="tools">
                {Object.entries({ triangle: '三角碎片', block: '方块', strip: '横切片' }).map(
                  ([id, name]) => (
                    <button
                      key={id}
                      aria-pressed={p.kind === id}
                      onClick={() => patch({ kind: id as Settings['kind'] })}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
              <label className="flex gap-2 my-3">
                <input
                  type="checkbox"
                  checked={p.original}
                  onChange={(e) => patch({ original: e.target.checked })}
                />
                保留完整原图
              </label>
              {slider('start', '起碎点', 0, 90, '%')}
              {slider('turn', '旋转', 0, 180, '°')}
            </>
          )}
          {p.mode === 'pulse' ? (
            <>
              <h2>轮廓线型</h2>
              <div className="choices">
                {Object.entries({ solid: '实线', dash: '虚线', dot: '圆点', mix: '混合' }).map(
                  ([id, name]) => (
                    <button
                      key={id}
                      aria-pressed={p.lineStyle === id}
                      onClick={() => patch({ lineStyle: id as Settings['lineStyle'] })}
                    >
                      {name}
                    </button>
                  ),
                )}
              </div>
              {slider('offset', '逐层偏移', -35, 35, '%')}
              {slider('angle', '偏移方向', -180, 180, '°')}
              <h2>交替色</h2>
              <div className="tools">
                {(['color', 'accent'] as const).map((key) => (
                  <input
                    type="color"
                    key={key}
                    aria-label={key === 'color' ? '主色' : '副色'}
                    value={p[key]}
                    onChange={(e) => patch({ [key]: e.target.value })}
                  />
                ))}
              </div>
              {slider('bands', '层数', 1, 10)}
              {slider('gap', '间距', 1, 10, '%')}
              {slider('width', '线宽', 5, 100, '%')}
            </>
          ) : (
            <>
              <h2>运动</h2>
              {slider('angle', '方向', -180, 180, '°')}
              {slider('length', '距离', 1, 85, '%')}
              {slider('spread', p.mode === 'trail' ? '收尖' : '散开', 0, 100, '%')}
              {slider('count', '密度', 12, 480)}
              <button onClick={() => patch({ seed: Math.floor(Math.random() * 99999) })}>
                <Shuffle size={14} />
                换一组 · {p.seed}
              </button>
            </>
          )}
          {slider('fade', '渐隐', 0, 100, '%')}
          <label className="range">
            整体大小
            <input
              type="range"
              aria-label="整体大小"
              min="30"
              max="155"
              value={zoom}
              onChange={(e) => scale(Number(e.target.value))}
            />
            <output>{zoom}%</output>
          </label>
          <footer>
            <p>{only ? '导出独立特效层' : '导出完整效果'} · 透明背景</p>
            <button
              disabled={!art}
              className="save"
              onClick={() => downloadBlobFile(blob(output), 'vecforge-' + p.mode + '.svg')}
            >
              导出 SVG
            </button>
            <button className="w-full mt-2" disabled={!art} onClick={png}>
              导出 PNG · 2800 × 1800
            </button>
          </footer>
        </aside>
      </main>
    </div>
  );
}
