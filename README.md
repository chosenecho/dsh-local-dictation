# <img src="./icon.svg" width="36" height="36" alt=""> 本地听写 · Local Dictation

[English](README.en.md) · [最新版本](https://github.com/chosenecho/dsh-local-dictation/releases/latest) · [更新记录](CHANGELOG.md) · [反馈问题](https://github.com/chosenecho/dsh-local-dictation/issues)

在 DeepSeek Harness（DSH）的会话输入框里按 `Ctrl+M` 开始听写。X-ASR 在本机实时出字，你可以随时停顿、改口、继续说。**主动停止后，当前会话模型才会整理整段口述。** 草稿可以继续编辑，插件不会自动发送消息。

支持 **Windows x64** 上的 DeepSeek Harness Desktop `0.3.0-rc.1` 至 `0.3.0-rc.5`，已在 `0.3.0-rc.4` 上试用。可听写普通话、英语和中英混合内容，插件控件使用中文。

**项目文档**　[产品需求](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/PRD.md) · [UI 交互规范（v0.2.2）](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/UI.md) · [架构与技术决策](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/ARCHITECTURE.md) · [开发与排障](https://github.com/chosenecho/dsh-local-dictation/blob/main/docs/MAINTENANCE.md)

## 安装

已添加[一起试试索引](https://chosenecho.github.io/dsh-plugin-index/index.json)的用户，刷新「发现」后搜索「本地听写」即可，无需重复添加索引。

1. 在 DSH 的「插件」中启用实验性功能「自定义插件索引」。
2. 打开「发现」→「添加索引源」，粘贴下方的独立索引地址。
3. 搜索「本地听写」，核对来源为 `ChosenEcho/dsh-local-dictation`，安装并启用。

```text
https://raw.githubusercontent.com/ChosenEcho/dsh-local-dictation/main/index.json
```

也可以在 DSH 的插件安装入口使用 Git 地址安装指定版本。

```text
git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.2.3
```

**首次使用**时点击麦克风，按提示下载约 **615 MB** 的 [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) 模型。模型就绪后再次点击麦克风，按系统提示授权。安装依赖和下载模型需要联网，之后可离线转写。

## 使用

仅转写时直接开始。使用会话模型整理时，同一提供方和模型只需确认一次，重启后仍然有效。若需下载语音模型，可在下载时一并确认。

整理超过 2 秒可选「使用原文」保留整段转写。按 Esc 可撤回本轮听写。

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

本地集成测试 `npm.cmd run test:asr` 还需要已下载的模型和测试录音。仓库不分发模型权重或录音。

---

由 ChosenEcho 维护的第三方插件 · [MIT 许可证](LICENSE) · [模型与依赖的第三方许可](THIRD-PARTY-NOTICES.md)
