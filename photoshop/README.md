# VecForge Studio 0.3.1 · Photoshop 常驻面板版

Photoshop 25+ 的 UXP 常驻面板。解压后把 `site.coconut4j.vecforge.glass_0.3.1` 文件夹复制到 Photoshop 的 UXP 外部插件目录，再在首选项里勾选「启用开发者模式」并重启 Photoshop 即可；不需要 Creative Cloud 或 UXP Developer Tool。包内 main.js 已包含效果引擎，无需安装 Node.js。插件不申请网络或文件读写权限。已做模拟测试，尚未在 Photoshop 实机验证。

## 安装（复制文件夹即可）

1. 解压 `VecForge-Glass-UXP.zip`，里面是一个名为 `site.coconut4j.vecforge.glass_0.3.1` 的文件夹。不要改文件夹名（它是 manifest 的 id + `_` + version）。
2. 把整个文件夹复制到 Photoshop 扫描的 UXP 外部插件目录（没有 `External` 就新建）：
   - Windows：`C:\Program Files\Common Files\Adobe\UXP\Plugins\External\`（会弹管理员权限确认）。
     写不进 Program Files 时可以试 `%APPDATA%\Adobe\UXP\Plugins\External\`。
   - macOS：`~/Library/Application Support/Adobe/UXP/Plugins/External/`
3. Photoshop → 编辑 → 首选项 → 增效工具（Plugins）→ 勾选「启用开发者模式 / Enable Developer Mode」。完全退出 Photoshop 再重新打开（设置重启后生效）。
4. 菜单「增效工具 / Plugins → VecForge Studio」打开面板，把面板标签拖到图层面板旁停靠。之后随 Photoshop 启动常驻，不用再运行任何脚本。
5. 卸载：删除 External 下的 `site.coconut4j.vecforge.glass_0.3.1` 文件夹。

> 备用加载方式：UXP Developer Tool → Add Plugin → 选择该文件夹里的 `manifest.json` → Load。同一个文件夹，未签名插件同样需要开发者模式。

## 液态玻璃 · 常驻实时预览

面板的第一个页签「液态玻璃」是常驻的实时预览编辑器，不用再运行离线脚本。它默认取样当前可见画面（不合并图层），不要求先绑定图层。

- 形状：椭圆 / 圆角矩形 / 胶囊。拖预览里的玻璃移动，拖边框或圆点调整大小，Shift 拖角等比缩放；圆角矩形的绿色圆点或「圆角 / px」输入框调整半径。
- 大画布（如几百 MP 的海报、喷绘 PSB）上，默认玻璃会自动等比缩小，让含折射边距的处理范围保持在 2400 万像素以内；生成仍按文档像素计算。手动把宽高调得过大时会在状态栏提示超限，把宽或高调小即可。
- 浏览：滚轮或 Alt/Option + 滚轮、Ctrl/⌘ + 滚轮以指针为中心缩放；Ctrl/⌘ + 0 全图，Ctrl/⌘ + 1 为 100%，+ / - 也能缩放，也可点 −、+、1:1；「全图」四周留白并可缩到全图的 25%；放大后按住空格拖动画布（或按住鼠标中键拖动）平移。
- 调参：「折射 %」「边缘厚度 %」「磨砂 ‰」「色散 %」「光向 °」「高光 %」「投影 %」以及宽、高、X、Y 都是实时预览；「对比原图」查看未加玻璃的画面。
- 生成：点底部「生成玻璃图层」把当前预览写入文档顶部的新像素图层，图层名末尾记录 [VF1:…] 参数，可被离线工作室的「更新选中的玻璃」重新打开。生成后预览会重置为下一块玻璃。
- 原来的「玻璃 · 轮廓」页签保留图层轮廓 / 当前选区 / 胶囊 / 圆透镜 / 水滴等静态取形方式，没有实时预览。

## 绑定与生成

使用 RGB 8 位文档。首次打开时不读取活动图层作为输入。在 PS 图层面板里单选一层，点相应角色旁的「绑定」，再选下一层并绑定。面板显示绑定时的名称和图层 ID。每种效果独立记住输入和参数，切换文档会清空全部绑定。删除图层后请换绑。

- 立绘绕字：分别绑定透明背景的立绘和文字或图案。两层不必相邻，立绘要与文字所在横带相交。结果放在立绘下方，无选区时隐藏原文字。
- 液态玻璃：选择「图层轮廓」，绑定有透明区域的文字或图形，再绑定折射背景。用 50% 透明度阈值取形，折射只读取指定背景，透明处按白色处理。生成后隐藏原轮廓层。也可用当前选区或画布居中的预设形状。「仅透明质感」保留原层，不读取背景颜色。
- 破碎效果：绑定素材，选择三角、方块、横切片、取色拖尾或轮廓扩散。无选区时按素材透明度处理，完整效果会隐藏原层。仅特效或局部选区会保留原层，原图可能填住碎片之间的空隙。
- 人物与背景、贴图置换各自绑定两个角色。水波置换、液态金属、动态文字和线描与网点各绑定一张素材。

每次生成一个新像素层。参数影响下次生成，调整前可用一次撤销恢复原层可见性和移除结果。旧版 .psjs 为单独的弹窗脚本，仍沿用原选层规则。

## 排错与反馈

- 加载失败时检查 Photoshop 版本、开发者模式、文件夹名与层级（External 下直接是 `site.coconut4j.vecforge.glass_0.3.1`，里面是 manifest.json / index.html / main.js），并彻底重启 Photoshop。使用 UDT 时可在 Debug 中查看 Console。
- 如当前选区报错，先用普通矩形选区测试，排除全选、空选区、快速蒙版和特殊通道。请记录 PS、系统版本、文档模式、尺寸、操作步骤及第一条完整错误。
- 仓库开发者可在根目录使用 Node.js 22，运行 npm ci 和 npm run test:glass，重新生成 photoshop/dist/VecForge-Glass-UXP.zip。不要加载源码目录的 manifest，开发时加载 dist 内的 manifest。

[Adobe 加载说明](https://developer.adobe.com/photoshop/uxp/2022/guides/devtool/udt-walkthrough/) · [Imaging API](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/imaging)

大画布模式（完整版，Photoshop 25.0 及以上）

玻璃处理超过 2400 万像素时，可建立局部选区，选择「当前选区」。仅处理选区外接矩形和效果边距，按原坐标写入新图层。含边距的处理区域最多 2400 万像素。建议先用 3000 × 3000 像素以内的选区测试。分散的选区也按一个外接矩形计算。无需缩小原图。
