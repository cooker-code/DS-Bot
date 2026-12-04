---
id: dsbot-features
type: "guide"
title: "模块总览"
status: draft
parent: "dsbot-docs-architecture"
references: [dsbot-admin-task-cards, dsbot-code-structure, dsbot-runtime-flows, dsbot-database-design, dsbot-tools, dsbot-task-roles, dsbot-implementation-comparison]
tags: [features, requirements, source-audit]
---

# 模块总览

功能分为成员、协作、项目任务、上下文、执行能力、界面及工程边界七组。先看本页确认职责，再展开具体设计。每组回答“要解决什么问题、实现在哪里、状态属于谁”；按日期保留的设计记录解释原始取舍和演进。

**核验口径：** 下表以 2026-12-01 工作树的入口、分派、状态模型或存储映射为证据，说明代码中有哪些机制及其边界。列出的测试主要是后续修改时的验证入口；追加的针对性测试、三个模块反例，以及 41 份设计逐份主路径对照，统一见[设计与代码对照](../implementation-comparison.md)。没有把安装、第三方连通性或设计里的全部验收项标成通过。设计正文按原文保留，其中包含历史规则和未完整落地方案，不能整篇视为当前实现。

## 模块入口

ThinkRail 中本页是[架构](../architecture/README.md)下的模块导航；七组模块分别承接原有设计，下面的源码核验表仍是边界与实现证据的正文。

| 模块 | 设计入口 |
| --- | --- |
| 成员、身份与权限 | [team](team/README.md) |
| 群聊、投递与委托 | [collaboration](collaboration/README.md) |
| 项目任务与专业角色 | [tasks](tasks/README.md) |
| 上下文与长期记忆 | [context](context/README.md) |
| 模型与执行能力 | [capabilities](capabilities/README.md) |
| 界面与内容呈现 | [interface](interface/README.md) |
| 工程与持久化边界 | [engineering](engineering/README.md) |

模块相关的 task 通过稳定 ID 关联，任务与证据从[task 总入口](../tasks/README.md)查阅。模块为何采用某个方案从[决策](../adr/README.md)查阅；开发约束见[规范](../standards/README.md)。

## 1. 成员、身份和权限（team）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| Bot 有持久身份、默认模型／目录／说明；群内配置可以覆盖默认值 | [roster.js](../../ds-bot/src/host/roster.js)、[folders.js](../../ds-bot/src/host/folders.js)、[models.js](../../ds-bot/src/host/models.js)；基础资料在 bots，群覆盖在 room_member_settings。 | [split-team-storage.test.js](../../ds-bot/test/split-team-storage.test.js)、[groups.test.js](../../ds-bot/test/groups.test.js) |
| 用户、主 Bot、群管理员、普通成员各按授权行动；隐私 Bot 另有限制 | [permissions.js](../../ds-bot/src/host/permissions.js)、[privacy.js](../../ds-bot/src/host/privacy.js)；角色标签和专业岗位不授予权限。 | [permissions.test.js](../../ds-bot/test/permissions.test.js) |
| 同一 Bot 的并行、手动新建与切换会话在本地保留 | [threads.js](../../ds-bot/src/host/threads.js)、[parts.js](../../ds-bot/src/host/parts.js)、[channel.js](../../ds-bot/src/host/channel.js) 的 bot-open-part 等动作；身份与会话分别管理。 | [parallel-parts.test.js](../../ds-bot/test/parallel-parts.test.js) |

## 2. 群聊、投递与委托（collaboration）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| 用户消息按群模式和点名选择成员，在成员本群会话执行 | [groups.js](../../ds-bot/src/host/groups.js)、[channel.js](../../ds-bot/src/host/channel.js)；群 sessions 映射与成员活动分别维护。 | [groups.test.js](../../ds-bot/test/groups.test.js)、[group-history-loading.test.js](../../ds-bot/test/group-history-loading.test.js) |
| 普通 Bot 群帖子中的 @ 仅展示；当前群轮次的正常最终回复仍会解析 @；显式工具另有协议 | [groups.js](../../ds-bot/src/host/groups.js) memberTurn／callFrom 与 openingCall、[tools.js](../../ds-bot/src/host/tools.js) post_to_group；[路径差异 F01](../implementation-comparison.md#f01--高bot-正文--是否调用成员取决于发送路径)。 | [group-work.test.js](../../ds-bot/test/group-work.test.js)、[group-goal.test.js](../../ds-bot/test/group-goal.test.js)；本轮分别运行展示和 Goal 当前轮次点名用例。 |
| Bot 交接要有原文、投递和任务来源，重试复用身份 | [delivery.js](../../ds-bot/src/host/delivery.js)、[requests.js](../../ds-bot/src/host/requests.js)、[task-routing.js](../../ds-bot/src/host/task-routing.js)；账本追加、会话 flush、deliveryUncertain 分别处理。 | [ledger.test.js](../../ds-bot/test/ledger.test.js)、[work-protocol.test.js](../../ds-bot/test/work-protocol.test.js) |
| 委托可追问、等待、答复、暂停／取消和回传 | [work-protocol.js](../../ds-bot/src/host/work-protocol.js)、[work-lifecycle.js](../../ds-bot/src/host/work-lifecycle.js)；state.works 与原任务轮次可关联，回传不能代替任务终验。 | [work-protocol.test.js](../../ds-bot/test/work-protocol.test.js) |
| 群目标、共享待办、成员工作面板表达不同事实 | [goals.js](../../ds-bot/src/host/goals.js)、[tools.js](../../ds-bot/src/host/tools.js) 的 group_todo、[tasks.js](../../ds-bot/src/host/tasks.js) 的 group_task；分别是 room.goal、room.todos、room.tasks。 | [group-goal.test.js](../../ds-bot/test/group-goal.test.js)、[group-todos.test.js](../../ds-bot/test/group-todos.test.js)、[group-work.test.js](../../ds-bot/test/group-work.test.js) |

## 3. 项目任务与专业角色（tasks）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| 收件保留原话 v1，助理分析产生 v2 与验收；普通咨询仍可直接答复 | [project-intake.js](../../ds-bot/src/host/project-intake.js)、[project-tasks.js](../../ds-bot/src/host/project-tasks.js)、[project-lifecycle-actions.js](../../ds-bot/src/host/project-lifecycle-actions.js)；projectInbox 与 projectCards 有不同用途。 | [task-lifecycle-flow.test.js](../../ds-bot/test/task-lifecycle-flow.test.js)、[project-questions.test.js](../../ds-bot/test/project-questions.test.js) |
| 计划按显式依赖执行，派工、送达、开工、提交和认可有各自事实 | [project-plan.js](../../ds-bot/src/host/project-plan.js)、[project-progress.js](../../ds-bot/src/host/project-progress.js)、[project-recovery.js](../../ds-bot/src/host/project-recovery.js)；新卡自动投递，旧卡保留原协议，见[流程](../runtime-flows.md)。 | [project-progress.test.js](../../ds-bot/test/project-progress.test.js)、[project-execution.test.js](../../ds-bot/test/project-execution.test.js) |
| 角色配置有版本和快照；同 Bot 可兼任，独立复核仍受合同约束 | [task-role-plugins.js](../../ds-bot/src/host/task-role-plugins.js)、[team-storage/project-roles.js](../../ds-bot/src/host/team-storage/project-roles.js)；角色目录与 Prompt 在 catalog，成员专业关系与快照在群库。 | [task-role-plugins.test.js](../../ds-bot/test/task-role-plugins.test.js)、[project-roles-storage.test.js](../../ds-bot/test/project-roles-storage.test.js) |
| 开发、测试、Git、整体完成分开；退回留在原卡，人工终验由用户决定 | [project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js)、[project-validation.js](../../ds-bot/src/host/project-validation.js)、[project-integration.js](../../ds-bot/src/host/project-integration.js)；policy／receipt／issue 是正式依据，Git 授权必须来自已保存的用户决定。 | [project-lifecycle-receipts.test.js](../../ds-bot/test/project-lifecycle-receipts.test.js)、[task-lifecycle-git-flow.test.js](../../ds-bot/test/task-lifecycle-git-flow.test.js)、[project-stop.test.js](../../ds-bot/test/project-stop.test.js) |
| 任务流程稳定性修订：前置澄清、工具参数合同、一次回传与类型说明 | **本地候选已实现；0.3.10.46 已安装，待启动／重启加载。** [方案与开发 TODO](tasks/2026-12-01-task-flow-reliability.md)第 6 节列出统一就绪判断、平面工具合同、双通知合并与助理承接、答案采用的权威来源、首次开工路径及逐文件改动；第 10 节收敛工程选择。 | 第 9、12 节记录 15 项候选验证与证据；相关回归 568 项及真实 UI 通过，通用冒烟保留 8 项前后相同的基线失败。包校验、隔离运行与日用安装见方案第 12 节交付记录；实际加载、发布及用户验收分别跟进。 |

## 4. 上下文与长期记忆（context）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| 会话用满后压缩或换段，保留身份和历史关联 | [parts.js](../../ds-bot/src/host/parts.js)、[steward.js](../../ds-bot/src/host/steward.js)；更新当前会话与执行关联，不新建另一张任务卡。 | [archived-parts.test.js](../../ds-bot/test/archived-parts.test.js)、[local-agent-context.test.js](../../ds-bot/test/local-agent-context.test.js) |
| Bot、群、团队记忆分作用域保存，支持整理与更改回溯 | [memory.js](../../ds-bot/src/host/memory.js)、[memory-tidy.js](../../ds-bot/src/host/memory-tidy.js)；Markdown、journal 和 snapshots 与 DSH 原始历史分开。 | [memory.test.js](../../ds-bot/test/memory.test.js)、[memory-history.test.js](../../ds-bot/test/memory-history.test.js) |

## 5. 模型与执行能力（capabilities）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| 普通模型和本地 CLI 接入同一会话及团队工具边界 | [providers.js](../../ds-bot/src/host/providers.js)、[model-fast.js](../../ds-bot/src/host/model-fast.js)、[local-agents/](../../ds-bot/src/host/local-agents/)；引擎 thread、进程及 Bot 身份分别管理。 | [local-agents-loop.test.js](../../ds-bot/test/local-agents-loop.test.js)、[local-agent-lifecycle.test.js](../../ds-bot/test/local-agent-lifecycle.test.js) |
| 浏览器、电脑、技能和密钥按配置及批准使用 | [browser-plugins.js](../../ds-bot/src/host/browser-plugins.js)、[computer/index.js](../../ds-bot/src/host/computer/index.js)、[capabilities.js](../../ds-bot/src/host/capabilities.js)、[secrets.js](../../ds-bot/src/host/secrets.js)；浏览器 profile、租约、技能资源和密钥文件不在同一存储。 | [browser-channel.test.js](../../ds-bot/test/browser-channel.test.js)、[permissions.test.js](../../ds-bot/test/permissions.test.js)；真实 Desktop 操作需另行验证。 |
| 连接器、IM 和 Office 是可选能力，不能从配置存在推定已连通 | [connectors/index.js](../../ds-bot/src/host/connectors/index.js)、[im/index.js](../../ds-bot/src/host/im/index.js)、[src/office/](../../ds-bot/src/office/)；外部认证及运行状态由相应服务掌握。 | [connectors-engine.test.js](../../ds-bot/test/connectors-engine.test.js)；本轮未连接第三方账号。 |

定时与用量入口为 [schedules.js](../../ds-bot/src/host/schedules.js)、[usage.js](../../ds-bot/src/host/usage.js)。定时任务使用 DSH 服务，`usage.sqlite` 与团队库分开。两者是已有代码入口，本页没有展开其完整行为审计。

## 6. 界面与内容呈现（interface）

| 需求与边界 | 当前代码及状态依据 | 修改时的验证入口 |
| --- | --- | --- |
| 用户能查看群、任务、计划和结果；团队状态与会话历史有不同刷新面 | [client/index.js](../../ds-bot/src/client/index.js)、[project-task-detail.js](../../ds-bot/src/client/project-task-detail.js)、[task-plans.js](../../ds-bot/src/client/task-plans.js)、[task-results.js](../../ds-bot/src/client/task-results.js)。 | [client-channel.test.js](../../ds-bot/test/client-channel.test.js)、[project-plan-checklist.test.js](../../ds-bot/test/project-plan-checklist.test.js)；视觉和实际交互需按改动检查。 |
| 消息布局、长回复、旁侧提问与结构化视图服务阅读和交互 | [client/reading.js](../../ds-bot/src/client/reading.js)、[side-chat.js](../../ds-bot/src/client/side-chat.js)、[widget-cell.js](../../ds-bot/src/client/widget-cell.js)；不应从展示卡片推导正式任务状态。 | 当前约束见[UI 规范](../design-ui.md)；本轮未更改产品 UI。 |

## 7. 工程与持久化边界（engineering）

团队写入、数据库迁移和管理动作见[数据库设计](../database-design.md)及[数据库规范](../database.md)。本机受限操作入口为 [local-operator.js](../../ds-bot/src/host/local-operator.js)；它有白名单，不是绕过权限的通用 HTTP 通道。DSH 公开接口缺口应记录具体影响，不能修改宿主。

代码及文件归属见[代码结构](../code-structure.md)、[项目结构](../architecture.md)；验证与交付沿[开发规范](../development.md)和[发布规范](../release.md)。

## 8. 按功能归位的设计记录

以下保留原设计日期、正文与变更记录，新增元数据为 draft。记录中的计划、旧版本或既往验收只在原范围成立；当前实现先对照上面的职责表和源码。每份设计只有这里一份正文，`docs/plans/` 只保留旧链接导航。

### 成员与身份 · team

| 设计记录 | 原始日期 |
| --- | --- |
| [角色与权限](team/2026-10-07-roles-and-permissions.md) | 2026-10-07 |
| [Bot 运行配置：预设、模型、思考强度、工作文件夹、能力](team/2026-10-10-bot-runtime.md) | 2026-10-10 |
| [头像库：可复用的自定义头像与批量导入](team/2026-10-23-avatar-library.md) | 2026-10-23 |
| [隐私 Bot](team/2026-10-27-private-bots.md) | 2026-10-27 |
| [One place to change many Bots' model](team/2026-11-13-bot-models.md) | 2026-11-13 |
| [Two sessions of one Bot running at once](team/2026-11-13-parallel-sessions.md) | 2026-11-13 |

### 群聊与协作 · collaboration

| 设计记录 | 原始日期 |
| --- | --- |
| [群聊](collaboration/2026-10-07-group-chat.md) | 2026-10-07 |
| [Bot 之间派活：状态、合并和派活树](collaboration/2026-10-16-bot-handoffs.md) | 2026-10-16 |
| [群聊 Goal](collaboration/2026-11-01-group-goal.md) | 2026-11-01 |
| [群聊共享待办](collaboration/2026-11-10-group-todos.md) | 2026-11-10 |
| [消息账本](collaboration/2026-11-10-message-ledger.md) | 2026-11-10 |
| [Group chat shows what each Bot changed, and opens the change review](collaboration/2026-11-12-group-changes.md) | 2026-11-12 |
| [群聊任务面板](collaboration/2026-11-12-group-task-board.md) | 2026-11-12 |

### 项目任务与角色 · tasks

| 设计记录 | 原始日期 |
| --- | --- |
| [计划二 · 从一期项目任务到任务详情、分配与终验](tasks/2026-11-19-project-task-dispatch.md) | 2026-11-19 |
| [群内多角色、管理员职责与 SQLite 持久化：需求补充](tasks/2026-11-30-group-roles-and-prompts-requirements.md) | 2026-11-30 |
| [群任务执行与群内多角色体系：API、Prompt、SQLite 和完整实施 Plan](tasks/2026-11-30-task-lifecycle-role-plugins.md) | 2026-11-30 |
| [任务流程稳定性改进：讨论结论、修改方案与开发 TODO](tasks/2026-12-01-task-flow-reliability.md)（本地候选与验证记录） | 2026-12-01 |

### 上下文与记忆 · context

| 设计记录 | 原始日期 |
| --- | --- |
| [上下文与记忆：对话分段、上下文管家、记忆](context/2026-10-09-context-and-memory.md) | 2026-10-09 |
| [Restore a memory change from journal.jsonl](context/2026-11-01-memory-restore.md) | 2026-11-01 |
| [记忆的四种读法](context/2026-11-09-memory-layers.md) | 2026-11-09 |

### 执行能力与接入 · capabilities

| 设计记录 | 原始日期 |
| --- | --- |
| [Bot 浏览器、联网搜索、密钥和连接器](capabilities/2026-10-08-browser-and-secrets.md) | 2026-10-08 |
| [浏览器插件：全团队一个后端，每个 Bot 一份 profile](capabilities/2026-10-21-browser-plugins.md) | 2026-10-21 |
| [Office 文档](capabilities/2026-10-27-office-documents.md) | 2026-10-27 |
| [电脑操控：Bot 按用户给的权限用电脑上的应用](capabilities/2026-11-04-computer-use.md) | 2026-11-04 |
| [连接器（Connectors）](capabilities/2026-11-04-connectors.md) | 2026-11-04 |
| [IM：在聊天软件里和 Bot 说话](capabilities/2026-11-04-im.md) | 2026-11-04 |
| [Local agent CLIs as Bots](capabilities/2026-11-04-local-agents.md) | 2026-11-04 |
| [密钥的静态加密（可选）](capabilities/2026-11-12-encrypted-secrets.md) | 2026-11-12 |
| [搜索来源摘要与官方 Search API 接入](capabilities/2026-11-14-search-summaries.md) | 2026-11-14 |
| [GPT 模型快速模式](capabilities/2026-11-26-gpt-fast-mode.md) | 2026-11-26 |

### 界面与阅读 · interface

| 设计记录 | 原始日期 |
| --- | --- |
| [长消息](interface/2026-10-16-long-messages.md) | 2026-10-16 |
| [Bot 视图（widget views）](interface/2026-10-20-widget-views.md) | 2026-10-20 |
| [Side chat（侧边对话）](interface/2026-10-21-btw.md) | 2026-10-21 |
| [消息布局和宽度](interface/2026-10-22-message-layout.md) | 2026-10-22 |
| [侧边栏分组（Sections）](interface/2026-11-04-sidebar-sections.md) | 2026-11-04 |
| [Bot 聊天和群聊的 `/` 菜单](interface/2026-11-13-bot-slash-commands.md) | 2026-11-13 |
| [读长回复](interface/2026-11-13-long-reply-reading.md) | 2026-11-13 |

### 工程与存储 · engineering

| 设计记录 | 原始日期 |
| --- | --- |
| [DSH 让步总账](engineering/2026-10-13-dsh-concessions.md) | 2026-10-13 |
| [从项目工作中提出 AGENTS.md 更新](engineering/2026-10-27-agents-md-upkeep.md) | 2026-10-27 |
| [计划一 · Bot 基础资料与按群拆库的 SQLite 存储](engineering/2026-11-19-team-sqlite-storage.md) | 2026-11-19 |
| [功能卡独立结单，Git 管理师异步集成本地 dev](engineering/2026-11-21-async-dev-integration.md) | 2026-11-21 |
| [后门（Backdoor）：本机受限操作入口](engineering/2026-11-26-backdoor.md) | 2026-11-26 |

## 模块、目标与源码映射

本表按实际状态拥有者划分，七个核心模块在同一 DSH 插件运行时中并列协作；并非每个模块或 Bot 各占一个进程。浏览器入口是执行能力的子模块，共享主插件实现。数据库字典是契约资料，不是一个运行模块。Desktop/Web 使用同一插件入口，本仓库没有 Codex ThinkRail 或 DSH ThinkRail 两个适配模块。

| 模块及稳定 ID | 使用者与问题 | 源码边界 | 关系与目标入口 |
| --- | --- | --- | --- |
| [成员、身份与权限](team/README.md)，dsbot-module-team | 用户、主 Bot 与群管理者：以持久 Bot 身份保存默认配置、群覆盖和权限边界 | roster.js、folders.js、permissions.js、privacy.js | 核心并列模块；[目标](team/goal-and-requirements.md)，dsbot-module-team-goals |
| [群聊、投递与委托](collaboration/README.md)，dsbot-module-collaboration | 群成员及任务协调者：将输入交给本群的正确成员并保留送达、等待与回传依据 | groups.js、delivery.js、work-protocol.js、work-lifecycle.js、ledger.js | 核心并列模块；[目标](collaboration/goal-and-requirements.md)，dsbot-module-collaboration-goals |
| [项目任务与专业角色](tasks/README.md)，dsbot-module-tasks | 管理员、任务助理、执行者、复核者和用户：用原任务卡保存需求、计划、执行轮次、产物、问题和验收 | project-tasks.js、project-plan.js、project-lifecycle.js、project-progress.js | 核心并列模块；[目标](tasks/goal-and-requirements.md)，dsbot-module-tasks-goals |
| [上下文与长期记忆](context/README.md)，dsbot-module-context | 持续工作并需要接续或回溯的 Bot 与用户：在有限模型上下文中保持会话接续与分作用域长期记忆 | parts.js、steward.js、memory.js、memory-tidy.js | 核心并列模块；[目标](context/goal-and-requirements.md)，dsbot-module-context-goals |
| [模型与执行能力](capabilities/README.md)，dsbot-module-capabilities | 配置执行能力的用户与使用能力的 Bot：将模型、本地 CLI、技能及外部能力接到同一身份和授权边界 | models.js、providers.js、local-agents/、browser-plugins.js、computer/、connectors/、im/ | 核心并列模块；[目标](capabilities/goal-and-requirements.md)，dsbot-module-capabilities-goals |
| [界面与内容呈现](interface/README.md)，dsbot-module-interface | 使用 DSH Desktop 或 Web 的团队用户：呈现聊天、任务、设置和产物，并将用户动作送入正式业务入口 | src/client/index.js、api.js、project-task-detail.js、task-plans.js、task-results.js | 核心并列模块；[目标](interface/goal-and-requirements.md)，dsbot-module-interface-goals |
| [工程与持久化边界](engineering/README.md)，dsbot-module-engineering | 维护者、插件运行时和有授权的操作者：维持可核查的团队保存、宿主边界与本机管理入口 | store.js、home-lock.js、team-storage/、local-operator.js、diagnostics.js | 核心并列模块；[目标](engineering/goal-and-requirements.md)，dsbot-module-engineering-goals |
| [团队存储](../database-design.md)，dsbot-database-design | 运行时与维护存储契约的开发者：按目录库、Bot 库和每群库持久化业务对象，沿版本演进与读写校验保存 | ds-bot/src/host/team-storage/split.js 与 split-schema.sql | 属于 dsbot-module-engineering；[目标](../architecture/modules/storage-goals.md)，dsbot-storage-goals |
| [工具注册与作用域](../tools.md)，dsbot-tools | 调用团队工具的 Bot、CLI 适配器与维护者：说明工具来源、会话作用域和调用者上下文，并接到原业务模块 | ds-bot/src/host/tools.js、index.js 与 local-agents/mcp.js | 属于 dsbot-module-capabilities；[目标](../architecture/modules/tool-scope-goals.md)，dsbot-tool-scope-goals |
| [任务专业角色](../task-roles.md)，dsbot-task-roles | 任务助理、执行者、复核者和配置角色的用户：按版本保存角色定义、工作协议和群内分配，在正式任务中使用快照 | ds-bot/src/host/task-role-plugins.js、task-role-prompts.js 与 team-storage/project-roles.js | 属于 dsbot-module-tasks；[目标](../architecture/modules/task-role-goals.md)，dsbot-task-role-goals |
| [浏览器后端插件入口](../architecture/modules/browser-backends.md)，dsbot-browser-backends | Bot 与用户选择编号、脚本或目标式操作 | browser-plugins 三个入口；共享 host/browser 实现 | 属于 dsbot-module-capabilities；[目标](../architecture/modules/browser-backends-goals.md)，dsbot-browser-backends-goals |

各模块的既有日期设计继续在原目录，当前实现与历史方案差异由[设计对照](../implementation-comparison.md)负责。表中目标是可核对的范围整理，不代表全部能力已运行验收。

- [管理员任务卡取消与名称](tasks/2026-12-03-admin-task-cards.md)：管理员取消、看板取消和历史卡保护；与任务专用会话一同集成。
