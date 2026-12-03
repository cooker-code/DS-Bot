---
id: "dsbot-module-collaboration-goals"
type: "goal-and-requirements"
title: "群聊、投递与委托：目标与范围"
status: "draft"
parent: "dsbot-module-collaboration"
references: ["dsbot-module-collaboration","dsbot-project","dsbot-features"]
---

# 群聊、投递与委托：目标与范围

## 使用者与问题

群成员及任务协调者使用本模块，目标是将输入交给本群的正确成员并保留送达、等待与回传依据。这是模块范围的整理，不另行批准产品路线。

## 能力、接口与数据归属

- 业务入口：memberSession、deliver、message_bot、delegate_work、ask_back 和 answer_work。
- 拥有的记录：群会话映射、exchange、work 与追加账本。
- 依赖：成员配置、DSH Session、任务合同和持久化。

## 非目标与边界

送达、实际开工、委托回传和任务终验分别核对；新旧派工协议有适用范围。本模块不代替其他模块或目标环境的实际验收。

## 完成条件

能从原群追到收件成员、实际会话和回传关联，结果不确定时有明确记录而非盲目重发。上述条件用于后续验证，不表示本次已执行完整业务回归。

## 来源与下一步

[模块说明](README.md) · [模块总览](../README.md) · [项目总览](../../goal-and-requirements.md)。当前接口、源码和测试证据在[对应功能核验章节](../README.md)维护，源码边界为 groups.js、delivery.js、work-protocol.js、work-lifecycle.js、ledger.js；补充核对基线为本次工作树。
