# Web X0X

纯前端步进鼓机，包含 808／909 鼓组、双 303 风格贝斯和 Break 切片轨。桌面上方是全宽多声部网格，下方是当前声部编辑器。可拖动分隔线调整高度，也可收起或展开编辑器。窄屏网格默认完整显示每小节 16 步，放大后可横滑，声部名固定在左侧。点声部名进入全屏编辑，返回后继续之前的小节。桌面与手机都可点播放栏的主音量按钮打开滑杆。工程保存在当前浏览器，可用 JSON 跨浏览器搬运。

## 从 Pattern 到 WAV

1. 打开顶栏「编曲」→「工程库」，填写名称后点「复制并打开」。旧个人工程会出现在列表中。工程切换前会等待本地保存，删除只能操作非当前工程。JSON 备份包含编曲、场景、混音和采样。导入会替换当前工程，先校验工程结构并解码自定义采样，失败时保留当前内容。
2. 在「编曲」添加 A、B 等 Pattern，每段重复 1–32 次，最多 128 段。时间线展示基础落点，不预判每轮概率和临时宏。重复时独立节奏周期延续，到新段落重新起算。点段号或时间线从指定段开始，播放中点选则在下一小节跳转，也可取消排队。
3. 在「混音」调整推子、声像、静音、独奏和回声发送。推子默认 100%，声像居中，发送关闭。总线使用压缩保护，峰值表红线提示触顶。回到编曲点「保存场景」可固定该段混音，或在「演奏」中点「追加场景」连同宏和律动一起保存。◆ 标记有场景的段落。无场景段落使用工程混音和默认演奏参数。
4. 在「导出」选择实时录音或离线渲染。两者均输出双声道 PCM 16 位 WAV，可以回听再下载。下载前请勿刷新页面。
   - 实时录音使用主输出和设备采样率，需要支持 AudioWorklet 的 HTTPS 或本机环境。可以切回网格和演奏页，点 REC 返回。停止播放后等待尾音再结束录音。取消丢弃本次录音，满 5 分钟自动结束。
   - 离线渲染按工程 BPM 从头播放编曲一次，包含场景，忽略循环开关、临时排队和 Link 速度。可选 44.1 / 48 kHz 和 0–5 秒尾音。曲长最多 5 分钟，步数乘声部数最多 8 万。取消或离开导出页会丢弃结果，浏览器已开始的音频计算可能仍需时间释放。

## 工程恢复和试听

- 工程自动保存到 IndexedDB，首次打开会迁移旧工程并保留原 localStorage 数据。个人和演示工程分开保存。「更多」可导出上一份自动保存快照。遇到多标签页冲突时，请先导出当前 JSON 再刷新。
- 顶栏可撤销、重做最近 40 次编辑，键盘使用 Ctrl / ⌘ Z 和 Ctrl / ⌘ Shift Z。拖动滑杆合并为一次操作。刷新或导入后历史重置。撤销涉及声部结构或素材替换时会停止播放。
- TB-3PO 支持试听新句、按种子试听和试听变异，BB Gen 支持试听切片。用「听原句」「听候选」来回比较，选择「应用候选」写入。切换工具、停止或修改生成参数会退出试听。TB-3PO 原有的即时生成操作收在「直接写入」中。
- 欧几里得鼓轨可将当前 Pattern 长度内的节奏固化为手写步进。固化保留手工强弱、切分与连击，忽略临时试听和随机演奏结果。可一步撤销。

## 乐句对比与保护

- 在「轨道配合」「欧几里得重排」「TB-3PO」或「BB Gen」中按列对照原句和候选。每页 8 步，长句可直接跳到指定步段。点一列可查看该步内容，绿色突出变化，顶部金线标记锁定位置。听原句期间仍可应用刚才的候选。
- 在欧几里得鼓轨的「节奏分层」选择一个编排触发步，点「落点」锁住该位置。局部变异和轨道配合只选可行结果。不能保留已有落点的参数变更会显示冲突步号，并保留原值。落点锁不强制弱音概率命中。
- 鼓轨的分层依次展示聚集与旋转后的骨架、局部变异、手工覆盖、含宏位置的编排和当前循环的播放计算结果。停止时播放行仅供预估，重新开始会刷新概率种子。◆ 表示重音，分数表示切分，× 表示跳过，×N 表示连击。
- 303 在「编排」或预览中选择原句音符，分别锁定该步音高、重音或整组滑音。整组锁会沿滑音链跨越小节首尾，保留原位置和组内音符。重排冲突时可以恢复原句、调整参数或解锁。保护针对生成操作，仍可手写改音，删除音符会移除该步的锁。保护设置按 Pattern 和声部保存，可撤销。
- Break 沿用 BB Gen 的八个锚点，控制各位置保留原切片号的概率。点选预览列可检查素材库、切片编号、重触发和拉伸。

后续规划见 [分阶段改造 PRD](PRD-REFACTOR.md)。

## 现场演奏

在顶栏打开「演奏」，或进入 [合奏示例](#/euclidean-demo/perform)。点选 Kick、303 A 和 Break，播放后在 XY 板上拖动。X 控制欧几里得鼓轨的聚集和 303 滤波，Y 控制鼓轨末击连击和 Break 重触发。松手归零，开启「保持」可保留位置。聚焦演奏板后用方向键调节，Shift 加速，Home 或 Esc 归零。

- 每轨宏强度范围为 −100% 至 +100%，负值反向。手写鼓轨只参与时序调整。导致锁定落点消失的聚集变化不生效，拉伸切片不叠加重触发。
- Groove 的摆动最多延迟偶数步 33%，每轨偏移为一个十六分音符的 ±20%。小节起点不提前。周期调制按 4、8、16 或 32 步反复改变宏强度。宏、Groove、调制和每个声部均可单独旁路。
- 选择 1、2 或 4 小节并开始捕获。已播放时从下一完整小节起算。片段记录混音前的事件、重触发、时序和 303 截止频率，沿用工程音色及素材。静音、独奏和总音量仍由当前混音控制。跨片段滑音可能改变连接，界面会提示。
- 试听从片段开头开始，自动旁路现场调制。写入需选择 Pattern 并确认，会替换该段全部声部和生成设置、复位临时控制，支持一步撤销。捕获片段在写入前只存在于会话内，刷新或修改源编排会丢弃片段。离开演奏页会复位控制并取消未完成的捕获。
- 独立引擎可通过 `setPerformance()`、`resetPerformance()` 控制演奏。调用 `captureBars(1 | 2 | 4)` 启动捕获，通过 `getSnapshot().capture` 观察进度，完成后调用 `getCapture()`、`previewCapture()`、`writeCapture(target)` 或 `discardCapture()`。

## 本地运行

```sh
npm install
npm run dev
```

点击「播放」启动音频。步进按钮切换鼓击，「重音」模式为单步增加或取消重音。播放时选择其他 Pattern 会在下一小节切换。桌面可以用方向键在步进之间移动，按回车编辑，焦点在控件之外时按空格播放或停止。

- **鼓步编辑**。开启网格上方的「选步」，点击鼓步即可在「编排」里编辑，也可在「当前步进」下拉框直接选择。每步可独立切换重音、把起音推迟 ¼／½／¾ 格，并在本格剩余时长内安排至多 4 次连击。手写鼓轨和欧几里得鼓轨均支持，修改随 Pattern 保存，可单独试听。
- **欧几里得鼓轨**。选中鼓轨，在「编排」切到「欧几里得」，用循环步数、触发数和旋转实时写节奏。各轨共享十六分时钟，循环长度可不同。点击轨道或预览里已亮起的触发步可切换重音，菱形标出重音。旋转会一起移动重音，改步数或触发数时保留原落点上仍有触发的重音。切回手写会恢复原步进，欧几里得模式的「清空触发」会清除本段触发、手工设置及落点锁，保留手写序列。从右上角「更多」打开「欧几里得示例」，可听 16 步底鼓、13 步闭镲、手写军鼓、TB-3PO 和 BB Gen 一起演奏。
- **303 A／B**。选中任意一步，写入音符或休止，打开重音和滑音。滑音从当前音指向紧邻的下一步音符。每条贝斯可独立调音。打开「生成」页的 TB-3PO 可选六种音阶及音域，调整密度、重音和滑音。用「新贝斯线」换种子，用「按种子生成」复现，用「变异序列」在保留原句轮廓的同时变化一部分步进。可撤销该声部上一次生成、变异或清空。生成器按 [schwung-tb3po](https://github.com/charlesvestal/schwung-tb3po) 的行为实现，种子用于在 Web X0X 内复现。
- **303 欧几里得重排**。在「生成」展开「欧几里得重排」，用当前 Pattern 的长度和已有音符数生成触发位置。旋转改变落点，音高及重音按原来的时间顺序从第一处落点排入。只有下一格仍有音符时才保留滑音。点击「随鼓试听」可听整段合奏中的临时贝斯方案，旋转可边播边调。点击「写入重排」才更新工程，可以用「撤销」恢复，再回到「编排」逐步微调。
- **Break**。每条 Break 有 A／B 两个素材位，各自可保留内置循环或载入浏览器可解码的 WAV、MP3 等本地音频。每个文件至多 1.5 MB，解码时长为 0.32–20 秒。默认等分八片，也可独立设置八个起点。
- **BB Gen**。可选八分或十六分网格，调整重排、滚奏和八个拍位锚点。乐句最后一小节可加强过门并切到 B 素材。重触发支持 2／3／4／8／16／32 倍以及 Push / Drag。拉伸可占用后续切片格，可选倍率与移调。设置淡入淡出可软化切片边缘。生成器会用种子写入当前 Pattern；生成后可逐步修改或试听。行为参考 [mestela 的原始 BB Gen](https://github.com/mestela/schwung-breakbeat)。
- **声部**。用「添加声部」选择器乐，同一种可添加多次。从配置栏标题的「管理」换器乐或删除，在「音色」为单条鼓轨选择 808／909。「清空步进」只清空所选声部在当前编辑的 Pattern 中的步进。每条轨独立保存音色、混音和 Break 素材。换器乐会保留各 Pattern 中的触发位置，跨类型时将步进转换成新器乐使用的数据。
- **工程**。v1 至 v3 JSON 自动迁移。旧工程的全局鼓组会写入各条现有鼓轨，各轨保留原有步进和参数。v4 导出包含手写步进、各鼓轨的编排模式与欧几里得参数，以及自定义循环，可在另一浏览器直接恢复。

## 声部编辑器

| 页签 | 适用声部 | 操作范围 |
| --- | --- | --- |
| 编排 | 全部 | 当前声部和正在编辑的 Pattern。鼓轨在此选择手写或欧几里得。303 和 Break 点击网格中的一步后直接回到步进编辑。清空前会显示确认框，操作只作用于此页所示的编排。 |
| 生成 | 303、Break | 写入页首标明的 Pattern。生成参数随该声部保存。BB Gen 的生成、重排、锚点和拉伸等参数按任务组织成卡片。 |
| 音色 | 全部 | 当前声部，所有 Pattern 共用。808／909 只影响所选鼓轨。 |
| 素材 | Break | 当前声部，所有 Pattern 共用。A／B 可分别载入循环、试听切片和设置起点。 |

声部标题旁提供试听、静音、独奏和「管理」。换器乐和删除分别打开确认窗口。编辑器恢复该声部上次使用的可用工具，首次编辑时打开「编排」。生成器草稿按工具、声部和 Pattern 在当前会话内保留。桌面分屏将模块卡片横向排列，超宽时可用方向按钮或滚动浏览。展开编辑器后卡片自动换行，移动端改为竖排。

`src/inspector/tools.tsx` 注册工具及适用声部，`TrackEditor.tsx` 统一处理导航、编排范围与表单草稿。工具通过 `DrumMachine` 的公开接口读写工程。布局和接入规则见 [工作区 PRD](PRD-UI-WORKSPACE.md)。

`npm test` 验证声部隔离与旧工程迁移，`npm run lint` 检查源码，`npm run build` 生成可静态部署的 `dist/`。React Router 在浏览器内切换页面。静态服务器只需提供构建产物，URL 中 `#` 后的路径由前端处理，刷新和直接分享链接无需配置服务器重写。

| 地址 | 页面 |
| --- | --- |
| `/#/` | 步进鼓机，站点根地址也会打开此页 |
| `/#/perform`、`/#/euclidean-demo/perform` | 个人工程和示例的现场演奏页 |
| `/#/euclidean-demo` | 独立的欧几里得合奏示例，与个人工程分别保存 |
| `/#/track/:trackId`、`/#/euclidean-demo/track/:trackId` | 对应工程中的全屏声部编辑器 |
| `/#/studio/song`、`/#/studio/mixer`、`/#/studio/export` | 编曲、混音和 WAV 导出，示例可用 `/euclidean-demo/studio/` 前缀 |
| `/#/studio/library` | 本机个人工程库 |
| `/#/engine` | 引擎示例，可试听、载入工程、播放 Pattern 或编曲和改步 |

路由集中在 `src/AppRoutes.tsx`。切换工程与示例时会停止离开页面的播放。在同一工程中切换网格与声部编辑器时继续播放。旧的 `host.html` 链接会跳转到引擎示例路由。

## Ableton Link

macOS 本机 Bridge 连接同一网络内的 Link 乐器。Web X0X 加入共享的 BPM 和拍点，可从任一设备调整会话 BPM。各设备独立启停。鼓机点播放后在下一个可安全调度的 4 拍边界从当前 Pattern 起拍，随后可照常排队切换 Pattern。会话速度与工程保存的 BPM 分开。断开 Link 后恢复工程 BPM。

首次启动需要 Node.js、CMake 3.18 以上和 C++17 编译器。

```sh
npm ci
npm run build
npm ci --prefix link-bridge
cmake -S link-bridge -B link-bridge/build -DCMAKE_BUILD_TYPE=Release
cmake --build link-bridge/build --target web-x0x-link --parallel
npm --prefix link-bridge start
```

1. 打开 [Web X0X 本机版](http://127.0.0.1:17373/)，点击播放栏的「Link」，在浮层里选择「连接 Link」。
2. 在 Ableton Live 或其他乐器中打开 Link。浮层会显示连接状态、会话 BPM 和发现的其他 Link 设备数量。
3. 点击 Web X0X 的播放键等小节入拍。连接时修改 BPM 会广播给会话。

Bridge 的 HTTP 和 WebSocket 服务只监听 `127.0.0.1:17373`。线上 GitHub Pages 地址也可以尝试连接同一台电脑的 Bridge，浏览器可能请求本机网络权限。演奏时建议先用上述本机页面和前台 Chrome。静态站直接启动仍可独立使用。构建会拉取 Ableton Link 4.1.1，也可以通过 `-DABLETON_LINK_SDK=/path/to/link` 指向已取齐子模块的 SDK。分发 Bridge 之前请按 [Ableton Link 的 GPLv2+ 或专有许可](https://github.com/Ableton/link#license) 确定采用的许可。

独立宿主可用 `engine.setBeatClock(clock)` 接入外部时钟。时钟的 `read()` 返回 `{ beat, bpm, performanceTime }`，其中 `performanceTime` 与宿主页面的 `performance.now()` 同源且单位为毫秒。调用 `setBeatClock()` 恢复内部时钟。

## 部署

线上版本见 [Web X0X](https://lenuxo.github.io/web-x0x/)。推送到 `main` 会运行 [GitHub Pages 工作流](.github/workflows/pages.yml)，使用 Node.js 24 安装锁定的依赖，检查、测试和构建后发布 `dist/`。

## 复用引擎

TypeScript 宿主可从 `src/engine/index.ts` 导入类型和引擎。构建后的 `dist/engine/drum-machine.js` 是可独立部署的浏览器 ES 模块。

```js
import { DrumMachine } from './engine/drum-machine.js'

const engine = new DrumMachine() // 也可传入工程 JSON 解析后的数据
const unsubscribe = engine.subscribe(() => console.log(engine.getSnapshot()))

document.querySelector('#play').addEventListener('click', () => {
  engine.play().catch(console.error)
})

// 结束使用时调用 unsubscribe() 和 await engine.dispose()。
```

- 通过用户手势调用 `prepare()`、`play()` 或 `triggerVoice()`，浏览器才会启用音频。
- `setStep(pattern, voice, index, hit)` 使用从 0 起算的步号。普通音可用 `{ kind: 'drum', velocity: 0.72 }`，重音可用 `velocity: 1`，使用 `null` 清除步进。
- 贝斯步进使用 `{ kind: 'bass', note: 36, accent: false, slide: false }`，音高采用 MIDI 24–95。切片步进使用 `{ kind: 'break', slice: 0, repeats: 2 }`，切片编号为 0–7，可选 `bank: 'B'`、`rhythm: 'push' | 'drag'` 或 `stretch: { rate, slots, pitch }`，其中 `slots` 为占用的十六分步数。调用 `previewBass()` 或 `previewBreak()` 可试听。`generateBass()` 支持指定种子及 `{ freshSeed: true }`，`mutateBass()` 局部修改已有贝斯线，`undoBass()` 恢复上一次写入的步进。`generateBreak()` 也接受可复现的种子。
- `getEuclideanBassLine(pattern, voice, rotation?)` 读取 303 重排草稿，`rearrangeBassEuclidean(pattern, voice, rotation?)` 将草稿写入工程并支持 `undoBass()`。`setBassEuclideanPreview(pattern, voice, rotation?)` 在播放时临时试听该段该轨，用 `clearBassEuclideanPreview(pattern, voice)` 或 `stop()` 结束试听。
- `setBreakSample({ name, base64 }, trackId, bank)` 校验并载入 A 或 B 的本地音频，传入 `null` 恢复内置循环。用 `setBreakMarkers(trackId, bank, markers)` 设置八个百分比起点，传入 `null` 恢复等分。底层解码和播放由引擎负责。
- 用 `addTrack(instrument, kit?)` 获得新的声部 ID，再用 `setInstrument(trackId, instrument)` 或 `removeTrack(trackId)` 管理声部。`setKit(trackId, kit)` 只更改指定鼓轨。`listVoices()` 和 `listParameters(trackId)` 返回稳定 ID 与参数描述。用 `setParameter()` 和 `setMix()` 设置音色、静音和独奏。
- `setTrackSequenceMode(patternId, trackId, 'euclidean')` 启用欧几里得模式，使用 `'step'` 切回手写。`setEuclidean(patternId, trackId, { steps, pulses, rotation })` 更新参数，`getEuclideanCycle()` 读取布尔循环，`getTrackPlayhead()` 读取从 0 开始的当前本地步号。`setEuclideanAccent(patternId, trackId, step, accented)` 对旋转后的触发步设置重音，`getEuclideanAccents(patternId, trackId)` 返回旋转后的重音步号，两者从 0 起算。两种模式由同一个播放时钟调度。
- `setSong({ sections, seed, loop })` 设置编曲。段落包含 `pattern`、`repeats` 和可选的 `scene`，后者可由 `snapshotScene()` 生成。用 `playSong(0)` 起播，`queueSection(index)` 排队，`queueSection(null)` 取消。段落索引从 0 开始。
- `await engine.renderSong(48000, 2, signal)` 返回含 `blob`、`rate`、`frames` 和 `peak` 的结果。实时录音使用 `await engine.record(onLimit)` 取得录音器，宿主在达到时限时调用录音器的 `stop()`，取消调用 `stop(true)`。导入外部文件可先 `await validateImport(value)`，再用 `loadProject()` 加载。
- `getSnapshot()` 返回播放状态、当前步和待切换的 Pattern。用 `loadProject()` 与 `exportProject()` 管理可序列化的工程数据。具体方法与类型见 `src/engine/index.ts`。
- 引擎为前台演奏设计。中断后从当前 Pattern 的第 1 步重新播放。

开发范围见 [PRD](PRD.md)。
