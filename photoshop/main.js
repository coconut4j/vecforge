import { parameters, run } from './engine';
const el = (id) => document.getElementById(id);
let running = false;
async function apply(pass) {
  if (running) return;
  running = true;
  el('layer').disabled = el('rim').disabled = true;
  try {
    el('status').textContent = '正在读取文档并计算玻璃…';
    const success = await run(pass, parameters());
    el('status').textContent = success ? '已生成新图层。再次折射前请先隐藏或撤销本次结果。' : '已取消';
  } catch (e) {
    console.error(e);
    el('status').textContent = '生成失败 · ' + (e.message || String(e));
  } finally {
    running = false;
    el('layer').disabled = el('rim').disabled = false;
  }
}
for (const id of ['layer', 'rim']) el(id).addEventListener('click', () => apply(id));
