# TwinPeek

**两段录屏只差了 0.4 秒，怎么找出来？** 把视频或图片拖进浏览器，在时间线上找到差异，再导出一个能离线播放、拖动对比的 HTML 文件。

[**在线使用**](https://madebynight.github.io/twinpeek/) · [**试试 0.4 秒闪屏示例**](https://madebynight.github.io/twinpeek/#glitch) · [下载离线版](https://github.com/MadebyNight/twinpeek/releases/latest/download/TwinPeek.html) · [English](README.md)

[![TwinPeek 实际操作演示，拖动滑杆切换灯塔日落和夜景，再定位结账页一闪而过的异常](assets/tour.gif)](https://madebynight.github.io/twinpeek/#glitch)

## 用 20 秒试一次

1. 打开[闪屏示例](https://madebynight.github.io/twinpeek/#glitch)。两段 8 秒的动画里，只有 B 在 3.20 到 3.60 秒间弹出红色错误层，挡住购买按钮。
2. 扫描完成后会停在差异峰值。拖动分界线查看两边，按 **4** 只看不同的像素，按 **1** 回到滑动对比。
3. 拖入自己的两个文件，或粘贴截图。视频可先用「快速扫描」定位可能的差异。要完整核查同尺寸文件，再点「比较每一帧」。最后从右上角导出。

无需注册，文件在本机处理，导出无水印。

## 让 Agent 直接用

[给 Agent 的说明](https://madebynight.github.io/twinpeek/llms.txt) · [MCP 配置](https://madebynight.github.io/twinpeek/mcp.json) · [SKILL.md](https://madebynight.github.io/twinpeek/SKILL.md)

本机有 Node.js 22+ 和 Chrome 或 Edge 时，可以在终端执行下面的命令。首次运行会下载指定版本的程序和依赖。

```sh
npx --yes --package=https://github.com/MadebyNight/twinpeek/releases/download/v1.2.0/twinpeek-1.2.0.tgz twinpeek before.webm after.webm --exact --png change.png
```

命令返回包含首个差异帧、峰值、PSNR、SSIM 和覆盖范围的 JSON，并保存原始分辨率的差异 PNG。去掉 `--exact` 可先做快速预览。检查两张同尺寸截图时可加 `--full-resolution --fail-on-change`，按原始尺寸比较 RGB，发现差异就让 CI 失败。输出路径须指向已有目录中的新文件。

[Agent 接入指南](docs/agents.md) 包括 MCP 工具 `twinpeek_compare`、Node.js 和浏览器 API。也可以将 [TwinPeek Skill 文件夹](skills/twinpeek) 复制到兼容 Agent 的技能目录。

## 功能

| 场景 | 操作 |
| --- | --- |
| 看两版录屏、渲染或压缩效果 | 同步静音播放，按选定帧率步进，循环、调速，最多放大 8 倍后拖动两个画面。 |
| 对齐不同时间开始的录屏 | 输入 B 偏移秒数，或用 `[` 和 `]` 微调。正数代表显示 B 中更晚的画面。找到可靠匹配时，扫描会给出可选的调整值。 |
| 检查细节 | 支持滑动、并排、透明度叠加和 RGB 绝对差。精确比较后点「定位峰值差异」，差异视图会标出变化区域。 |
| 分享对比结果 | 导出当前画面 PNG、从播放位置起最长 6 秒的循环 GIF，或包含两个本地文件的交互式 HTML。 |

**HTML 报告包含两份完整原文件和文件名**，包括原有音频和元数据。两份输入合计上限为 100 MiB，编码后文件体积约增大三分之一。若只需分享可见画面，可以导出 PNG 或 GIF。报告会保留时间、偏移量与对比模式，缩放和平移只用于编辑器内查看。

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
