import assert from 'node:assert/strict';
import { build } from 'esbuild';

// Compare the plugin's serialization against the web generator contract, including
// re-framing, preset state, and the fade pass that follows scene construction.
const { outputFiles } = await build({
  entryPoints: ['photoshop/vector-model.js'],
  bundle: true,
  write: false,
  format: 'esm',
});
const { generators, initial, buildVector, boards } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
let cases = 0;
function compare(gen, state, [, canvasWidth, canvasHeight]) {
  const ctx = { canvasWidth, canvasHeight, images: state.images, interactiveState: state.interactiveState };
  const scene = gen.buildScene({ ...state.params }, ctx);
  scene.reframe(canvasWidth, canvasHeight);
  scene.applyFadeParams(state.params);
  const svg = buildVector(gen, state, ['', canvasWidth, canvasHeight]);
  assert.ok(!/NaN|undefined|Infinity/.test(svg), gen.id);
  assert.ok(svg === scene.toSvgString(), gen.id + ' differs from web export');
  cases++;
}
for (const gen of generators) {
  for (const board of boards) compare(gen, initial(gen), board);
  for (const preset of gen.presets ?? []) compare(gen, initial(gen, preset), boards[0]);
  for (const action of gen.customActions ?? []) {
    const state = initial(gen);
    Object.assign(state, gen.onAction(action.id, state.params, state.interactiveState));
    compare(gen, state, boards[0]);
  }
  for (const style of ['mask', 'itemGradient', 'itemAlpha', 'dither']) {
    const state = initial(gen);
    Object.assign(state.params, { _fadeMode: 'linear', _fadeRender: style, _fadeMinOpacity: 15 });
    compare(gen, state, boards[0]);
  }
  if (gen.defaultParams.showHandles) {
    const state = initial(gen);
    const preview = buildVector(gen, state, boards[0], true);
    const exportSvg = buildVector(gen, state, boards[0]);
    state.params.showHandles = false;
    assert.ok(exportSvg === buildVector(gen, state, boards[0]), gen.id + ' exported guides');
    if (gen.id !== 'dashLine') assert.ok(preview !== exportSvg, gen.id + ' missing guides');
  }
}
const dash = generators.find((g) => g.id === 'dashLine');
for (const carrier of ['line', 'multiLine', 'rect', 'circle', 'polyline', 'freehand']) {
  const state = initial(dash);
  Object.assign(state.params, { carrier, pattern: '- --', _fadeMode: 'linear', _fadeRender: 'itemGradient' });
  const svg = buildVector(dash, state, boards[0]);
  assert.ok(svg.match(/<path /g).length > 2);
  assert.equal(svg.match(/<linearGradient /g).length, svg.match(/<path /g).length, carrier);
}
console.log('SVG parity:', cases, 'web export checks and six individual dash gradients passed');
