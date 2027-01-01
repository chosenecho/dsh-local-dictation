# 更新记录

## [0.6.2](https://github.com/ChosenEcho/dsh-local-dictation/compare/v0.6.1...v0.6.2) - 2027-01-01

- 明确三档听写整理对改口、重复与原意的处理边界，补充完整转写和上下文传递的回归测试。
- 本次仅更新说明和测试，转写、整理和发送行为保持不变。

## [0.6.1](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.6.1) · 2027-01-01

- 仅支持 Windows x64 上的 DSH `0.4.0-rc.2`，保留三档润色和已有整理授权。

- 修复临时转写替换选区后又变空，断麦、收尾超时或更换原会话主模型可能丢失原选中文字的问题。离开后再回来会先核对草稿和附件，保留期间的手改。

## [0.6.0](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.6.0) · 2026-12-31

- 在「插件 → 一起听写 → 设置」新增轻度、中度、重度三档润色，默认中度。选择保存在本机，从下一轮听写生效。

## [0.5.3](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.5.3) · 2026-12-30

- 后台听写遇到草稿或附件冲突时保留当前草稿，提示「草稿已变化」。移除「复制转写」按钮，不再留存供复制的转写副本。

## [0.5.2](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.5.2) · 2026-12-29

- 新增对 DSH Desktop `0.4.0-rc.2` 的支持，继续支持 `0.4.0-rc.1`。系统要求仍为 Windows x64。

## [0.5.1](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.5.1) · 2026-12-29

- 听写整理会更主动地删去空泛铺垫、合并重复表达，让长句更简洁，同时保留原有语气、具体要求和限制。

## [0.5.0](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.5.0) · 2026-12-29

- 开始听写后，切换应用、最小化窗口或切换会话都能继续转写。可以在其他会话用原位置的停止键或听写快捷键结束录音。结果只写回启动听写的会话。
- 停止后的「听写整理」默认使用 DSH 辅助模型，也可在插件设置中选择主模型或指定模型。首次使用某个提供方和模型组合时，开麦前需确认文字接收方。
- 本轮整理只使用启动时已授权的接收方。其他会话换模型或全局默认模型变化不会中断录音。无法核实接收方时保留本机转写，失败或取消后不会改投或补发。
- 项目许可证更新为 [MITNC-1.1（No Capture）](LICENSE)。

## [0.4.2](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.4.2) · 2026-12-28

- 语音模型独立于插件保存。启动时会自动迁移旧目录中仍在的有效文件，后续升级可直接复用。已指定的模型目录保持不变。
- 首次从 0.4.1 或更早版本升级时，若 DSH 已移除旧包中的模型，可能需要重新下载一次。

## [0.4.1](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.4.1) · 2026-12-28

- 按 Esc 清空搜索词、退出行内编辑或关闭菜单、候选列表、对话框时，不会再误撤回听写、关闭准备或授权面板，或暂停下载。
- 在菜单按钮上按 Esc 撤回听写后，焦点留在原处。用键盘返回草稿时，能安全定位就恢复原选区，优先保留手改、新光标位置和新选区。

## [0.4.0](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.4.0) · 2026-12-27

- 仅支持 Windows x64 上的 DSH Desktop `0.4.0-rc.1`，不再支持 DSH 0.3 系列。

## [0.3.1](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.3.1) · 2026-12-27

- 新图标采用冰蓝色麦克风和三条声波。录音状态仍由输入框里的计时和停止按钮显示。 深浅主题共用同一枚图标。
- 更新界面规范中的产品图标说明和 README 中的安装源链接。

## [0.3.0](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.3.0) · 2026-12-26

- 本地听写更名为一起听写（Dictate Together），源码包改为 `dsh-voice-input-together`。旧版本继续使用 `dsh-local-dictation`。请勿并装，见[迁移与回退](README.md#安装)。
- 主动停止后才整理一次。沿用同一接收方的授权、模型缓存配置和快捷键。无法保存授权时提示仅本次运行有效。
- 整理改写后，点「恢复原文」或在输入框按一次 Ctrl+Z 可还原完整转写。手改、澄清改稿、发送或新一轮听写会使旧恢复失效。听写未定稿时通过通用忙碌状态告知其他输入命令。
- 一起听写跟随 DSH 的八种界面语言，覆盖插件介绍、首次下载、整理确认、快捷键、听写状态、异常提示和读屏播报。语音识别仍支持普通话、英语和中英混合。
- 切换界面语言时保留当前听写和草稿。错误处理按错误类型决定是否保留文字，长按钮在下载面板中可折行。

## [0.2.3](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.2.3) · 2026-12-26

支持 DeepSeek Harness Desktop `0.3.0-rc.1` 至 `0.3.0-rc.5`。

## [0.2.2](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.2.2) · 2026-12-25

### 改进与修复

- 修复重启后重复询问的问题。同一提供方和模型只需确认一次，切回已确认的模型可直接听写。
- 仅在本机转写时跳过整理确认。首次下载语音模型时可一并启用整理，取消或下载失败不会记住选择。
- 精简插件介绍、下载面板和就绪提示。

## [0.2.1](https://github.com/chosenecho/dsh-local-dictation/releases/tag/v0.2.1) · 2026-12-25

### 图标更新

- 本地听写换用「一起」系列的透明底麦克风图标，配以薄荷绿音量条和珊瑚橙点缀，适配浅色与深色背景。
- 同步更新独立插件索引和「一起试试」索引中的图标。听写功能、模型和配置保持不变。

## [0.2.0](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.2.0) · 2026-12-25

### 新增

- 用实时音量条和计时确认麦克风正在采集。停顿时计时继续，听写和发送按钮保持原位，支持深色主题和窄窗口。
- 停止后先补齐尾字，再由当前会话模型整理。整理满 2 秒可点「使用原文」，保留完整转写，迟到的整理结果不会覆盖草稿。
- 首次开麦前说明文字去向。下载面板支持查看进度、取消和续传。没有可用会话模型时持续显示「仅转写」。

### 改进与修复

- 改进整段口述的整理提示词，处理改口、重复和不完整的句子。
- 修复按住 Enter 时松开其他键可能解除发送保护的问题。取消听写可恢复原选区，直接编辑会停止自动写入。
- 临时错误消失后不再出现在悬浮提示中。

## [0.1.0](https://github.com/ChosenEcho/dsh-local-dictation/releases/tag/v0.1.0) · 2026-12-19

### 首次发布

- 在 DSH 会话输入框内实时听写中文、英文和混合口述。未定稿文字整段淡显。
- 使用本地 X-ASR，首次下载后随 DSH 启动预热。音频留在本机。
- 停止后复用当前会话模型一次整理全文。模型不可用、超时或回复截断时保留原转写。
- 支持 Ctrl+M 启停、Esc 取消、局部替换和手改保护。由用户自行发送消息。
