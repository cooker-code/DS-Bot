---
id: dsbot-specs-index
type: "navigation"
status: draft
title: "DS Bot 文档导航"
tags: [specs, index]
references: ["dsbot-admin-task-cards","dsbot-project","dsbot-project-understanding","dsbot-node-state-interactions","dsbot-features","dsbot-implementation-comparison","dsbot-runtime-flows","dsbot-code-structure","dsbot-database-design","dsbot-database-tables","dsbot-tools","dsbot-task-roles","dsbot-thinkrail","dsbot-docs-architecture","dsbot-docs-tasks","dsbot-docs-standards","dsbot-adr","dsbot-ideas","dsbot-docs-index"]
---

# DS Bot 文档导航

这里是 DS Bot 的长期技术文档入口：项目目标、当前功能与流程、数据库、代码结构、目录归属和功能设计正文统一在 `specs/` 维护。ThinkRail 根据文件顶部的 YAML 元数据组织身份和关系；`draft` 表示文档尚待用户审阅，不表示代码不存在或已完成验收。

## 七类阅读入口

ThinkRail 中以本页为唯一项目入口，直属 8 个节点：[AGENTS.md](../AGENTS.md) 是普通文档，order 为 0；其后为 architecture、standards、adr、docs、ideas、tasks、skills 七个分类目录，order 依次为 10、20、30、40、50、60、70。AGENTS.md 不作为第八类目录；所有节点用真实 parent 连接入口，受保护技能的阅读父级另由导航配置映射。正文仍保存在所属目录，类型说明文档职责，跨分类关系用稳定 ID 关联。

| 分类 | 从哪里进入 | 能查到什么 |
| --- | --- | --- |
| architecture | [architecture](architecture/README.md) | 系统目标、架构、模块、子模块和功能设计 |
| standards | [standards](standards/README.md) | 项目开发与协作约束、Trellis 分层编码规范 |
| adr | [adr](adr/README.md) | 模块为何这样设计、选择理由与代价 |
| docs | [docs](../docs/README.md) | 使用指南、旧址导航、版本与采用记录 |
| ideas | [ideas](ideas/README.md) | 尚未实现的用户想法、待确认项和真实采用决定 |
| tasks | [tasks](tasks/README.md) | 需求、执行、交付和验收材料，以及关联模块 |
| skills | [skills](skills/README.md) | 原始项目技能及 Trellis 技能，保留原文件与工具协议 |

architecture（架构）、standards（规范）、adr（Architecture Decision Records，架构决策记录）使用英文分类名；中文用于职责解释与普通文档标题。新参考文档默认进入 specs/docs/，既有 docs 原文保留原位置。

七组模块从[模块总览](features/README.md#模块入口)进入；模块说明当前职责，决策说明理由，task 保存本次工作与证据。它们关联同一份正文，不以分类建立重复副本。

## 首次阅读

想理解整个流程，从[项目主链路：从需求到交付](project-understanding.md)开始，再按下面五篇正文阅读。每篇回答一个问题，图后紧接说明和代码依据。产品目标、文件放置约束和历史设计留作按需查阅；ThinkRail 的 docs 分类优先显示主链路与节点状态，architecture 分类继续组织系统与模块设计。

## 深入理解当前实现

| 阅读顺序 | 读完应能回答的问题 |
| --- | --- |
| 1. [项目主链路：从需求到交付](project-understanding.md) | 主链路是什么？用“任务详情显示开始时间”这一例子，怎样从原话走到有证据的交付？ |
| 2. [运行流程与交互时序](runtime-flows.md) | 输入经过谁？需求、派工、执行、回传、刷新和换段按什么顺序交接？ |
| 3. [主链路节点状态与交互](docs/node-state-interactions.md) | 每个节点由谁推进？卡、问题、计划、轮次、投递、会话、复核、集成和终验各是什么状态？ |
| 4. [数据库设计与 ER 图](database-design.md) → [表与字段字典](database-tables.md) | 事实保存在哪里？SQLite、JSONL 与 DSH 会话历史有哪些独立提交边界？ |
| 5. [代码结构与关键方法](code-structure.md) | 插件怎样装配，重要类、工厂和函数怎样连接，有问题时从哪里追踪？ |

上述学习正文按当前工作树核对，主线以新生命周期任务为例，历史卡单独说明；各文档内链接到实际函数和表结构。静态实现、隔离 DDL 检查、日用安装和用户验收分别判断，不从文档状态推断产品状态。具体模块从[功能核验](features/README.md)展开，文件归属查[目录规范](architecture.md)。

**详细设计不能整体当作当前实现。** [设计与代码对照](implementation-comparison.md)逐份记录 41 份设计的主路径核对、明确差异及未验证边界。先看其中的群 @ 发送路径、新旧任务合同、上下文阈值和异步集成方案差异，再使用历史设计指导开发。

## 按专题查规则

| 主题 | 正文 |
| --- | --- |
| 系统定位、核心模块、通信与任务协作 | [goal-and-requirements.md](goal-and-requirements.md) |
| 按功能分类的详细设计与沿革 | [features/README.md](features/README.md) |
| 设计与当前代码的差异、逐份核对范围及证据 | [implementation-comparison.md](implementation-comparison.md) |
| 运行边界、目录与文件归属 | [architecture.md](architecture.md) |
| UI 主题、设置、布局、组件、动效、文案与可访问性 | [design-ui.md](design-ui.md) |
| 数据库、API 写入、持久化、锁与离线维护 | [database.md](database.md) |
| 工具完整来源、默认运行清单、条件工具与权限边界 | [tools.md](tools.md) |
| 角色简介和指引加载、任务工具推进、共享与群配置分工 | [task-roles.md](task-roles.md) |
| 开发环境、代码约定、测试选择与验收 | [development.md](development.md) |
| 发布检查、本地打包、日用安装与版本 | [release.md](release.md) |
| 上游检索、参考与采用边界 | [upstream.md](upstream.md) |
| Git、GitHub、分支与集成 | [git.md](git.md) |
| Thinkrail 格式、规格维护方式与更新责任 | [thinkrail.md](thinkrail.md) |
| 架构与工程决策记录 | [adr/](adr/) |
| 管理员任务卡取消与名称（草稿） | [admin-task-cards.md](features/admin-task-cards.md) |

## 文档在哪里维护

功能设计正文按 `features/team`、`collaboration`、`tasks`、`context`、`capabilities`、`interface`、`engineering` 七组保存。原 `docs/plans/` 仅保留旧链接导航；既有使用手册、图片和历史评审见 [docs 导航](../docs/README.md)，它们不再承担现行技术规格真值。单次任务的研究和验收随任务保存，上游专项材料仍归 `scripts/upstream-sync/`。完整归属见[目录规范](architecture.md#5-文档任务材料与证据)。

维护时先找本页拥有该事实的正文，直接更新它及必要图解，再补关系和链接；不要另起一份同名“最新说明”。

引起变化的实施者在同一任务更新正文、图关系及引用；架构责任人核对跨模块关系，审核者核对同一候选，助理跟踪遗漏。具体职责见 [Thinkrail 规范](thinkrail.md#架构变化时谁更新)。

## 技能与持续维护

[模块总览](features/README.md) · [项目规范与组件版本](standards/project.md) · [文档类型与关系](standards/document-types.md)。Trellis 的两个三级入口为 [skills/trellis](skills/trellis/README.md) 与 [tasks/trellis](tasks/trellis/README.md)。
