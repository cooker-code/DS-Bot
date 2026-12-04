---
id: "dsbot-module-tasks-goals"
type: "goal-and-requirements"
title: "项目任务与专业角色：目标与范围"
status: "draft"
parent: "dsbot-module-tasks"
references: ["dsbot-module-tasks","dsbot-project","dsbot-features"]
---

# 项目任务与专业角色：目标与范围

## 使用者与问题

管理员、任务助理、执行者、复核者和用户使用本模块，目标是用原任务卡保存需求、计划、执行轮次、产物、问题和验收。这是模块范围的整理，不另行批准产品路线。

## 能力、接口与数据归属

- 业务入口：project_task、project-task-list/detail 与用户终验入口。
- 拥有的记录：room.projectCards、计划节点、round、delivery、receipt 和 issue。
- 依赖：群投递、角色合同、工作区校验与团队存储。

## 非目标与边界

新生命周期卡由宿主保存投递义务；无生命周期历史卡不在普通读取时自动迁移；Git 操作需原授权。本模块不代替其他模块或目标环境的实际验收。

## 完成条件

能够区分派工、送达、开工、提交、复核和整体完成，失败和返工留在原卡。上述条件用于后续验证，不表示本次已执行完整业务回归。

## 来源与下一步

[模块说明](README.md) · [模块总览](../README.md) · [项目总览](../../goal-and-requirements.md)。当前接口、源码和测试证据在[对应功能核验章节](../README.md)维护，源码边界为 project-tasks.js、project-plan.js、project-lifecycle.js、project-progress.js；补充核对基线为本次工作树。
