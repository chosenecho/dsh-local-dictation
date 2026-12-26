# 一起听写

- 本仓独立维护一起听写（Dictate Together，`dsh-voice-input-together`），旧发布身份 `dsh-local-dictation` 只用于兼容和回退。先读[文档索引](docs/README.md)和相关源码，检查工作树，保留已有改动。
- 修改客户端或宿主时从源码入手。[构建](build.mjs)会覆盖 `client.js` 和 `index.mjs`，避免在桌面端正在加载的目录调试。
- 只写本轮可定位的草稿范围，不自动发送。保护手改和原选区，切会话后拒绝旧结果。日志不得包含音频、转写、语境、凭据或票据。
- 行为变更同步需求、交互、测试预期和变更记录。修复缺陷时保留最小复现用例。
- 在仓库根目录运行 `npm.cmd run regression`，按[测试说明](docs/testing.md)报告覆盖与缺口。真实识别、DSH 和会话模型按需验证。
