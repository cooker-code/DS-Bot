---
id: dsbot-adr
type: "navigation"
status: draft
title: "adr"
parent: "dsbot-specs-index"
order: 30
tags: [adr, decisions]
references: ["dsbot-decision-thinkrail-hierarchy","dsbot-design-team-sqlite-storage","dsbot-design-dsh-concessions"]
---

# adr

本目录保存已经形成、需要长期追溯的架构与工程决策。每份决策文档只记录一个决策，并保留背景、选项、结论、后果和适用状态。

这里回答“模块为什么这样设计”。[架构](../architecture/README.md)负责当前结构与契约；本分类负责选择理由和代价。每份决策通过 `references` 关联受影响的模块，一个决定可以关联多个模块。

决策文档使用唯一的 `id`、`type: decision`，通过 `parent: dsbot-adr` 挂到本目录入口；新增正文保持 `status: draft`，经真实审阅并仍有效后才标为 `active`，被替代时用 `deprecated` 并关联后续决定。

## 独立决策记录

- [ThinkRail 文档采用六类层级并保留原始正文](2026-12-01-thinkrail-document-hierarchy.md)：关联工程模块和文档维护规范，依据 2026-12-01 的用户决定，作为历史保留；当前七类抽取规则见[文档类型与关系](../standards/document-types.md)。

## 既有设计中的理由材料

- [按群拆库的 SQLite 存储](../features/engineering/2026-11-19-team-sqlite-storage.md)：存储划分、身份和迁移取舍；当前结构另见[数据库设计](../database-design.md)。
- [DSH 让步总账](../features/engineering/2026-10-13-dsh-concessions.md)：宿主能力边界下的具体取舍与限制。

这些正文保留原功能设计身份和历史范围；本入口提供阅读关联，不把整篇历史设计重新认证为当前已生效决策。
