---
id: "dsbot-module-collaboration"
type: "module-design"
title: "群聊、投递与委托"
status: "draft"
parent: "dsbot-docs-architecture"
references: ["dsbot-runtime-flows","dsbot-design-group-chat","dsbot-design-bot-handoffs","dsbot-design-group-goal","dsbot-design-group-todos","dsbot-design-message-ledger","dsbot-design-group-changes","dsbot-design-group-task-board"]
tags: ["module","collaboration"]
---

# 群聊、投递与委托

组织群消息路由、投递、工作委托、群目标和共享协作对象的设计。当前职责、源码入口和验证边界统一见[功能核验总览](../README.md)。

## 设计正文

- [群聊](2026-10-07-group-chat.md)
- [Bot 之间派活：状态、合并和派活树](2026-10-16-bot-handoffs.md)
- [群聊 Goal](2026-11-01-group-goal.md)
- [群聊共享待办](2026-11-10-group-todos.md)
- [消息账本](2026-11-10-message-ledger.md)
- [Group chat shows what each Bot changed, and opens the change review](2026-11-12-group-changes.md)
- [群聊任务面板](2026-11-12-group-task-board.md)

## 关联阅读

[系统总览](../../goal-and-requirements.md) · [运行流程](../../runtime-flows.md) · [设计与代码对照](../../implementation-comparison.md) · [task](../../tasks/README.md)

任务通过稳定 ID 关联本模块；历史设计中的计划和既往验证保留原范围，模块归类不表示整篇设计已经实现或验收。

## 目标与接口入口

[本模块目标与范围](goal-and-requirements.md)说明使用者、能力、非目标和完成条件；当前接口、数据归属与依赖仍以[模块总览](../README.md)的本模块核验章节和源码为准。
