---
id: dsbot-runtime-flows
type: architecture-design
title: 运行边界、任务流程与交互时序
status: draft
parent: "dsbot-architecture"
references: [dsbot-code-structure, dsbot-features, dsbot-database-design, dsbot-task-roles, dsbot-implementation-comparison, dsbot-document-extraction-report]
tags: [flow, sequence, runtime]
---

# 运行边界、任务流程与交互时序

这些图回答五个问题：代码运行在哪里、用户输入经过谁、新卡和旧卡如何派工、何时算送达或开工、业务数据如何保存。依据为 2026-12-01 工作树源码；图中节点是实际组件或对象，逻辑模块不表示独立进程。蓝色突出主要路径，黄色表示条件或未确定结果，不用颜色宣称运行验收通过。

本次文档抽取对 `0.3.10-local.46` 工作树的插件装配、HTTP 输入、自动投递、CLI 进程和存储入口作了静态补充核对；具体源码及版本差异见[抽取记录](project-document-extraction.md)。图中调用顺序与提交边界用于解释实现，不表示本次启动了宿主、执行了这些流程或验证了已安装实例。

## 1. 组件与进程边界

```mermaid
flowchart TD
    subgraph UI["DSH 界面环境"]
      C["DS Bot 客户端<br/>src/client → client.js"]
    end
    subgraph HOST["DSH 宿主服务端环境"]
      API["channel.js<br/>POST api/bot"]
      RT["DS Bot 运行时 rt<br/>群、任务、权限、投递"]
      DSH["DSH 公开服务<br/>会话、模型、工具"]
    end
    DATA["插件 home<br/>团队 SQLite、账本、记忆"]
    HIST["DSH 管理的会话历史与附件"]
    MODEL["外部模型服务"]
    C -->|"同源 HTTP 业务动作"| API
    API -->|"校验、分派"| RT
    RT -->|"公开调用与执行钩子"| DSH
    RT -->|"业务保存与读取"| DATA
    DSH -->|"管理执行历史"| HIST
    DSH <-->|"模型请求与流式结果"| MODEL
    DSH -->|"宿主会话服务呈现历史"| C
    API -->|"返回快照和活动状态"| C
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class C,API,RT,DSH focus;
```

图要回答：Bot 是否各有一个服务进程？没有这种一一对应。普通 Bot 在 DSH 会话中执行；本地 CLI 路由才涉及对应引擎管理的子进程。Codex 的 app-server 可以复用多个 thread；Claude、ACP 的进程与会话管理按各自适配实现。

本地 CLI 路径单独如下，避免把进程通信与普通 HTTP／存储连接挤在一起。DSH、适配器和工具桥是宿主端组件，CLI 才是宿主启动或复用的外部进程。

```mermaid
flowchart TD
    subgraph HOST["DSH 宿主服务端环境"]
      S["DSH 模型与工具服务"]
      A["local-agents 适配器"]
      B["会话工具桥<br/>MCP／引擎适用路径"]
    end
    P["CLI 子进程<br/>引擎管理 thread／session"]
    S <-->|"本地请求／流式事件"| A
    A <-->|"引擎协议：标准输入输出"| P
    P <-->|"团队工具调用／结果"| B
    B <-->|"经适配器交宿主执行"| S
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class S,A,B focus;
```

证据：[装配入口](../ds-bot/index.js)、[HTTP 路由](../ds-bot/src/host/channel.js)、[CLI 适配](../ds-bot/src/host/local-agents/adapter.js)、[Codex](../ds-bot/src/host/local-agents/codex.js)、[Claude](../ds-bot/src/host/local-agents/claude.js)、[ACP](../ds-bot/src/host/local-agents/acp.js)、[MCP 桥](../ds-bot/src/host/local-agents/mcp.js)。MCP 全称 Model Context Protocol（模型上下文协议），团队工具桥使用会话级授权；图省略不同引擎的桥接传输细节，不表示 CLI 直接访问数据库。

## 2. 用户输入与界面刷新

```mermaid
sequenceDiagram
    actor U as 用户
    participant C as DS Bot 客户端
    participant API as channel.js
    participant S as DSH 会话控制器
    participant G as 群路由／成员会话
    participant B as 业务记录与账本
    U->>C: 在群里提交文字或图片
    C->>API: call(send, sessionId/text/images)
    API->>API: load、解析当前会话、检查能力
    API->>S: sessionController.prompt(mode=queue)
    S->>G: 进入群处理与成员执行路径
    G->>B: 按群路由保存消息与相关业务事实
    G->>S: 成员会话按模型与工具执行
    S-->>C: 通过宿主会话服务呈现执行历史
    loop 团队状态轮询或操作后主动拉取
      C->>API: state(since, models, live, locale)
      API-->>C: 名册变更、liveKey、活动与业务状态
    end
```

这张图区分两个返回面：聊天历史由 DSH 会话服务呈现，团队状态由插件 `state` 拉取。`send` 的成功响应不证明成员已经执行完；团队 `revision` 未变也不证明没有活动。`pull()` 对重叠请求使用顺序号，防止旧响应覆盖新快照。

证据：[api.js](../ds-bot/src/client/api.js) 的 `call`、[channel.js](../ds-bot/src/host/channel.js) 的 `send`／`sendUser`、[groups.js](../ds-bot/src/host/groups.js)、[client/index.js](../ds-bot/src/client/index.js) 的 `pull`、[polling.js](../ds-bot/src/client/polling.js)。图中的业务保存和会话历史分别提交，不承诺一个跨 JSONL、SQLite 和 DSH 的总事务。

## 3. 新任务与历史任务的分界

```mermaid
flowchart TD
    C["读原任务卡"] --> Q{"lifecycle.schemaVersion = 1？"}
    Q -->|"是：生命周期卡"| A["助理 submit_requirements<br/>需求 v2、验收、计划、角色与政策"]
    A -->|"保存成功，按显式依赖推进"| R["宿主登记 round 与 delivery"]
    R -->|"自动调用消息工具投递"| E["按 task/Bot/dispatchId 绑定的独立执行会话"]
    E -->|"pre-step 或 start 校验"| S["记录 startedAt，执行并 submit"]
    Q -->|"否：历史卡"| P["协调者 plan → dispatch"]
    P -->|"登记轮次还未送达"| M["显式 message_bot<br/>或绑定轮次的 delegate_work"]
    M -->|"送达后 start 校验"| LS["旧轮次执行、submit、approve"]
    S --> N["按正式事实推进阶段"]
    LS --> O["按原卡条件放行后续节点"]
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef pending fill:#fef3c7,stroke:#d97706,color:#78350f;
    class A,R,E,S,N focus;
    class Q pending;
```

图要回答：派工后要不要再发一条 `message_bot`？新卡由宿主投递，不应再手动重复发送；历史卡仍需显式投递。旧卡只有受控 `reconcile_stage` 才迁移，普通读取不迁移。

新卡先保存用户原话 v1；管理员接收和助理分析是不同责任。`submit_requirements` 保存分析依据、v2、验收、canonical plan（唯一正式计划）引用、角色快照与完成政策，校验版本、角色及完整执行链。`dispatch` 保存 round 和唯一 delivery 后，投递在保存事务之外执行；这两个步骤不应被理解成一次不可分割的网络操作。

证据：[project-tasks.js](../ds-bot/src/host/project-tasks.js) 的 `acceptWork`／`dispatch`、[project-lifecycle-actions.js](../ds-bot/src/host/project-lifecycle-actions.js) 的 `executeLifecycleAction`／`dispatchLifecycleReady`、[project-progress.js](../ds-bot/src/host/project-progress.js) 的 `registerLifecycleDispatch`／`flushLifecycleOutbox`／`prepareLifecycleExecution`、[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js) 的 `ensureLifecycle`。

## 4. 一次自动派工的持久化时序

```mermaid
sequenceDiagram
    participant A as 任务助理会话
    participant T as project_task／计划模块
    participant DB as 团队存储
    participant P as 生命周期投递器
    participant L as 消息账本 JSONL
    participant D as delivery／DSH
    participant B as 执行成员会话
    A->>T: submit_requirements（当前 revision、v2、节点、政策）
    T->>DB: 保存需求、计划、角色快照
    DB-->>T: 保存成功
    T->>T: 按依赖 dispatch 就绪节点
    T->>DB: 同次保存 round + 唯一 delivery(pending)
    DB-->>T: 保存成功
    T->>P: flushLifecycleOutbox
    P->>D: message_bot（稳定 request_id、taskId、card_round）
    D->>L: 先写原文（适用时，独立于团队事务）
    D->>B: followup 或合法同任务 steer
    D->>D: 等待 sessions.flush
    alt 投递成功
      par 保存送达回执
        D-->>P: 回执
        P->>DB: delivery=sent
      and 成员异步执行，与送达回执不保证先后
        B->>T: pre-step / start：核对任务、目录、分支、会话
        T->>DB: startedAt + 实际执行绑定
        B->>T: submit：固定产物与结果
        T->>DB: 提交与 formalResults 回传义务
      end
    else 入箱后的保存结果不确定
      D-->>P: deliveryUncertain
      P->>DB: delivery=uncertain + issue
      Note over A,P: 交助理核对，不盲换请求 ID 重派
    end
```

图要回答：`assignedAt`、`sentAt`、`startedAt` 能否混用？不能。登记、送达和开工分别有记录；执行前目录检查失败时，状态应解释为“已送达，开工受阻”。重启扫描保存的 pending 义务，结合稳定 ID、收件箱及历史去重；不承诺所有外部副作用恰好发生一次。formalResults 是正式 work 回传义务，也不等于用户终验。

证据：[project-progress.js](../ds-bot/src/host/project-progress.js)、[delivery.js](../ds-bot/src/host/delivery.js)、[requests.js](../ds-bot/src/host/requests.js)、[project-recovery.js](../ds-bot/src/host/project-recovery.js)。

## 5. 完成、退回与再执行

```mermaid
flowchart TD
    R["当前需求版本及计划"] --> D{"开发阶段是否必需？"}
    D -->|"是"| DC["要求匹配当前工作项的正式开发产物"]
    D -->|"否，有保存理由"| DN["开发 not_applicable"]
    DC --> T{"测试阶段是否必需？"}
    DN --> T
    T -->|"是"| TC["指定复核者验证同一候选<br/>保存正式通过回执"]
    T -->|"否，有保存理由"| TN["测试 not_applicable"]
    TC --> G{"集成阶段是否必需？"}
    TN --> G
    G -->|"是"| GC["匹配用户授权与目标<br/>integrate + 实际回执"]
    G -->|"否，有保存理由"| GN["集成 not_applicable"]
    GC --> H{"仍有阻断问题或必需的用户终验？"}
    GN --> H
    H -->|"无问题，终验已满足或不要求"| O["派生整体完成并通知管理员"]
    H -->|"仅等待用户终验"| W["保留待终验，等待用户决定"]
    W -->|"用户通过且条件仍有效"| O
    W -->|"用户退回"| I
    H -->|"有阻断问题"| I["问题保存到原卡，交助理核对"]
    I -->|"修复条件后恢复／接管／重新分析"| R
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef pending fill:#fef3c7,stroke:#d97706,color:#78350f;
    class R,DC,TC,GC,O focus;
    class D,T,G,H,I,W pending;
```

这是阶段条件图，节点实际执行还遵循保存的显式依赖；不表示所有需求都固定只有一轮开发和一轮测试。测试／集成不适用必须有政策和理由，模型不能凭新版本静默免除原来必需的阶段。新候选要匹配自己的测试；需求变化、接管和返工保留历史轮次。`resolve_issue` 保存决定及解决依据，单写一个决定不使问题自动消失。

集成回执的检查内容须逐项看实际证据：当前 `project-integration.js` 本地合并后的内置检查是 `git diff --check`，不代表自动执行完整功能回归；入口也不是旧方案的独立待集成队列。见[设计与代码对照 F04](implementation-comparison.md#f04--高异步-dev-集成方案未完整落为当前实现)。

证据：[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js) 的阶段、有效 receipt 与整体派生、[project-plan.js](../ds-bot/src/host/project-plan.js) 的 `advancePlanLifecycle`、[project-validation.js](../ds-bot/src/host/project-validation.js)、[project-integration.js](../ds-bot/src/host/project-integration.js)、[project-lifecycle-actions.js](../ds-bot/src/host/project-lifecycle-actions.js)、[project-tasks.js](../ds-bot/src/host/project-tasks.js) 的 `decideAcceptance`。

## 6. 业务保存与界面回读

```mermaid
sequenceDiagram
    participant C as 客户端／Bot 工具
    participant S as 业务服务
    participant R as store.save 队列
    participant DB as splitTeamStorage
    C->>S: 请求修改设置或任务
    S->>S: 权限、版本、对象与业务校验
    S->>R: save({required, mutate})，mutate 返回 undo
    R->>R: 核对写权与持久状态 stamp
    R->>DB: 编码完整快照，write + guard
    alt 群集合未变且改动不超过八群
      DB->>DB: ATTACH，BEGIN IMMEDIATE，同事务更新相关库
    else 群集合变化或改动超过八群
      DB->>DB: 构建候选目录、校验、交换整套目录
    end
    DB-->>R: 成功／失败
    R-->>S: 成功发布 revision；mutate 失败执行 undo
    S-->>C: 业务结果
    C->>S: state / 详情回读
```

关键事实是“业务校验 → 保存 → 公开结果”，不是客户端直接写库。`mutate` 路径有撤销函数；不要把这个保证扩展成所有旧式直接修改路径都自动恢复内存。DSH 会话、JSONL 账本、网络投递和 Git 操作都有自己的提交边界。表关系与迁移规则见[数据库设计](database-design.md)。

证据：[store.js](../ds-bot/src/host/store.js) 的 `save`、[team-storage/split.js](../ds-bot/src/host/team-storage/split.js) 的 `edit`／`publish`／`createFile`。

## 7. 任务会话选择与接续

接单先由 task-sessions 按稳定工作绑定决定空白 Session 或原段续接；已有群会话不参与新工作的选择。project-handoffs 预留 coordination，自动派工/显式历史派工分别预留新 execution 工作，结果、补充、问答沿 delivery 的精确 task 目的地回传。旧在途 work 沿原 identity 路由，不按整卡是否有 binding 猜测。

运行中才由 parts 检查本段压力和增长条件，steward 在本任务内部选择 compact/switch。task-checkpoints 核实正式覆盖与版本后恢复摘要+tail；switch 用 durable marker 与 transition 协调旧段停止、目标准备、指针提交和 pending 转交。总体完成的最后回执仅保存/结算，不重新唤醒 closed 协调会话。完整判断、菱形流程和场景见 [原任务 PRD](../.trellis/tasks/12-02-task-scoped-bot-sessions/prd.md)。
