---
id: trellis-spec-project-handoffs
type: trellis-spec
title: 项目卡受理与可靠交接
status: draft
parent: trellis-spec-backend
references: [dsbot-design-task-lifecycle-role-plugins, dsbot-design-task-flow-reliability]
---

# 项目卡受理与可靠交接

## 范围和触发

修改接单、群任务助理任命、未分配卡扫描或交接恢复时遵守本契约。实现见 [project-handoffs.js](../../../ds-bot/src/host/project-handoffs.js) 和 [project-tasks.js](../../../ds-bot/src/host/project-tasks.js)。

## 会话归属

新正式协调/执行先预留 task/Bot/purpose/work 绑定，确认空白 Session 后再交接；补充、问答、结果和重试沿精确绑定，unknown 或损坏记录不得回落到群日用会话。切换后的新正式工作与旧在途 work 分别按持久身份选路，不能仅按卡是否存在 taskSessions 分支。具体行为和维护入口统一见 [任务会话合同](../../../specs/features/tasks/2026-11-19-project-task-dispatch.md#正式工作会话边界2026-12-02-候选)与[上下文合同](../../../specs/features/context/2026-10-09-context-and-memory.md#正式任务内的压缩与换段2026-12-02-候选)。

## 签名

- `project_task {action:"reply",acceptWork:true,title?,plan?,acceptance?,message,classificationReason?}`：接受工作并先保存原卡；同时提供需求和验收时独立保存两项正文。
- `project_task {action:"scan"}`：本群管理员或管理助理读取 `{roomId,assistantId?,unassigned:[{taskId,title,status,reason,retryable,...}]}`。
- `project_task {action:"retry_handoff",taskId,title?,plan?,acceptance?}`：本群管理员更新未派工原卡并重试交给当前助理。
- 操作者 `project-task-list {roomId}` 也返回 `unassigned`，供只读核查。

## 新生命周期卡

`reply/acceptWork` 保存用户原文 v1，受理时不制定验收。`delegate/retry_handoff` 无需提前提供验收。助理在管理会话按实际 skill／源码证据分析，通过 `submit_requirements` 同次提交 v2、验收、来源、角色快照、typed plan 和完成政策。

新卡 `dispatch` 与 delivery 同次保存，宿主自动投递，禁止再补一次 `message_bot`。真实收件者 pre-step 核对授权目录和绑定成功才开工；正式 `submit/block` 同次登记原 work 的结果义务，最终文字不结算项目执行。五阶段与 TODO owner/status/receipt 从原 plan、round、issue 和有效回执投影。未知投递和 Git 结果先核实，不通过更换 ID 重做。

以下未标注新卡的历史交接／认可细则用于无 lifecycle 的旧卡；受控迁移见 [完整生命周期 Plan](../../../docs/plans/2026-11-30-task-lifecycle-role-plugins.md)。

## 持久契约

`pendingIntakes` 只包含未分类收件。已受理卡通过原卡的计划、执行和交接状态判断，不能因退出该列表就失去管理入口。标题、需求和验收保存在原任务字段；交接状态在 `tasks.extra_json.managementHandoff`，管理员批次通知在 `rooms.extra_json.projectHandoffScan`。后者不出现在公开 state。

发送前保存固定 exchangeId。相同目标、来源序号和正文指纹复用投递记录；结果不确定时先核对当前及历史会话，已入队或已记入持久消息的不重发。修订正文产生新交接；入队前再次校验角色和当前记录身份，不能让旧正文迟到。`handoff` 是最近记录，`scan/unassigned` 才是当前正文的诊断结果。

宿主在保存、任命变更及重载后通知空闲管理员；多卡共用一条群级批次通知，不将该通知绑定到单张卡。失败按30秒提醒管理员检查，最多三轮；管理员决定并调用正式重试。关闭时取消定时器并等待扫描及投递完成。

## 验证和错误矩阵

| 状况 | 扫描结果和动作 |
| --- | --- |
| 有来源，缺规范正文 | `needs_document`，管理员整理原卡后重试 |
| 正文完整，历史暂不可读 | 允许沿原卡发送完整正文 |
| 正文不全且无来源 | `missing_source`，通知管理员解释，不能凭空补全 |
| 助理绑定失效 | `invalid_assistant`，允许 scan，写入重试返回 `TASK_ASSISTANT_INVALID` |
| 投递失败或回执不确定 | `uncertain`，保留正文、错误及消息身份，核对后安全重试 |
| 已有计划或执行轮次 | 不做首次交接恢复；保留原计划和实际轮次 |
| 越权或跨卡执行 | 拒绝；只允许本群当前管理员的管理会话恢复 |

## 基线与错误案例

先接单、后任命助理：宿主唤醒管理员扫描，管理员对原 taskId 重试，助理保存计划并派工，执行者 start 后原轮出现 startedAt。接单后发送失败：原卡保留规范正文和错误。实际已经送达而保存回执中断：重启后核对会话，不能重复发送。

## 所需测试

`project-handoffs.test.js` 覆盖原因、去重、失败、修订及重启；`group-work.test.js` 覆盖真实运行时的管理员、助理、执行者权限与开工链路，以及发送等待期间角色或正文变更；`client-channel.test.js` 检查公开诊断和内部记录隐藏；`task-interactions.test.js` 检查交接审计正文。`dev/project-handoff-smoke.mjs` 在隔离模拟模型宿主验证只任命助理即可启动原卡，结束后停止本次 bench 并核查进程和端口。

正式 `card_round` 无论由 `delegate_work` 还是直接 `message_bot` 派发，都登记以本轮 `dispatchId` 为身份的协议 work。不能只在新工具的包装层登记：保留的旧入口同样会在执行中发出子委托。`group-work.test.js` 必须覆盖管理通知触发派工、负责人委托核实、结果返回后在原轮 `submit/block`，并证明协助者不能替原负责人提交。只校验消息中的 `taskId` 或子结果到达会话不足以证明该链路成立。

以下通知标记仅用于无 lifecycle 的历史卡；新卡使用正式结果与关联 issue 的同一协调义务，当前助理承接、投递去重和正常等待规则见[生命周期合同](../../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#94-共通输入输出和错误)。

历史卡正式提交或阻塞已通过 `projectNotice` 成功通知原派工人时，在该协议 work 保存 `{projectNotice:{event,toId}}`；回合结束只关闭 work，不再自动回传第二条通知。通知失败不得登记此标记，保留协议自动回传。最终交付通知管理员、派工人为助理时，两人各收自己的结果。标记保存在既有 `works_json`，无需改表；项目卡验收状态不受 work 关闭影响。

## 错误与正确做法

错误：卡片已从 pendingIntakes 消失，便认为已下发；或者消息返回成功便标记已开工。

正确：扫描已受理原卡，分别验证交接 delivered、助理的 task_plans 和执行者 start 写入的 task_rounds.started_at。隔离验证与日用实际生效分别记录。

群角色与默认Prompt的业务API由 task-role-plugins.js 管理，独立表与历史编解码由 team-storage/project-roles.js 管理。管理员与助理沿原任命，普通专业角色多选。A08/dispatch须在原保存事务内调用ensureTaskRoleCatalog并合并undo；分析与正式轮次分别保存roleSnapshots。新轮次采用当前默认Prompt，旧轮次正文保持不变。移除/停用角色保存role_removed问题而不免除原必需阶段；只有用户真实scopeChange引用可由助理在新A08中变更需求政策。

## 本次固定候选的边界补充

- 新群有显式专业角色配置或群内含新生命周期卡时，管理员与任务助理必须是有效的不同任命。缺助理仍保存原需求 v1，并记录 `assistant_missing`；管理员不能代助理提交 v2。原卡通过合法任命及问题处理继续，不重建 task。
- 管理员或助理兼职专业执行者时，即使管理会话空闲，正式派工也创建独立执行会话。角色 Prompt 从真实协议 work 对应的原卡／轮次加载冻结版本；管理会话不能代该执行会话调用 start、submit、checkpoint 或 integrate。漏交卷的 P08 提醒回原执行会话。
- 必需独立测试沿正式输入递归寻找开发产出者，穿透中间测试／文档节点；以节点和轮次去重，不能以 Bot ID 跳过另一分叉。派发、复用、恢复、认可和历史采用沿同一判定。
- 移除群成员时，成员、角色禁用、配置审计、任务问题、会话引用及组合设置在同一保存事务内提交，失败一起回滚。提交后归档旧会话并同步工具作用域；不得清除同 Bot 在其他群仍有效的作用域。
- Git unknown 恢复复用原 operationId 和首次目标基线；更换 expectedTargetCommit 不能创建第二次意图。保存过 PR 的恢复也核对固定候选与目标分支，`MERGED` 状态本身不足以确认本 task 已合并。

默认 Prompt 更新沿用稳定 ID、递增版本；历史列表以 ID+version 区分记录，实际采用保存两者和正文。不能每次编辑生成新的 Prompt 身份；既有已采用历史不重写。

角色目录中的版本、协议、事件，以及群成员／采用记录的数组顺序和显式空集合，通过原 `shape_json.roleCollections` 保留稳定键顺序；正文和业务字段仍只在独立表中保存。SQL 主键排序不能代替 append 顺序。改编解码时至少用跨角色多版本后新增群的结构性重建反例核对，不放宽完整源比对。
