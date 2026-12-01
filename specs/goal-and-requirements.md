---
id: dsbot-project
type: goal-and-requirements
status: draft
title: DS Bot 系统架构与设计
tags: [project, architecture]
references: [dsbot-tools, dsbot-task-roles, dsbot-message-layout, dsbot-local-agents]
---

# DS Bot 系统架构与设计

DS Bot 把用户的一项需求交给有分工的 Bot 团队，在 DeepSeek Harness（DSH）提供的会话中执行，并把任务、消息、产物和验收证据关联起来。本文是系统级总览，说明目标与边界、核心模块的分工和依赖，以及一项工作怎样从输入走到可核查的结果。

## 整体架构图

![DS Bot 整体架构：群路由、任务与轮次、委托工作、上下文和长期记忆的关系](../docs/images/ds-bot-architecture-overview.svg)

外框是 **DSH 宿主**，左侧是 **DS Bot 插件**，右侧是宿主公开的会话、模型路由和工具执行能力。框表示软件职责边界。团队界面通过 `api/bot` 调用业务动作；Bot 在自己的 DSH 会话中调用插件工具。远端模型服务与本地命令行工具（CLI）进程位于宿主边界之外，本地 CLI 经插件适配器接入模型路由。MCP 即 Model Context Protocol（模型上下文协议），用于 CLI 的团队工具桥。

图中将**群路由、任务与轮次、委托工作、会话上下文、长期记忆**分开：蓝色实线表示业务调用与消息投递，灰色虚线表示关联、上下文或记忆支撑、存储与展示。任务轮次与委托工作通过 `taskId`、`dispatchId` 关联；**登记轮次不会自动投递**。上下文换段更新当前会话和执行关联，并刷新记忆快照，仍沿用原任务；记忆按 Bot、群和团队的作用域加载，原始会话历史由 DSH 保存。

### 示例：A 给 B 派任务

假设 A 是工程群的任务助理，B 是本群当前空闲的开发 Bot，要实现“在任务详情显示开始时间”；开发节点之后还有验收节点。本例使用 `delegate_work` 绑定正式执行轮次：`taskId` 指原任务卡，`card_round` 指该轮次号，`dispatchId` 是派工标识，`request_id` 是本次请求重试时沿用的稳定身份。以下是机制示例。

![A 给 B 派任务的时序：登记轮次、委托、路由、投递、执行、结果回传与认可](../docs/images/ds-bot-task-handoff.svg)

图中逐项区分状态：①登记了轮次，⑤输入已送达，⑥成功 `start` 后才算开工；⑦⑧委托结果回到 A 后，⑨仍需核验开发产物并 `approve`，再放行后续验收节点。`work` 表示委托工作，其回传状态不代替任务卡的提交与认可。上下文与记忆在成员会话执行侧生效，不是派工消息必经的中转站。

本例假定 B 空闲；B 忙碌且选择 `when=now` 时，委托协议可能创建独立执行会话，应查本轮实际执行会话记录。任务身份、轮次、会话和 CLI thread 分别管理。

图中①～⑨对应的工具、内部函数和源码文件见 [API 调用链](#旧卡-a-给-b-派任务的-api-调用链)。

阅读顺序：[整体架构图](#整体架构图) → [系统定位与边界](#系统定位与边界) → [核心模块与依赖](#核心模块与依赖) → [关键 API 与源码入口](#关键-api-与源码入口) → [核心对象](#核心对象与协作记录) → [通信与执行流程](#群与-bot-的通信机制) → [工程使用与项目观察](#工程协作如何使用这些能力)。具体主题从[现行设计索引](#现行设计索引)展开。

工具的完整注册来源、实际会话目录与角色加载时机，见[工具规范](tools.md)和[角色与任务推进规范](task-roles.md)。角色定义在设置中统一维护，群内只分配角色；Bot 个人说明描述专长与偏好，正式任务推进由 project_task 回执和程序校验保证。

本文把 **task 称为任务**，保存和展示这项任务的持久记录称为**任务卡**。计划节点、执行轮次、消息交换和委托工作各有职责，下面分别解释。实现中的 `project_task`、`projectCards` 等标识保持现有名称。

本文维护系统方向和模块关系；[architecture.md](architecture.md)负责目录与文件归属，[数据库规范](database.md)、[UI 规范](design-ui.md)等保存专题约束，具体功能设计保存详细规则。[Thinkrail 规范](thinkrail.md)约定文档关系与更新责任。

## 系统定位与边界

### DS Bot 是什么

DS Bot 是一支持久化的 Bot 团队，基于 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness)（DSH）构建，以 Apache 2.0 许可开源。用户可以和一个 Bot 聊天，也可以让一支有分工的团队持续工作，随时查看谁在推进、发生了什么变化、结果依据是什么。

### 插件与宿主

本仓库仅以 `ds-bot` 插件交付，由 DSH Desktop 或 DSH Web 加载。DSH 提供会话、工具与模型，DS Bot 提供团队协作能力。

### 十条核心要求

以下条目描述产品目标，具体实现与支持范围以本地已定设计和相应版本的验证记录为准。

1. **基于 DSH，成员独立。** 每个 Bot 独立运行，保留持久身份。不同 Bot 之间可以协作；同一 Bot 的并行会话，以及手动新建、切换会话入口按本地约定保留，见[项目运行边界](architecture.md#项目运行边界)。
2. **可靠。** 工作始终围绕目标，有证据、有边界、结果可复核。自我改进能力属于后续目标，不能据此自动改写项目规则或扩大权限。
3. **记忆与持久化。** Bot 持续工作并拥有长期记忆。公开 Bot 之间的记忆互相只读，主 Bot 可在授权内修改其他公开 Bot 的记忆；隐私 Bot 的记忆只对其自身和用户开放。Bot 和用户可以管理该 Bot 自身的记忆，群记忆由群成员共享，具体边界见[记忆设计](../docs/plans/2026-10-09-context-and-memory.md)与[隐私 Bot](../docs/plans/2026-10-27-private-bots.md)。
4. **权限分级。** 主 Bot（Main Bot）在 Bot 角色中拥有团队管理权限，可以创建和修改其他非隐私 Bot；普通 Bot 可以修改自身设置。只有用户能删除 Bot、任免主 Bot，以及设置 Bot 或群的沙盒权限。可以有多个主 Bot。岗位职责和任务委派均不授予额外权限，具体规则见[角色与权限](../docs/plans/2026-10-07-roles-and-permissions.md)。
5. **群聊协作。** 群聊是多 Bot 协作的核心形式，支持管理员和不同回答方式。管理员先答模式下，普通问题默认交给管理员；显式点名时由被点名成员回答。管理员管理本群成员和协作，群内派工只交给本群成员，见[群聊设计](../docs/plans/2026-10-07-group-chat.md)。
6. **工作目录明确。** 每个 Bot 可以有自己的工作目录，群也可以设置统一目录。Bot 可调整自身工作目录；群已设统一目录时，成员在该群内沿用它，群目录由用户或主 Bot 修改。实际执行还须绑定任务指定的仓库、分支和工作树。
7. **浏览器独立。** 每个 Bot 有独立的浏览器环境，互不影响。Cookie 导入属于后续目标，不能把未核实的方式写成已交付能力。
8. **界面与动效。** 界面清楚、精致，动效流畅且不妨碍操作。素材使用和交互遵循[界面规范](design-ui.md)。
9. **公开插件接口。** 团队能力只使用 DSH 公开插件 API，不修改宿主或依赖其安装内部文件。缺少宿主能力时，说明具体缺口与影响。
10. **接入本地智能体。** 支持将本地智能体的命令行工具（CLI）接入为 Bot，按同一套协作和权限规则参与团队。运行方式与支持范围见[本地智能体设计](../docs/plans/2026-11-04-local-agents.md)。

## 核心模块与依赖

DSH 提供会话、模型路由、工具执行和宿主界面扩展等公开能力。DS Bot 在这些能力上增加身份、群协作、任务管理和团队界面。下表是软件职责的划分；Bot、会话和模块不必各占一个操作系统进程。

| 核心模块 | 拥有什么职责 | 与其他模块怎样协作 |
| --- | --- | --- |
| 团队界面与业务 API | 展示 Bot、群、聊天、任务和设置，接收用户操作。 | 界面通过 `api/bot` 调用业务动作；会话回复由宿主会话入口展示。界面读取状态和证据，不仅凭消息文字推算任务完成。 |
| Bot 身份、群与执行目录 | 保存 Bot 的持久身份、成员名册、管理员和任务助理，以及群内模型、目录和权限覆盖。 | 为群路由提供成员与配置，目录和身份信息供会话解析、派工和开工校验使用。岗位名称不授予权限。 |
| 群路由 | 按群的回答方式、点名和业务上下文解析接收成员及其本群会话。 | 接收界面群消息和 Bot 交接；委托工作复用消息工具的路由和合同校验。上下文换段后使用更新的当前会话记录。 |
| 统一消息投递 | 接收群路由或团队工具确定的输入，封装来源、附件和关联标识，核对目标会话并记录投递。 | 经 `rt.deliver` 写交接账本、调用 DSH 的 `followup` 或 `steer`、刷新会话并记录送达；执行开工和结果认可仍由任务模块判定。 |
| 任务与轮次（规划、执行与恢复） | 保存任务需求、验收、计划依赖、节点负责人、执行轮次、提交、认可及阻塞恢复记录。 | 依据显式依赖放行节点，绑定实际执行会话和工作树；读取结果和验收证据决定下一步。调用消息投递唤起执行者，不直接代替模型完成工作。 |
| 委托工作协议 | 保存一次委托的等待关系、追问、答复、结果回传与暂停、取消状态。 | 通过 `delegate_work` 等工具和投递层协作；可以绑定任务及派工轮次，但不替代任务卡的提交和认可。 |
| 会话上下文与接续 | 管理会话占用、检查点、压缩、换段和交接包，保持持续工作的上下文。 | 通过 DSH 公开执行钩子和接续能力工作；换段更新群当前会话与实际执行关联，并刷新记忆快照，持久身份、原任务和证据继续关联。 |
| 长期记忆 | 按 Bot、群和团队的作用域保存跨会话知识，管理快照、召回、整理及读写权限。 | 经提示词和执行前钩子为成员会话提供记忆；上下文接续可刷新快照，记忆工具和整理流程更新持久文件。它不替代原任务卡、消息账本或 DSH 原始会话历史。 |
| 模型与本地智能体适配 | 为 Bot 选择模型；把本地命令行工具（CLI）接入 DSH 模型路由。 | 普通模型返回文本和工具调用；本地 CLI 通过适配器回调同一套团队工具，沿用群、身份、任务和权限校验。 |
| 能力接入与权限 | 管理技能、浏览器、电脑操控、连接器、即时通信和密钥等能力的接入与授权。 | 能力按已配置范围提供给 Bot 或群使用；用户、主 Bot 和群内角色沿用各自权限，任务派工不额外扩大授权。 |
| 团队持久化与状态查询 | 保存配置、群任务及执行证据，维护聊天账本、记忆和对应查询入口。 | 业务模块经运行时保存状态，界面和管理工具读取同一套记录；DSH 自己的会话历史和附件由宿主保存。 |

这些模块由 [ds-bot/index.js](../ds-bot/index.js)装配到同一个插件运行时。关键边界是：**任务模块管工作状态，投递模块管输入送达，DSH 会话管模型与工具执行，存储模块管持久记录。** 它们通过运行时函数和公开宿主 API 衔接。

主调用链是：用户从界面提出需求，群路由选定成员，投递层把输入送入该成员的 DSH 会话；会话按模型路由执行，模型需要协作或保存进度时调用插件工具，业务模块保存任务与消息记录，再把回复和状态展示回原群及界面。下文用同一个任务说明这条链中的对象和状态。

Bot 身份与成员名册的实现见 [roster.js](../ds-bot/src/host/roster.js)；按架构模块整理的关键 API、工具和派工调用位置见[下节](#关键-api-与源码入口)。

## 关键 API 与源码入口

本节按[整体架构图](#整体架构图)中的模块定位关键入口。这里的 API 分为三类：

- **HTTP 业务动作**：界面通过 `POST /api/bot` 发送 `{ endpoint, payload }`，`endpoint` 选择具体动作，由宿主认证和插件业务校验共同限定访问。
- **Bot 工具**：模型在 DSH 会话中调用 `project_task`、`message_bot`、`delegate_work` 等工具；`plan`、`dispatch`、`start`、`submit`、`approve` 是 `project_task` 的动作。
- **内部服务与 DSH 调用**：`rt` 是插件各模块共用的运行时，`rt.memberSession`、`rt.deliver` 等函数连接业务模块；`ctx` 是宿主上下文，插件通过它调用 DSH 的公开服务与执行钩子。

源码链接指向实现或宿主接口的调用文件，按表中的动作、工具或函数名在文件内定位。请求字段、返回值和权限细节继续由 [ds-bot-doc](../.agents/skills/ds-bot-doc/SKILL.md) 的[运行接口](../.agents/skills/ds-bot-doc/references/runtime-api.md)和[集成接口](../.agents/skills/ds-bot-doc/references/integration-api.md)维护。

### 按架构模块定位

| 架构图中的模块 | 关键 API、工具及作用 | 源码入口 |
| --- | --- | --- |
| 团队界面与业务 API | 前端 `call(endpoint, payload, signal)` 请求统一路由；宿主用 `ctx.connection.fetch.register` 注册 `/api/bot`，由 `handle` / `rt.channelCall` 分派。`state` 提供界面状态；`send` 经 `sendUser` 调用 `ctx.sessionController.prompt`，把用户输入交给 DSH 会话控制器。 | [client/api.js](../ds-bot/src/client/api.js)、[host/channel.js](../ds-bot/src/host/channel.js) |
| 任务与轮次：Bot 工具 | `project_task` 保存计划、登记轮次、开工、提交和认可；`savePlan`、`dispatchNode`、`approveRound` 保存计划并校验节点依赖与产物认可。对应派工图①、⑥、⑨。 | [project-tasks.js](../ds-bot/src/host/project-tasks.js)、[project-plan.js](../ds-bot/src/host/project-plan.js) |
| 任务与轮次：界面动作 | `project-task-list` / `project-task-detail` 查询任务；`update-project-task-text` / `update-project-task-status` 修改内容或状态；`project-acceptance` 调用 `decideAcceptance` 处理用户人工终验。节点产物的 `approve` 与人工终验分别保存各自结果。 | [channel.js](../ds-bot/src/host/channel.js)、[project-tasks.js](../ds-bot/src/host/project-tasks.js) |
| 委托工作：协议与回传 | `delegate_work` 建立委托；`ask_back` / `answer_work` 处理追问；`cancel_work` 取消委托。正式轮次走 `message_bot`；`rt.protocolExecutionSession` 为正式管理角色兼职执行始终创建独立会话，其他委派按忙碌状态选择执行会话，`rt.registerProtocolDispatch` 保存等待关联；`rt.completeProtocolWork` 和回传队列保存并投递结果。对应②、③、⑦、⑧。 | [work-protocol.js](../ds-bot/src/host/work-protocol.js)、[work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js)、[turns.js](../ds-bot/src/host/turns.js) |
| 委托工作：界面控制 | `answer-work` / `resume-work` / `cancel-work` 分别调用 `rt.answerDelegatedWork`、`rt.resumePausedWork`、`rt.cancelDelegatedWork`，沿原 work 处理答复、继续和取消。 | [channel.js](../ds-bot/src/host/channel.js)、[work-protocol.js](../ds-bot/src/host/work-protocol.js)、[work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js) |
| 群路由与消息交接 | `message_bot` 核对调用者、群成员、任务和正式派工合同；`developmentHandoff` 读取原卡与轮次合同；`rt.memberSession(room, botId)` 经 `groupSessionFor` 取得或创建该成员在本群的当前会话。对应③。 | [tools.js](../ds-bot/src/host/tools.js)、[groups.js](../ds-bot/src/host/groups.js)、[project-tasks.js](../ds-bot/src/host/project-tasks.js) |
| 统一消息投递 | `rt.deliver(...)` 封装 `source`、正文和附件，保存交接账本并核对目标；调用 DSH Agent 的 `followup` / `steer` 后，等待 `ctx.sessions.flush`，再保存送达及本轮实际执行会话。对应④、⑤，⑧回传复用同一服务。 | [delivery.js](../ds-bot/src/host/delivery.js) |
| 会话上下文与接续 | `ctx.on('agent/pre-step', ...)` 参与执行前检查；压缩和换段逻辑管理检查点与交接包。接续时更新群当前会话，调用 `rt.advanceProtocolPart` 更新相关执行绑定，并用 `rt.renewMemory` 刷新记忆快照。支撑成员会话的持续执行。 | [parts.js](../ds-bot/src/host/parts.js)、[steward.js](../ds-bot/src/host/steward.js)、[work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js) |
| 长期记忆 | `remember` / `forget` / `recall` 保存、删除与召回；界面的 `memory-view`、`memory-ask` 等动作由 `memoryEndpoint` 分派，其中 ask 可按要求修改记忆。`ctx.systemPrompt.section` 和 `agent/pre-step` 为会话提供 Bot、群及团队记忆；`renewMemory` 使快照重新加载。 | [memory.js](../ds-bot/src/host/memory.js)、[channel.js](../ds-bot/src/host/channel.js) |
| 团队持久化 | `rt.load()` / `rt.save()` 加载和保存团队状态，沿用写锁和事务边界；任务、群和 work 等结构化状态经团队存储保存，消息账本和长期记忆分别维护自己的文件。贯穿①～⑨。 | [store.js](../ds-bot/src/host/store.js)、[team-storage/](../ds-bot/src/host/team-storage/)、[ledger.js](../ds-bot/src/host/ledger.js)、[memory.js](../ds-bot/src/host/memory.js) |
| DSH 模型路由与本地 CLI 适配 | 插件用 `llm().registerAdapter(routes, adapter)` 接入本地 CLI，`toolsFor` 限定桥接的团队工具；适配器经 MCP 把 CLI 的团队工具请求作为工具调用交回 DSH 执行。A、B 的工具调用继续进入上述业务入口。 | [local-agents/index.js](../ds-bot/src/host/local-agents/index.js)、[adapter.js](../ds-bot/src/host/local-agents/adapter.js)、[mcp.js](../ds-bot/src/host/local-agents/mcp.js) |

DSH 负责会话、模型循环和工具执行；上表中的 DSH 符号对应本仓库的调用位置。界面 `send`、Bot 派工工具和内部 `rt.deliver` 分别承担用户输入、业务交接和会话投递，使用时沿对应入口的权限与状态校验执行。

### 旧卡 A 给 B 派任务的 API 调用链

以下编号与前面的[派工时序图](#示例a-给-b-派任务)一致，沿用 A 为任务助理、B 当前空闲、开发后还有验收节点的前提。

| 图中环节 | 实际调用与源码位置 | 该步保存或能证明什么 |
| --- | --- | --- |
| ① A 登记计划与轮次 | A 的 DSH 会话调用 `project_task plan`、`project_task dispatch`；[project-tasks.js](../ds-bot/src/host/project-tasks.js)分派到 [project-plan.js](../ds-bot/src/host/project-plan.js)的 `savePlan`、`dispatchNode`。 | 保存计划、负责人、轮次和 `dispatchId`，返回本轮编号；这时尚未投递给 B。 |
| ② A 发起委托 | 调用 [work-protocol.js](../ds-bot/src/host/work-protocol.js)的 `delegate_work(to=B, taskId, card_round, request_id, ...)`；带正式轮次时转交 `message_bot`，并设置 `protocolDispatch`。 | 本次请求绑定原任务与轮次，后续重试沿用同一 `request_id`。 |
| ③ 校验合同、解析接收者并登记 work | [tools.js](../ds-bot/src/host/tools.js)调用 `developmentHandoff` 核对原轮次，经 [groups.js](../ds-bot/src/host/groups.js)的 `rt.memberSession` 解析 B；需要选择执行会话时用 [work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js)的 `rt.protocolExecutionSession`，再调用 `rt.registerProtocolDispatch`。 | 保存 A 等 B 的关联，绑定 `taskId`、`dispatchId`、发送与执行会话；本例 B 空闲，沿用其本群会话。 |
| ④ 组织并调用统一投递 | [tools.js](../ds-bot/src/host/tools.js)把任务、群、轮次、正文与附件交给 [delivery.js](../ds-bot/src/host/delivery.js)的 `rt.deliver`，由它构造来源和 DSH 输入消息。 | 保存交接正文，保留可追踪的来源与关联标识。 |
| ⑤ 输入 B 会话并确认送达 | [delivery.js](../ds-bot/src/host/delivery.js)调用 `agent.followup`、等待 `ctx.sessions.flush`，保存账本送达事件及本轮 `executionSession`、`sentAt`。本例采用 followup 排入后续回合。 | 能证明输入已入箱并记录送达；开工仍须检查下一步成功的 `start`。 |
| ⑥ B 开工、执行并提交 | B 的 DSH 会话调用 [project-tasks.js](../ds-bot/src/host/project-tasks.js)中的 `project_task start`；工作完成后调用 `submit`，保存结果和检查证据。 | 核对实际工作区与执行绑定后记录 `startedAt`；提交保存结果与 `submittedAt`，供 A 核验。 |
| ⑦ B 的结果进入委托回传 | [turns.js](../ds-bot/src/host/turns.js)的 `answerSender` 识别协议 work，调用 `rt.completeProtocolWork`；[work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js)的 `complete` 保存委托结束回执、返回地址与完整结果。 | 委托回传具备持久记录；提交、work 结束和节点认可各有自己的条件。 |
| ⑧ 结果投递回 A | [work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js)的 `drainOutbox` 调用 [work-protocol.js](../ds-bot/src/host/work-protocol.js)的 `send(work, 'from', ...)`，再次经过 [delivery.js](../ds-bot/src/host/delivery.js)的 `rt.deliver`。 | 结果按原关联回到 A 的对话；发生接续时解析其当前会话。继续复用统一投递的记录和去重。 |
| ⑨ A 核验开发产物并认可 | A 调用 `project_task approve`，由 [project-tasks.js](../ds-bot/src/host/project-tasks.js)进入 [project-plan.js](../ds-bot/src/host/project-plan.js)的 `approveRound`。 | 保存产物引用与 `acceptedAt`，后续依赖节点才可按计划派发；适用的用户人工终验另走 `project-acceptance`。 |

上下文与记忆贯穿 A、B 的会话执行：[parts.js](../ds-bot/src/host/parts.js)负责检查、压缩与接续，[memory.js](../ds-bot/src/host/memory.js)提供快照和召回；它们支撑执行，不增加一层派工消息中转。界面随后通过 `state`、`project-task-list`、`project-task-detail` 读取上述记录与证据。

## 核心对象与协作记录

### 群、Bot 与会话

| 对象 | 负责表达什么 |
| --- | --- |
| 群（room） | 一个协作空间，保存成员、管理员、任务助理、共享聊天账本和任务卡。群的回答模式决定普通问题先交给谁，群本身不调用模型。 |
| Bot | 一个持久成员身份，保存名称、职责、模型、技能和权限。同一 Bot 可以参加多个群，也可以与用户私聊。 |
| DSH 会话（Session） | 一次持续对话的执行上下文，实际接收模型输入、调用模型和执行工具。群通过 `room.sessions[botId]` 找到该成员在本群的当前会话；换段或目录调整后，会话可能改变。 |

例如，同一个开发 Bot 在工程群和数据群工作，两个群各有它的群内会话。选对 Bot 身份后，还要选对本群会话和任务绑定的工作目录；不能仅按 Bot 名称或默认目录判断执行位置。

### 任务卡、计划节点与执行轮次

| 对象 | 单独解释 | 在“任务详情显示开始时间”这个例子里 |
| --- | --- | --- |
| 任务与任务卡（task） | 任务是一项可独立跟踪和验收的目标；任务卡保存需求、验收条件、计划、负责人、执行和结果。任务补充或一次执行重试通常沿用同一张卡。 | 一张卡记录“在任务详情显示开始时间，精确到秒”，直到实现和原定验收完成。 |
| 计划节点（plan node） | 一版计划中的一项分工，包含负责人、输入、交付物、验收和显式前置依赖。节点号只在对应计划版本中定位这项工作。 | 节点 1 由开发 Bot 实现，节点 2 由另一位验收 Bot 复核；节点 2 依赖节点 1 的已认可产物。 |
| 执行轮次（round） | 某个节点的一次正式派发与执行尝试，保存该次负责人、派工标识、实际会话、开工、结果或阻塞证据。恢复或接管可以生成后继轮次。 | 开发节点的第 1 轮中断，合法恢复后由第 2 轮继续；开发成果认可后，验收节点再取得自己的执行轮次。任务卡仍是同一张。 |

需求版本、计划版本、节点号和执行轮次号分别标识不同对象。修订计划不是自动重跑任务，产生新轮次也不是新建了一张任务卡。

### 消息交换与委托工作：沿同一个例子理解

假设任务助理 A 协调，开发 Bot B 负责节点 1，验收 Bot C 负责节点 2。以下是机制示例，用来解释记录之间的关系，不表示本轮实际派发或实现了这项需求。

| 记录 | 这个例子里记了什么 | 用它能回答什么 |
| --- | --- | --- |
| 消息交换（exchange） | A 发给 B 的这次派工消息：谁发给谁、正文、所属群与任务、何时送达，后来的答复如何关联这次请求。正式派工的 `exchangeId` 与该轮 `dispatchId` 对齐。 | “A 的哪条派工到了 B？B 的这条答复对应哪次请求？” |
| 委托工作（work） | A 把“完成开发节点”委托给 B 后的协作关系：A 在等 B，B 是否追问，结果是否已交回，是否仍有下游委托未结束。 | “这件委托谁还在等？开发结果是否已回到协调者？” |

具体经过是：A 保存正式派工轮次，再用 `delegate_work` 绑定该轮交给 B；该工具复用 `message_bot` 的正式派工校验，同时登记委托关系并调用投递服务。派工消息的往来关联由 exchange 记录，等待与回传由 work 跟踪。B 若追问“精度以哪版需求为准”，A 从原卡答复“当前已确认的要求是精确到秒”，这些问题与答复仍属于原委托，不需要另建任务卡。

B 完成实现并成功提交后，开发结果按协议交回 A。这次开发委托可以结束，**整张任务卡仍可能在等待 C 验收**。所以“消息已送达”“委托已交回”“开发节点已认可”“任务已完成”需要分别核对。具体协议见[工作协议](../ds-bot/src/host/work-protocol.js)和[回传生命周期](../ds-bot/src/host/work-lifecycle.js)。

## 群与 Bot 的通信机制

### 插件工具与投递服务分别是什么

**插件工具是 DS Bot 注册给 Bot 使用的业务函数。** DSH 在相应会话与权限作用域内把工具提供给模型；模型发出带参数的工具调用后，由 DSH 将调用者会话和输入上下文传给插件执行。这里的重要工具有：

| 插件工具 | 负责的动作 | 本例中的作用 |
| --- | --- | --- |
| `project_task` | 保存任务需求与计划，登记派发、开工、检查点、阻塞、提交和认可等状态。 | A 登记开发轮次；B 确认开工并提交；A 核验产物，放行验收节点。 |
| `message_bot` | 解析目标 Bot、核对群与任务上下文、组织要发出的输入，调用投递层。 | 旧卡显式投递已登记的合同；新生命周期卡由宿主持久投递义务完成此步。 |
| `delegate_work` | 委托具体工作，建立等待、追问和结果回传关系；带正式轮次时沿用 `message_bot` 的派工合同。 | A 委托 B 完成开发节点，并跟踪结果交回。它仍需使用原任务卡的提交和认可流程。 |

**投递服务是宿主端 `delivery.js` 中的统一投递实现，入口是运行时函数 `rt.deliver`。** 它根据目标和群成员关系解析或核对实际 Session，封装消息的 `source`、正文与附件，写交接账本，把消息放入 DSH Agent 的 `followup` 或 `steer` 输入队列，再刷新会话并记录送达。

两者都由 DS Bot 插件运行时装配：工具表达“要做哪项业务动作”，投递服务落实“这条输入送到哪个会话、怎样保存和确认送达”。输入入箱后，由接收 Bot 的 DSH 会话继续自己的模型循环。[工具注册](../ds-bot/src/host/tools.js) · [统一投递](../ds-bot/src/host/delivery.js)

### 一次输入经过哪些边界

| 顺序或分支 | 谁交给谁 | 传递的内容 |
| --- | --- | --- |
| 用户入口 | 界面或宿主输入 → 群路由 | 用户文字、附件及任务引用。部分界面操作通过 `POST api/bot` 的 `send` 等业务动作进入；群按回答方式和点名选接收者。 |
| 投递输入 | 群路由或团队工具 → 投递层 → 成员 Session | 带群、任务或收件、交换关系等来源字段的模型输入。A、B、C 分别在各自会话处理自己的输入。 |
| 普通模型执行 | Session → DSH 模型路由 → 模型服务 | 模型上下文、文本回复和工具调用；工具调用再回到对应插件业务模块执行。 |
| 本地 CLI 执行 | DSH 模型路由 → 本地智能体适配器 → CLI | 会话或 thread 输入与流式结果；CLI 调用团队工具时，经回环 MCP 返回 DSH 执行，MCP 即 Model Context Protocol（模型上下文协议）。 |
| 保存与展示 | 插件状态、账本与宿主会话 → 界面和查询入口 | 已保存的任务状态、送达、执行内容与结果。界面摘要不能替代原卡、账本和完整证据。 |

本地 Codex 适配器通过标准输入输出交换 JSON-RPC（结构化远程调用消息），一个引擎进程可以复用多个 thread。CLI thread、Bot 身份和 DSH Session 分别管理，团队工具校验沿原群和任务上下文执行。[Codex 适配](../ds-bot/src/host/local-agents/codex.js) · [MCP 桥](../ds-bot/src/host/local-agents/mcp.js)

### 新卡的需求、交卷与自动推进

新受理卡保存 `lifecycle.schemaVersion=1`。小圈通过 `reply/acceptWork` 或 `delegate` 保存原话 v1，不制定验收。助理先读原卡、已启用 skill 与源码证据，通过 `submit_requirements` 原子保存 v2、验收、执行链、角色快照、Git 安排与完成政策。无生命周期的历史卡继续使用下节旧协议，不能在读卡时自动迁移。

| 事实 | 正式入口与宿主保证 |
| --- | --- |
| 需求完成 | `submit_requirements` 校验当前 revision、角色、版本、完整阶段链和来源，保存需求／验收及原 canonical plan；已要求的阶段和用户终验不能由模型降级。 |
| 派工与开工 | 宿主按依赖创建 round，同时保存唯一 delivery；自动投递并核对当前群、会话、目录及分支。收件者 pre-step 或显式 `start` 校验成功后才保存 startedAt。调用者不再补一次 message_bot。 |
| 开发完成 | `submit` 保存固定 commit 或文档／调查产物，正式 work 的回传义务与提交同次保存；普通最终文字不结单。 |
| 测试完成 | 指定非作者对同一候选保存正式通过回执；`return_for_changes` 保存问题交助理。允许无测试时只显示 not_applicable 及理由。 |
| Git 合并完成 | 已存用户授权、目标和上游交付全部匹配后才派 Git 角色；`integrate` 在事务外执行实际操作并保存真实回执，后置检查满足才认可集成。 |
| 整体完成 | `advancePlanLifecycle` 只依据当前有效版本、各必需阶段、未解决问题及适用的用户终验派生；持久事实通知到小圈。任一子阶段完成都不能替代整体条件。 |
| 问题与返工 | API 校验、投递、执行、测试、Git 与用户退回问题均保存到原卡并通知助理。`resolve_issue` 保存决定；恢复前核实真实条件，保留 itemId 和历史 round，新候选不得沿用旧测试。 |

群角色保存职责、默认 Prompt／版本与受信任 API 工作协议，支持同 Bot 多角色及普通角色多人，管理员保留特殊身份。角色、Prompt 与关系分别保存到 catalog/群库明确表；代码常量只做初始默认种子。旧 JSON 关系经存储适配导入后，当前专业关系以 memberRoles 为准，管理员与助理仍沿原唯一任命。HTTP `set-task-role-bindings` 由用户配置，模型只能读取角色，不能凭简介自任命或授予 Git 权限。分析、取舍和具体修复由 Bot 判断；版本、权限、持久投递、阶段状态和 TODO 回标由宿主校验。普通 Bot 群消息里的 @ 仅展示，显式 `message_bot` 委派与 `post_to_group report_back:true` 讨论分别携带意图标记；用户 @ 仍会调用成员。

实现见 [生命周期核心](../ds-bot/src/host/project-lifecycle.js)、[推进与投递](../ds-bot/src/host/project-progress.js)、[角色合同](../ds-bot/src/host/task-role-plugins.js)及[完整 Plan 与 API／Prompt 对照](../docs/plans/2026-11-30-task-lifecycle-role-plugins.md)。

### 旧卡从正式派工到结果认可

以下五步适用于尚未受控迁移的历史卡。

1. 管理员受理原需求、保存验收条件；已任命任务助理时，经持久管理交接把协调责任交给助理。咨询在原问题答复，需要跟踪的工作沿同一任务卡推进。
2. 协调者用 `project_task plan` 保存节点与显式依赖；用 `dispatch` 为就绪节点登记轮次和 `dispatchId`。保存计划和登记轮次都还不能证明输入送达。
3. 按该轮合同，通过 `message_bot` 或绑定该轮的 `delegate_work` 投递，携带 `taskId`、`card_round` 和稳定 `request_id` 等所需字段。正式派工中的 `reply_to=user` 是工具合同字段，收件目标仍是本群负责人会话。
4. 负责人核对实际目录、仓库、分支和执行绑定，成功 `project_task start` 后才算开工。执行中登记进度，遇阻用 `block`；恢复或接管前核对原执行者、候选和停止条件，沿正式恢复合同继续。
5. 执行者用 `submit` 保存结果。中间成果由协调者核验并 `approve` 后，才能放行依赖节点；最终交付按原卡条件完成或进入已要求的人工终验，由管理员答复用户。结果通知和 work 回传与任务状态衔接，不重复派发同一工作。

| 要报告的状态 | 应核对的记录或证据 |
| --- | --- |
| 已登记派工 | 正式轮次、`assignedAt` 和 `dispatchId`。 |
| 已送达 | 投递回执、`sentAt` 与实际收件会话。 |
| 已开工 | 成功 `start`、`startedAt`，以及执行会话与工作区。 |
| 已提交 | 成功 `submit`、`submittedAt` 和可追踪结果。 |
| 节点已认可 | `approve` 保存的 `acceptedAt` 和确定产物引用。 |
| 任务已完成或通过人工终验 | 原卡的最终条件、验证记录及适用的用户决定。 |

在本例中，若某次派工已送达 B，却因工作树核对失败而没有成功 `start`，就应报告“已送达，开工受阻”；B 的开发结果交回后，也还不能替 C 宣布验收通过。[计划与认可](../ds-bot/src/host/project-plan.js) · [管理交接](../ds-bot/src/host/project-handoffs.js) · [执行恢复](../ds-bot/src/host/project-recovery.js)

### 排队、隔离与重试

- `followup` 排到后续回合，`steer` 在当前执行的下一步注入；只有满足同一任务或收件上下文等条件时才可插入当前工作。正式派工按其合同排队，其他任务的输入保持隔离。
- 路由和历史过滤依靠结构化 `source.taskId`、`intakeId`、`roomId` 与交换关系，正文中写了编号不等于绑定了任务。`source.senderSessionId` 在 Bot 转交路径中保存发送 Bot 的身份 ID；实际会话应查投递和执行记录。
- 同一 `request_id`、同一内容重试返回原回执；同名不同内容拒绝。投递结果不确定时先核对，不换一个 ID 盲目重发。
- 换段、改目录或恢复后，首次送达、当前成员和实际执行的 Session 可能不同，要按迁移与恢复记录解释。模型使用有限上下文，完整事实按需从原任务卡、账本或全文读取；聊天状态会过期。

依据：[投递与来源](../ds-bot/src/host/delivery.js)、[任务隔离](../ds-bot/src/host/task-routing.js)、[执行恢复](../ds-bot/src/host/project-execution.js)。具体参数和权限见 [ds-bot-doc](../.agents/skills/ds-bot-doc/SKILL.md)。

## 数据、上下文与权限边界

| 记录或能力 | 归属与边界 |
| --- | --- |
| 团队配置、成员与任务执行状态 | 由 DS Bot 的目录库、Bot 库和各群 SQLite 保存，业务修改经 API 校验、运行时保存和团队写锁提交。 |
| 群聊与 Bot 交接正文 | 由只追加账本记录，投递原文与送达事件分别核对；长消息按完整读取规则处理。 |
| 模型对话、工具事件和会话附件 | 由 DSH 会话服务保存；群账本、任务摘要和模型历史分别有自己的范围，不能互相当作全集。 |
| 长期记忆与会话接续 | 依照 Bot 与群的记忆边界保存和加载；上下文分段不改变持久身份，不抹掉旧任务证据。 |
| 权限与外部能力 | 用户、主 Bot、群内管理身份、沙盒和能力授权共同限定动作；岗位分工、任务创建或 CLI 接入都不授予额外权限。 |

物理存储、事务与离线维护见[数据库规范](database.md)，记忆和隐私边界见[上下文与记忆](../docs/plans/2026-10-09-context-and-memory.md)、[隐私 Bot](../docs/plans/2026-10-27-private-bots.md)及[角色与权限](../docs/plans/2026-10-07-roles-and-permissions.md)。

## 工程协作如何使用这些能力

工程团队使用上面的身份、任务、通信和持久记录交付工作。用户应能从原需求追到负责人、当前节点、候选、阻塞和验收证据，而不是在多段聊天里自行拼接项目进度。

### 谁对哪些结果负责

这些岗位使用同一套群、任务卡、工具和会话能力，不是额外的软件服务。每个开发群都要明确用户答复、任务推进、候选实现、独立复核和项目全貌分别由谁负责。下表是工作职责；主 Bot、管理员和任务助理的实际权限仍由角色设置及项目授权决定，名称与简介不授予派工权限。

| 岗位 | 负责的结果 | 交付与工作方式 |
| --- | --- | --- |
| 群管理员 | 接收需求、解释项目、明确需要用户决定的事项，对初始化与对外答复负责。 | 保存用户原话 v1 与必要上下文，只判断新建或合并原 task，将工作交任务助理；不在接收阶段预设 v2 或最终验收。 |
| 任务助理 | 每个 task 都有下一步、负责人和可查的结果。 | 用 `project_task` 保存分析、计划、正式结果和决定；新卡由宿主自动派发，旧卡通过 `message_bot` 交接；根据失败原因协调等待、重试、接管或改计划，在原卡汇总验收证据并维护关联文档。 |
| 开发负责人 | 在指定版本与环境完成改动，交付可复验的候选。 | 工程群交付代码、测试和复验方法；数据群核对表与字段，在授权环境验证作业，交付候选和自测结果。 |
| 验收负责人 | 按原条件独立复核同一候选，给出通过、退回或证据不足的结论。 | 工程群核对测试与真实入口；数据群用只读查询核对分区、字段值和重复次数。失败时给样本，交回原节点修复。 |
| 架构责任人 | 维护对应版本的项目全貌，说明变化的依赖与影响。 | 工程侧用 GitNexus 定位代码关系、用源码核实、用 Diffmap 维护导览；数据侧核对物理字段、作业和上下游。向开发交影响范围，向验收交覆盖路径，向用户交变化说明。 |
| 报告工程师 | 用多个 task 的原始记录回答积压、返工、分工等管理问题。 | 写明统计口径、原因和可追溯证据；已有数仓报告模板按对应技能使用。日常单 task 进度由任务助理答复。 |

人数少时可兼任岗位，但须满足共同规则中的独立复核条件。新群及采用生命周期的群必须任命不同于管理员的任务助理；缺任命时保留 v1 与配置问题，不由管理员代行分析。仅完全未迁移旧群保留原兼容统筹行为。

例如，某次改动把写入从接口移到后台作业，开发负责人交实现，验收负责人复验结果，架构责任人查其他写入入口、读取方和历史数据过渡，并更新对应版本的导览。只改显示文案时，由开发与验收完成相应检查。是否设独立报告工程师，取决于是否持续需要跨 task 分析；代码依赖问题和返工统计应各自使用合适的证据。

管理员默认接住普通项目问题并对最终答复负责；已有同版本证据就直接回答，缺少证据时交本群合适成员核对，显式点名按群路由处理。架构责任人临时不可用时由能读取相应版本的成员补位；确需群外专家时，按权限加入本群后再交办。岗位与工具细则见[岗位手册](../docs/bot-role-handbook.zh.md)、[能力清单](../docs/bot-role-profiles.zh.md)及[工程工具指南](../.trellis/spec/guides/engineering-team.md)。

### 项目的初始阶段怎样完成

**管理员对初始化结果负责。** 完成接入时，用户应能读懂项目现状，团队应已走通一项实际工作的交付流程。

| 顺序与负责人 | 实际动作 | 完成后可核对的结果 |
| --- | --- | --- |
| 1. 管理员接入项目 | 确认用途、成员、工作目录、环境与授权，按既有配置启用 task 路由，明确架构责任与其余分工。复用合适成员，需新增 Bot 时由主 Bot 创建。用一个初始化 task 跟进。 | 用户在群里能找到本项目、负责人和初始化进度。已有项目复用现有配置，新项目从首个业务目标和允许的环境开始。 |
| 2. 开发负责人准备组件 | 先检查已有安装，再在项目范围补齐运行时、依赖和测试入口，接入 Trellis。工程项目准备 GitNexus 与 Diffmap，数据项目核对查询、元数据、血缘和测试环境。由实际操作者在自己的 Bot 会话验证工具与权限。 | task 记录可用组件、验证目录与环境、剩余限制。例如能查表但不能写测试分区时，先开展字段核对。 |
| 3. 架构责任人建立首版导览 | 已有项目沿一条真实业务路径核对入口、处理者、存储与使用方，注明基线版本；全新项目先标明已定结构和计划，在首个可运行实现交付后核实。 | 管理员能解释项目用途、数据来源和变更影响，并说明导览的版本与覆盖范围。 |
| 4. 助理组织复验与交接 | 用初始化中的可验收工作或首个真实小需求，走通收件、派工、执行者开工、提交和独立复核，回读原卡与相关文档。已有等价证据直接复用。 | 用户从原 task 能找到需求、负责人、候选、验证结果和项目要求的报告，管理员能在原问题下给出结果。 |

群目录和权限按前文的角色边界处理，任命与派工按[项目派工设计](../docs/plans/2026-11-19-project-task-dispatch.md)执行。架构责任属于本群分工，承担者沿用自身和项目已有权限。[群配置实现](../ds-bot/src/host/roster.js) · [派工负责人判定](../ds-bot/src/host/project-assistant.js)

管理员据此说明哪些工作已经能接、哪些仍受阻、由谁补齐。只验证了本机终端中的工具，就只能报告安装情况；成员在目标会话走通所需路径后，才可宣布该类工作就绪。目录、执行权限或依赖版本变化时，重验受影响的入口。

初始化时沿目标项目的贡献指南、拉取请求模板、持续集成配置和 Git 规范记录实际协作入口与授权。DS Bot 自身的 Git、开发验收和本地交付分别见 [git.md](git.md)、[development.md](development.md)和[release.md](release.md)。通用原则保存在项目规范，工具方法放技能，群名、成员绑定和本群授权留在群配置。

### 用户怎样观察整个项目

用户从项目总览了解最近变化、积压与阻塞，找到负责的 Bot，再展开 task 看原因和证据。群内提问和总览应使用同一版记录。

| 观察对象 | 用户看得到的内容 | 依据和更新责任 |
| --- | --- | --- |
| 项目变化 | 从哪个版本变到哪个版本，技术栈、目录职责、存储或数据流变了什么，并区分候选、合并和发布状态。 | 架构责任人维护 Diffmap，借助 GitNexus 定位后核对源码。上线现状另取发布或运行证据，完成报告链接相关章节。 |
| 项目进度与 Bot 负荷 | 截至何时有多少 task 待分配、执行中、阻塞或待复核，最早等待多久，什么依赖挡住后续。按 Bot 查看节点、等待、退回与重试。 | 助理依据 task、轮次和验收记录更新。评价质量时结合难度、错误原因与复核结果，同一次环境故障的多次重试可追到同一原因。 |
| 一个 task | 用户原话、需求文档、负责人、节点、最近尝试、阻塞与下一步；完成后查看交付版本、验证范围、遗留项和相关报告。 | 执行者登记开工与提交，验收负责人写逐项结果，助理记录恢复或改派决定。信息不完整时标明缺口与最近核对时间。 |

例如，“现在有哪些 task 在重试”可以按最新轮次直接回答。用户要长期保留重试名单，而历史范围尚未约定时，再确认“昨天重试三次、今天已恢复的 task 还要显示吗？”这个选择改变用户看到的结果。[执行轮次状态](../ds-bot/src/host/project-status.js)

架构责任人维护集成分支索引；跨模块分析功能分支时，在对应工作树建索引，查询者显式指定仓库、分支与符号位置。引用前比对候选、索引版本及相关未提交改动。动态调用、零命中或与源码冲突时继续查绑定、配置和测试，不把索引命中当作完整运行证据。[多分支索引与检索核验](../.trellis/spec/guides/engineering-team.md#多分支索引与检索核验)

历史接入和验证记录只证明对应版本与环境；当前群是否就绪、真实任务是否交付、某候选是否已合并、安装或加载，分别取相应记录核对。[工程团队接入记录](../.trellis/tasks/archive/2026-11/11-20-engineering-team-onboarding/report.md) · [团队配置与验证记录](../.trellis/tasks/archive/2026-11/11-20-ds-bot-operator-doc/report.md)

## 架构原则与更新责任

### 共同规则与取舍原则

这些原则约束所有模块和团队工作；工程项目按前文的职责与证据要求使用系统能力。

1. **正确行为优先。** 不为兼容某种宿主行为无限增加复杂度；无法避免的限制记入 [DSH 让步总账](../docs/plans/2026-10-13-dsh-concessions.md)，说明受影响的能力。
2. **在已有授权内推进。** 团队自行查现状、准备环境、分工、实现、复核和交付。只有无法从现有信息确定、且会改变目标或验收含义的业务取舍，超出已有授权的操作，以及明确保留给用户的设置或人工终验，才交给用户。技术阻塞先由团队协调，未受影响的工作继续推进。
3. **咨询与任务各有入口。** 了解现状的问题在原问题下直接答复。需要持续跟踪或独立验收的工作登记为 task；同一目标的补充沿用原 task，新增可独立验收的结果才另建任务。
4. **结论对应证据。** 说明适用版本、环境与核实范围，区分计划、候选实现、已合并、已安装和实际加载。材料缺失或过期时继续查证；仍无法确认的部分写明缺口和下一步负责人。
5. **按约定复核与结单。** 依据原任务的验收条件和改动风险选择检查，复用仍有效的证据。工程交付由候选作者以外的合格成员复核同一固定候选；行为改动有对应测试，界面改动实际查看，文档改动核对内容与链接。任务助理汇总结果，按原卡的权限与流程登记认可或退回，由管理员答复用户；用户明确要求人工终验时，由用户决定该次送验结果。复核通过不自动授予合并、安装或发布权限。
6. **记录可追溯，数据留在本机。** task 保存执行和验收主记录，Trellis 保存需求及需要保留的说明，二者互填引用。按项目约定或用户要求提供完成报告，避免重复材料成为额外结单条件。团队、聊天与记忆保存在本机 DS Bot 数据目录，不把密钥或日用数据放入源码、夹具或公开材料。

### 谁来定方向

DS Bot 的产品方向、已定设计的变更、协作规则、发版和架构由维护者决定。工程团队在具体项目中沿用该项目的决策人、协作约定与授权；岗位分工不能代替这些决定。其他工作由团队按[开发与验收规范](development.md)推进。

引起变化的实施者在同一任务更新本总览及受影响专题，架构责任人核对跨模块关系，审核者检查同一候选，助理跟踪遗漏；具体责任见 [Thinkrail 规范](thinkrail.md#架构变化时谁更新)。本文说明源码所支持的机制与已定目标，运行状态仍需目标实例的实际证据。

## 设计与规划

本节汇集现行设计的阅读入口与维护要求。项目目标说明要实现什么、为什么这样定；详细设计正文说明场景下的可验证行为、取舍与限制；排期、依赖、待办及执行证据随对应任务保存。设计中有规划范围，不代表已经实现、合并、安装或在目标环境生效。

### 什么时候写与怎样维护

- 设计文档用中文。大功能在同一 PR 中附 `docs/plans/<日期>-<主题>.md`，与代码一起审查、一起合并；上游同步专用设计遵循其目录归属。
- 改变已定设计，先取得维护者认可。存在且获准使用 Issue 时带 `maintainer` 标签讨论；当前任务卡已有明确决定时沿用原记录，不另造 Issue。GitHub 入口与授权见 [git.md](git.md#111-仓库与协作权限)。
- 更新时直接修改原文的现行行为，保留原始设计日期，在文末“变更”记录差异和真实关联；不把失效规则叠加在现行正文里。修复偏离既定规则的 bug 通常不必新建设计，但发现文档错误或改变契约时仍须修正相关正文。
- 新增或更名设计时，同步下面的索引，写清读者能从它查到什么；`docs/plans/README.md` 只保留到本节的入口，避免维护两份完整索引。
- 规格、详细正文及文档目录的分工和更新责任统一见 [Thinkrail 与规格维护规范](thinkrail.md)。实施者随改动更新，架构责任人核对跨模块关系，审核者检查同一候选，任务助理登记结果与遗漏。

### 详细设计的格式

```markdown
# 标题

- 日期：设计定下的日期
- 相关：真实的任务、Issue 或 PR 引用

## 为什么
要解决的问题，以及决定当前做法的取舍。

## 已定的行为
在明确条件下可以验证的规则。

## 不做什么
已明确排除的范围。

## 已知限制
按设计工作时仍会遇到的限制及其影响。

## 变更
- 变更日期：具体差异及真实关联。
```

按实际内容取舍章节，不留下占位文字；修订保留原始日期和必要历史。所有新建或修改的 Markdown 文档按用户级约定及 [Thinkrail 规范](thinkrail.md#元数据与关系)补齐稳定身份、类型、标题、状态和必要关系；已有历史设计在本次实际修改时补齐，不批量改写未涉及的旧文档。

### 现行设计索引

以下是本地设计入口，主题摘要用于导航。行为和支持范围以对应正文、维护者决定与适用版本的验证记录为准。

- [GPT 模型快速模式](../docs/plans/2026-11-26-gpt-fast-mode.md)：按供应商和模型申请 Fast 的开关、费用含义及请求转发恢复。

| 文档 | 内容 |
|---|---|
| [群任务执行与群内多角色体系 Plan](../docs/plans/2026-11-30-task-lifecycle-role-plugins.md) | 小圈需求 v1、助理需求 v2、群内多角色、管理员特殊职责、SQLite Prompt 版本及可选测试、五阶段完成、问题统一归助理；逐节点 API、完整 Prompt、可回标实施 TODO 与验收计划，隔离实施与验证中；验收证据和逐项状态见 Plan 的 TODO，不代表已安装到日用群 |
| [后门（Backdoor）](../docs/plans/2026-11-26-backdoor.md) | 本机受限操作入口；从这里定位宿主白名单、Codex 调用、启停命令、测试和后续扩展 |
| [本地上游适配](../scripts/upstream-sync/plans/2026-11-25-local-upstream-decisions.md) | 保留并行会话和任务卡；协作完整流程交付条件及.27断点、设置搜索与预览、二开缺陷报告 |
| [DSH 让步总账](../docs/plans/2026-10-13-dsh-concessions.md) | 因 DSH 本身的限制而做的妥协。判断「是 DS Bot 的 bug 还是 DSH 的限制」先看这里 |
| [角色与权限](../docs/plans/2026-10-07-roles-and-permissions.md) | 用户、Main Bot、群管理员、普通 Bot 各能做什么；Bot 的权限预设和群的统一权限 |
| [隐私 Bot](../docs/plans/2026-10-27-private-bots.md) | 只有用户能开关；其他 Bot 读不到它的文件夹、记忆和会话，外发由用户批准；独立文件夹、删除后的保护和隔离边界 |
| [群聊](../docs/plans/2026-10-07-group-chat.md) | 谁来回答、同时开工与按顺序发言、@ 提及、派活批次、干活中的进度和迟到的回复、审批与全部停止 |
| [群聊 Goal](../docs/plans/2026-11-01-group-goal.md) | 管理员先对齐再写 Goal；分阶段派给成员、每阶段带证据验收；每轮带 Goal 账本防跑偏；空闲时自动推进；暂停、纠偏、终止；会话头胶囊和吊舱显示进度与分工 |
| [Bot 聊天和群聊的 `/` 菜单](../docs/plans/2026-11-13-bot-slash-commands.md) | `/` 菜单里 DSH 命令行的执行被按 agent 作用域遮蔽（菜单行仍在）；DS Bot 动作进菜单：`/scheduled-task`、群里 bare `/goal` 打开群 Goal；技能不受影响 |
| [群聊任务面板](../docs/plans/2026-11-12-group-task-board.md) | Bot 用 `group_task` 显式登记群里的任务：负责人、目标、状态、最新进展、结果摘要、历史；面板上补备注以 `@负责人` 的用户消息下发；数据随群保存 |
| [计划一 · 团队状态按群拆库](../docs/plans/2026-11-19-team-sqlite-storage.md) | 目录库、Bot 基础库与群库的 ER、两种历史来源的导入、成员目录及模型隔离 |
| [计划二 · 从一期项目任务到任务详情、分配与终验](../docs/plans/2026-11-19-project-task-dispatch.md) | 已确认的二期范围：任务列表与详情、按节点派工、动态阻塞处置与接管、人工终验和已完成需求查询 |
| [群聊共享待办](../docs/plans/2026-11-10-group-todos.md) | 每个群一份清单：成员用 `group_todo` 加、勾、删、清空已完成、看，用户在群详情里看、勾、删；随群保存和删除；上限 100 条，满了删一条或清空已完成后再加 |
| [浏览器、搜索、密钥和连接器](../docs/plans/2026-10-08-browser-and-secrets.md) | 每个 Bot 的浏览器和 `read_browser`、`auto` 联网搜索、密钥卡和替换规则、GitHub 连接器(已被 2026-11-04 通用连接器取代) |
| [密钥的静态加密](../docs/plans/2026-11-12-encrypted-secrets.md) | 可选的 `secrets.json` 口令加密：同一文件原子切换成 scrypt + AES-256-GCM 信封；无人值守用环境变量或口令文件解锁；锁定时的行为和回滚 |
| [浏览器插件](../docs/plans/2026-10-21-browser-plugins.md) | 全团队一个浏览器后端，每个 Bot 一份 profile；`refs` / `script` / `task` |
| [电脑操控](../docs/plans/2026-11-04-computer-use.md) | 设置里的总开关和 DSH 提供方；每个 Bot 四档（关 / 只看 / 后台操作 / 可以动前台）；按 Bot 记的应用授权；不能碰的应用；应用租约和前台租约；指示器、停止、「电脑」页；接管和交接卡与浏览器共用 |
| [上下文与记忆](../docs/plans/2026-10-09-context-and-memory.md) | 对话分段、上下文管家（压缩还是换段）、交接包、`read_own_chat`；记忆的存放、格式、权限、整理和冻结 |
| [记忆的四种读法](../docs/plans/2026-11-09-memory-layers.md) | 常驻、增量、自动召回、按需；额度、团队常驻层、定期整理、群的持久日志 |
| [记忆撤销与更改记录](../docs/plans/2026-11-01-memory-restore.md) | 记忆窗口「更改记录」列出 `journal.jsonl` 的改动；按记录 id 对单条添加、修改或删除做逆操作撤销 |
| [Bot 运行配置](../docs/plans/2026-10-10-bot-runtime.md) | Agent 预设、每个 Bot 的模型和思考强度、新 Bot 默认模型、工作文件夹、能力（MCP、技能、能力包） |
| [本地 Agent CLI 作为 Bot](../docs/plans/2026-11-04-local-agents.md) | 本地 agent CLI 作为 Bot 的运行方式（英文文档）：运行方式的选择和切换、会话映射、工具桥、审批、记忆、会话管理与徽标 |
| [头像库](../docs/plans/2026-10-23-avatar-library.md) | 可复用的自定义头像库（`bot/avatars/`，按内容去重）与单张容错的批量导入 |
| [AGENTS.md 维护](../docs/plans/2026-10-27-agents-md-upkeep.md) | 从项目工作中审阅持久规则；用户批准后才原子写入 |
| [消息账本](../docs/plans/2026-11-10-message-ledger.md) | 群里的每条消息先写进群的只追加账本，界面、成员、记忆整理、IM 都从账本读；一轮的工具结果只记序号范围，刷新后不丢；群历史正常显示，旧讨论归档标记不再隐藏内容 |
| [长消息](../docs/plans/2026-10-16-long-messages.md) | 长消息摘要、超过 2 万字时的文件化，以及成员和界面读取全文的规则 |
| [读长回复](../docs/plans/2026-11-13-long-reply-reading.md) | 比可见区域高的 Bot 回复，开头滚出去后顶部出现阅读胶囊：回到开头、显示读到哪一节、按标题跳转 |
| [Bot 之间派活](../docs/plans/2026-10-16-bot-handoffs.md) | Bot 看得到对方的状态；没读的消息合成一条；派活树：下面的活交回后才往上交，不许发给在等结果的 Bot；不设总量和链长上限 |
| [Bot 视图](../docs/plans/2026-10-20-widget-views.md) | Bot 在回答里画视图：固定组件目录的 JSON 蓝图（含图表、输入和本地公式），目录外的放沙箱 html；提问卡回路的泛化 |
| [Side chat（侧边对话）](../docs/plans/2026-10-21-btw.md) | 人顺带问一句：侧栏里的常驻对话，以与会话同构的请求回答、不执行工具、不打断、不进模型可见历史；可追问、可开多条；Bot 之间的 `ask_bot` 另行提案 |
| [消息布局和宽度](../docs/plans/2026-10-22-message-layout.md) | 气泡 / 平铺布局与独立宽度；思考按 Markdown 渲染，支持紧凑预览与完整展开阅读 |
| [侧边栏分组](../docs/plans/2026-11-04-sidebar-sections.md) | 按工作把 Bot 和群聊收进分组：折叠态 3D 微缩角色簇与状态透出、选中行露出、组头 `+`（新建或选已有加入）、右键与拖拽归组、88px 窄栏角色簇方块、Main Bot 工具 `section` 参数 |
| [搜索来源摘要](../docs/plans/2026-11-14-search-summaries.md) | 当前路由的搜索能力与来源长摘要 |
| [IM](../docs/plans/2026-11-04-im.md) | 在微信、飞书、钉钉、企业微信、QQ、Telegram、Discord、Slack 里和 Bot 或群说话：IM 机器人绑一个 Bot，群绑 DS Bot 群；只认配对过的账号；回复和卡片发回聊天软件；只有占着团队锁的 dsh 连接 |
| [Office 文档](../docs/plans/2026-10-27-office-documents.md) | Bot 离线处理 .docx/.pptx/.xlsx：应用带的 payload、`office.js` 命令行、office 路由换成带 `office-tools` 的版本 |
| [连接器](../docs/plans/2026-11-04-connectors.md) | 通用连接器引擎、OAuth、网关、邮箱 |
| [功能结单与异步集成](../docs/plans/2026-11-21-async-dev-integration.md) | 功能卡独立结单、Git 管理师更新本地 dev、快照回执和中断恢复 |

本地已定设计：[上游增量台账与PR管理页](../scripts/upstream-sync/plans/2026-11-26-upstream-catalog.md)，包含PR台账和社区功能/设计判断入口。[设置功能.29部署](../scripts/upstream-sync/reviews/2026-11-26-upstream-2028-implementation.md)与[社区设计增量回执](../scripts/upstream-sync/reviews/2026-11-26-upstream-community-implementation.md)分别记录。
