import { parameters, run } from './engine';
const { app } = require('photoshop');

export async function openGlass() {
  let dialog;
  try {
    if (!app.documents.length) throw Error('请先打开一张 RGB 图片。');
    dialog = document.createElement('dialog');
    dialog.innerHTML =
      '<div style="width:410px;height:470px;overflow:auto">' +
      GLASS_CONTROLS +
      '</div><footer><sp-button id="cancel">取消</sp-button>' +
      '<sp-button id="rim">透明质感</sp-button><sp-button variant="cta" id="layer">生成折射图层</sp-button></footer>';
    document.body.appendChild(dialog);
    let request;
    for (const id of ['layer', 'rim', 'cancel']) {
      document.getElementById(id).addEventListener('click', () => {
        if (id !== 'cancel') {
          try {
            request = [id, parameters()];
          } catch (e) {
            request = e;
          }
        }
        dialog.close();
      });
    }
    await dialog.showModal();
    if (request instanceof Error) throw request;
    if (request) await run(...request);
  } catch (error) {
    await app.showAlert('VecForge Glass · ' + (error.message || String(error)));
  } finally {
    if (dialog && dialog.parentNode) dialog.parentNode.removeChild(dialog);
  }
}
