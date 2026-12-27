# VecForge Studio 0.2 · Photoshop 开发版

本包供另一台电脑用 Adobe UXP Developer Tool（UDT）加载调试，未签名，不是双击安装的 CCX。已做模拟测试，尚未在 Photoshop 实机验证。包内 main.js 已包含效果引擎，无需安装 Node.js。插件不申请网络或文件读写权限。

## 安装

1. 在目标电脑通过 Creative Cloud 桌面应用安装 Photoshop 桌面版 25.0 或更高版本和 UXP Developer Tool。建议使用最新稳定版。
2. 解压整个 ZIP 到可长期保留的文件夹，确认 manifest.json、index.html、main.js 同级。不要直接从压缩包里运行。
3. 在 Photoshop 的设置／首选项「增效工具 / Plugins」中启用 Developer Mode。按提示重启 Photoshop，打开 UDT，按首次启动提示启用开发者模式。受管理电脑可能需要管理员授权。
4. 点击 UDT 的 Add Plugin 或 Add Existing Plugin，选取解压目录内的 manifest.json，在插件行选择 Load。
5. 在 Photoshop 的「增效工具 / Plugins」菜单中打开 VecForge Studio，把面板标签拖到图层栏旁停靠。下次若未出现，请重新在 UDT 里 Load。要移除时先 Unload，再在 UDT 列表移除。

## 绑定与生成

使用 RGB 8 位文档。首次打开时不读取活动图层作为输入。在 PS 图层面板里单选一层，点相应角色旁的「绑定」，再选下一层并绑定。面板显示绑定时的名称和图层 ID。每种效果独立记住输入和参数，切换文档会清空全部绑定。删除图层后请换绑。

- 立绘绕字：分别绑定透明背景的立绘和文字或图案。两层不必相邻，立绘要与文字所在横带相交。结果放在立绘下方，无选区时隐藏原文字。
- 液态玻璃：选择「图层轮廓」，绑定有透明区域的文字或图形，再绑定折射背景。用 50% 透明度阈值取形，折射只读取指定背景，透明处按白色处理。生成后隐藏原轮廓层。也可用当前选区或画布居中的预设形状。「仅透明质感」保留原层，不读取背景颜色。
- 破碎效果：绑定素材，选择三角、方块、横切片、取色拖尾或轮廓扩散。无选区时按素材透明度处理，完整效果会隐藏原层。仅特效或局部选区会保留原层，原图可能填住碎片之间的空隙。
- 人物与背景、贴图置换各自绑定两个角色。水波置换、液态金属、动态文字和线描与网点各绑定一张素材。

每次生成一个新像素层。参数影响下次生成，调整前可用一次撤销恢复原层可见性和移除结果。旧版 .psjs 为单独的弹窗脚本，仍沿用原选层规则。

## 排错与反馈

- 加载失败时检查 Photoshop 版本、开发者模式和解压目录。UDT 中选择 Debug 查看 Console，修改后点 Reload。
- 如当前选区报错，先用普通矩形选区测试，排除全选、空选区、快速蒙版和特殊通道。请记录 PS、UDT、系统版本、文档模式、尺寸、操作步骤及第一条完整错误。
- 仓库开发者可在根目录使用 Node.js 22，运行 npm ci 和 npm run test:glass，重新生成 photoshop/dist/VecForge-Glass-UXP.zip。不要加载源码目录的 manifest，开发时加载 dist 内的 manifest。

[Adobe 加载说明](https://developer.adobe.com/photoshop/uxp/2022/guides/devtool/udt-walkthrough/) · [Imaging API](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/imaging)

大画布模式（完整版，Photoshop 25.0 及以上）

玻璃处理超过 2400 万像素时，可建立局部选区，选择「当前选区」。仅处理选区外接矩形和效果边距，按原坐标写入新图层。含边距的处理区域最多 2400 万像素。建议先用 3000 × 3000 像素以内的选区测试。分散的选区也按一个外接矩形计算。无需缩小原图。
