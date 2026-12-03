---
id: trellis-spec-frontend-directory
type: "navigation"
title: Frontend 目录与代码入口
status: draft
parent: trellis-spec-frontend
references: [dsbot-code-structure, dsbot-architecture]
---

# Frontend 目录与代码入口

本页是 Trellis 发现入口，不复制项目规范。

- [代码结构](../../../specs/code-structure.md#3-客户端共享模块与工具包)：主界面源码在 `ds-bot/src/client/`，由 `index.js` 装配；前后端共用规则在 `src/shared/`。
- [项目目录归属](../../../specs/architecture.md#4-源码测试与构建文件)：组件、样式、图标和翻译随客户端保存；可复用测试在 `ds-bot/test/`，单次截图随原任务保存。
- [UI 规范](../../../specs/design-ui.md)：主题、组件、动效、文案与可访问性。
- [开发与验证](../../../specs/development.md)：修改源码后构建并核对 `client.js`；不手改生成文件。
- [运行与刷新关系](../../../specs/runtime-flows.md#2-用户输入与界面刷新)：区分团队状态轮询和 DSH 会话历史服务。

按现有功能模块命名组件；例如任务详情在 `project-task-detail.js`，计划在 `task-plans.js`。业务完成条件由宿主返回的事实决定，客户端不能另建可任意勾选的项目完成真值。
