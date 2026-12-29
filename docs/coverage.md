# 一起听写回归覆盖

对照[产品需求](PRD.md)和[界面交互](UI.md)。运行方式和可选专项见[测试与验收](testing.md)。用例名称以[本仓基线](../tests/regression/baseline.json)为准。

L0 在干净副本检查语法、重新构建并逐字节比对客户端与服务端产物。L1 检查规则和状态。L2 用模拟宿主验证交互，实际执行 npm pack、核对 SHA-512、安全解包后[检查清单与资源](../tests/regression/checks.py)，[加载包内入口](../tests/regression/entry.mjs)核对活动插槽、快捷键和服务声明。不调用线上服务。

| 需求 | 可复验的用例 | 核对重点 |
| --- | --- | --- |
| 文字去向和麦克风 | [听写](../tests/dictation.test.mjs) | 沿用同一接收方的授权，区分模型与提供方。存储失败仅在本次运行复用。取消后立即释放迟到音轨 |
| 活动范围 | [听写](../tests/dictation.test.mjs) | 更新仅限本轮，保留前后文和引用，拒绝跨引用与跨行选区。Esc 恢复原选区，手改优先 |
| 原文和恢复 | [听写](../tests/dictation.test.mjs) · [会话](../tests/session.test.mjs) | 收尾不显示原文，整理满 2 秒才可选原文。窄窗恢复后释放普通命令。停止与整理分开，原文优先后拒收迟到结果。按钮与 Ctrl+Z 一次恢复。手改、发送、切会话、其他操作改稿后旧恢复失效 |
| 后台听写 | [草稿与单轮测试](../tests/dictation.test.mjs) · [隔离回放](../tests/harness.py) | 切走后按片段合并、原范围回填、停止和恢复、空录、超时与设备中断、版本和附件冲突。真实窗口与模拟事件的区别见[专项验收](testing.md#后台听写验收) |
| 音频与中断 | [队列](../tests/audio-sender.test.mjs) · [会话](../tests/session.test.mjs) | 尾帧顺序、取消、持续积压、重复停止、空录、无路由及中断保护 |
| 八语言 | [资源测试](../tests/locales.test.mjs) | 字典、占位符、源码引用、已知错误、快捷键与本仓元数据 |

真实识别与进程恢复另见 [ASR](../tests/asr.test.mjs) 和 [常驻进程](../tests/resident.test.mjs)。[DSH Web 回放](../tests/harness.py)可检查首次确认、连续启动、延迟提供原文、整理截断、重载、权限异常、下载和八语言切换。下载分支用模拟响应，硬件麦克风、网络续传、桌面快捷键冲突和真实模型保真度另验。
