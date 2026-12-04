---
id: dsbot-node-state-interactions
type: guide
title: 主链路节点状态与交互
status: draft
parent: dsbot-docs-index
references: [dsbot-runtime-flows, dsbot-code-structure, dsbot-project]
tags: [onboarding, lifecycle, state, interaction]
---

# 主链路节点状态与交互

本页把任务主链路拆成可分别观察的业务对象。它服务于“现在走到哪里、谁应当动作、哪个事实已保存”的阅读，而不是声明一个单一总状态机。卡片、计划节点、执行轮次、任务会话、阶段和用户终验有不同的拥有者和持久字段；界面中的 `taskStatus`、`plannedSummary.status` 和生命周期阶段是从这些事实派生出来的视图。

状态迁移图用 Mermaid 的流程图语法绘制，以便在阅读器中清楚标出状态和风险颜色；“起点／结束（图示）”只表示本图的观察范围，不是业务字段，也不代表用户验收。蓝色突出主要状态，黄色表示等待或检查条件，红色表示受阻、失败或结果不确定。

从[运行流程](../runtime-flows.md)先理解端到端的调用顺序；再用本页定位一个节点的实际状态与交接。这里依据当前工作树的源码静态核对，不表示宿主已启动、任务已经实际运行，或任何用户终验已经完成。

## 1. 受理、问题与需求版本

| 节点 | 拥有者与输入 | 持久事实 | 进入下一步的交互 |
| --- | --- | --- | --- |
| 受理 | 项目群管理员；用户原话、图片、`intakeId` | 收件分类、卡片来源和原始需求 v1 | 管理员保存受理结果，沿同卡交接给任务助理分析。 |
| 问题 | 项目卡；用户回答 | `awaiting_input`、`answer_not_applied`、`applied` 或 `withdrawn` 是问题的派生状态 | 助理把已回答的问题 ID 采纳进当前需求版本，或在问题决策中采纳。 |
| 需求契约 | 生命周期卡；需求 v2、验收条件、计划引用、完成政策 | `lifecycle.requirements`、`policy`、`stages.requirements=completed`、递增 `revision` | `lifecycleView` 找出可派发的节点；不能跳过未采纳的问题或未解决的阻塞事项。 |

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"recordIntake 保存 projectInbox receipt"| pending
    pending -->|"claimProjectIntake 被项目管理会话领取"| planning
    planning -->|"reply(acceptWork=true) 创建新任务卡"| accepted
    planning -->|"clarify 保存待用户补充的问题"| clarify
    clarify -->|"answerProjectQuestion 收到回答"| planning
    planning -->|"chat 将本次输入作为普通问答"| chat
    pending -->|"attach 关联到已有任务卡"| attached
    planning -->|"attach 关联到已有任务卡"| attached
    accepted --> END
    chat --> END
    attached --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class accepted,attached,chat focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class pending,planning,clarify pendingState;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

这是 `room.projectInbox` receipt 的真实 `status`，与后面的任务卡、requirements 和计划节点是不同对象。`accepted` 表示接收动作已创建任务卡的原始需求 v1，不表示已分析出 v2 或已派工；`attached` 只把补充输入关联到已有卡。源码：[project-intake.js](../../ds-bot/src/host/project-intake.js) 的 `recordIntake`、`claimProjectIntake`、`answerProjectQuestion`，以及 [project-tasks.js](../../ds-bot/src/host/project-tasks.js) 的 `reply`、`attach`、`clarify`、`chat`。

```mermaid
flowchart TD
    START(["起点（图示）"])
    START -->|"ensureLifecycle 创建 stages.requirements"| pending
    pending -->|"submit_requirements 保存 requirements v2"| completed
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class completed focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class pending pendingState;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START marker;
```

这是 lifecycle 的 `stages.requirements`，不是 projectInbox receipt。首次 requirements 提交必须是 v2；发布新版本时 requirements 仍保持 completed，而开发、测试、集成和 overall 阶段会重置为 pending，并按新版本的计划与 receipts 重新派生。因此版本更新不画成本图的 `completed → pending`。源码：[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js) 的 `ensureLifecycle`、`publishRequirements`、`derive`。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"问题创建且尚未回答"| awaiting_input
    awaiting_input -->|"用户回答保存"| answer_not_applied
    answer_not_applied -->|"submit_requirements 或 resolve_issue 采纳问题 ID"| applied
    awaiting_input -->|"撤回问题"| withdrawn
    answer_not_applied -->|"撤回问题"| withdrawn
    applied --> END
    withdrawn --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class applied,withdrawn focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class answer_not_applied,awaiting_input pendingState;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

图中是**问题的派生状态**，并不是卡片字段 `status`。`questionState` 依据问题的回答、当前 requirements 中的 `questionIds`，以及决策记录推导它；`submit_requirements` 所调用的 `publishRequirements` 首次只接受 v2，后续版本必须连续递增，并在同一个生命周期修订中保存计划引用和完成政策。源码：[project-question-state.js](../../ds-bot/src/host/project-question-state.js)、[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js)。

```mermaid
sequenceDiagram
    actor U as 用户
    participant M as 群管理员
    participant A as 任务助理
    participant C as 项目卡
    participant L as 生命周期
    U->>M: 群输入和附件
    M->>C: reply(acceptWork=true) 保存原话 v1
    M->>A: delegate 同一张卡，进入独立协调会话
    A->>C: 读取需求、来源与问题
    alt 有待澄清问题
        A-->>U: 提问
        U->>C: 保存回答
    end
    A->>L: submit_requirements(v2、验收、计划、政策、questionIds)
    L->>L: 校验问题采纳、版本和就绪条件
    L-->>A: requirements completed；给出 readyNodes
```

`submit_requirements` 成功表示需求和计划契约已保存，尚不表示任何执行成员已经收到工作。源码：[project-lifecycle-actions.js](../../ds-bot/src/host/project-lifecycle-actions.js) 的生命周期动作、[project-plan.js](../../ds-bot/src/host/project-plan.js) 的计划视图。

## 2. 计划节点与依赖

计划节点由当前保存的正式计划（canonical plan）拥有；`nodeViews` 用轮次、依赖、上下文缺口和正式产物推导节点状态。`ready`、`waiting`、`review`、`verified` 等是**计划视图状态**，不应写成持久的卡片生命周期阶段。

```mermaid
flowchart TD
    blocked_context["上下文缺口<br/>nodeViews=blocked，无 round"]
    blocked_round["轮次受阻<br/>nodeViews=blocked，有 round.planNode.block"]
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"根节点或重规划新节点，且无 contextGap"| ready
    START -->|"有未批准的直接依赖"| waiting
    START -->|"初始 contextGap"| blocked_context
    waiting -->|"所有直接依赖 artifact 已批准，且无 contextGap"| ready
    ready -->|"dispatchNode 创建 round"| assigned
    assigned -->|"投递回执写入 sentAt"| delivered
    assigned -->|"start 写入 startedAt"| active
    delivered -->|"start 写入 startedAt"| active
    active -->|"submit 保存 result"| review
    review -->|"approveRound 或满足生命周期正式 receipt"| verified
    active -->|"blockRound"| blocked_round
    assigned -->|"start/check 调用 blockRound"| blocked_round
    delivered -->|"start/check 调用 blockRound"| blocked_round
    blocked_round -->|"recoverNode 建立 replacement；旧 round superseded"| assigned
    blocked_context -->|"上下文补齐或新计划重新推导"| ready
    verified --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class active,assigned,delivered,ready,review,verified focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class waiting pendingState;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class blocked_context,blocked_round risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

`nodeViews` 在尚无 round 时把根节点且无 `contextGap` 投影为 `ready`，有未批准依赖投影为 `waiting`，有 `contextGap` 投影为 `blocked_context`（图中说明名，实际视图值仍是 `blocked`）。`blocked_round` 则表示已有 round 的 `planNode.block`（同样投影为 `blocked`）。`dispatchNode` 只接受 `ready` 节点。`approveRound` 保存 `acceptedAt`、`acceptedBy` 和 artifact，才能让后继节点变为 `ready`。投递 failure/uncertain 是 lifecycle issue：它可使 lifecycle todo 变为 `blocked`，却不会仅凭投递失败把 round 的 `projectStatus` 改为 `blocked`；后者需要 `planNode.block`。`recoverNode` 只适用于 `blocked_round`：它立即建立替代 round，因此当前节点直接成为 `assigned`，而旧 round 才标为 `supersededBy`。`blocked_context` 要由上下文补齐或新计划重新推导处理。重规划单独产生新计划版本的节点或沿用 `planCarriedRounds`，不把所有旧 review round 一律标为 superseded。源码：[project-plan.js](../../ds-bot/src/host/project-plan.js) 的 `nodeViews`、`dispatchNode`、`approveRound`、`advancePlanLifecycle`，以及 [project-recovery.js](../../ds-bot/src/host/project-recovery.js) 的 `recoverNode`。

## 3. 派发、投递和执行轮次

轮次记录实际一次执行委派：`assignedAt` 表示已登记，`sentAt` 表示消息投递成功，`startedAt` 表示执行者确认开工，`result`/`submittedAt` 表示已交结果。`projectStatus(round)` 由这些字段和 block 派生状态，不存在另一个可独立修改的轮次状态字段；它只返回 `assigned`、`delivered`、`active`、`review`、`blocked`、`failed` 或 `superseded`，不返回 `verified`。

```mermaid
flowchart TD
    accepted["已认可（说明名）<br/>planNode.acceptedAt 已保存"]
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"dispatchNode 保存 round、dispatchId、planNode"| assigned
    assigned -->|"delivery 成功，保存 sentAt"| delivered
    assigned -->|"project_task start，保存 startedAt"| active
    delivered -->|"project_task start，保存 startedAt"| active
    active -->|"submit 保存 result 和 submittedAt"| review
    assigned -->|"start/check 调用 blockRound"| blocked
    delivered -->|"start/check 调用 blockRound"| blocked
    active -->|"运行中调用 blockRound"| blocked
    active -->|"failedAt 或 block.cause=failure"| failed
    review -->|"planNode 保存 acceptedAt（非 projectStatus）"| accepted
    blocked -->|"recoverNode 创建替代轮次"| superseded
    failed -->|"recoverNode 创建替代轮次"| superseded
    accepted --> END
    superseded --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class accepted,active,assigned,delivered,review,superseded focus;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class blocked,failed risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

`assigned`、`delivered`、`active`、`review`、`blocked`、`failed` 和 `superseded` 是 `projectStatus` 的投影视图；轮次自身保存的是时间戳、`planNode.block`、`failedAt`、`result` 和 `planNode.supersededBy`。`accepted` 是本图的说明名，对应 `planNode.acceptedAt`，并不是 `projectStatus` 返回值。投递回执与执行开工是异步路径：源码会优先把已有 `startedAt` 投影为 `active`，即使同一时刻尚未观察到 `sentAt`；因此不能从时间戳先后推断因果。`submit` 也不等于验收通过。源码：[project-status.js](../../ds-bot/src/host/project-status.js)、[project-progress.js](../../ds-bot/src/host/project-progress.js)、[project-recovery.js](../../ds-bot/src/host/project-recovery.js)。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"registerLifecycleDispatch 保存义务"| pending
    pending -->|"投递成功"| sent
    pending -->|"deliveryUncertain"| uncertain
    pending -->|"投递前失败，attempt=not_sent"| blocked
    pending -->|"stop 取消尚未投递的义务"| cancelled
    blocked -->|"inspect_recovery"| RECOVERY["核对原请求、会话与原问题<br/>图示检查，非投递状态"]
    uncertain -->|"inspect_recovery"| RECOVERY
    RECOVERY -->|"not_sent，同 owner 显式 resume"| pending
    RECOVERY -->|"已接收或仍无法确认"| HOLD["保留原状态，禁止重投<br/>图示处理，非投递状态"]
    class RECOVERY,HOLD pendingState;
    sent --> END
    cancelled --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class sent focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class pending pendingState;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class blocked,uncertain risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

这是 `lifecycle.deliveries[id].state` 的持久状态，不是 round 的 `projectStatus`。普通收件人缺失或普通投递异常会记录 delivery issue，delivery 仍可保持 `pending`；开工前 attempt 从 `preparing` 或 `prepared` 被标为 `not_sent` 时才有这里的 `blocked` 路径。恢复必须先用 `inspect_recovery` 核对原请求、账本、会话收件箱与历史，确认 `deliveryState=not_sent`，再用同一负责人、匹配的 inspection 执行 `resume`，并在同一恢复事务中解决原 issue、采纳必要回答，才把原 delivery 置回 `pending`。这是有证据的显式恢复，不是自动重派；观察到已接收或仍无法确认的投递不能恢复为待发送。停止只取消仍为 `pending` 的 delivery。源码：[project-progress.js](../../ds-bot/src/host/project-progress.js) 的 `registerLifecycleDispatch`、`flushLifecycleOutbox`、`markLifecycleDispatchUnsent`，[project-lifecycle-actions.js](../../ds-bot/src/host/project-lifecycle-actions.js) 的 `recordLifecycleIssue`，[project-dispatch-recovery.js](../../ds-bot/src/host/project-dispatch-recovery.js) 的 `inspectUndeliveredDispatch`／`resumeUndeliveredDispatch`，以及 [project-stop.js](../../ds-bot/src/host/project-stop.js)。

```mermaid
sequenceDiagram
    participant P as 生命周期推进器
    participant DB as 团队存储
    participant D as delivery / DSH
    participant E as 执行会话
    P->>DB: 由 readyNodes 自动登记 round + pending delivery
    P->>D: flushLifecycleOutbox / message_bot
    D->>E: followup 或 steer
    par 送达记录路径
        D->>D: sessions.flush
        alt flush 成功
            D->>DB: delivery.js 写 executionSession、sentAt
            D-->>P: delivery 返回
            P->>DB: lifecycle delivery=sent
        else deliveryUncertain
            D-->>P: 不确定结果
            P->>DB: delivery=uncertain + issue
        end
    and 执行会话路径
        E->>P: start（校验绑定、工作目录、分支）
        P->>DB: 写 startedAt
    end
```

新生命周期卡的主路由是：助理 `submit_requirements` 保存契约，宿主根据 `readyNodes` 自动登记和投递；助理不应在此后再手动 `dispatch` 或 `message_bot`。送达记录分三步提交：DSH `sessions.flush`、`delivery.js` 写 round 的 `executionSession/sentAt`、`project-progress` 写 lifecycle delivery=sent；执行者 `start` 与这些写入并行，记录顺序不能当作执行因果。重启恢复扫描的也是保存下来的投递义务。外部投递的“至少一次尝试”不意味着外部副作用恰好一次。源码：[project-progress.js](../../ds-bot/src/host/project-progress.js) 的 `registerLifecycleDispatch`、`flushLifecycleOutbox`、`prepareLifecycleExecution`，以及 [delivery.js](../../ds-bot/src/host/delivery.js)。

## 4. 任务会话、上下文接续和换段

任务会话绑定把一次 coordination 或 execution 工作关联到 DSH session。绑定的 `phase` 是真实字段，只有 `allocating`、`ready`、`unknown`、`closed`：`ready` 可接收工作，`closed` 已不再可用。换段不是 `phase`，而是 binding 上独立的 `transition` 记录；只要它存在，即使 phase 仍为 `ready`，会话也不能作为可用 current session。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"reserve 创建 binding"| allocating
    allocating -->|"新 Session 创建并写入 sessionId"| ready
    allocating -->|"创建结果无法核实"| unknown
    ready -->|"轮次结束、任务完成或协调者失效"| closed
    unknown -->|"任务结束时 reconcile 关闭 binding"| closed
    closed --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class closed,ready focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class allocating pendingState;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class unknown risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

这是**会话绑定真实 phase**，不等同于 DSH 中的 Bot 的运行中/空闲状态，也不等同于轮次状态。`unknown` 不是可自动重试的“暂时阻塞”，而是要求检查原始 allocation 的不确定结果。接续必须保持同一 `taskId`、binding 和可信 handoff 或可恢复的原始记录；checkpoint 用于 compact 的事实保存，并可在写 note 失败时作为 switch 的回退输入。若换段中断且交接无法确认，代码先保留输入并阻止继续，而非假设新会话已完成接管。源码：[task-sessions.js](../../ds-bot/src/host/task-sessions.js)、[task-checkpoints.js](../../ds-bot/src/host/task-checkpoints.js)、[parts.js](../../ds-bot/src/host/parts.js)。

```mermaid
sequenceDiagram
    participant S as 当前 Session
    participant K as task checkpoint
    S->>K: taskSummaryInput 生成受版本保护的摘要草稿
    K->>K: finishTaskSummary 写入摘要正文
    K->>K: captureTaskCheckpoint 核对 compaction 事件并持久化
    Note over S,K: compact 只更新 checkpoint；不创建 successor，也不写 transition
```

`compact` 与 `switch` 是两条不同路径。前者用 `taskSummaryInput`、`finishTaskSummary`、`captureTaskCheckpoint` 保留当前 binding 的可恢复上下文；它不新建 session，也不改变 `binding.sessionId`。

```mermaid
sequenceDiagram
    participant P as parts
    participant B as taskSessions binding
    participant N as 新 session
    P->>P: 形成 task handoff；写 note 失败时回退已验证 checkpoint
    P->>B: beginTaskSessionSwitch 写 transition<br/>{state: allocating, fromSessionId, pendingInputIds}
    P->>N: 创建 successor session
    P->>B: prepareTaskSessionSuccessor 写 toSessionId、handoff、segment
    P->>B: commitTaskSessionSwitch 更新 binding.sessionId（transition 仍存在）
    P->>N: forward handoff 与 pending input
    P->>B: finishTaskSessionSwitch 清除 transition
    alt 任一步无法核实
        P->>B: 保留 transition / contextFailure，等待恢复检查
    end
```

换段图的完成点是 `finishTaskSessionSwitch` 清除 transition，不是仅写好了摘要，也不是 `commitTaskSessionSwitch` 已更新 binding 指针。`task-checkpoints` 会校验摘要来源、版本和 DSH compaction 记录；它拒绝把跨任务输入带入当前任务。若 handoff、successor 或转交无法核实，代码保留 transition 和上下文失败证据，避免把原输入当作已安全接管。源码：[task-checkpoints.js](../../ds-bot/src/host/task-checkpoints.js)、[task-sessions.js](../../ds-bot/src/host/task-sessions.js)、[parts.js](../../ds-bot/src/host/parts.js)。

## 5. 产物提交、复核与集成

开发执行者提交 result 后，节点进入 `review`；它仍等待 node artifact 的正式认可。独立测试轮次固定读取上游已批准候选，不从测试报告或随后的分支头推断候选；测试失败时对外调用 `return_for_changes`，宿主把这次退回保存为 block、反馈/原因/等待条件及 `test_failure` issue，而不是提交测试结果。环境阻塞才直接调用 `block`。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"round 已 start"| executing
    executing -->|"checkpoint 记录检查及证据"| evidence_recording
    evidence_recording -->|"尚有检查或 cleanup"| executing
    executing -->|"开发/通过的测试 submit(result / validationReceipt)"| submitted
    executing -->|"return_for_changes 触发内部 block/test_failure"| blocked
    submitted -->|"approveRound 或 lifecycle receipt 满足政策"| approved
    blocked -->|"recoverNode 建立 replacement assigned"| superseded
    approved --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class approved,evidence_recording,executing,submitted,superseded focus;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class blocked risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

`validation.checking`、`passed`、`checksComplete`、`cleanup` 属于测试轮次的验证记录；`submitted`、`approved`、`superseded` 是本图为说明交互使用的名称，其中持久事实分别是 `round.result/submittedAt`、`planNode.acceptedAt`、`planNode.supersededBy` 和计划/问题记录。独立测试失败使用 `return_for_changes` 对外退回；宿主内部将其记录为 block、反馈与 `test_failure` issue，以便恢复链建立替代 round。环境问题才直接使用 `block`。重规划不统一写 `supersededBy`，而是新计划节点重新推导或携带合同允许的 `planCarriedRounds`。源码：[project-validation.js](../../ds-bot/src/host/project-validation.js)、[project-plan.js](../../ds-bot/src/host/project-plan.js)、[project-tasks.js](../../ds-bot/src/host/project-tasks.js)。

```mermaid
sequenceDiagram
    participant D as 开发轮次
    participant T as 独立测试轮次
    participant I as 集成轮次
    participant L as 生命周期 receipts
    D->>D: submit 交付结果和候选
    D->>L: development receipt/正式 result
    L-->>T: 仅把批准的固定候选作为输入
    T->>T: checkpoint 检查、cleanup
    alt 测试通过
        T->>L: submit + testing receipt（passed）
    else 测试失败
        T->>L: return_for_changes；内部保存 block、反馈与 test_failure
    end
    L-->>I: 允许集成节点读取同一候选
    I->>I: integrate：merge + 验证
    I->>L: finalizeIntegration 写 result、submittedAt、integration receipt
```

生命周期阶段只有在有效 receipt 满足本轮 `completionPolicy` 时才成为 `completed`；对 required=false 的阶段才派生 `not_applicable`，必须有保存的理由。集成节点不经通用 `submit`：`integrate` 完成 merge 与验证后由 `finalizeIntegration` 写入 result、`submittedAt` 和 integration receipt。代码内置的集成后检查范围要看实际集成实现，不能由 receipt 名称推断为全量回归。源码：[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js)、[project-integration.js](../../ds-bot/src/host/project-integration.js)、[project-tasks.js](../../ds-bot/src/host/project-tasks.js)。

## 6. 阶段、用户终验与卡片显示

`lifecycle.stages` 是从计划节点、有效 receipts、开放 issues 和 completionPolicy 汇总得到的生命周期事实；`overall` 还要检查需求版本、计划版本和用户终验。看板 `taskStatus` 则是另一个面向展示的投影。

```mermaid
flowchart TD
    START(["起点（图示）"])
    START --> pending
    pending -->|"当前阶段有运行中或已提交节点"| running
    pending -->|"completionPolicy.required=false 且有 reason"| not_applicable
    running -->|"所有相关节点有满足政策的 effective receipt"| completed
    pending -->|"open/waiting issue 阻塞阶段"| blocked
    running -->|"issue 阻塞阶段"| blocked
    pending -->|"相关节点失败"| failed
    running -->|"相关节点失败"| failed
    pending -->|"任务终止"| stale
    running -->|"任务终止"| stale
    blocked -->|"任务终止"| stale
    failed -->|"任务终止"| stale
    blocked -->|"有证据地 resolve_issue 后重规划/继续"| pending
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class completed,not_applicable,running focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class pending,stale pendingState;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class blocked,failed risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START marker;
```

这张图的状态来自 `stageView`/`derive`；只有 `lifecycle.stages`、receipts 和 issues 会被保存。任务终止时，代码只把尚未 `completed` 或 `not_applicable` 的阶段投影为 `stale`，已完成阶段仍保持完成。receipt 被 supersede 或 void 后会针对当前计划/需求版本重新计算当前阶段，不能把它写成 `completed → stale` 的固定转换。`taskStatus` 可能显示 `planning`、`dispatching`、`active`、`human_review`、`done`、`blocked`、`failed` 或 `cancelled`，但它是 `lifecycleTaskStatus` 对当前事实的派生结果。源码：[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js)、[project-lifecycle-actions.js](../../ds-bot/src/host/project-lifecycle-actions.js)。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"maybeRequestLifecycleAcceptance 创建 humanReview"| pending
    pending -->|"用户 decideAcceptance(approve)"| approved
    pending -->|"用户 decideAcceptance(return)"| returned
    returned -->|"修订计划并形成新的终验请求"| pending
    approved --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class approved focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class pending pendingState;
    classDef risk fill:#fee2e2,stroke:#dc2626,color:#7f1d1d;
    class returned risk;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

`humanReview.status` 是 `pending`、`approved` 或 `returned` 的持久字段。`approved` 使相应完成链可推进；`returned` 会记录 overall issue 并通知协调者，不能被描述为“任务完成后的小意见”。源码：[project-tasks.js](../../ds-bot/src/host/project-tasks.js) 的 `decideAcceptance`、[project-lifecycle-actions.js](../../ds-bot/src/host/project-lifecycle-actions.js) 的 `maybeRequestLifecycleAcceptance`。

## 7. 阻塞、恢复和停止

阻塞事项是 `lifecycle.issues` 中独立对象，状态为 `open`、`decided`、`waiting` 或 `resolved`。解决事项需要 `resolutionEvidence`；只记录决定不会让它变成已解决，也不会自动复活旧轮次。恢复会创建新的轮次并用 `supersededBy` 保留旧轮次历史。

```mermaid
flowchart TD
    START(["起点（图示）"])
    END(["结束（图示）"])
    START -->|"reportTaskIssue 或 blockRound"| open
    open -->|"保存协调决定"| decided
    open -->|"等待外部条件"| waiting
    decided -->|"决定仍依赖外部条件"| waiting
    open -->|"保存 resolutionEvidence"| resolved
    decided -->|"保存 resolutionEvidence"| resolved
    waiting -->|"条件满足并保存 resolutionEvidence"| resolved
    resolved --> END
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class decided,open,resolved focus;
    classDef pendingState fill:#fef3c7,stroke:#d97706,color:#78350f;
    class waiting pendingState;
    classDef marker fill:#f8fafc,stroke:#64748b,color:#0f172a;
    class START,END marker;
```

issue 是否阻塞完成还取决于 `blocksCompletion`；已解决 issue 也不会自动改变旧 round 的 block。协调者根据保存的决策、工作树检查和资格判断调用恢复动作，替代 round 才能继续。源码：[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js) 的 `reportTaskIssue`/`resolveLifecycleIssue`、[project-recovery.js](../../ds-bot/src/host/project-recovery.js) 的 `blockRound`/`recoverNode`。

```mermaid
sequenceDiagram
    actor M as 管理者
    participant C as 生命周期卡
    participant W as 委托工作/执行会话
    M->>C: stopProjectTask(reason、expectedRevision)
    C->>C: 保存 terminal=stopped；取消 pending deliveries
    C->>W: 取消仍打开的委托工作
    C->>W: 检查实际活动 execution sessions
    alt 未发现活动会话
        W-->>C: stopVerification=verified
    else 仍有活动会话
        W-->>C: stopVerification=unconfirmed
    end
```

停止首先写入持久 terminal，确保自动派发不会继续；随后才取消委托并核实会话。因此停止后的看板可在 `stopVerification=unconfirmed` 时显示 `blocked`，核实完成后显示 `cancelled`。停止不是删除，也不能用新的需求发布来复活。源码：[project-stop.js](../../ds-bot/src/host/project-stop.js)、[project-lifecycle.js](../../ds-bot/src/host/project-lifecycle.js) 的 `stopLifecycle`/`lifecycleTaskStatus`。

## 8. 一次定位问题的阅读路径

1. 先读取任务卡的 `lifecycleView`：requirements、stages、todos、issues、nextAction 和 terminal。
2. 对具体 todo 读取当前 plan node 与对应 round：区分未依赖、未投递、未开工、已提交待复核、已阻塞或已替换。
3. 再看该 round 的 task session binding 与 checkpoint，确认消息和上下文实际落在何处。
4. 需要解释完成时，核对对应 stage 的 effective receipt、completionPolicy、humanReview 和开放 issue；不要只依据任务卡颜色或某条聊天消息。

这条路径从派生显示回到持久事实，能避免把“已分配”“已送达”“已开工”“已提交”“节点已认可”“阶段完成”和“用户终验通过”混成同一种完成。
