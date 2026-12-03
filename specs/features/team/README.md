---
id: "dsbot-module-team"
type: "module-design"
title: "成员、身份与权限"
status: "draft"
parent: "dsbot-docs-architecture"
references: ["dsbot-project","dsbot-design-roles-and-permissions","dsbot-design-bot-runtime","dsbot-design-avatar-library","dsbot-design-private-bots","dsbot-design-bot-models","dsbot-design-parallel-sessions"]
tags: ["module","team"]
---

# 成员、身份与权限

组织 Bot 身份、角色权限、模型和并行会话的设计。当前职责、源码入口和验证边界统一见[功能核验总览](../README.md)。

## 设计正文

- [角色与权限](2026-10-07-roles-and-permissions.md)
- [Bot 运行配置：预设、模型、思考强度、工作文件夹、能力](2026-10-10-bot-runtime.md)
- [头像库：可复用的自定义头像与批量导入](2026-10-23-avatar-library.md)
- [隐私 Bot](2026-10-27-private-bots.md)
- [One place to change many Bots' model](2026-11-13-bot-models.md)
- [Two sessions of one Bot running at once](2026-11-13-parallel-sessions.md)

## 关联阅读

[系统总览](../../goal-and-requirements.md) · [运行流程](../../runtime-flows.md) · [设计与代码对照](../../implementation-comparison.md) · [task](../../tasks/README.md)

任务通过稳定 ID 关联本模块；历史设计中的计划和既往验证保留原范围，模块归类不表示整篇设计已经实现或验收。

## 目标与接口入口

[本模块目标与范围](goal-and-requirements.md)说明使用者、能力、非目标和完成条件；当前接口、数据归属与依赖仍以[模块总览](../README.md)的本模块核验章节和源码为准。
