# 一起听写文档

一起听写（Dictate Together）在本机识别语音，结果留在会话草稿中，由用户决定何时发送。维护范围和审查流程见[协作约定](../AGENTS.md)。

## 安装与使用

从[使用说明](../README.md)或 [English](../README.en.md) 开始。自 0.3.0 起包名为 `dsh-voice-input-together`，与旧包 `dsh-local-dictation` 不可并装。跨包名升级前先看[迁移步骤](../README.md#安装)和[备份模型](../README.md#备份模型)。

[一轮听写](UI.md#先看一轮听写)演示停止、使用原文和恢复原文的区别。[整理与隐私](PRD.md#整理与隐私)说明哪些文字会交给已确认的会话模型。系统麦克风权限与文字整理授权分开，音频留在本机。

## 理解与修改实现

先核对[产品需求](PRD.md)与[架构决策](ARCHITECTURE.md)。追查一轮听写时，按[消息顺序](ARCHITECTURE.md#一次听写的消息顺序)对照两端共用的[协议](../contract.ts)。

- [`client/`](../client/) 负责采集、输入框控件和草稿局部写入。排查按键归属、焦点或原选区时，对照[操作与焦点](UI.md#操作与焦点)和[草稿保护](PRD.md#g6--输入与草稿保护)。手改优先，切换会话后旧结果不能写入新草稿。
- [`host/`](../host/) 管理本机模型、常驻识别进程和听写会话。主动停止并补齐尾字后，按[整理边界](ARCHITECTURE.md#整理边界)最多请求一次整理。没有可用路由时保留本机转写，不补发。
- [`client/locales/`](../client/locales/) 提供运行时界面文案，[`locale/`](../locale/) 提供市场展示的插件名称和简介。修改时对照[八种界面语言](MAINTENANCE.md#维护八种界面语言)。

## 验证与排障

[测试与验收](testing.md)列出默认回归、真实识别和隔离 Web 的不同前提。用[覆盖表](coverage.md)定位 [`tests/`](../tests/) 中的行为用例和专项脚本。[`tests/regression/`](../tests/regression/) 中的执行器负责在临时副本中重建、比对基线并检查包内入口。环境配置和故障定位见[开发与排障](MAINTENANCE.md)。

## 准备发版

从[包清单](../package.json)核对插件版本、宿主要求和打包范围。同步[锁文件](../package-lock.json)中的本包版本，在[更新记录](../CHANGELOG.md)区分候选版本和已发布版本。[独立索引](../index.json)保留历史发布记录，准备候选版本时不改写。

[从源码构建](../README.md#从源码构建)会同时生成 `client.js` 和 `index.mjs`。发版前核对[工程回归（日常默认）](testing.md#工程回归日常默认)的重建差异与包摘要，确保客户端、Host 和识别进程成套交付。
