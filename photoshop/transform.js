import { lensBox, position, pointInView } from './lens';

const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const directions = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
export const maxRadius = (p) => Math.floor(Math.min(p.pxWidth, p.pxHeight) / 2);
export const radius = (p) =>
  Math.min(maxRadius(p), p.cornerPx ?? Math.round((maxRadius(p) * p.roundness) / 100));

export function resize(p, start, doc, dir, dx, dy, shift) {
  const b = lensBox(start);
  const i = dir.includes('w') ? -1 : dir.includes('e') ? 1 : 0;
  const j = dir.includes('n') ? -1 : dir.includes('s') ? 1 : 0;
  const maxW = i < 0 ? b.right : doc.width - b.left;
  const maxH = j < 0 ? b.bottom : doc.height - b.top;
  let w = start.pxWidth + i * dx,
    h = start.pxHeight + j * dy;
  if (shift && i && j) {
    const W = start.pxWidth,
      H = start.pxHeight;
    const k = clamp((w * W + h * H) / (W * W + H * H), Math.max(1 / W, 1 / H), Math.min(maxW / W, maxH / H));
    w = W * k;
    h = H * k;
  }
  p.pxWidth = clamp(Math.round(w), 1, maxW);
  p.pxHeight = clamp(Math.round(h), 1, maxH);
  p.cx = i < 0 ? b.right - p.pxWidth / 2 : b.left + p.pxWidth / 2;
  p.cy = j < 0 ? b.bottom - p.pxHeight / 2 : b.top + p.pxHeight / 2;
  if (p.shape === 6) p.cornerPx = Math.min(radius(start), maxRadius(p));
}

export function zoomView(doc, view, rect, x, y, factor) {
  const [u, v] = pointInView(rect, view, x, y);
  const axis = (size, lo, hi, anchor, pixels) => {
    // Zoom out to a quarter of the fitted view, zoom in to 800% actual pixels.
    const min = Math.max(1, Math.round(pixels / 8));
    const span = clamp(Math.round((hi - lo) * factor), min, Math.max(min, Math.round(size / 0.25)));
    if (span >= size) {
      const left = Math.round((size - span) / 2);
      return [left, left + span];
    }
    const left = clamp(Math.round(anchor - ((anchor - lo) * span) / (hi - lo)), 0, size - span);
    return [left, left + span];
  };
  const [left, right] = axis(doc.width, view.left, view.right, u, rect.width);
  const [top, bottom] = axis(doc.height, view.top, view.bottom, v, rect.height);
  return { left, top, right, bottom };
}

// Drag the image under a fixed pointer (Space + drag / middle mouse), like the
// hand tool in Photoshop. Views larger than the canvas stay centred.
export function panView(doc, view, rect, dx, dy) {
  const spanX = view.right - view.left,
    spanY = view.bottom - view.top;
  const place = (size, lo, span, shift, pixels) =>
    span >= size
      ? Math.round((size - span) / 2)
      : clamp(Math.round(lo - (shift * span) / pixels), 0, size - span);
  const left = place(doc.width, view.left, spanX, dx, rect.width);
  const top = place(doc.height, view.top, spanY, dy, rect.height);
  return { left, top, right: left + spanX, bottom: top + spanY };
}

const edgeStyle =
  'position:absolute;display:none;align-items:center;justify-content:center;background-color:rgba(0,0,0,0.001);';
export function handles(p) {
  const edge = ['n', 's', 'e', 'w']
    .map(
      (d) =>
        `<div id="edge${d}" style="${edgeStyle}cursor:${d}-resize;"><div style="background-color:#a998ff;${d === 'n' || d === 's' ? 'width:100%;height:1px;' : 'height:100%;width:1px;'}"></div></div>`,
    )
    .join('');
  return (
    edge +
    [...directions, ...(p.shape === 6 ? ['radius'] : [])]
      .map(
        (d) =>
          `<div id="grip${d}" style="position:absolute;display:none;width:14px;height:14px;border:2px solid #463487;background-color:${d === 'radius' ? '#65f7da' : '#ffffff'};border-radius:${d === 'radius' ? 7 : 3}px;cursor:${d === 'radius' ? 'ew' : d}-resize;"></div>`,
      )
      .join('')
  );
}
function boxOnScreen(p, w, h) {
  const b = lensBox(p),
    v = p.view;
  const sx = w / (v.right - v.left),
    sy = h / (v.bottom - v.top);
  return {
    left: (b.left - v.left) * sx,
    top: (b.top - v.top) * sy,
    width: p.pxWidth * sx,
    height: p.pxHeight * sy,
  };
}
export function paintHandles(el, p) {
  const img = el('previewImage');
  const w = parseFloat(img.style.width),
    h = parseFloat(img.style.height);
  if (!w || !h || !el('gripnw')) return;
  const { left, top, width, height } = boxOnScreen(p, w, h);
  function place(id, x, y, dx, dy, show = true) {
    const s = el(id).style;
    s.left = Math.round(x) + 'px';
    s.top = Math.round(y) + 'px';
    s.width = dx + 'px';
    s.height = dy + 'px';
    s.display = show ? 'flex' : 'none';
  }
  for (const d of ['n', 's', 'e', 'w']) {
    const horizontal = d === 'n' || d === 's';
    place(
      'edge' + d,
      left + (d === 'e' ? width : 0) - (horizontal ? 0 : 5),
      top + (d === 's' ? height : 0) - (horizontal ? 5 : 0),
      horizontal ? width : 11,
      horizontal ? 11 : height,
      Math.min(width, height) > 18,
    );
  }
  for (const d of directions) {
    const x = left + (d.includes('w') ? 0 : d.includes('e') ? width : width / 2);
    const y = top + (d.includes('n') ? 0 : d.includes('s') ? height : height / 2);
    place(
      'grip' + d,
      x - 7,
      y - 7,
      14,
      14,
      Math.min(width, height) > 18 && (d.length === 2 || (d === 'n' || d === 's' ? width : height) > 42),
    );
  }
  if (p.shape === 6) {
    const travel = Math.max(1, width / 2 - 18);
    place(
      'gripradius',
      left + 11 + (travel * radius(p)) / Math.max(1, maxRadius(p)),
      top + 12,
      14,
      14,
      width > 65 && height > 42,
    );
  }
}

export function dragTransform(p, doc, rect, dir, event) {
  const start = { ...p };
  const [x0, y0] = pointInView(rect, start.view, event.clientX, event.clientY);
  const inside = Math.abs(x0 - p.cx) <= p.pxWidth / 2 && Math.abs(y0 - p.cy) <= p.pxHeight / 2;
  const travel = Math.max(1, boxOnScreen(p, rect.width, rect.height).width / 2 - 18);
  return (a, b, shift) => {
    const [x, y] = pointInView(rect, start.view, a, b);
    if (dir === 'radius') {
      p.cornerPx = clamp(
        Math.round(radius(start) + ((a - event.clientX) * maxRadius(start)) / travel),
        0,
        maxRadius(start),
      );
    } else if (dir) resize(p, start, doc, dir, x - x0, y - y0, shift);
    else position(p, doc, x + (inside ? start.cx - x0 : 0), y + (inside ? start.cy - y0 : 0));
  };
}
