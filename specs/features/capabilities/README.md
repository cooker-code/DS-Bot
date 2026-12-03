---
id: "dsbot-module-capabilities"
type: "module-design"
title: "模型与执行能力"
status: "draft"
parent: "dsbot-docs-architecture"
references: ["dsbot-tools","dsbot-design-browser-and-secrets","dsbot-design-browser-plugins","dsbot-design-office-documents","dsbot-design-computer-use","dsbot-design-connectors","dsbot-design-im","dsbot-local-agents","dsbot-design-encrypted-secrets","dsbot-design-search-summaries","dsbot-design-gpt-fast-mode"]
tags: ["module","capabilities"]
---

# 模型与执行能力

组织模型、本地 CLI、浏览器、电脑、连接器、IM、Office 和密钥能力的设计。当前职责、源码入口和验证边界统一见[功能核验总览](../README.md)。

## 设计正文

- [Bot 浏览器、联网搜索、密钥和连接器](2026-10-08-browser-and-secrets.md)
- [浏览器插件：全团队一个后端，每个 Bot 一份 profile](2026-10-21-browser-plugins.md)
- [Office 文档](2026-10-27-office-documents.md)
- [电脑操控：Bot 按用户给的权限用电脑上的应用](2026-11-04-computer-use.md)
- [连接器（Connectors）](2026-11-04-connectors.md)
- [IM：在聊天软件里和 Bot 说话](2026-11-04-im.md)
- [本地 Agent CLI 作为 Bot](2026-11-04-local-agents.md)
- [密钥的静态加密（可选）](2026-11-12-encrypted-secrets.md)
- [搜索来源摘要与官方 Search API 接入](2026-11-14-search-summaries.md)
- [GPT 模型快速模式](2026-11-26-gpt-fast-mode.md)

## 关联阅读

[系统总览](../../goal-and-requirements.md) · [运行流程](../../runtime-flows.md) · [设计与代码对照](../../implementation-comparison.md) · [task](../../tasks/README.md)

任务通过稳定 ID 关联本模块；历史设计中的计划和既往验证保留原范围，模块归类不表示整篇设计已经实现或验收。

## 目标与接口入口

[本模块目标与范围](goal-and-requirements.md)说明使用者、能力、非目标和完成条件；当前接口、数据归属与依赖仍以[模块总览](../README.md)的本模块核验章节和源码为准。
