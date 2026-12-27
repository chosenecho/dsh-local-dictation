# 一起听写测试与验收

## alpha.2 听写界面复验

Windows x64 Desktop 与一起说清同启，在窄分栏和常规宽度下分别检查中文和德语，切换深浅主题并放大界面。记录以下实际结果。

- 延迟本机加载，再挂起麦克风请求。检查加载与等待提示不同，均无音量和计时。分别拒绝、取消后允许、切会话后允许，检查原选区、音轨释放及重试入口。
- 开麦后停顿，计时继续。输入法确认不停止，长按 Enter 停止一次且不发送。关麦后延迟尾字超过两秒，只有进入整理满两秒才出现「使用原文」。听写期间澄清不可排队，定稿后恢复可用，发送键始终可见。
- 分别在补尾字和整理时撤回、手改、切会话。确认迟到结果不覆盖新内容。模拟整理失败后直接编辑含尾字的原文，确认没有恢复入口、重复调用或自动发送。读屏逐阶段核对，计时不重复播报。

## 默认回归

在 Windows x64 的 Git 工作树根目录使用 Node.js 24、npm、Python 3.12 和 PyYAML。首次配置和日常复验分别运行以下命令。

```sh
python -m pip install PyYAML==6.0.2
npm run regression
```

[独立执行器](../tests/regression/run.py)复制 Git 已跟踪及未忽略的新文件到临时目录。只在副本中用 npm ci 安装锁定依赖，首次运行需要能访问依赖源。不读取个人 DSH 配置，不要求模型、麦克风或其他插件仓。按[覆盖表](coverage.md)核对 L0–L2。合并请求以及 main、alpha 分支推送通过[本仓 CI](../.github/workflows/test.yml)执行相同命令。

- 平时用 `npm test` 快速定位失败。主动修改源码后运行 `npm run build` 更新产物，复查差异再执行完整回归。
- 命令退出 0 且 `.regression/report.json` 显示 PASS 才通过。检查每步退出码、构建差异、用例状态、基线差异及包摘要。执行器另跑 8 项基线自检，不计入产品用例。
- [基线](../tests/regression/baseline.json)按文件路径与用例名称比对，记录测试源码的 SHA-256，统一换行后计算。失败、重复、跳过、TODO、增删改名及断言文件改动都会阻断普通回归。摘要无法判断断言是否变弱，仍须审阅差异。
- 有意新增或修改测试时先确认行为符合需求，再运行 `npm run baseline:update`。删除或改名须同时审查旧场景去向，再用 `npm run baseline:update -- --allow-removal`。检查基线差异后重跑普通回归。CI 禁止更新基线。

## 自选专项

以下检查按需单独运行，不作为默认回归的前置条件。环境配置和手工场景见[开发与排障](MAINTENANCE.md)。

| 入口 | 依赖与证据 |
| --- | --- |
| `npm.cmd run test:asr` | 本地 X-ASR 权重、原生依赖及符合[识别断言](../tests/asr.test.mjs)的 `research/fixtures/dictation-zh-canonical.wav`。检查补静音、两遍关键词顺序、尾字和[常驻进程](../tests/resident.test.mjs)恢复与退出。看终端结果，无需 DSH |
| `npm.cmd run test:harness`（L3） | [脚本](../tests/harness.py)需要 Python Playwright、Chromium、指向独立 DSH 依赖目录的 `DSH_MODULES`、仓库默认模型目录中的权重和同一录音。使用真实 DSH Web、文件回放、真实 X-ASR 和脚本化整理响应。加 `-- --local` 验证无整理模型，加 `-- --languages` 检查八语言。证据目录由终端的 `evidence` 行给出 |
| 桌面与真实模型 | L3 可单独复查桌面权限、设备和输入框。L4 可另用真实会话模型观察整理保真度。分别记录环境、音源、模型类型和实际场景，Web 回放不能证明真机麦克风或真实整理效果 |

仓库不分发录音和权重。截图可能包含转写，仅供本机核对。报告中不附音频、转写、语境、凭据或票据。
