---
id: dsbot-project-understanding
type: guide
title: 项目主链路：从需求到交付
status: draft
parent: dsbot-docs-index
references: [dsbot-project, dsbot-features, dsbot-runtime-flows, dsbot-node-state-interactions, dsbot-code-structure, dsbot-database-design, dsbot-architecture, dsbot-implementation-comparison, dsbot-document-extraction-report]
tags: [onboarding, source-audit, workflow]
---

# 项目主链路：从需求到交付

**项目的主链路是：用户提出需求，管理员受理并保存原任务，任务助理分析需求和执行计划，宿主按依赖把工作交给 Bot 的独立任务会话；Bot 提交正式产物，系统根据复核、集成及适用的用户终验记录判断整体结果，再回到原群通知用户。**

DeepSeek Harness（DSH）是运行插件的宿主，提供会话、模型调用和工具执行。DS Bot 在其上管理团队、路由、任务及证据。Bot 是持久身份；Session（会话）是承载工作上下文的宿主对象；两者都不能直接当作一个操作系统进程。

本文按当前工作树解释代码，主线以启用任务管理、已任命有效任务助理的新任务为例。没有助理时会记录缺失并等待处理；没有生命周期记录的历史卡沿原合同执行，见[新旧任务分界](runtime-flows.md#3-新任务与历史任务的分界)。源码核对不代表某个日用实例、远端模型或集成目标已经运行验收。

## 1. 先走完一条需求

```mermaid
flowchart TD
    U["用户在群里提出独立交付需求"] -->|"群任务入口转交管理员"| A["1 受理：reply + acceptWork<br/>原卡保存用户原话 v1"]
    A -->|"delegate，同一张卡"| B["2 分析：任务助理独立协调会话<br/>核对资料、问题、目录与执行边界"]
    B -->|"submit_requirements"| C["3 发布：需求 v2、验收、计划节点<br/>阶段政策和角色快照"]
    C -->|"依赖就绪，保存 round + delivery"| D["4 派工：持久投递记录<br/>精确任务会话与稳定请求 ID"]
    D -->|"message_bot → DSH 输入队列"| E["5 执行：pre-step / start 校验<br/>在绑定的工作目录运行模型和工具"]
    E -->|"开发／测试 submit；集成 integrate"| F["6 核验：正式结果与阶段回执<br/>放行后续就绪节点"]
    F -->|"尚有依赖后的工作"| D
    F -->|"必需节点与阶段均满足"| G{"政策是否要求用户终验？"}
    G -->|"要求，等待用户决定"| H["7 用户终验：pending → approved / returned"]
    H -->|"通过，条件仍有效"| I["8 整体完成：派生 overall 状态<br/>保存通知义务并回到管理员／原群"]
    G -->|"不要求"| I
    E -->|"执行受阻"| X["原卡问题：保存原因、证据、等待项"]
    F -->|"复核失败或候选不匹配"| X
    H -->|"退回"| X
    X -->|"助理核对，解决条件后恢复／接管／修订"| B
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef pending fill:#fef3c7,stroke:#d97706,color:#78350f;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class A,B,C,D,E,F,I focus;
    class G,H pending;
    class X risk;
```

图中 1～8 是阅读步骤，不是数据库里的一组状态枚举。第 6 步可以经历多轮开发、测试和集成；每个计划节点标明自己的阶段和依赖。开发／测试节点通过 `submit` 正式提交；集成节点必须调用 `integrate`，由集成实现写入结果和回执，不能用普通 `submit` 代替。`completionPolicy` 决定哪些阶段必需，非代码任务也使用同一张卡保存调查或文档结果，不必人为增加 Git 集成。跳过一个原本必需的阶段需要对应的用户变更依据，不能靠模型自行改政策。

这条链的连接点在源码中分别是：[project-intake.js](../ds-bot/src/host/project-intake.js) 的 `forwardProjectIntake`、[project-tasks.js](../ds-bot/src/host/project-tasks.js) 的 `acceptWork` 和工具分派、[project-handoffs.js](../ds-bot/src/host/project-handoffs.js) 的协调交接、[project-lifecycle-actions.js](../ds-bot/src/host/project-lifecycle-actions.js) 的 `executeLifecycleAction`、[project-progress.js](../ds-bot/src/host/project-progress.js) 的投递与开工检查、[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js) 的状态派生。

## 2. 用一个例子连接这些步骤

假设用户提出“在任务详情显示开始时间”，验收是“页面显示实际开工时刻，未开工时不显示为已开工”。这是一项可以独立验证的交付，管理员先保存原话 v1，再交给助理。助理核对界面所读字段和开工记录，发布 v2，明确修改位置、可观察结果及计划。

```mermaid
flowchart LR
    R["原卡：开始时间需求 v2<br/>验收与阶段政策"] -->|"开发节点就绪"| D["开发节点，负责人 A<br/>执行轮次 1，提交固定产物"]
    D -->|"开发回执有效"| T["测试节点，负责人 B<br/>按政策复核同一份候选"]
    T -->|"若要求集成，且有目标授权"| M["集成节点<br/>核对候选与目标，保存实际回执"]
    T -->|"集成不适用且理由已保存"| P["核对所有必需阶段<br/>与用户终验政策"]
    M -->|"有效回执"| P
    P -->|"条件满足"| O["原卡派生整体结果<br/>向用户说明证据"]
    T -->|"开始时间仍错误"| X["原卡记录失败<br/>同卡返工，新轮次保留旧证据"]
    X -->|"修订并重新派工"| D
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class R,D,T,M,P,O focus;
    class X risk;
```

图里的 A、B 是本例的成员，是否强制独立复核由保存的政策和节点约束决定。开发提交后，系统仍要核对测试是否对应这份候选；测试通过后，是否集成取决于任务政策和已有授权。用户退回时继续在原卡返工，保留需求版本、旧轮次和旧回执，不能把旧候选的通过记录套给新产物。

“开始时间”这一字段也体现主线的三个交接点：`assignedAt` 表示轮次已登记，`sentAt` 表示输入送达，`startedAt` 表示执行上下文校验后确认开工。第三个才是本例需要显示的时间。代码入口见 [project-progress.js](../ds-bot/src/host/project-progress.js) 的 `prepareLifecycleExecution` 与[代码阅读路线](code-structure.md)。

## 3. 每一层拥有哪个对象

| 对象 | 当前实现中的位置 | 回答的问题 |
| --- | --- | --- |
| Bot 与群 | `state.bots`、`state.rooms`；`roster.js`、`groups.js` | 谁在团队中，谁是本群管理员／任务助理，采用哪些模型、目录和权限？ |
| 待受理输入 | `room.projectInbox`；`project-intake.js` | 用户输入尚待分类、需要澄清，还是已关联某张卡？普通问答不必变成新任务。 |
| 项目任务卡 | `room.projectCards`；`project-tasks.js` | 用户原话、需求版本、验收、问题、产物和整体结果在哪里核对？ |
| 计划与节点 | `card.plans`、稳定的 `itemId`；`project-plan.js` | 工作如何拆分，谁负责，直接依赖什么，属于哪个阶段？ |
| 执行轮次 | `card.rounds`、`dispatchId`；`project-execution.js`、`project-progress.js` | 同一项工作这次交给谁、在哪执行、何时开工、提交了什么？ |
| 投递记录 | `card.lifecycle.deliveries`；`project-progress.js` | 输入待发送、已发送、受阻还是结果不确定？重启后应核对哪次原操作？ |
| 任务会话绑定 | `card.taskSessions`；`task-sessions.js` | 协调／执行工作属于哪个精确 Session，换段后接到哪里？ |
| 阶段事实与终验 | `card.lifecycle`、`card.humanReview`；`project-lifecycle.js` | 当前需求与候选具备哪些有效回执，用户终验是否必需，为什么能或不能整体完成？ |
| 委托 work | `state.works`；`work-protocol.js`、`work-lifecycle.js` | 某次委托在等谁、是否追问或回传？work 结束不能替代原卡的正式结果与终验。 |

这些对象相互引用，但生命周期不同。同一 Bot 可以同时拥有私聊、群日用会话和多个任务执行会话；一个节点可以因返工产生多个轮次；同一工作换段沿原绑定接续，不因此变成新需求。各节点的真实状态、转换条件和交互在[节点状态与交互](docs/node-state-interactions.md)逐项展开。

## 4. 现在如何实现主链路

```mermaid
flowchart TB
    subgraph UI["DSH 界面端：DS Bot 客户端模块"]
      C["src/client<br/>群聊、任务详情、设置"]
    end
    subgraph HOST["DSH 宿主执行侧：同一插件运行时 rt 内的模块"]
      API["channel.js<br/>业务请求入口"]
      TASK["groups + project-*<br/>路由、原卡、计划与阶段规则"]
      SEND["delivery + task-sessions<br/>精确会话投递与绑定"]
      EXEC["DSH 公开 Session / Agent API<br/>模型与工具循环"]
      ADAPT["models / providers / local-agents<br/>模型路由与适配模块"]
      STORE["store + team-storage<br/>团队保存队列与写锁"]
      CTX["parts + memory<br/>上下文接续和长期记忆"]
    end
    subgraph DISK["宿主可访问的数据目录：保存职责分开"]
      SQL[("团队 SQLite<br/>配置、卡片、轮次、绑定")]
      LOG[("插件 JSONL 账本及记忆文件")]
      HIST[("DSH 会话历史与附件")]
    end
    subgraph ENGINE["执行后端：位置按配置，CLI 是本地子进程"]
      MODEL["模型服务接口 / 本地 CLI 引擎进程"]
    end
    C -->|"POST api/bot，endpoint + payload"| API
    API -->|"业务动作"| TASK
    TASK -->|"save：持久业务记录"| STORE
    SEND -->|"save：会话绑定、换段记录、轮次与投递状态"| STORE
    STORE -->|"write"| SQL
    TASK -->|"已保存的派工与回传义务"| SEND
    SEND -->|"followup / 合法 steer，flush"| EXEC
    EXEC -->|"project_task 等工具调用"| TASK
    EXEC -->|"请求适用适配器"| ADAPT
    ADAPT -->|"模型请求或 CLI 引擎协议"| MODEL
    CTX -->|"为当前任务加载上下文"| EXEC
    SEND -->|"消息原文与 delivered 账本事件，适用时"| LOG
    CTX -->|"记忆读写"| LOG
    CTX -->|"save：检查点元数据"| STORE
    EXEC -->|"由宿主保存"| HIST
    API -->|"state / 详情回读"| C
    style UI fill:#eff6ff,stroke:#2563eb,color:#1e3a8a
    style HOST fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
    style DISK fill:#f8fafc,stroke:#64748b,color:#0f172a
    style ENGINE fill:#fff7ed,stroke:#c2410c,color:#7c2d12
```

图中区域表示代码和保存职责，不承诺界面、宿主与模型在同一台机器；DSH Web 部署和模型位置由实际配置决定。`groups`、`project-*`、`delivery` 等是插件内模块，跨模块常通过共享 `rt` 函数调用；本项目没有因此另起一个任务调度服务。普通模型和本地命令行工具（CLI）适配器都接在 DSH 的模型路由下。

一次业务保存不覆盖图中全部箭头：团队 SQLite、JSONL、DSH 输入队列、模型请求和 Git 操作各自有提交边界。系统因此保存投递身份、正式回执和不确定状态，恢复时核对原操作。界面通过状态／详情查询看到业务事实，聊天历史还依赖 DSH 会话服务。详细顺序见[运行流程](runtime-flows.md)，物理关系见[数据库设计](database-design.md)。

源码依据：[plugin.js](../ds-bot/plugin.js) 和 [index.js](../ds-bot/index.js) 装配；[channel.js](../ds-bot/src/host/channel.js) 接业务请求；[delivery.js](../ds-bot/src/host/delivery.js) 投递；[store.js](../ds-bot/src/host/store.js)、[ledger.js](../ds-bot/src/host/ledger.js)、[memory.js](../ds-bot/src/host/memory.js) 分别拥有保存边界。

## 5. 其他能力怎样接在主线周围

| 能力 | 在主线中起的作用 | 接着读哪里 |
| --- | --- | --- |
| 私聊、普通群聊与任务群输入 | 用户入口和团队沟通；任务管理开启时仍先区分问答、补充与新交付。 | [运行流程](runtime-flows.md)、[群聊与委托](features/collaboration/README.md) |
| 成员、角色、目录与权限 | 确定谁处理工作以及允许的执行边界；角色名称本身不授予权限。 | [成员与权限](features/team/README.md)、[角色加载](task-roles.md) |
| 上下文、检查点和记忆 | 会话变长时压缩或换段，沿任务身份恢复必要上下文；长期记忆支持跨会话知识。 | [上下文模块](features/context/README.md)、[节点会话状态](docs/node-state-interactions.md) |
| 模型、本地 CLI、浏览器、电脑、连接器、IM 和 Office | 为执行节点提供完成工作的手段，沿用工具与授权边界。 | [执行能力](features/capabilities/README.md)、[工具来源](tools.md) |
| 团队界面、搜索、诊断、用量与定时 | 帮助观察和管理；共享清单 `group_todo`、成员工作 `group_task` 与正式 `project_task` 各有用途。 | [界面模块](features/interface/README.md)、[工程模块](features/engineering/README.md)、[功能核验](features/README.md) |

## 6. 下一页怎么读

按[运行流程](runtime-flows.md) → [节点状态与交互](docs/node-state-interactions.md) → [数据库设计](database-design.md) → [代码层级与关键方法](code-structure.md)读。第一遍跟随本页“开始时间”例子走完，第二遍从状态图找到“卡在何处、由谁推进、需要什么证据”，第三遍沿函数入口读实现。

日期命名的历史设计、抽取记录和旧手册不作为主线必读；需要解释沿革或查具体功能时，从[设计与代码对照](implementation-comparison.md)和[资料入口](../docs/README.md)进入。当前流程只维护上述正文，各入口引用同一份内容。
