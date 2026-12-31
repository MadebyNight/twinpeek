# TwinPeek

**在浏览器里逐帧对比两段视频。** TwinPeek 能找出最早发生变化的帧，标出差异最大的画面区域。用两段 8 秒录屏试试看，240 帧里，哪一帧有错误提示挡住了「加入购物袋」按钮？

[**浏览器里实测单帧异常**](https://madebynight.github.io/twinpeek/one-frame/) · [在线使用](https://madebynight.github.io/twinpeek/) · [另一个 0.4 秒闪屏示例](https://madebynight.github.io/twinpeek/#glitch) · [下载离线版](https://github.com/MadebyNight/twinpeek/releases/latest/download/TwinPeek.html) · [English](README.md)

[![TwinPeek 精确比较定位到「加入购物袋」按钮被遮住的那一帧](assets/one-frame.png)](https://madebynight.github.io/twinpeek/one-frame/)

## 实测单帧异常

1. 打开[浏览器实测页](https://madebynight.github.io/twinpeek/one-frame/)。素材是两段合成的 960 × 540 WebM，每段 8 秒、30 fps。
2. 点「在本机检查全部 240 帧」。唯一的异常出现在帧号 **101**（从 0 开始），即 **3.367 秒**。前后各走一帧，按钮就回来了。
3. 也可以将[样例包](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-one-frame.zip)解压后，把两个视频拖入[完整编辑器](https://madebynight.github.io/twinpeek/)。「快速扫描」抽查的 72 个时间点会漏掉这个异常。选「比较每一帧」，再点「定位峰值差异」就能看到变化范围。

无需注册，文件在本机处理，导出无水印。

## 两次正常的 Playwright 录屏，为什么每一帧都不同？

录屏从页面加载的不同阶段开始，重叠的 96 帧全都不同。我们录了 7 次合成商品页，用脚本按金色灯罩首次出现的画面对齐，再用两段正常录屏校准阈值。在各自的 60 帧窗口里，TwinPeek 从三段异常录屏中各找出 4 帧，另外两段正常录屏都没有超出阈值。

[下载 7 段录屏和验证脚本](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-Playwright-QA.zip)，解压后先看 `peak.png`，或按包内中文说明重跑。浏览器支持 VP9 播放时可以拖动 `comparison.html` 里的时间轴，解码失败时会显示第 29 帧的两张静帧。对齐脚本只适用于这个页面。

## 让 Agent 直接用

[给 Agent 的说明](https://madebynight.github.io/twinpeek/llms.txt) · [MCP 配置](https://madebynight.github.io/twinpeek/mcp.json) · [SKILL.md](https://madebynight.github.io/twinpeek/SKILL.md)

本机有 Node.js 22+ 和 Chrome 或 Edge 时，可以在终端执行下面的命令。首次运行会下载指定版本的程序和依赖。

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --png change.png
```

命令返回包含首个差异帧、峰值、PSNR、SSIM 和覆盖范围的 JSON，并保存原始分辨率的差异 PNG。去掉 `--exact` 可先做快速预览。检查两张同尺寸截图时可加 `--full-resolution --fail-on-change`，按原始尺寸比较 RGB，发现差异就让 CI 失败。输出路径须指向已有目录中的新文件。

运行 `npx skills add MadebyNight/twinpeek --skill twinpeek`，可将 [TwinPeek Skill](skills/twinpeek) 加入兼容的 Agent。[Agent 接入指南](docs/agents.md) 包括 MCP 工具 `twinpeek_compare`、Node.js 和浏览器 API。CI 可用固定的 v1.2.1 包在本机检查，无需上传素材。

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/twinpeek-1.2.1.tgz twinpeek before.webm after.webm --exact --fail-on-change
```

**两次 Playwright 录屏怎么比？** 先按同一画面事件对齐，裁到相同帧数，再用上面的 CI 命令。即使页面没改，录屏起点、动画时序和压缩噪声也可能不同。先比两次正常运行。若要用 `--threshold` 忽略噪声，还要用已知故障验证。阈值作用于整帧的平均 RGB 差异，设高了会漏掉局部变化。

## 功能

| 场景 | 操作 |
| --- | --- |
| 看两版录屏、渲染或压缩效果 | 同步静音播放，按选定帧率步进，循环、调速，最多放大 8 倍后拖动两个画面。 |
| 对齐不同时间开始的录屏 | 输入 B 偏移秒数，或用 `[` 和 `]` 微调。正数代表显示 B 中更晚的画面。找到可靠匹配时，扫描会给出可选的调整值。 |
| 检查细节 | 支持滑动、并排、透明度叠加和 RGB 绝对差。精确比较后点「定位峰值差异」，差异视图会标出变化区域。 |
| 分享对比结果 | 导出当前画面 PNG、从播放位置起最长 6 秒的循环 GIF，或包含两个本地文件的交互式 HTML。 |

**HTML 报告包含两份完整原文件和文件名**，其中可能有音频、元数据或个人信息。新导出的视频报告还会保存导出位置的两路静帧。若另一台浏览器无法解码视频，报告会显示这两张静帧，并停用播放和时间轴拖动。对比模式仍可用于查看静帧。静帧缺失或无法读取时，报告会明确提示无法显示对比。静帧只展示一个时刻，不能证明已经检查了全部帧。

两份输入合计上限为 100 MiB，原文件经 Base64 编码后约增大三分之一，静帧还会增加体积。若只需分享可见画面，可以导出 PNG 或 GIF。报告会保留时间、偏移量与对比模式，缩放和平移只用于编辑器内查看。

## 先预览，再核查

「快速扫描」在重叠区间抽取 60–100 个时间点，以 80 × 45 的画面计算差异，适合浏览两版剪辑或压缩结果。最高的柱子只代表**采样点**中差异最大的位置。短暂闪屏可能落在采样间隙。

「比较每一帧」按原始分辨率检查重叠区间的每帧，或检查两张同尺寸图片的每个像素。结果给出首个差异帧、峰值帧、差异帧数、峰值范围、PSNR、SSIM 和覆盖范围。在合成的 4 秒、30 fps 视频中，它找到了帧号 **37** 的单帧白闪，并导出原尺寸 320 × 180 差异 PNG。在一分钟视频中，它也找到了从帧号 **165** 开始、持续 12 帧的白闪。帧号从 0 开始，可用[测试脚本](scripts/precision-test.mjs)复现。点击「定位峰值差异」可在差异视图中看到范围框。

对比压缩前后，可把原片设为 A、压缩版设为 B，使用 `--exact`。PSNR 和 SSIM 表示相对原片的相似程度。CLI 可加 `--vmaf`，MCP 可设置 `"vmaf": true`，需要本机 `ffmpeg`、`ffprobe`，且 FFmpeg 包含 `libvmaf`。VMAF 必须有合适的**参考片**，不能判断超分画面本身是否更好。排查代码或设计回归时，可在命令行加 `--fail-on-change`。

精确视频比较要求两段素材尺寸相同、恒定且相同的帧率、SDR、浏览器可解码，B 的偏移须为整帧。它检查的是**重叠区间**。偏移裁掉首尾时，要看 `coverage.fullInputs`。长视频或高分辨率素材会花更多时间和内存。结果比较的是透明内容在黑底合成后的解码 RGB，不测音频。格式支持仍取决于浏览器解码能力，建议先试 PNG、JPEG、WebP、MP4 或 WebM。动态图按静态图处理。

## 本地运行与开发

[文件加载](src/media.js) 使用浏览器对象 URL，[画面绘制](src/render.js)、[快速分析](src/analysis.js)、[精确比较](src/exact.js)和[导出](src/export.js)都在本机完成。在线版从 GitHub Pages 加载页面，离线版下载后可断网双击打开。浏览器本地存储只保留语言选择。

使用 Node.js 22 或更新版本和 npm。

```sh
git clone https://github.com/MadebyNight/twinpeek.git
cd twinpeek
npm ci
npm run dev
```

打开 [本地页面](http://127.0.0.1:4173/)。`npm run build` 会生成单文件应用 `dist/index.html`。测试步骤和源码结构见[贡献指南](CONTRIBUTING.md)。

遇到不同步的情况，可以在 [Issues](https://github.com/MadebyNight/twinpeek/issues/new) 提供浏览器版本、文件格式、偏移量和复现步骤。建议使用合成样例。

## 许可

从 v1.1.0 起，TwinPeek 采用 [MIT + No Capture 1.1](LICENSE)（[协议来源](https://github.com/the-shop/mitnc/tree/v1.1)）。未被排除的使用者可按条款商用。这份许可证限制特定主体，属于源码可用许可，不符合 OSI 开源定义。[v1.0.0](https://github.com/MadebyNight/twinpeek/blob/v1.0.0/LICENSE) 发布时采用 MIT。第三方依赖保留各自的许可证。

视频逐帧访问使用 [Mediabunny](https://github.com/Vanilagy/mediabunny)，另使用 [gifenc](https://github.com/mattdesl/gifenc)、[Inter](https://rsms.me/inter/) 和 [Lucide](https://lucide.dev/)。
