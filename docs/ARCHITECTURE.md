# 本地听写 · 架构与决策

[产品与交互](PRD.md) · [开发与排障](MAINTENANCE.md)

插件通过 DSH 的输入框插槽、双向流和现有模型服务完成听写。客户端持有草稿写入权，位于同一台设备的 Host 管理录音和文本请求，独立进程运行 X-ASR。宿主本体无需修改。

## 已采纳的架构决策

| 编号 | 采用方案 | 理由 |
| --- | --- | --- |
| ADR-0001 | `inputActions.insertText` 局部替换，CSS Highlight 标记整段 | 保留原生编辑、引用和换行。临时样式不写入草稿。接受宿主多步撤销 |
| ADR-0002 | X-ASR-zh-en 160 ms，原始 FP32，CPU 单线程，贪心解码，自适应收尾 | 量化改变了部分样本的文字。单线程可实时运行，按尾部静音决定补帧能减少计算并保护尾字 |
| ADR-0003 | 停止并排空识别后，复用当前会话模型，以一条英文提示词整理全文 | 后文可以更正前文。完整语境交给模型判断，避免分句请求、手工词表和规则校验 |
| ADR-0004 | 同机 Host 异步预热，常驻一个识别进程，每轮新建解码流和 VAD | 避免反复加载权重，隔离每轮音频。预热、故障恢复与开麦分开 |

## DSH 接口

| 插件入口 | 宿主接口与责任 |
| --- | --- |
| [插件清单](../package.json) · [Host 配置](../cordis.patch.yml) | 定义客户端入口、平台和 Host 装载方式。客户端依赖会话输入组件 |
| [客户端](../client/dictation.ts) · [控件](../client/controls.ts) | `slots.register` 向 `conversation.input.activity` 单槽注册，优先级 −10。`shortcuts.register` 注册 `dictation.toggle`。用 `useInput`、`locked` 判断输入状态 |
| [草稿](../client/draft.ts) | `captureInsertion()` 捕获范围和 `draftRev`。`insertText` 写入前核对版本和预期内容，DOM Range 只负责显示 |
| [共享协议](../contract.ts) · [Host](../host/session.ts) | `remote.$mount` 对接 `TypertRemoteService`。`dictation/listen` 绑定会话资源，`sessionQuery.observeSession` 确认会话 |
| [文本整理](../host/cleanup.ts) | 客户端从 `modelDirectories` 读取当前选择。Host 用活动 Agent 或会话投影复核，通过 `llm.prepareCall` 发起辅助请求，不创建会话回合 |

### 本机与权限

`POST /dictation/local` 复用宿主 HTTP 服务，只检查模型、处理用户确认的下载或签发一次性票据。校验本机回环地址、Host、来源和 owner，拒绝转发。桌面端由宿主检查渲染器来源并注入凭据，隔离 Web 要求同源。双向流在同一 Host 核销票据并复核身份。音频不经过下载接口。

[模型准备](../host/setup.ts) 按[固定清单](../host/model.json)续传到 `.part`，校验后改名。[常驻管理](../host/resident.mjs) 共享加载任务。每个 Host 同时只接纳一轮听写。取消只释放本轮状态，等重置确认再开放下一轮。已加载进程崩溃时允许有限恢复，停用插件时销毁进程。

## 一次听写的消息顺序

协议字段和时间常量以 [contract.ts](../contract.ts) 为准。下表描述 v4 的处理顺序。

| 阶段 | 客户端与 Host 的约定 |
| --- | --- |
| 建立 | Host 返回 `ready`。客户端检查协议版本和发送窗口，先发 `provider / model / context`，再开始采集 |
| 实时识别 | [采集](../client/capture.ts) → [发送队列](../client/audio-sender.mjs) → Typert → [本机 worker](../host/worker.mjs) → [识别器](../host/asr.mjs)。上行 `seq / pcm`，下行累计 `ack` 和变化的 `partial` |
| 主动停止 | 客户端关麦，发送 `stoppingAt`，交付尾帧并排空待发队列，随后发送 `audioEnd`。控制通道保持开放，仍可通知 `routeAvailable` 变化 |
| 本地排空 | worker 补静音、调用 `inputFinished()` 并解码到没有待处理样本。收到 worker 的 `done` 后，Host 才按片段编号拼接最新文本 |
| 整段定稿 | 对非空全文最多整理一次。Host 向客户端发送至多一个整段 `commit`，随后 `done`。回退时 `fallback` 为真，空录直接结束 |
| 取消或中断 | 撤销写入权，终止采集、双向流和在途整理。按录音 ID 隔离迟到结果。取消无需补发音频或调用整理 |

**两层 `commit` 含义不同。** X-ASR 的 0.8 秒静音端点只切换内部片段。worker 的 `partial` 和 `commit` 都用来更新 Host 的片段表。即使修订为空也要记住最新版本，防止旧字重新出现。Host 只向客户端推送实际变化，最后的空片段不能清掉前文。只有 Host 发出的整段 `commit` 才能结束淡显。

### 草稿坐标

DSH 的插入范围使用 UTF-16 偏移。每个引用按一个 U+FFFC 占位，换行按一个位置计。不能用展开了引用的剪贴板文本换算坐标。实时更新按片段旧长度替换，整段写回按**替换前**的总长度定位终点。内容相同只校验并移除高亮。DOM 重建后按文本节点重算 Range，卸载时清除观察器和临时样式。

### 整理边界

开始时截取光标两侧各最多 100 个字符及最近可见问答，合计最多 800 个 UTF-16 代码单元。这个限制只用于参考语境。完整口述单独传入，提示词只在 [cleanup.ts](../host/cleanup.ts) 维护。

开始时未绑定模型就全程本地转写。目录暂时不可用时继续识别，排空前恢复同一选择仍可整理。若已在整理则中止并保留原文。确认提供方或模型改变就结束本轮，禁止改投。请求前后都复核路由。仅接收正常结束的非空完整正文，超时、截断或请求出错都保留原转写。
