// Run with node scripts/test-item-fade.mjs
import assert from 'node:assert/strict';
import { createServer } from 'vite';

const server = await createServer({
  configFile: false,
  optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null },
});
try {
  const { SceneBuilder } = await server.ssrLoadModule('/src/core/scene.ts');
  const { dashLineGenerator: dash } = await server.ssrLoadModule('/src/generators/dashLine.ts');
  const build = (params) => {
    const scene = dash.buildScene({ ...dash.defaultParams, ...params }, {
      images: {}, interactiveState: dash.createInitialInteractiveState(),
      canvasWidth: 1000, canvasHeight: 1000,
    });
    scene.applyFadeParams(params);
    return scene.toSvgString();
  };

  const preset = build(dash.presets.find(p => p.name.includes('双色流星')).params);
  assert.equal(preset.match(/<linearGradient /g)?.length, 2);
  assert.match(preset, /stop-color="#fff520"/);
  assert.match(preset, /stop-color="#ff1769"/);
  const local = { _fadeMode: 'linear', _fadeRender: 'itemGradient', pattern: '- --' };
  for (const carrier of ['line', 'multiLine', 'rect', 'circle', 'polyline', 'freehand']) {
    const svg = build({ ...local, carrier });
    assert.doesNotMatch(svg, /scene-fade-mask|NaN|Infinity/);
    const paths = svg.match(/<path /g).length;
    assert.ok(paths > 2, carrier);
    assert.equal(svg.match(/<linearGradient /g)?.length, paths, carrier);
  }
  assert.match(build({ _fadeMode: 'linear' }), /scene-fade-mask/);
  assert.doesNotMatch(build({ ...local, _fadeRender: 'itemAlpha' }), /item-fade-/);

  const scene = new SceneBuilder();
  scene.line(10, 20, 110, 20, { stroke: '#ffffff' });
  scene.line(410, 80, 310, 80, { stroke: '#ffffff' });
  scene.line(10, 50, 90, 50, { stroke: '#ffffff', guideOnly: true });
  scene.applyFadeParams({ ...local, _fadeMinOpacity: 20 });
  const svg = scene.toSvgString();
  assert.match(svg, /x1="110" y1="20" x2="10" y2="20"/);
  assert.match(svg, /x1="310" y1="80" x2="410" y2="80"/);
  assert.match(svg, /stop-opacity="0.2"/);
  assert.equal(svg.match(/<linearGradient /g)?.length, 2);
  console.log('Item fade regression checks passed.');
} finally {
  await server.close();
}
