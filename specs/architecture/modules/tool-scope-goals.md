---
id: "dsbot-tool-scope-goals"
type: "goal-and-requirements"
title: "工具注册与作用域：目标与范围"
status: "draft"
parent: "dsbot-tools"
references: ["dsbot-tools"]
---

# 工具注册与作用域：目标与范围

## 使用者与目标

调用团队工具的 Bot、CLI 适配器与维护者需要本子模块，目标是说明工具来源、会话作用域和调用者上下文，并接到原业务模块。

## 能力与依赖

入口为 rt.teamTools、会话工具注册及 MCP 团队工具桥。源码证据是 ds-bot/src/host/tools.js、index.js 与 local-agents/mcp.js；数据与依赖的唯一正文见[子模块说明](../../tools.md)。

## 非目标

工具被列出不授予额外业务、沙盒或 Git 权限，不新增另一套 Agent 运行时。

## 完成条件

同一调用可定位来源、调用者和业务校验，目录之外能力不能被误报为已启用。本次仅核对源码与文档边界，不声明目标实例已通过运行验收。
