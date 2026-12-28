// Resolve positions against the same clipped source rectangle as burst.apply.
export function pathImpact(doc, source, constants) {
  const path = Array.from(doc.pathItems || []).find((item) => item.kind === constants.PathKind?.WORKPATH);
  const sub = Array.from(path?.subPathItems || []).pop();
  const points = Array.from(sub?.pathPoints || []);
  if (!points.length) throw Error('用钢笔的路径模式在画布上点按或拖出手柄，再读取工作路径。');
  const b = doc.selection?.bounds || source.boundsNoEffects || source.bounds;
  const left = Math.max(0, Math.floor(b.left)),
    top = Math.max(0, Math.floor(b.top));
  const width = Math.min(doc.width, Math.ceil(b.right)) - left;
  const height = Math.min(doc.height, Math.ceil(b.bottom)) - top;
  const [x, y] = points[0].anchor;
  if (!(width > 0 && height > 0 && x >= left && x <= left + width && y >= top && y <= top + height))
    throw Error('请把第一个锚点放在素材或选区内。');
  const [u, v] = points[1]?.anchor || points[0].rightDirection || [x, y];
  return gesture((x - left) / width, (y - top) / height, u - x, v - y, Math.max(width, height));
}

export function gesture(x, y, dx, dy, span) {
  const clamp = (t) => Math.max(0, Math.min(1, t));
  const result = { impact: [clamp(x), clamp(y)] };
  const distance = Math.hypot(dx, dy);
  if (distance >= 1 && span > 0) {
    result.angle = Math.round((Math.atan2(dy, dx) * 180) / Math.PI);
    result.length = Math.max(1, Math.min(85, Math.round((100 * distance) / span)));
  }
  return result;
}

// A stable, unwarped source map avoids aiming at moving fragments.
import { createDragTracker } from './drag';

export function bindImpactMap(get, p, queue) {
  const map = get('map'),
    marker = get('marker');
  let start;
  function mark() {
    marker.style.display = p.impact ? 'flex' : 'none';
    if (p.impact) {
      marker.style.left = p.impact[0] * 100 + '%';
      marker.style.top = p.impact[1] * 100 + '%';
    }
  }
  function update(e, moving) {
    if (!start) return;
    const { x, y, rect } = start;
    const change = gesture(
      (x - rect.left) / rect.width,
      (y - rect.top) / rect.height,
      e.clientX - x,
      e.clientY - y,
      Math.max(rect.width, rect.height),
    );
    Object.assign(p, change);
    if (change.angle != null) {
      get('angle').value = p.angle;
      get('length').value = p.length;
    }
    mark();
    queue(moving);
  }
  const pointer = createDragTracker({
    onMove: (e) => update(e, true),
    onEnd: (e, cancelled) => {
      if (start && !cancelled && e) update(e, false);
      start = null;
    },
  });
  map.addEventListener('pointerdown', (e) => {
    const rect = map.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.cancel();
    start = { x: e.clientX, y: e.clientY, rect };
    pointer.start(e, { surface: map });
    update(e, true);
  });
  mark();
  return Object.assign(mark, { cancel: pointer.cancel });
}
