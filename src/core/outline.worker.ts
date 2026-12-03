import { traceOutline } from './outline';

self.onmessage = ({ data }: MessageEvent<{ pixels: ImageData; tolerance: number }>) => {
  const paths = traceOutline(data.pixels, data.tolerance);
  self.postMessage({ path: paths.join(''), count: paths.length });
};
