# VecForge Glass 0.1 · Photoshop 开发版

本包供另一台电脑用 Adobe UXP Developer Tool（UDT）加载调试，未签名，不是双击安装的 CCX。已做模拟测试，尚未在 Photoshop 实机验证。包内 main.js 已包含折射引擎，无需安装 Node.js。插件不申请网络或文件读写权限。

## 安装

1. 在目标电脑通过 Creative Cloud 桌面应用安装 Photoshop 桌面版 25.0 或更高版本和 UXP Developer Tool。建议使用最新稳定版。
2. 解压整个 ZIP 到可长期保留的文件夹，确认 manifest.json、index.html、main.js 同级。不要直接从压缩包里运行。
3. 在 Photoshop 的设置／首选项「增效工具 / Plugins」中启用 Developer Mode。按提示重启 Photoshop，打开 UDT，按首次启动提示启用开发者模式。受管理电脑可能需要管理员授权。
4. 点击 UDT 的 Add Plugin 或 Add Existing Plugin，选取解压目录内的 manifest.json，在插件行选择 Load。
5. 在 Photoshop 的「增效工具 / Plugins」菜单中打开 VecForge Glass。下次若未出现，请重新在 UDT 里 Load。要移除时先 Unload，再在 UDT 列表移除。

## 首次测试

1. 打开一份有条纹或文字的照片副本。用 RGB、8 位/通道，建议 1600 × 1000，首次测试选中最顶层普通图层。上限为 2400 万像素，大图会占用较多内存且计算时可能需要等待。
2. 选择「居中胶囊」并点「生成折射图层」。检查新图层边缘的线条是否弯折，外部应透明，仅保留投影。隐藏新图层应看到原图。撤销一次应删除整次生成。
3. 用套索在偏离中心处画局部选区，选择「当前选区」，再次生成，确认玻璃对应选区位置。可按住 Cmd 或 Ctrl 点击文字图层缩略图载入字形选区，再隐藏原文字层并生成。选区按 50% 覆盖率提取轮廓，大小滑块对选区无效。
4. 「仅生成透明质感」只含高光、内暗边和着色，不带背景与外投影。可以移动到其他图片。折射图层则取样当前可见合成，透明背景按白色处理，建议用有实底的照片。移动图层或更换背景后需重新生成。
5. 面板参数只影响下次生成。要修改效果，请先撤销或隐藏上次结果，以免重复折射。不是实时智能滤镜。

## 排错与反馈

- 加载失败时检查 Photoshop 版本、开发者模式和解压目录。UDT 中选择 Debug 查看 Console，修改后点 Reload。
- 如当前选区报错，先用普通矩形选区测试，排除全选、空选区、快速蒙版和特殊通道。请记录 PS、UDT、系统版本、文档模式、尺寸、操作步骤及第一条完整错误。
- 仓库开发者可在根目录使用 Node.js 22，运行 npm ci 和 npm run test:glass，重新生成 photoshop/dist/VecForge-Glass-UXP.zip。不要加载源码目录的 manifest，开发时加载 dist 内的 manifest。

[Adobe 加载说明](https://developer.adobe.com/photoshop/uxp/2022/guides/devtool/udt-walkthrough/) · [Imaging API](https://developer.adobe.com/photoshop/uxp/2022/ps-reference/media/imaging)

大画布模式（完整版，Photoshop 25.0 及以上）

整图超过 2400 万像素时，在原图上建立局部选区，运行后选择「当前选区」。仅处理选区外接矩形和效果边距，按原坐标写入新图层。含边距的处理区域最多 2400 万像素。建议先用 3000 × 3000 像素以内的选区测试。分散的选区也按一个外接矩形计算。无需缩小原图。
