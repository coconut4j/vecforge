// Keep the gesture mounted until a real release, even when UXP drops capture.
import { createDragTracker } from './drag';

let drag;
let pointer;
export function cancelDrag() {
  pointer?.cancel();
  pointer = null;
  drag = null;
}
const el = (id) => document.getElementById(id);
const short = {
  length: '距离 %',
  count: '密度',
  contrast: '对比度 %',
  spread: '散开 %',
  angle: '方向 °',
  lead: '提前 %',
  curve: '收紧',
  drift: '弯曲 %',
  reachPx: '范围 px',
};
export function range([key, label, min, max], p, events, change) {
  const caption = key === 'spread' && p.type === 3 ? '收尖 %' : short[key] || label.split(' · ')[0];
  const percent = () => ((p[key] - min) * 100) / (max - min) + '%';
  const set = (n, moving = false) => {
    const value = Number.isFinite(n) ? Math.round(Math.max(min, Math.min(max, n))) : p[key];
    const changed = value !== p[key];
    p[key] = value;
    el('num' + key).value = String(value);
    if (changed) el('bar' + key).style.width = percent();
    if (changed || !moving) change(moving, key);
  };
  events.push(['num' + key, (e) => set(e.target.value.trim() ? Number(e.target.value) : NaN), 'change']);
  events.push([
    'track' + key,
    (e) => {
      const track = el('track' + key);
      const { left, width } = track.getBoundingClientRect();
      if (!width) return;
      cancelDrag();
      drag = (x, moving) => set(min + ((max - min) * (x - left)) / width, moving);
      pointer = createDragTracker({
        onMove: (event) => drag?.(event.clientX, true),
        onEnd: (event, cancelled) => {
          const update = drag;
          drag = null;
          pointer = null;
          if (!update) return;
          update(cancelled || !event ? undefined : event.clientX, false);
        },
      });
      pointer.start(e, { surface: track });
      drag(e.clientX, true);
    },
    'pointerdown',
  ]);
  const step = (d) => {
    const id = (d < 0 ? 'minus' : 'plus') + key;
    events.push([id, (e) => set(p[key] + d * (e?.shiftKey ? 10 : 1))]);
    return `<div class="step" id="${id}">${d < 0 ? '−' : '+'}</div>`;
  };
  return `<div class="parameter"><div class="caption" title="${label}">${caption}</div>
    ${step(-1)}<div class="track" id="track${key}"><div class="rail"><div class="fill" id="bar${key}" style="width:${percent()}"><div class="knob"></div></div></div></div>
    ${step(1)}<input type="text" class="number" aria-label="${caption}" id="num${key}" value="${p[key]}"/></div>`;
}
