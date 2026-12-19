# 本地听写 · Local Dictation

在 DeepSeek Harness 的会话输入框里直接说话。X-ASR 在本机实时转写，停顿时可以继续想、继续说。点击停止后，当前会话模型结合上下文把这次口述整理成一份可编辑的草稿。**插件不会自动发送消息。**

[English](README.en.md) · [下载发布包](https://github.com/ChosenEcho/dsh-local-dictation/releases/latest) · [更新记录](CHANGELOG.md)

适用于 **Windows x64** 的 DSH 桌面端，已在 DSH `0.3.0-rc.4` 上试用。支持普通话、英语和中英混合口述。插件控件使用中文。

## 安装

1. 在 DSH 的「插件」中启用实验性功能「自定义插件索引」。
2. 打开「发现」→「添加索引源」，粘贴下面的地址。
3. 搜索「本地听写」，核对来源为 `ChosenEcho/dsh-local-dictation`，确认安装并启用。

```text
https://raw.githubusercontent.com/ChosenEcho/dsh-local-dictation/main/index.json
```

已添加[一起试试索引](https://chosenecho.github.io/dsh-plugin-index/index.json)的用户刷新索引即可，两个来源任选其一。也可以在 DSH 的插件安装入口使用 Git 来源。

```text
git+https://github.com/ChosenEcho/dsh-local-dictation.git#v0.1.0
```

首次点击麦克风时，按提示下载约 **615 MB** 的 [X-ASR-zh-en](https://huggingface.co/GilgameshWind/X-ASR-zh-en) 模型。文件通过校验后再次开始听写，按系统提示允许使用麦克风。安装插件需要联网获取依赖，已准备好的语音识别可离线使用。

## 使用

| 操作 | 效果 |
| --- | --- |
| 点击麦克风或在输入框按 `Ctrl+M` | 从光标位置开始听写。选中单行纯文本时，首批文字会替换选区 |
| 说话或停顿 | 本地实时出字，整段半透明。停顿不会触发润色 |
| 再次点击、按 `Ctrl+M` 或按 `Enter` | 关麦并补齐尾字，整段整理一次。文字恢复正文色后可编辑并自行发送 |
| 录音或整理中按 `Esc` | 取消本轮，撤回能安全定位的听写文字。手动修改优先 |

例如，先说“先用 Python”，停顿后补充“不对，还是用 Rust 吧，先别改文件”。整理结果可以是“还是用 Rust 吧。先别改文件。”

## 数据与资源

- 音频只在麦克风所在的设备上识别。插件不保存录音，不在日志里记录转写和参考语境。写入输入框的文字受 DSH 原有草稿机制管理。
- **当前会话使用远程模型时，停止后会向该模型发送本次完整转写、固定提示词和必要语境，可能产生用量。** 参考语境来自当前会话最近可见的问答和光标两侧原稿，合计最多 800 字。取消不能收回已经发送的文本。
- 需要全程离线时，请预先下载语音模型并选择可离线运行的会话模型。会话模型不可用、超时或输出不完整时保留本地转写，不改投其他服务。
- 插件启用时，DSH 启动后会在后台预加载 X-ASR 并常驻内存。预热不会打开麦克风。停用插件或完全退出 DSH 可释放资源。
- 首发版使用 CPU 和原始 FP32 权重。默认模型目录在插件内的 `models/X-ASR-zh-en/160ms`。需要跨版本复用时，可在启动 DSH 前通过 `DSH_DICTATION_MODELS` 指向存放四个模型文件的可写目录。

## 从源码构建

Windows x64 上使用 Node.js 24 和 npm。Git 仓库和 Release 安装包已带构建产物，安装用户无需执行这些命令。

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
```

本地集成测试 `npm.cmd run test:asr` 还需要已下载的模型和本地测试录音。仓库不分发录音和模型权重。

## 许可

插件代码采用 [MIT](LICENSE) 许可证。模型与依赖分别遵循[第三方许可](THIRD-PARTY-NOTICES.md)。这是由 ChosenEcho 维护的第三方插件。
