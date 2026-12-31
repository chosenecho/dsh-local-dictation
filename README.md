<p align="center"><img src="icon.svg" width="88" alt="一起听写图标"></p>

# 一起听写 · Dictate Together

在 DeepSeek Harness（DSH）里边说边看本机转写。主动停止后，你确认的整理模型会把口述整理成草稿，何时发送由你决定。

「听写整理」默认使用 DSH 的辅助模型。可在「插件 → 一起听写 → 设置」改为主模型或指定模型。开麦前请核对接收方：它可能与对话使用的提供方不同。录音期间修改整理设置只影响下一轮。

[一起试试](https://github.com/ChosenEcho/try-together) · [数据与隐私](https://github.com/ChosenEcho/try-together/blob/main/document/privacy.md) · [常见问题](#常见问题) · [反馈问题](https://github.com/ChosenEcho/try-together/issues/new/choose) · [English](README.en.md)

## 先试一次

1. 在会话输入框点麦克风。首次使用按提示下载约 **615 MB** 的 [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en)。若提示「下载并启用整理」，先核对接收文字的提供方和模型。校验完成后再点麦克风，按系统提示授权。
2. 说“先用 Python……不对，还是用 Rust 吧。先别改文件。”停顿时半透明的转写仍留在输入框里。
3. 再点麦克风或在输入框按 `Enter` 停止。整理后的草稿可能是“还是用 Rust 吧。先别改文件。”等文字恢复正文颜色，核对后自行发送。

[周末读书会实机示例](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写) · [下载 21 秒演示](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice.mp4)　合成语音，本机识别，脚本整理。

[![一起听写 · 本地识别口述](https://raw.githubusercontent.com/ChosenEcho/try-together/main/document/showcase/voice-text.png)](https://github.com/ChosenEcho/try-together/blob/main/document/showcase/README.md#一起听写)

<a id="安装"></a>

## 安装与升级

[让 AI 安装](https://github.com/ChosenEcho/try-together/blob/main/document/install-ai.md)

本分支基于一起听写 `0.6.0`，适配 **Windows x64** 上的 DeepSeek Harness `0.4.1-alpha.1`（Cordis `4.3.1-alpha.1`）。该适配尚未发布，兼容范围见[包清单](package.json)。安装依赖和首次下载语音模型需要联网。

**升级提醒**　切换会话或最小化窗口后，麦克风会继续录音。离开前如需关麦，请先点停止。升级后首次听写请核对整理模型的提供方和名称。

- **同名升级**　更新插件后完全退出并重启 DSH。首次从 0.4.1 或更早版本升级时，若 DSH 先移除了旧包中的模型，可能需要再下载一次。可提前[备份模型](#备份模型)。
- **从「本地听写」迁移**　从 0.3.0 起包名已变，旧包 `dsh-local-dictation` 不会自动升级。先备份模型，停用并卸载旧包，重启 DSH，再安装新包并重启。**不要并装。** 保留同一 DSH 配置和站点存储，可沿用有效的整理授权和 `dictation.toggle` 改键。

<a id="使用"></a>

## 使用方法

打开「插件 → 一起听写 → 设置」选择润色档位。轻度保留说话方式，只修正标点和明显错误。中度（默认）去掉多余的语气词和重复，理顺句子。重度可以合并相关要点、重新分段，保留原意和细节。选择自动保存在本机，从下一轮听写生效。停止后只整理一次，结果仍由你检查和发送。

| 操作 | 结果 |
| --- | --- |
| 点麦克风或按 `Ctrl+M`（以 DSH 改键为准） | 从光标处开始。若选中单行纯文本，首批文字替换选区 |
| 停顿、改口、继续说 | 本机实时更新转写，停顿不会触发整理 |
| 再点麦克风、按 `Ctrl+M` 或在输入框按 `Enter` | 关麦并补齐尾字，最多整理一次。整理满 2 秒后可点「使用原文」，忽略迟到的整理结果 |
| 定稿前按 `Esc` | 撤回能安全定位的本轮文字并尽可能恢复原选区。手动编辑会停止自动写入 |

若整理改动了文字，点「恢复原文」或在草稿中按一次 `Ctrl+Z` 可恢复本轮完整转写。手改、发送、切会话、开始下一轮或用另装的「一起说清」改稿后，恢复入口失效。

### 后台听写

在会话 A 开始听写后，切换应用、最小化窗口或转到会话 B 时，麦克风将继续采集。**整轮文字只写入 A 的草稿，不会自动发送。** 离开前如果不想继续录音，请先点停止。在 B 中更换模型或修改整理设置不会停止 A 的录音，也不会把本轮改投给 B 的模型或其他模型；若无法复核 A 启动时的主模型或已授权的整理接收方，只保留本机转写。整理仍由 A 启动时已授权的整理接收方完成。

在 B 中可以照常打字、按 `Enter` 发送消息。点麦克风原位置的停止键或按听写快捷键即可结束 A 的听写。回到 A 查看转写或整理结果。如果原草稿或附件已经变动，保留你的修改，本轮未写回的文字不会覆盖原稿。刷新页面或退出 DSH 会关麦，未写回的文字不会跨重启保留。

<a id="隐私与离线使用"></a>

## 数据与隐私

- **音频留在本机。** 插件不保存录音，不在日志中记录转写或参考语境。草稿由 DSH 管理。
- **云端整理会发送文字。** 经确认后，主动停止并补齐尾字时，启动听写时原会话已授权的整理接收方（提供方和模型）会收到完整转写、整理提示词和参考语境。语境取自开始时光标两侧的草稿和原会话近期可见问答，合计最多 800 个 UTF-16 代码单元。切换会话不会把其他会话的内容交给整理模型，也不会把本轮改投给其他模型。若使用远程模型，可能产生费用。即使还没发送聊天消息，按 `Esc`、使用或恢复原文都无法收回已发给模型的内容。
- **整理授权与麦克风权限分开。** 插件按提供方和模型组合在 DSH 站点的 `localStorage` 记住确认，切会话或重启后可复用。新组合需确认，存储不可写时仅本次运行有效。与下载一起确认时，校验成功才记住选择。

<a id="模型与资源"></a>

### 备份模型

1. 结束听写或取消下载，完全退出 DSH。0.4.2 起默认位置为 `$DSH_HOME/voice-input-together/models/X-ASR-zh-en/160ms/`（`DSH_HOME` 默认为 `~/.dsh`）。旧版默认位置为插件内的 `models/X-ASR-zh-en/160ms/`。已设置 `DSH_DICTATION_MODELS` 时沿用指定目录。
2. 将目录内已有文件连同未完成的 `.part` 复制到插件目录外的可写目录，例如 `D:\DSHModels\160ms`。完整模型有 `encoder-160ms.onnx`、`decoder-160ms.onnx`、`joiner-160ms.onnx` 和 `tokens.txt`。
3. 如需自定义位置，将 Windows 用户环境变量 `DSH_DICTATION_MODELS` 设为直接包含这些文件的目录，再启动 DSH。指定目录后跳过自动迁移。

## 卸载与回退

**卸载前先[备份模型](#备份模型)**，再打开 DSH，停用并卸载插件，重启 DSH。回退到「本地听写」时，卸载新包并重启后再装 [0.2.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.3)，装好后再次重启。

卸载后独立缓存和站点授权可能仍在。若不再复用模型，确认没有其他安装使用该目录后，再删除对应模型文件、`.part` 和自设的环境变量。保留个人配置和其他站点数据。

## 常见问题

**为什么停麦后只有原文？能离线用吗？**

模型下载好后可离线转写。开始时没有可用的整理接收方，本轮只转写，之后也不会补发。整理超时或返回不完整时保留原文，不切换服务。要离线整理，请在「插件 → 一起听写 → 设置」提前选好能在本机离线运行的模型。

**升级后又提示下载怎么办？**

启动时会自动迁移插件目录中仍在的有效模型文件。若旧包已被删除，可将备份复制到默认模型目录，或按提示重新下载。后续升级会复用独立目录中的模型。

**还没开麦，为什么占内存？**

DSH 启动时会预加载已就绪的 X-ASR，用 CPU 运行 FP32 模型并常驻内存。预加载不会打开麦克风。停用插件或完全退出 DSH 可释放资源。

**切换界面语言能改变识别语言吗？**

识别支持普通话、英语和中英混合，整理保留口述语言。界面跟随 DSH，支持中、英、日、西、法、德、俄、葡八种语言，切换时无需重启听写。

[反馈问题](https://github.com/ChosenEcho/try-together/issues/new/choose)时请注明插件和 DSH 版本、出错阶段、提示及复现步骤。请用虚构例句，勿附录音、真实草稿、对话或凭据。

<a id="从源码构建"></a>

## 开发与维护

[文档索引](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/README.md) · [产品需求](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/PRD.md) · [UI 交互规范](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/UI.md) · [架构与技术决策](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/ARCHITECTURE.md) · [开发与排障](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/MAINTENANCE.md) · [更新记录](CHANGELOG.md) · [最新版下载](https://github.com/ChosenEcho/dsh-local-dictation/releases/latest)

仓库和发布包已含构建产物。开发时在 Windows x64 上使用 Node.js 24 和 npm，在仓库根目录运行以下命令。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

完整回归在 Git 工作树根目录运行 `npm.cmd run regression`，需要 Python 3.12 和 PyYAML，见[测试说明](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/testing.md)。本地识别测试 `npm.cmd run test:asr` 另需自行准备模型和测试录音，仓库不分发这两项。

由 ChosenEcho 维护的第三方插件 · [MITNC-1.1（No Capture）](LICENSE) · [模型与依赖的第三方许可](THIRD-PARTY-NOTICES.md)
