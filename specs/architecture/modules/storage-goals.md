---
id: "dsbot-storage-goals"
type: "goal-and-requirements"
title: "团队存储：目标与范围"
status: "draft"
parent: "dsbot-database-design"
references: ["dsbot-database-design"]
---

# 团队存储：目标与范围

## 使用者与目标

运行时与维护存储契约的开发者需要本子模块，目标是按目录库、Bot 库和每群库持久化业务对象，沿版本演进与读写校验保存。

## 能力与依赖

入口为 store.load/save、splitTeamStorage 与编码映射。源码证据是 ds-bot/src/host/team-storage/split.js 与 split-schema.sql；数据与依赖的唯一正文见[子模块说明](../../database-design.md)。

## 非目标

不用持久层替代在线业务授权，不把 JSONL 或 DSH 历史并入一个跨服务总事务。

## 完成条件

读写对象与群身份可对应，版本不支持、写权或提交失败有可追踪结果。本次仅核对源码与文档边界，不声明目标实例已通过运行验收。
