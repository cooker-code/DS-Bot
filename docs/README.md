---
id: dsbot-docs-index
type: navigation
title: "docs"
status: draft
references: [dsbot-specs-index, dsbot-features, dsbot-project-understanding, dsbot-node-state-interactions, dsbot-code-structure, dsbot-runtime-flows, dsbot-database-design]
parent: "dsbot-specs-index"
order: 40
---

# docs

`docs/` 保存使用说明、历史材料和旧链接入口；当前代码匹配的架构、流程和功能说明只在 `specs/` 维护。想理解整个项目，请按下面顺序阅读，而不是把历史计划当成现状。

```mermaid
flowchart TD
    A["1 项目主链路<br/>一项需求从哪里开始，到哪里结束"] -->|"看调用顺序"| B["2 运行流程<br/>谁接收、谁执行、谁保存、谁回传"]
    B -->|"展开每个交接点"| C["3 节点状态与交互<br/>由谁推进，需要什么条件和证据"]
    C -->|"定位正式记录"| D["4 数据库设计<br/>SQLite、账本与宿主历史分开"]
    D -->|"沿状态拥有者读实现"| E["5 代码结构与关键方法<br/>装配、输入输出、副作用与下一跳"]
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class A,B,C,D,E focus;
```

这张图是阅读顺序，不是系统执行步骤。主链路和节点指南位于 docs 阅读分类；运行、存储和代码正文仍归其实际架构模块。下表链接直接打开原文，保持每个主题只有一份正文。

| 顺序 | 读什么 | 能回答的问题 |
| --- | --- | --- |
| 1 | [项目主链路：从需求到交付](../specs/project-understanding.md) | 项目由哪些对象和边界构成，主链路解决什么问题？ |
| 2 | [运行流程](../specs/runtime-flows.md) | 一条需求如何形成计划、投递、执行、复核、结束或恢复？ |
| 3 | [节点状态与交互](../specs/docs/node-state-interactions.md) | 卡、节点、轮次和会话各自怎样变化、怎样互相交接？ |
| 4 | [数据库设计](../specs/database-design.md) | 任务与群状态保存在哪里，哪些关系是物理约束或业务引用？ |
| 5 | [代码结构](../specs/code-structure.md) | 插件如何装配，重要模块与方法从哪里读起？ |

| 资料 | 当前用途 |
| --- | --- |
| [任务看板旧址](bot-task-workflow.zh.md)、[群任务路由旧址](group-task-routing.zh.md)、[架构讲解旧址](jiagou.md) | 兼容已有链接，并指向唯一的现行说明。 |
| [项目群 Bot 简介](bot-role-profiles.zh.md)、[岗位手册](bot-role-handbook.zh.md)、[文案规范](bot-and-group-writing.zh.md) | 配置角色或撰写群内文案时使用；不替代代码与流程导览。 |
| [既往问题与排查材料](known-issues.zh.md) | 保留原问题及当时的宿主版本；使用前核对适用版本，不作为当前主链路的行为依据。 |
| [plans/](plans/README.md) | 历史设计的原始位置，只用于追溯，不作为现行行为依据。 |

图片与长期引用图形存入 `docs/images`。单次需求、排查、验证日志和截图归入相应任务；项目规范、功能设计、代码结构和运行流程归 `specs/`。完整归属见[项目架构](../specs/architecture.md#5-文档任务材料与证据)。
