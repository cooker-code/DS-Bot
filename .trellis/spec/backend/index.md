---
id: trellis-spec-backend
type: "trellis-spec"
status: draft
title: Backend 开发指南
parent: "dsbot-docs-standards"
tags: [trellis, spec, backend]
---

# Backend 开发指南

宿主业务代码位于 `ds-bot/src/host/`，在 DSH 插件运行时中装配。开发前按下列入口定位状态拥有者、权限、持久化和测试；长期正文统一在 specs 维护。

| 入口 | 负责的内容 |
| --- | --- |
| [目录与代码结构](directory-structure.md) | 文件放置、模块装配及修改入口。 |
| [功能与源码对照](../../../specs/features/README.md) | 业务职责、状态、实际实现及测试位置。 |
| [数据库指南](database-guidelines.md) | 当前 ER、字段、业务 API 写入、锁与迁移。 |
| [开发与验收](../../../specs/development.md) | 代码风格、验证选择、隔离冒烟与资源清理。 |
| [项目卡交接](project-handoffs.md) | 原卡交接、管理扫描与正式执行的专项约定；新卡自动投递还需对照运行流程。 |
| [运行流程与新旧卡分界](../../../specs/runtime-flows.md) | 投递、开工、提交、恢复及阶段完成。 |

本目录尚存未填充的历史模板，不作为已确认的项目规则，也不覆盖上述源码核验正文。需要固化具体实现约定时，在拥有该事实的 specs 中更新并接入本页。
