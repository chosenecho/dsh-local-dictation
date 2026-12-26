# <img src="./icon.svg" width="36" height="36" alt=""> 一起听写 · Dictate Together

[English](README.en.md) · [最新版下载](https://github.com/chosenecho/dsh-local-dictation/releases/latest) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/chosenecho/dsh-local-dictation/issues)

在 DeepSeek Harness（DSH）的会话输入框里按 `Ctrl+M` 开始听写。X-ASR 在本机实时出字，你可以随时停顿、改口、继续说。**主动停止后，当前会话模型才会整理整段口述。** 草稿可以继续编辑，插件不会自动发送消息。

当前源码支持 **Windows x64** 上的 DeepSeek Harness Desktop `0.3.0-rc.1` 至 `0.3.0-rc.5`，已在 `0.3.0-rc.4` 上试用。可听写普通话、英语和中英混合内容。

**界面语言**跟随 DSH 设置，支持中文、英语、日语、西班牙语、法语、德语、俄语和葡萄牙语。切换界面语言无需重新开始听写。整理时保留口述语言。

**项目文档**　[文档索引](docs/README.md) · [产品需求](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/PRD.md) · [UI 交互规范](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/UI.md) · [架构与技术决策](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/ARCHITECTURE.md) · [开发与排障](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/MAINTENANCE.md)

## 安装

**一起听写从 0.3.0 起使用新包名 `dsh-voice-input-together`。** 旧版「本地听写」(`dsh-local-dictation`) 不会自动升级，请勿并装。

- **安装已发布版**　在 DSH 的[一起试试索引](https://chosenecho.github.io/dsh-plugin-index/index.json)搜索「一起听写」，核对来源为 `ChosenEcho/dsh-local-dictation`。也可单独使用下面的固定版本地址，二选一。
- **迁移与回退**　先备份旧插件目录内的模型文件和未完成的 `.part`，建议按下文配置独立缓存。先停用并卸载旧包，重启 DSH 后再安装新包。回退时先停用并卸载新包，再安装[旧版 0.2.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.3)。保留同一 DSH 配置和站点存储即可沿用有效授权及 `dictation.toggle` 改键。不要清理授权或覆盖个人配置。

```text
git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.3.0
```

**首次使用**时点击麦克风，按提示下载约 **615 MB** 的 [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) 模型。模型就绪后再次点击麦克风，按系统提示授权。安装依赖和下载模型需要联网，之后可离线转写。

## 使用

听写只有转写后整理这一条流程。按 DSH 实际改键启停。下载和整理可一次确认，校验成功后再主动开麦。同一提供方和模型确认一次即可，换会话、重启和切回都可复用。无法写入本机存储时会提示授权仅本次运行有效。换接收方需重新确认。

整理满 2 秒仍未完成时可点「使用原文」。整理确实改写后，点「恢复原文」或在草稿按一次 `Ctrl+Z`，只还原本轮完整转写。手改、发送、换会话或开始新一轮后失效。定稿后可主动使用一起说清，澄清改稿也会使旧恢复失效。两者独立安装。

| 操作 | 输入框中的变化 |
| --- | --- |
| 点击麦克风或按 `Ctrl+M` | 从光标位置开始。若选中单行纯文本，首批文字会替换选区 |
| 说话、停顿或改口 | 转写实时更新，整段保持半透明。停顿不会触发整理 |
| 再次点击、按 `Ctrl+M` 或 `Enter` | 关麦并补齐尾字，整段整理一次。文字恢复正文色后，可编辑并自行发送 |
| 录音或整理中按 `Esc` | 取消本轮，撤回能安全定位的听写文字，保留手动修改 |

**口述示例**　“先用 Python……不对，还是用 Rust 吧。先别改文件。”

**可能的草稿**　“还是用 Rust 吧。先别改文件。”

## 隐私与离线使用

- **音频留在本机。** 插件不保存录音，不在日志中记录转写或参考语境。DSH 按原有机制管理草稿。
- **使用远程会话模型时，停止后会向该模型发送完整转写、整理提示词和必要语境，可能产生用量。** 语境取自当前会话最近可见的问答和光标两侧原稿，合计最多 800 个 UTF-16 代码单元。取消无法收回已发送的文字。
- **全程离线**需要提前下载语音模型并选择可离线运行的会话模型。整理模型不可用、超时或输出不完整时，插件保留原转写，不改用其他服务。

## 模型与资源

插件使用 CPU 和原始 FP32 权重。模型就绪后，DSH 启动时会在后台预加载 X-ASR 并常驻内存。预热不会打开麦克风。停用插件或完全退出 DSH 可释放资源。

模型默认保存在插件目录的 `models/X-ASR-zh-en/160ms`。如需跨版本复用，可在启动 DSH 前将 `DSH_DICTATION_MODELS` 设为存放四个模型文件的可写目录。

## 从源码构建

Git 仓库和发布包均包含构建产物，安装用户可以跳过本节。开发时在 Windows x64 上使用 Node.js 24 和 npm，从仓库根目录运行以下命令。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

默认回归在 Git 工作树根目录运行 `npm.cmd run regression`。需要 Python 3.12 和 PyYAML，详见[测试说明](https://github.com/ChosenEcho/dsh-local-dictation/blob/main/docs/testing.md)。

本地集成测试 `npm.cmd run test:asr` 还需要已下载的模型和测试录音。仓库不分发模型权重或录音。

---

由 ChosenEcho 维护的第三方插件 · [MIT 许可证](LICENSE) · [模型与依赖的第三方许可](THIRD-PARTY-NOTICES.md)
