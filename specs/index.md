---
id: dsbot-reading-index
type: "guide"
title: DS Bot 项目阅读目录
status: draft
parent: "dsbot-project"
references: [dsbot-specs-index, dsbot-project, dsbot-project-understanding, dsbot-node-state-interactions, dsbot-runtime-flows, dsbot-code-structure, dsbot-features, dsbot-module-team, dsbot-module-collaboration, dsbot-module-tasks, dsbot-module-context, dsbot-module-capabilities, dsbot-module-interface, dsbot-module-engineering, dsbot-adr, dsbot-docs-index, dsbot-document-extraction-report]
---

# DS Bot 项目阅读目录

第一次阅读按“主链路 → 运行交互 → 节点状态 → 数据保存 → 代码实现”展开，先走完一个具体需求。完整五篇阅读顺序见[文档导航](README.md#深入理解当前实现)，[docs](../docs/README.md)也指向同一组正文。下面的模块、规范与历史资料供第二遍按问题查阅；七类目录与现有文档身份继续保留。

## 1. 项目总览

| 文档 | 解决的问题 |
| --- | --- |
| [系统总览、目标与边界](goal-and-requirements.md) | DS Bot 为谁提供什么能力，插件与 DSH 宿主各负责什么，哪些约束必须遵守？ |
| [项目主链路：从需求到交付](project-understanding.md) | Bot、群、任务卡和会话分别是什么，一项需求怎样推进到有证据的交付？ |

## 2. 系统架构

| 文档 | 解决的问题 |
| --- | --- |
| [运行边界、任务流程与交互时序](runtime-flows.md) | 实际组件运行在哪里，界面请求、模型执行、自动派工、结果回传与数据保存怎样衔接？ |
| [主链路节点状态与交互](docs/node-state-interactions.md) | 问题、计划节点、轮次、投递、会话、提交、复核、集成、终验和恢复各自怎样变化？ |
| [代码结构与装配关系](code-structure.md) | DSH 怎样加载插件，宿主模块与客户端如何装配，修改行为应从哪个入口追踪？ |
| [当前数据库设计](database-design.md) → [表与字段字典](database-tables.md) | 团队、Bot、群和任务怎样持久化，哪些关系是物理外键，字段归属是什么？ |
| [项目目录与文件归属](architecture.md) | 源码、生成物、设计、任务证据和本地运行数据分别保存在哪里？ |

阅读运行流程时先看组件与进程边界，再看用户输入和新旧任务分界；需要追查派工与存储时继续读后面的时序。源码核验说明机制，目标实例的加载、第三方连通和用户验收仍需各自的运行证据。

## 3. 核心模块

七组既有模块文档继续拥有设计入口。职责、接口入口、状态归属、依赖与限制的源码证据统一在[功能核验正文](features/README.md)维护；下表直接定位对应章节，不复制另一套模块正文。

| 模块文档 | 读完应解决的问题 | 当前接口与实现依据 |
| --- | --- | --- |
| [成员、身份与权限](features/team/README.md) | 谁拥有持久身份，默认配置与群覆盖如何分工，角色与权限有何边界？ | [成员核验](features/README.md#1-成员身份和权限team) |
| [群聊、投递与委托](features/collaboration/README.md) | 输入交给哪个成员，送达、委托等待与结果回传分别由谁处理？ | [协作核验](features/README.md#2-群聊投递与委托collaboration) |
| [项目任务与专业角色](features/tasks/README.md) | 需求、计划、轮次、提交、复核和整体完成分别依据什么正式记录？ | [任务核验](features/README.md#3-项目任务与专业角色tasks)、[角色与工具推进](task-roles.md) |
| [上下文与长期记忆](features/context/README.md) | 会话怎样压缩或接续，长期记忆与原始历史怎样划分？ | [上下文核验](features/README.md#4-上下文与长期记忆context) |
| [模型与执行能力](features/capabilities/README.md) | 普通模型、本地 CLI 和可选外部能力怎样接入，哪些动作受授权限制？ | [能力核验](features/README.md#5-模型与执行能力capabilities)、[工具来源](tools.md) |
| [界面与内容呈现](features/interface/README.md) | 用户怎样看到聊天、任务和结果，界面状态与宿主历史如何衔接？ | [界面核验](features/README.md#6-界面与内容呈现interface) |
| [工程与持久化边界](features/engineering/README.md) | 哪层负责业务保存、宿主接口和本机管理，不能跨越什么边界？ | [工程核验](features/README.md#7-工程与持久化边界engineering) |

按日期保存的详细设计包含历史规则与未完整实现的方案；用于判断当前行为前，先读[设计与代码对照](implementation-comparison.md)中的差异和核验范围。

## 4. 相关决策与资料

| 入口 | 解决的问题 |
| --- | --- |
| [架构与工程决策](adr/README.md) | 已有选择的理由与代价是什么，文档层级为何从六类演进为七类，历史决定适用于何时？ |
| [项目规范](standards/README.md) | 开发、接口、UI、验证、交付与文档维护需要遵守哪些既有约束？ |
| [tasks 与证据](tasks/README.md) | 哪些需求、实施、复核与交付材料可以回到原始任务追查？ |
| [ideas](ideas/README.md) | 哪些仍是想法，尚未转为实施决定？ |
| [原始资料导航](../docs/README.md) | 使用手册、旧设计路径、版本和采用记录从哪里找，哪些只代表历史版本？ |
| [本次文档抽取记录](project-document-extraction.md) | 扫描了哪些 Markdown，复用了哪些身份，哪些源码路径已核对，哪些边界仍未验证？ |

ThinkRail 面板刷新后可按本目录阅读。`draft` 是文档生命周期；本次抽取没有生成用户审查记录，也没有把文档结构校验当作产品验收。
