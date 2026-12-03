/// <reference types="vite/client" />
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Upload, Download } from 'lucide-react';
import OutlineWorker from '../core/outline.worker?worker&inline';
import { buildArcLengthSampler, Pt } from '../core/curve';
import { downloadSvgFile } from '../core/exporter';

interface Source {
  name: string;
  image: HTMLImageElement;
  width: number;
  height: number;
}

export function OutlineView({ onBack, onDecorate }: {
  onBack: () => void;
  onDecorate: (points: Pt[], width: number, height: number) => void;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [tolerance, setTolerance] = useState(46);
  const [overlay, setOverlay] = useState(false);
  const [limit, setLimit] = useState(4096);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const version = useRef(0);
  useEffect(() => () => { version.current++; }, []);
  useEffect(() => () => { if (source) URL.revokeObjectURL(source.image.src); }, [source]);

  const sample = useMemo(() => {
    if (!source) return null;
    const scale = Math.min(1, limit / Math.max(source.width, source.height),
      Math.sqrt(16777216 / (source.width * source.height)));
    return { source, width: Math.max(1, Math.floor(source.width * scale)),
      height: Math.max(1, Math.floor(source.height * scale)) };
  }, [source, limit]);
  const [result, setResult] = useState<{
    sample: typeof sample; tolerance: number; path: string; count: number; failure?: string;
  } | null>(null);
  const current = result?.sample === sample && result?.tolerance === tolerance ? result : null;
  const path = current?.path ?? '';
  useEffect(() => {
    if (!sample) return;
    let worker: Worker | undefined;
    let active = true;
    const failed = () => {
      if (active) setResult({ sample, tolerance, path: '', count: 0, failure: '描边失败，请降低采样精度重试。' });
      worker?.terminate();
    };
    const timer = setTimeout(() => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = sample.width;
        canvas.height = sample.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error();
        ctx.drawImage(sample.source.image, 0, 0, sample.width, sample.height);
        const pixels = ctx.getImageData(0, 0, sample.width, sample.height);
        canvas.width = canvas.height = 1;
        worker = new OutlineWorker();
        worker.onmessage = ({ data }) => {
          if (active) setResult({ sample, tolerance, path: data.path, count: data.count });
          worker?.terminate();
        };
        worker.onerror = failed;
        worker.postMessage({ pixels, tolerance }, [pixels.data.buffer]);
      } catch { failed(); }
    }, 120);
    return () => { active = false; clearTimeout(timer); worker?.terminate(); };
  }, [sample, tolerance]);

  async function open(file?: File) {
    if (!file) return;
    const ticket = ++version.current;
    setError('');
    setLoading(true);
    const url = URL.createObjectURL(file);
    let retained = false;
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      if (ticket === version.current) {
        retained = true;
        setSource({ name: file.name, image: img, width: img.naturalWidth, height: img.naturalHeight });
      }
    } catch {
      if (ticket === version.current) setError('无法读取这张图片，请选择 PNG、JPEG 或 WebP 文件。');
    } finally {
      if (!retained) URL.revokeObjectURL(url);
      if (ticket === version.current) setLoading(false);
    }
  }
  const viewBox = sample ? `0 0 ${sample.width} ${sample.height}` : '';
  function save() {
    if (!source || !path) return;
    downloadSvgFile(`<svg xmlns="http://www.w3.org/2000/svg" width="${source.width}" height="${source.height}" viewBox="${viewBox}"><path d="${path}" fill="none" stroke="#18181b" stroke-linejoin="round"/></svg>`, source.name.replace(/\.[^.]+$/, '') + '-外轮廓.svg');
  }
  function decorate() {
    if (!sample || !path) return;
    let largest: Pt[] = [];
    let largestArea = 0;
    // traceOutline emits straight, closed M/L polygons in sampled pixel coordinates.
    for (const contour of path.matchAll(/M([^Z]+)Z/g)) {
      const points: Pt[] = contour[1].split('L').map(pair => {
        const [x,y] = pair.split(' ').map(Number);
        return [x,y];
      });
      const area = Math.abs(points.reduce((sum,[x,y],i) => {
        const next = points[(i+1)%points.length];
        return sum+x*next[1]-y*next[0];
      },0));
      if (area > largestArea) { largestArea = area; largest = points; }
    }
    if (!largest.length) return;
    const sampler = buildArcLengthSampler(largest,true);
    const points: Pt[] = Array.from({length:512},(_,i) => {
      const {x,y} = sampler.sampleAt(i*sampler.totalLength/512);
      return [x,y];
    });
    onDecorate(points,sample.width,sample.height);
  }
  return <main className="h-dvh overflow-auto bg-zinc-950 text-zinc-100 p-4 sm:p-8">
    <div className="max-w-6xl mx-auto">
      <button onClick={onBack} className="flex items-center gap-2 text-sm text-zinc-400 hover:text-white"><ArrowLeft size={16}/> 素材总览</button>
      <h1 className="text-2xl font-semibold my-6">图片外轮廓</h1>
      <div className="grid md:grid-cols-[260px_1fr] gap-4">
        <aside className="rounded-xl border border-zinc-800 p-5 space-y-5 bg-zinc-900">
          <label className="block text-sm">源图片
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void open(e.target.files?.[0]); e.target.value = ''; }} className="block w-full text-xs mt-2 file:mr-2 file:bg-zinc-700 file:text-white file:p-2 file:rounded"/>
          </label>
          {source && <p className="text-xs text-zinc-400 break-all">{source.name} · {source.width} × {source.height}</p>}
          <label className="block text-sm">描边采样精度
            <select value={limit} onChange={e => setLimit(Number(e.target.value))}
              className="mt-2 block w-full rounded bg-zinc-800 p-2">
              <option value={2048}>快速 · 最长边 2048 px</option>
              <option value={4096}>高清 · 最长边 4096 px</option>
              <option value={8192}>精细 · 最长边 8192 px</option>
            </select>
          </label>
          <p className="text-xs text-zinc-400">{sample && `实际采样 ${sample.width} × ${sample.height}。 `}保留原图比例，单次最多约 1678 万像素。</p>
          <label className="block text-sm">背景容差 <span className="float-right">{tolerance}</span>
            <input className="block w-full mt-3" type="range" min="0" max="254" value={tolerance} onChange={e => setTolerance(Number(e.target.value))}/>
          </label>
          <label className="flex gap-2 items-center text-sm"><input type="checkbox" checked={overlay} onChange={e => setOverlay(e.target.checked)}/> 叠加原图对照</label>
          <button disabled={!path || loading} onClick={save} className="flex justify-center items-center gap-2 w-full bg-indigo-500 rounded-lg p-2 text-sm disabled:opacity-40"><Download size={16}/> 下载 SVG</button>
          <button disabled={!path || loading} onClick={decorate} className="w-full rounded-lg bg-zinc-700 p-2 text-sm disabled:opacity-40">沿主轮廓添加装饰</button>
          <p role="status" className="text-xs leading-5 text-zinc-400">{error || (loading ? '正在读取图片…' : source ? !current ? '正在提取轮廓…' : current.failure ? current.failure : current.count ? `已提取 ${current.count} 条闭合外轮廓` : '未找到外轮廓，请调低容差或更换图片。' : '适合透明底或纯色底图片。纯色背景取自图片四角，建议主体周围留白。')}</p>
        </aside>
        <div className="min-h-72 md:min-h-[62vh] rounded-xl bg-zinc-100 flex items-center justify-center p-5">
          {source ? <svg aria-label="外轮廓预览" role="img" viewBox={viewBox} className="w-full h-[52vh]">
            {overlay && <image href={source.image.src} width={sample?.width} height={sample?.height} preserveAspectRatio="none" opacity=".48"/>}
            <path d={path} vectorEffect="non-scaling-stroke" fill="none" stroke={overlay ? '#4338ca' : '#18181b'} strokeLinejoin="round"/>
          </svg> : <div className="text-center text-zinc-500 text-sm"><Upload className="mx-auto mb-3"/>选择图片后，在这里查看外轮廓</div>}
        </div>
      </div>
    </div>
  </main>;
}
