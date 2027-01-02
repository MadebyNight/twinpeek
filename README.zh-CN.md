# TwinPeek

**从两段录屏里找出视觉回归。** TwinPeek 检查选定范围内的每一帧，标出变化的位置，并保存可离线回看的证据。两段 8 秒合成录屏中，错误提示只挡住「加入购物袋」按钮一帧。

[**浏览器里实测单帧异常**](https://madebynight.github.io/twinpeek/one-frame/) · [在线使用](https://madebynight.github.io/twinpeek/) · [另一个 0.4 秒闪屏示例](https://madebynight.github.io/twinpeek/#glitch) · [下载离线版](https://github.com/MadebyNight/twinpeek/releases/latest/download/TwinPeek.html) · [English](README.md)

[![TwinPeek 精确比较定位到「加入购物袋」按钮被遮住的那一帧](assets/one-frame.png)](https://madebynight.github.io/twinpeek/one-frame/)

## 使用当前源码版

v1.2.1 下载包仍使用旧界面。使用 Node.js 22 或更高版本即可在本机运行下面的源码版。

```sh
git clone https://github.com/MadebyNight/twinpeek.git
cd twinpeek
npm ci
npm run build
npm run dev
```

打开 `http://127.0.0.1:4173/`。构建出的 `dist/index.html` 是可离线打开的单文件应用，内置单帧样例，点击「试试 33 毫秒的结算异常」即可直接验看。导入自己的两份文件后，先看兼容性检查。两次录屏起点不同时，用「按同一事件对齐录屏」分别选中原片里同一个画面事件，设置 A 的帧范围与阈值，再点「比较所选帧」。点击差异时间线或异常片段就能跳到对应画面。可以导出独立 HTML 报告和 JSON 证据。在对齐对话框里选另一段正常录屏后，还会自动校准阈值并开放「保存 CI 配置」。

Playwright 回归检查可用[另一段正常录屏校准配置](docs/profiles.md)，然后执行 `node bin/twinpeek.mjs ci A.webm B.webm --profile event.json --png diff.png --json result.json --report report.html`。[GitHub Actions 接入说明](docs/actions.md)会在发现变化时保留 PNG 与 JSON。精确比较要求尺寸和恒定帧率匹配的 SDR 视频。结论只覆盖所选窗口，其他帧列在 `coverage.unmatchedA/B`。

## 实测单帧异常

1. 打开[浏览器实测页](https://madebynight.github.io/twinpeek/one-frame/)。素材是两段合成的 960 × 540 WebM，每段 8 秒、30 fps。
2. 点「在本机检查全部 240 帧」。唯一的异常出现在帧号 **101**（从 0 开始），即 **3.367 秒**。前后各走一帧，按钮就回来了。
3. 也可以将[样例包](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-one-frame.zip)解压后，把两个视频拖入[完整编辑器](https://madebynight.github.io/twinpeek/)。「快速扫描」抽查的 72 个时间点会漏掉这个异常。选「比较每一帧」，再点「定位峰值差异」就能看到变化范围。

无需注册，文件在本机处理，导出无水印。

## 两次正常的 Playwright 录屏，为什么每一帧都不同？

录屏从页面加载的不同阶段开始，重叠的 96 帧全都不同。当前源码版可以直接对七段合成商品页的原片设置事件锚点，以另一段正常录屏校准阈值。在各自的 60 帧窗口里，三段异常录屏各有 4 帧超过阈值，另外两段正常录屏是 0 帧。异常在候选原片中的起始帧分别是 28、15 和 45。结论只针对这组合成页面与录制环境。

[下载 7 段录屏和验证脚本](https://github.com/MadebyNight/twinpeek/releases/download/v1.2.1/TwinPeek-Playwright-QA.zip)，解压后先看 `peak.png`，或按包内中文说明重跑。v1.2.1 脚本会按这个页面的特定画面裁片。当前源码的[事件配置](docs/profiles.md)可直接检查原片。旧报告 `comparison.html` 能回看当时的对齐片段。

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

**两次 Playwright 录屏怎么比？** 上面的 v1.2.1 包需要先裁好对齐片段。当前源码支持用[事件配置](docs/profiles.md)直接输入原片，在 A、另一段正常录屏和 B 中标出同一画面事件，再由 CLI 用正常对照校准阈值。还要用已知故障验证阈值；整帧平均 RGB 阈值设高了会漏掉局部变化。

## 功能

| 场景 | 操作 |
| --- | --- |
| 看两版录屏、渲染或压缩效果 | 同步静音播放，按选定帧率步进，循环、调速，最多放大 8 倍后拖动两个画面。 |
| 对齐不同时间开始的录屏 | 当前源码版可在 A、B 原片中标出同一事件；也能输入 B 偏移秒数，或用 `[` 和 `]` 微调。正数代表 B 中更晚的画面。 |
| 检查细节 | 支持滑动、并排、透明度叠加和 RGB 绝对差。当前源码版的实测差异图和差异片段能跳转到具体帧，「定位峰值差异」会标出范围。 |
| 分享对比结果 | 导出当前画面 PNG、从播放位置起最长 6 秒的循环 GIF，或包含两个本地文件的交互式 HTML。 |

**HTML 报告包含两份完整原文件和文件名**，其中可能有音频、元数据或个人信息。精确比较后导出的报告还包含结论、检查范围、差异片段和覆盖证据，并能回放原片。视频报告会保存导出位置的两路静帧。若另一台浏览器无法解码视频，报告会显示静帧，并停用播放和时间轴拖动。静帧只展示一个时刻，应按报告内的覆盖证据判断检查了哪些帧。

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
