---
id: "dsbot-module-context"
type: "module-design"
title: "上下文与长期记忆"
status: "draft"
parent: "dsbot-docs-architecture"
references: ["dsbot-runtime-flows","dsbot-design-context-and-memory","dsbot-design-memory-restore","dsbot-design-memory-layers"]
tags: ["module","context"]
---

# 上下文与长期记忆

组织会话接续、上下文恢复和分作用域记忆的设计。当前职责、源码入口和验证边界统一见[功能核验总览](../README.md)。

## 设计正文

- [上下文与记忆：对话分段、上下文管家、记忆](2026-10-09-context-and-memory.md)
- [Restore a memory change from journal.jsonl](2026-11-01-memory-restore.md)
- [记忆的四种读法](2026-11-09-memory-layers.md)

## 关联阅读

[系统总览](../../goal-and-requirements.md) · [运行流程](../../runtime-flows.md) · [设计与代码对照](../../implementation-comparison.md) · [task](../../tasks/README.md)

任务通过稳定 ID 关联本模块；历史设计中的计划和既往验证保留原范围，模块归类不表示整篇设计已经实现或验收。

## 目标与接口入口

[本模块目标与范围](goal-and-requirements.md)说明使用者、能力、非目标和完成条件；当前接口、数据归属与依赖仍以[模块总览](../README.md)的本模块核验章节和源码为准。
