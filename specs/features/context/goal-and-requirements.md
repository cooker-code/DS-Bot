---
id: "dsbot-module-context-goals"
type: "goal-and-requirements"
title: "上下文与长期记忆：目标与范围"
status: "draft"
parent: "dsbot-module-context"
references: ["dsbot-module-context","dsbot-project","dsbot-features"]
---

# 上下文与长期记忆：目标与范围

## 使用者与问题

持续工作并需要接续或回溯的 Bot 与用户使用本模块，目标是在有限模型上下文中保持会话接续与分作用域长期记忆。这是模块范围的整理，不另行批准产品路线。

## 能力、接口与数据归属

- 业务入口：执行钩子、renewMemory、remember、forget、recall 和 memoryEndpoint。
- 拥有的记录：检查点、会话分段、Bot／群／团队记忆、journal 与 snapshots。
- 依赖：DSH 提示词及会话服务、成员权限、文件存储。

## 非目标与边界

记忆、消息账本与宿主原始历史不是同一份记录；换段不改变原任务身份。本模块不代替其他模块或目标环境的实际验收。

## 完成条件

能够定位接续前后会话和记忆范围，回溯更改时仍可追查原记录。上述条件用于后续验证，不表示本次已执行完整业务回归。

## 来源与下一步

[模块说明](README.md) · [模块总览](../README.md) · [项目总览](../../goal-and-requirements.md)。当前接口、源码和测试证据在[对应功能核验章节](../README.md)维护，源码边界为 parts.js、steward.js、memory.js、memory-tidy.js；补充核对基线为本次工作树。
