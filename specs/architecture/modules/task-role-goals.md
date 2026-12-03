---
id: "dsbot-task-role-goals"
type: "goal-and-requirements"
title: "任务专业角色：目标与范围"
status: "draft"
parent: "dsbot-task-roles"
references: ["dsbot-task-roles"]
---

# 任务专业角色：目标与范围

## 使用者与目标

任务助理、执行者、复核者和配置角色的用户需要本子模块，目标是按版本保存角色定义、工作协议和群内分配，在正式任务中使用快照。

## 能力与依赖

入口为 角色设置、project_task roles 及派工协议。源码证据是 ds-bot/src/host/task-role-plugins.js、task-role-prompts.js 与 team-storage/project-roles.js；数据与依赖的唯一正文见[子模块说明](../../task-roles.md)。

## 非目标

Bot 简介、角色名称与正式授权分别维护，角色兼任不能取消已要求的独立复核。

## 完成条件

能够从原任务追到生效的角色快照、执行分工与回执，非法状态推进被正式入口拒绝。本次仅核对源码与文档边界，不声明目标实例已通过运行验收。
