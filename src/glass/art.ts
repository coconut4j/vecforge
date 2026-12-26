import { field, type Optics, type Shape } from './optics';

export type Art = {
  background: 'aurora' | 'sunset' | 'grid' | 'photo';
  photo?: HTMLImageElement;
  custom?: HTMLImageElement;
  text: string;
  lettering: boolean;
  shape: Shape;
};

export function prepare(edge: number, art: Art, p: Optics) {
  const photo = art.background === 'photo' ? art.photo : null;
  const ratio = photo ? photo.naturalWidth / photo.naturalHeight : 1.6;
  const canvas = document.createElement('canvas');
  const w = (canvas.width = Math.max(1, Math.round(edge * Math.min(1, ratio))));
  const h = (canvas.height = Math.max(1, Math.round(edge / Math.max(1, ratio))));
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  c.fillStyle = '#fff';
  c.fillRect(0, 0, w, h);
  if (photo) c.drawImage(photo, 0, 0, w, h);
  else {
    c.save();
    c.scale(w / 1600, h / 1000);
    const g = c.createLinearGradient(300, 0, 1100, 1000);
    const colors =
      art.background === 'sunset'
        ? ['#330b49', '#b52d57', '#ff704a', '#ffb355', '#fff7ae']
        : art.background === 'grid'
          ? ['#10101b', '#252339', '#10101b']
          : ['#160f47', '#3431bd', '#277bfe', '#bc7cff', '#ff8c92'];
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    c.fillStyle = g;
    c.fillRect(0, 0, 1600, 1000);
    c.translate(800, 500);
    if (art.background === 'grid') {
      c.fillStyle = '#a6cbff70';
      for (let i = -12; i <= 12; i++) {
        c.fillRect(i * 75, -500, 2, 1000);
        c.fillRect(-800, i * 75, 1600, 2);
      }
    } else {
      c.save();
      c.rotate(-0.55);
      for (let i = -15; i <= 15; i++) {
        const grad = c.createLinearGradient(-980, 0, 980, 0);
        grad.addColorStop(0, '#ffffff00');
        grad.addColorStop(0.47, i % 4 === 0 ? '#fff4b9' : '#ffffffa0');
        grad.addColorStop(1, '#ffffff00');
        c.fillStyle = grad;
        c.fillRect(-1000, i * 73, 2000, i % 4 === 0 ? 16 : 3);
      }
      c.restore();
    }
    if (art.lettering && art.shape !== 'text') {
      c.font = 'bold 305px Arial';
      c.textAlign = 'center';
      c.fillStyle = '#fff';
      c.fillText('Liquid', -40, 97);
    }
    c.restore();
  }
  const src = c.getImageData(0, 0, w, h).data;
  let mask: Uint8Array | undefined;
  if (['custom', 'text', 'star'].includes(art.shape)) {
    c.clearRect(0, 0, w, h);
    c.save();
    c.translate(p.x * w, p.y * h);
    const s = Math.min(w, h) * p.size;
    if (art.shape === 'custom' && art.custom) {
      const img = art.custom,
        factor = (0.78 * s) / Math.max(img.naturalWidth, img.naturalHeight);
      const a = img.naturalWidth * factor,
        b = img.naturalHeight * factor;
      c.drawImage(img, -a / 2, -b / 2, a, b);
    } else if (art.shape === 'text') {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 ${s * 0.46}px Arial, sans-serif`;
      c.fillText(art.text.trim() || 'GLASS', 0, 0, w * 0.9 * p.size);
    } else {
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = (i * Math.PI) / 5 - Math.PI / 2,
          r = s * (i % 2 ? 0.2 : 0.4);
        c.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      c.fill();
    }
    c.restore();
    const rgba = c.getImageData(0, 0, w, h).data;
    mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = rgba[4 * i + 3];
  }
  return { w, h, src, f: field(w, h, p, art.shape, mask) };
}
