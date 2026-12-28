import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const load = (name) => readFile('photoshop/dist/' + name, 'utf8');
const html = await load(JSON.parse(await load('manifest.json')).main);
const controls = {};
function mount(html) {
  for (const [, tag, id] of html.matchAll(/<([^>]*?id="([^"]+)"[^>]*)>/g)) {
    controls[id] = {
      style: {},
      set innerHTML(markup) {
        mount(markup);
      },
      value: tag.match(/value="([^"]+)"/)?.[1],
      addEventListener(type, fn) {
        this[type] = fn;
      },
    };
  }
}
mount(html);
const w = 180,
  h = 100;
let shape = 'pill',
  pixels,
  failed = false,
  commits = [],
  released = 0;
function image(width, height, components, bytes, left = 0, top = 0) {
  return {
    sourceBounds: { left, top },
    imageData: {
      width,
      height,
      components,
      getData: () => bytes,
      dispose() {
        released++;
      },
    },
  };
}
const src = Uint8Array.from({ length: w * h * 3 }, (_, i) => i % 255);
const ps = {
  app: {
    documents: [{}],
    activeDocument: {
      width: w,
      height: h,
      mode: 'RGB',
      bitsPerChannel: 8,
      id: 1,
      createLayer: () => ({ id: 42 }),
    },
  },
  constants: { DocumentMode: { RGB: 'RGB' }, BitsPerChannelType: { EIGHT: 8 } },
  core: {
    executeAsModal: (fn) =>
      fn({
        hostControl: { suspendHistory: () => 7, resumeHistory: (id, success) => commits.push(success) },
      }),
  },
  imaging: {
    getPixels: () => image(w, h, 3, src),
    getSelection: () => image(30, 40, 1, new Uint8Array(1200).fill(255), 12, 15),
    createImageDataFromBuffer: (buf, o) => image(o.width, o.height, o.components, buf).imageData,
    putPixels: ({ layerID, imageData }) => {
      assert.equal(layerID, 42);
      if (failed) throw Error('test rollback');
      pixels = imageData.getData();
    },
  },
};
let tick;
const panelDoc = ps.app.activeDocument;
const bg = { id: 2, name: '底图', visible: true };
panelDoc.layers = [bg];
panelDoc.activeLayers = [bg];
panelDoc.createLayer = () => ({ id: 42, move: () => {} });
ps.constants.LayerKind = { GROUP: 'group' };
ps.constants.ElementPlacement = { PLACEBEFORE: 'before', PLACEAFTER: 'after' };
vm.runInNewContext(await load('main.js'), {
  setTimeout, clearTimeout,
  setInterval(fn) {
    tick = fn;
  },
  require: (id) => {
    assert.equal(id, 'photoshop');
    return ps;
  },
  document: {
    getElementById: (id) => controls[id],
    querySelectorAll: () => [{ checked: true, getAttribute: () => shape }],
  },
});
assert.equal(controls.apply.disabled, true);
controls.tabmore.click();
controls.tab7.click();
controls.shape2.click();
controls.bindsource.click();
await controls.apply.click();
assert.equal(pixels.length, w * h * 4);
assert.equal(pixels[3], 0);
assert.equal(pixels[(50 * w + 90) * 4 + 3], 255);
assert.notEqual(pixels[(29 * w + 90) * 4], src[(29 * w + 90) * 3]);
shape = 'selection';
panelDoc.selection = { bounds: { left: 12, top: 15, right: 42, bottom: 55 } };
controls.shape1.click();
controls.rim1.click();
await controls.apply.click();
assert.equal(pixels[(50 * w + 90) * 4 + 3], 0);
assert.ok(pixels[(32 * w + 25) * 4 + 3] > 0);
failed = true;
controls.rim0.click();
await controls.apply.click();
assert.match(controls.status.textContent, /test rollback/);
assert.deepEqual(commits, [true, true, false]);
assert.equal(released, 7);
console.log('UXP mock passed: pixel layer, offset selection, rollback and disposal');

// Execute the portable bundle with the same Photoshop mock, without manifest or panel.

mount(await readFile('photoshop/offline-controls.html', 'utf8'));
mount('<button id="layer"></button><button id="rim"></button>');
const portable = await load('VecForge-Glass.psjs');
const alerts = [];
ps.app.showAlert = (message) => alerts.push(message);
const dialog = {
  close() {},
  showModal() {
    controls[this.action].click();
  },
};
const body = {
  appendChild(d) {
    d.parentNode = body;
  },
  removeChild(d) {
    d.parentNode = null;
  },
};
controls.cancel = {
  addEventListener(type, fn) {
    this[type] = fn;
  },
};
async function launch(action) {
  dialog.action = action;
  await vm.runInNewContext('(async()=>{\n' + portable + '\n})()', {
    require(id) {
      assert.equal(id, 'photoshop');
      return ps;
    },
    document: {
      body,
      createElement: () => dialog,
      getElementById: (id) => controls[id],
      querySelectorAll: () => [{ checked: true, getAttribute: () => shape }],
    },
  });
  assert.ok(!dialog.parentNode);
}
failed = false;
await launch('cancel');
assert.equal(commits.length, 3);
await launch('layer');
assert.equal(commits.length, 4);
assert.equal(commits[3], true);
assert.match(dialog.innerHTML, /id="bend"/);
assert.equal(alerts.length, 0);
ps.app.documents = [];
await launch('layer');
assert.match(alerts[0], /RGB/);
const lite = (await load('VecForge-Glass-Lite.jsx')).replace(/^\uFEFF#target photoshop\s*/, '');
const notices = [];
vm.runInNewContext(lite, { app: { documents: [] }, alert: (msg) => notices.push(msg) });
assert.equal(notices.length, 1);
console.log('Offline scripts passed: dialog, cancel, selection render, no-document handling');

// Large documents must read only the padded region and preserve the document origin.
ps.app.documents = [{}];
const doc = ps.app.activeDocument;
Object.assign(doc, {
  width: 47244,
  height: 18898,
  selection: { bounds: { left: 40100, top: 12000, right: 40200, bottom: 12100 } },
});
const reads = [];
ps.imaging.getSelection = ({ sourceBounds }) => {
  reads.push(sourceBounds);
  return image(100, 100, 1, new Uint8Array(10000).fill(255), 40100, 12000);
};
ps.imaging.getPixels = ({ sourceBounds: b }) => {
  reads.push(b);
  const width = b.right - b.left,
    height = b.bottom - b.top;
  if (width * height > 50000) throw Error('unexpected full read');
  return image(width, height, 3, new Uint8Array(width * height * 3), b.left, b.top);
};
let written;
ps.imaging.putPixels = ({ targetBounds, imageData }) => {
  written = { ...targetBounds, width: imageData.width, bytes: imageData.getData() };
};
await launch('layer');
assert.equal(reads.length, 2);
assert.deepEqual({ ...reads[0] }, { left: 40073, top: 11973, right: 40227, bottom: 12127 });
assert.deepEqual({ ...reads[1] }, { ...reads[0] });
assert.equal(written.left, 40073);
assert.equal(written.top, 11973);
assert.equal(written.bytes[(77 * written.width + 77) * 4 + 3], 255);
doc.selection.bounds = { left: 0, top: 0, right: 5000, bottom: 5000 };
await launch('layer');
assert.match(alerts.at(-1), /2400 万/);
assert.equal(reads.length, 2);
shape = 'pill';
doc.width = 6000;
doc.height = 4000;
ps.imaging.getPixels = () => {
  throw Error('boundary accepted');
};
await launch('layer');
assert.match(alerts.at(-1), /boundary accepted/);
doc.height++;
await launch('layer');
assert.match(alerts.at(-1), /2400 万/);
console.log('24 MP boundary and cropped 47244 px document passed');

// The separate burst script uses the same document adapter, but no glass runtime files.
const burst = await load('VecForge-Burst.psjs');
const params = {};
let mode;
const modes = ['triangle', 'block', 'strip', 'trail', 'pulse'];
Object.assign(doc, {
  width: 47244,
  height: 18898,
  selection: { bounds: { left: 40100, top: 12000, right: 40200, bottom: 12100 } },
});
ps.imaging.getPixels = ({ sourceBounds: b }) => {
  const w = b.right - b.left,
    h = b.bottom - b.top;
  assert.ok(w * h < 100000);
  return image(w, h, 3, new Uint8Array(w * h * 3).fill(160), b.left, b.top);
};
for (const id of ['full', 'only', 'cancel'])
  params[id] = {
    addEventListener(type, fn) {
      this[type] = fn;
    },
  };
dialog.querySelectorAll = () => [{ checked: true, getAttribute: () => mode }];
async function launchBurst(action) {
  written = undefined;
  dialog.action = action;
  dialog.showModal = () => params[action].click();
  const before = alerts.length;
  await vm.runInNewContext('(async()=>{\n' + burst + '\n})()', {
    require: () => ps,
    document: {
      body,
      createElement: () => dialog,
      getElementById: (id) => params[id] ?? { value: undefined },
    },
  });
  assert.equal(alerts.length, before, alerts.at(-1));
}
await launchBurst('cancel');
assert.equal(written, undefined);
for (mode of modes) {
  await launchBurst('only');
  assert.ok(written.left <= 40100 && written.top <= 12000);
  assert.ok(
    written.bytes.some((v, i) => i % 4 === 3 && v > 0),
    mode,
  );
  await launchBurst('full');
  assert.ok(written.bytes.length > 40000);
}
console.log('Offline burst: selection placement, cancel, five modes and both outputs passed');

const effects = await load('VecForge-Effects.psjs');
doc.activeLayers = [{ id: 878, boundsNoEffects: doc.selection.bounds }];
doc.layers = [...doc.activeLayers, { name: 'MAP', id: 879 }];
const sampled = [];
ps.imaging.getPixels = ({ layerID, sourceBounds: b, applyAlpha }) => {
  assert.equal(applyAlpha, false);
  sampled.push(layerID);
  const data = new Uint8Array(100 * 100 * 4);
  for (let i = 0; i < 10000; i++) {
    const x = i % 100,
      y = Math.floor(i / 100);
    data.set(
      layerID === 879 ? [255, 255, 255, 255] : [x * 2, y * 2, 180, Math.hypot(x - 50, y - 50) < 45 ? 255 : 0],
      i * 4,
    );
  }
  return image(100, 100, 4, data, 40100, 12000);
};
params.apply = {
  addEventListener(type, fn) {
    this[type] = fn;
  },
};
async function runFX(index, action = 'apply', style = 0) {
  written = undefined;
  sampled.length = 0;
  dialog.showModal = () => params[action].click();
  const values = { mode: index, finish: 2, style };
  const before = alerts.length;
  await vm.runInNewContext('(async()=>{\n' + effects + '\n})()', {
    require: () => ps,
    setTimeout,
    clearTimeout,
    document: {
      body,
      createElement: () => dialog,
      getElementById: (id) =>
        params[id] ?? {
          querySelectorAll: () => [{ checked: true, getAttribute: () => String(values[id]) }],
        },
    },
  });
  assert.equal(alerts.length, before, alerts.at(-1));
}
await runFX(0, 'cancel');
assert.equal(written, undefined);
for (const i of [0, 1, 2, 3]) {
  await runFX(i);
  assert.deepEqual(sampled, i === 1 ? [879, 878] : [878]);
  assert.ok(written.left <= 40100 && written.top <= 12000);
  assert.equal(written.bytes[3], 0);
  assert.ok(written.bytes.some((n, k) => k % 4 === 3 && n === 255));
}
const variants = new Set();
for (let style = 0; style < 5; style++) {
  await runFX(3, 'apply', style);
  variants.add(Buffer.from(written.bytes).toString('base64'));
}
assert.equal(variants.size, 5);
console.log('Offline effects: source and MAP layers, alpha, offset and five text transforms passed');

const [source, front] = doc.layers;
front.visible = true;
source.visible = true;
doc.layers = [front, source];
ps.constants.ElementPlacement = { PLACEAFTER: 'after' };
let placed = false;
doc.createLayer = () => ({
  id: 42,
  move(l, where) {
    assert.equal(l.id, front.id);
    assert.equal(where, 'after');
    placed = true;
  },
});
const originalRead = ps.imaging.getPixels;
ps.imaging.getPixels = (options) => {
  if (options.layerID === source.id) return originalRead(options);
  assert.equal(options.layerID, front.id);
  return image(20, 100, 4, new Uint8Array(8000).fill(255), 40140, 12000);
};
await runFX(4);
assert.ok(placed && source.visible);
doc.selection = null;
doc.activeLayers = [front, source];
await runFX(4);
assert.equal(source.visible, false);
assert.ok(written.top < 12000);
const { wrapStrip, wrapDefaults } = await import('../photoshop/wrap.js');
const strip = new Uint8Array(120 * 60 * 4),
  mask = new Uint8Array(strip.length);
for (let x = 0; x < 120; x++) {
  for (const y of [25, 34]) strip[(y * 120 + x) * 4 + 3] = 255;
  for (let y = 25; y < 35; y++) if (x >= 50 && x <= 70) mask[(y * 120 + x) * 4 + 3] = 255;
}
function rows(x, opts) {
  const data = wrapStrip(strip, mask, 120, 60, 25, 10, {
    ...wrapDefaults,
    lift: 50,
    lead: 200,
    squeeze: 0,
    ...opts,
  });
  return Array.from({ length: 60 }, (_, y) => y).filter((y) => data[(y * 120 + x) * 4 + 3] > 0);
}
assert.deepEqual(rows(10), [25, 34]);
assert.deepEqual(rows(60), [20, 29]);
assert.deepEqual(rows(60, { lift: -50 }), [30, 39]);
assert.deepEqual(rows(40, { lead: 50 }), [25, 34]);
assert.deepEqual(rows(40), rows(80));
assert.notDeepEqual(rows(40), rows(40, { curve: 100 }));
assert.notDeepEqual(rows(60), rows(60, { squeeze: 50 }));
// Every 1px stroke must survive the strongest vertical compression.
for (let y = 25; y < 35; y++) {
  const thin = new Uint8Array(strip.length);
  thin.set([210, 0, 0, 255], (120 * y + 60) * 4);
  const out = wrapStrip(thin, mask, 120, 60, 25, 10, { ...wrapDefaults, squeeze: 70 });
  const sum = out.filter((_, i) => i % 4 === 3).reduce((a, b) => a + b);
  assert.ok(Math.abs(sum - 255 * 0.3) <= 1);
}
console.log('Portrait wrap: layer order, visibility, lead, arc, direction and foreshortening passed');

doc.activeLayers = [source];
source.visible = true;
await runFX(5);
assert.deepEqual(sampled, [source.id]);
assert.ok(written.bytes.some((n, i) => i % 4 === 3 && n > 0));
const { screenPixels, screenDefaults } = await import('../photoshop/screen.js');
for (const pattern of [0, 1, 2]) {
  const rgba = Uint8Array.from({ length: 32 * 32 * 4 }, (_, i) => (i % 4 === 3 ? 255 : 90));
  rgba[3] = 0;
  const settings = { ...screenDefaults, pattern };
  const full = screenPixels(rgba, 32, 32, 12, 48, settings);
  const half = screenPixels(rgba.slice(32 * 16 * 4), 32, 16, 12, 64, settings);
  assert.equal(full[3], 0);
  assert.ok(full.some((v) => v > 0));
  assert.deepEqual(full.slice(32 * 16 * 4), half);
  for (const paper of [0, 1]) {
    const solid = Uint8Array.from(rgba, (a, i) => i % 4 === 3 ? a : 255 * paper);
    const result = screenPixels(solid, 32, 32, 12, 48, { ...settings, paper });
    assert.ok(result.every((v, i) => i % 4 !== 3 || v === solid[i]));
  }
  const tiny = screenPixels(rgba, 32, 32, 12, 48, { ...settings, pitch: 0.5 });
  assert.ok(tiny.every((v, i) => i % 4 !== 3 || i === 3 || v === tiny[7]));
}
console.log('Portrait screen: alpha and document phase passed');

const { interact, interactionDefaults } = await import('../photoshop/interaction.js');
front.boundsNoEffects = source.boundsNoEffects;
ps.constants.ElementPlacement.PLACEBEFORE = 'before';
placed = false;
doc.createLayer = () => ({
  id: 42,
  move(l, where) {
    assert.equal(l.id, front.id);
    assert.equal(where, 'before');
    placed = true;
  },
});
await runFX(6);
assert.ok(placed && !source.visible && !front.visible);
const base = new Uint8Array(100 * 100 * 4),
  person = new Uint8Array(base.length);
for (let i = 0; i < 10000; i++) {
  base.set([10, 20, Math.floor(i / 100) * 2, 255], 4 * i);
  if (i % 100 >= 35 && i % 100 < 65) person.set([180, 130, 50, 255], 4 * i);
}
const renderPass = (pass, mask) =>
  interact(base, person, 100, 100, { ...interactionDefaults, pass, reachPx: 20 }, mask);
const [all, light, warp, blend] = [0, 1, 2, 3].map((i) => renderPass(i));
const pixel = (data, x) => Array.from(data.slice((5000 + x) * 4, (5001 + x) * 4));
for (const data of [all, light, warp, blend]) assert.deepEqual(pixel(data, 0), pixel(base, 0));
assert.ok(pixel(light, 35)[0] > 180);
assert.ok(pixel(light, 66)[2] < 100);
assert.ok(pixel(warp, 32)[2] > 100);
assert.deepEqual(pixel(warp, 35), pixel(person, 35));
assert.ok(pixel(blend, 35)[0] < 180);
assert.deepEqual(pixel(blend, 32), pixel(base, 32));
assert.equal(renderPass(0, new Uint8Array(10000).fill(128))[3], 128);
console.log('Portrait interaction: layer order, rim, cast shadow, distortion, colour and mask passed');
front.visible = source.visible = true;
source.boundsNoEffects = { left: 0, top: 0, right: 47244, bottom: 18898 };
const readPair = ps.imaging.getPixels;
ps.imaging.getPixels = (options) => {
  const b = options.sourceBounds;
  const w = b.right - b.left,
    h = b.bottom - b.top;
  assert.ok(w < 1000 && h < 1000 && b.left > 39000);
  if (options.layerID === front.id) return readPair(options);
  return image(w, h, 4, new Uint8Array(w * h * 4).fill(255), b.left, b.top);
};
await runFX(6);
assert.ok(source.visible && front.visible && written.left > 39000);
assert.deepEqual(pixel(warp, 99), pixel(base, 99));
console.log('Portrait interaction: cropped large background and original visibility passed');

// Drive the real PSJS dialog with cached, offset pyramid samples and slider input.
const previewElements = {};
let currentMode = 6;
const frameLog = [];
const events = [];
const fullBounds = { left: 0, top: 0, right: 1600, bottom: 900 };
source.boundsNoEffects = fullBounds;
front.boundsNoEffects = { left: 600, top: 100, right: 1000, bottom: 800 };
front.name = 'MAP';
const mockElement = (id) =>
  (previewElements[id] ??= {
    style: {},
    checked: false,
    listeners: {},
    addEventListener(event, fn) {
      (this.listeners[event] ??= []).push(fn);
    },
    fire(event) {
      for (const fn of this.listeners[event] || []) fn();
    },
    querySelectorAll() {
      return [{ checked: true, getAttribute: () => String(id === 'mode' ? currentMode : 0) }];
    },
  });
ps.imaging.getPixels = ({ layerID, targetSize, sourceBounds: b }) => {
  if (!targetSize) b = layerID === front.id ? front.boundsNoEffects : fullBounds;
  const { width, height } = targetSize ?? { width: b.right - b.left, height: b.bottom - b.top };
  if (targetSize) assert.ok(width <= 480 && height <= 360);
  events.push(targetSize ? 'thumb' : 'full');
  const bytes = new Uint8Array(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    bytes[i * 4] = layerID === front.id ? 230 : 70;
    bytes[i * 4 + 3] = 255;
  }
  if (!targetSize) return image(width, height, 4, bytes, b.left, b.top);
  const sample = image(width, height, 4, bytes, b.left / 2, b.top / 2);
  sample.level = 1;
  sample.sourceBounds.right = b.right / 2;
  sample.sourceBounds.bottom = b.bottom / 2;
  return sample;
};
ps.imaging.createImageDataFromBuffer = (bytes, opts) => ({ ...opts, bytes, dispose() {} });
ps.imaging.encodeImageData = ({ imageData, base64 }) => {
  assert.ok(base64 && imageData.components === 3);
  frameLog.push(imageData);
  return String(frameLog.length);
};
ps.imaging.putPixels = ({ imageData }) => {
  events.push('write');
  assert.equal(imageData.width, 1600);
};
const waitFrame = async () => {
  const n = frameLog.length;
  for (let i = 0; i < 120 && n === frameLog.length; i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.ok(frameLog.length > n, mockElement('previewStatus').textContent);
  return frameLog.at(-1);
};
const simulate = async (confirm) => {
  for (const key of Object.keys(previewElements)) delete previewElements[key];
  events.length = 0;
  currentMode = 6;
  dialog.showModal = async () => {
    const first = await waitFrame();
    assert.equal(first.width, 480);
    for (let i = 0; i < 20; i++) {
      mockElement('drift').value = i;
      mockElement('drift').fire('input');
    }
    await waitFrame();
    mockElement('original').checked = true;
    mockElement('original').fire('change');
    const original = await waitFrame();
    assert.equal(original.bytes[3 * (135 * 480 + 240)], 230);
    assert.equal(original.bytes[3 * (135 * 480 + 100)], 70);
    assert.deepEqual(events, ['thumb', 'thumb']);
    if (!confirm) {
      mockElement('original').checked = false;
      for (currentMode = 0; currentMode < 6; currentMode++) {
        mockElement('mode').fire('change');
        await waitFrame();
      }
    }
    mockElement(confirm ? 'apply' : 'cancel').fire('click');
  };
  const before = alerts.length;
  await vm.runInNewContext('(async()=>{' + effects + '\n})()', {
    require: () => ps,
    setTimeout,
    clearTimeout,
    document: { body, createElement: () => dialog, getElementById: mockElement },
  });
  assert.equal(alerts.length, before, alerts.at(-1));
};
await simulate(false);
assert.ok(events.every((v) => v === 'thumb'));
await simulate(true);
assert.deepEqual(events, ['thumb', 'thumb', 'full', 'full', 'write']);
console.log('Seven live previews, pyramid alignment, cache, cancel and full resolution apply passed');

// Exercise the actual panel bundle with a nested layer and an unrelated active layer.
{
  const art = { id: 101, name: '立绘', visible: true, bounds: { left: 68, top: 10, right: 112, bottom: 90 } };
  const text = {
    id: 102,
    name: '文字',
    visible: true,
    bounds: { left: 20, top: 40, right: 160, bottom: 60 },
  };
  const other = { id: 103, name: '无关' };
  const moved = [],
    sampled = [];
  Object.assign(doc, {
    width: w,
    height: h,
    selection: null,
    layers: [art, other, { kind: 'group', layers: [text] }, bg],
    createLayer: () => ({ id: 42, move: (target, how) => moved.push([target.id, how]) }),
  });
  ps.imaging.getPixels = ({ layerID, sourceBounds: b }) => {
    sampled.push(layerID);
    const layer = [art, text, bg].find((l) => l.id === layerID);
    const r = layer.bounds || { left: 0, top: 0, right: w, bottom: h };
    const width = b.right - b.left,
      height = b.bottom - b.top;
    const data = new Uint8Array(width * height * 4);
    for (let y = b.top; y < b.bottom; y++)
      for (let x = b.left; x < b.right; x++) {
        if (x >= r.left && x < r.right && y >= r.top && y < r.bottom)
          data.set([100, 130, 170, 255], 4 * ((y - b.top) * width + x - b.left));
      }
    return image(width, height, 4, data, b.left, b.top);
  };
  ps.imaging.putPixels = ({ imageData }) => assert.ok(imageData.bytes.some((v, i) => i % 4 === 3 && v));
  const bind = (key, l) => {
    doc.activeLayers = [l];
    controls['bind' + key].click();
  };
  controls.tabmore.click();
  controls.tab4.click();
  bind('front', art);
  bind('source', art);
  assert.equal(controls.apply.disabled, true);
  bind('source', text);
  controls.swap.click();
  assert.match(controls.valuesource.textContent, /#101/);
  assert.match(controls.valuefront.textContent, /#102/);
  controls.swap.click();
  doc.activeLayers = [other];
  await controls.apply.click();
  assert.deepEqual(sampled.splice(0), [102, 101], controls.status.textContent);
  assert.deepEqual(moved.pop(), [101, 'after'], controls.status.textContent);
  assert.equal(text.visible, false);
  text.visible = true;
  controls.tabmore.click();
  controls.tab7.click();
  controls.reset.click();
  bind('silhouette', text);
  bind('source', bg);
  doc.activeLayers = [other];
  await controls.apply.click();
  assert.deepEqual(sampled.splice(0), [102, 2], controls.status.textContent);
  assert.deepEqual(moved.pop(), [102, 'before'], controls.status.textContent);
  assert.equal(text.visible, false);
  controls.tab8.click();
  bind('source', art);
  doc.activeLayers = [other];
  await controls.apply.click();
  assert.deepEqual(sampled.splice(0), [101]);
  assert.deepEqual(moved.pop(), [101, 'before'], controls.status.textContent);
  assert.equal(art.visible, false);
  doc.layers.shift();
  await controls.apply.click();
  assert.match(controls.status.textContent, /移除/);
  doc.id++;
  tick();
  assert.equal(controls.apply.disabled, true);
  controls.tabmore.click();
  controls.tab4.click();
  assert.equal(controls.valuesource.textContent, '未绑定');
  console.log(
    'Panel bindings passed: nested wrap, silhouette glass, alpha burst, duplicate, deletion and document switch',
  );
}

// Exercise the same TypeScript kernel as the panel, independently of Photoshop.
{
  const { build } = await import('esbuild');
  const { outputFiles } = await build({
    entryPoints: ['src/effects/kernel.ts'], bundle: true, write: false, format: 'esm',
  });
  const { deform, initial, chrome } = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  );
  const w = 32, h = 24;
  const rgba = Uint8Array.from({ length: w * h * 4 }, (_, i) => i % 4 === 3 ? 95 : i % 251);
  const neutral = Uint8Array.from(rgba, (_, i) => i % 4 === 3 ? 255 : 128);
  const original = new Uint8ClampedArray(rgba);
  assert.deepEqual(deform(rgba, w, h, initial, false, neutral), original);
  assert.deepEqual(deform(rgba, w, h, initial, false, new Uint8Array(rgba.length)), original);
  for (let style = 0; style < 5; style++)
    assert.deepEqual(deform(rgba, w, h, { ...initial, style, amount: 0 }, true), original);

  // Padding changes near the document edge must not move the ripple centre.
  const ripple = deform(rgba, w, h, initial, false);
  const padded = new Uint8Array((h + 6) * w * 4);
  padded.set(rgba, w * 4);
  const shifted = deform(padded, w, h + 6, initial, false, undefined, { x: 0, y: 1, w, h });
  assert.deepEqual(shifted.slice(w * 4, (h + 1) * w * 4), ripple);

  const silhouette = Uint8Array.from({ length: w * h }, (_, i) => i % w < 14 ? 255 : 0);
  const metal = chrome(silhouette, w, h, initial);
  assert.notDeepEqual(metal, chrome(silhouette, w, h, { ...initial, phase: 90 }));
  assert.deepEqual(new Uint8Array(metal.filter((_, i) => i % 4 === 3)), silhouette);
  console.log('Neutral displacement, zero strength, ripple alignment and metal reflections passed');
}
