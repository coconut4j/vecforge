// Flood only the background reachable from the frame. Enclosed holes and
// printed details are therefore part of the silhouette.
export function traceOutline(image: ImageData, tolerance: number): string[] {
  const { width, height, data } = image;
  const stride = width + 2;
  const cells = new Uint8Array(stride * (height + 2));
  const corners = [0, width - 1, width * (height - 1), width * height - 1].map(i => i * 4);
  const distance = (a: number, b: number) => Math.max(
    Math.abs(data[a] - data[b]), Math.abs(data[a+1] - data[b+1]), Math.abs(data[a+2] - data[b+2])
  );
  // Use the corner with the strongest agreement among the four.
  const bg = corners.reduce((best, i) => {
    const score = (p: number) => corners.reduce((sum, q) => sum + distance(p, q), 0);
    return score(i) < score(best) ? i : best;
  });
  const alphaBackground = corners.some(i => data[i + 3] < 32);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const foreground = alphaBackground ? data[i+3] > tolerance :
        data[i+3] > 16 && distance(i, bg) > tolerance;
      if (foreground) cells[(y+1)*stride+x+1] = 1;
    }
  }
  const steps = [1, stride, -1, -stride];
  const queue = new Int32Array(cells.length);
  let end = 1;
  cells[0] = 2;
  for (let head = 0; head < end; head++) {
    for (const step of steps) {
      const n = queue[head] + step;
      if (cells[n] !== 0) continue;
      cells[n] = 2;
      queue[end++] = n;
    }
  }

  // Each bit is a clockwise edge leaving a grid vertex, with solid on its right.
  const edges = new Uint8Array(cells.length);
  for (let y = 1; y <= height; y++) {
    for (let x = 1; x <= width; x++) {
      const i = y * stride + x;
      if (cells[i] !== 1) continue;
      if (cells[i-stride] === 2) edges[i] |= 1;
      if (cells[i+1] === 2) edges[i+1] |= 2;
      if (cells[i+stride] === 2) edges[i+stride+1] |= 4;
      if (cells[i-1] === 2) edges[i+stride] |= 8;
    }
  }
  const paths: string[] = [];
  for (let start = 0; start < edges.length; start++) {
    while (edges[start]) {
      let at = start;
      let dir = Math.log2(edges[start] & -edges[start]);
      const points = [start];
      do {
        edges[at] &= ~(1 << dir);
        at += steps[dir];
        if (at === start) break;
        const next = [(dir+1)%4, dir, (dir+3)%4].find(d => edges[at] & (1 << d));
        if (next === undefined) throw new Error('轮廓未闭合');
        if (dir !== next) points.push(at);
        dir = next;
      } while (true);
      paths.push('M' + points.map(p => (p % stride - 1) + ' ' + (Math.floor(p / stride) - 1)).join('L') + 'Z');
    }
  }
  return paths;
}
