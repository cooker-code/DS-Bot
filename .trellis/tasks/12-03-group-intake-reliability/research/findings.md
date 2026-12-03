---
id: dsbot-group-intake-reliability-findings-20261203
type: verification-report
title: 群需求等待、重复建卡与实际会话的调查
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-task-scoped-bot-sessions-design-20261202, dsbot-database, dsbot-task-roles]
---

# 群需求等待、重复建卡与实际会话的调查

## 用户问题和取证边界

用户先要求解释未接收“设置中增加任务卡默认展示状态设置”的原因，再给方案；后确认管理员开始受理，要求用 Trellis 规划，描述长时间无反馈和会话归属，列出上游 PR，再解决问题。

读取范围为目标群本机受限 API、插件群账本、插件 inflight 投递记录及源码，没有读取 DSH 私有会话文件、登录材料或密钥。多次 API 是带时间的观察，不构成跨请求同一事务快照。原始摘录存于本目录 JSON；运行状态可能继续变化。

## P1：保存后约 50 分钟才得到首次受理回复

时区为 Asia/Taipei，日期均为 2026-12-03。

| 时间 | 已观察事实 | 判断 |
| --- | --- | --- |
| 16:43:27—16:48:21 | 1,378 条无正文 User 消息进入群账本 | 空转早于本次需求 |
| 17:58:31.859 | #3142 保存功能原话，收件 intake-fa06c2e3-0967-4104-8d60-6b4ce13e0de1 | 已收到不等于已领取 |
| 18:10:20.106 | 小圈群会话 PI_AI_ERROR: WebSocket error | 仅证明模型连接失败，不证明处理过本需求 |
| 18:15:24.345 | #3144“@小圈 你为什么没有接受这个任务”，收件 intake-972f835d-29c4-4fd4-b9ed-ad0db02792b2 | 用户在追问原需求 |
| 18:29:20 快照 | 261 条未消费投递，256 条含空 User 正文；两条真实输入在第260、261位 | 长时间等待发生在实际领取前 |
| 18:48:20.785 | 小圈首次向 #3142 回复接收功能需求 | 距原文保存约49分49秒 |
| 18:48:31.578 | 原需求向当前任务助理交接 delivered | 不代表发布需求分析或开发开工 |

18:29 时两条收件均为 pending、无 planningAt；后续已经受理，不能沿用“现在仍未受理”的旧结论。现界面隐藏收件回执，仅展示正式任务及有限事件，用户难以区分等待阶段。

## P2：已复现的空轮次机制

- `groups.js:1715`：管理员有无 taskId/intakeId 的活动群调用，busyKeys 含 undefined；待队列全是另一任务消息时，find 未命中，firstKey 也为 undefined。
- `groups.js:1720`：因 busyKeys.has(undefined) 未退出；1725—1728 把真正消息全部放回，queued 变为空。
- `groups.js:1752`：runRoundFrom 把空批次补成 `{text:''}`，后续记为 User 并唤醒管理员。
- `groups.js:1927`：finally 看见等待消息又立即 startRound，形成循环。
- 原 startRound 抽取后隔离运行三轮，均为 receivedQueue=[]、generatedPosts=[{text:''}]、deferredCount=1，真实消息未推进。已安装 .56 的 groups.js 与当前源码一致。

该代码路径已复现且与现场吻合；历史内存 busyKeys 未持久保存，不能宣称逐轮重放当时现场。连接错误是叠加故障，不是已证明的空转触发原因。

## P3：原需求和追问形成两张同名卡

| 卡 | 原始来源 | 当前观察 | 助理会话 |
| --- | --- | --- | --- |
| 4cf52f25-5f7f-4980-bb74-69000ad180aa | #3142 功能需求 | planning，交接 delivered，rounds=[] | session-b9079ef3-029a-4de5-b59b-0364f4c11686 |
| 7c449d19-a028-420e-9b96-8d86be3384a7 | #3144 追问 | planning，交接 delivered，rounds=[]；parentTaskId指向上一卡 | session-c1ca057f-0cb1-4332-af13-74a931442c0d |

第二卡 requirement 仅有追问，classificationReason 却解释“消息3142提出独立的新功能”。当前输入和引用前文发生分类错位；parentTaskId 只增加关系，不证明重复工作已撤销。

`project-tasks.js:81` 的 acceptWork 按 intake 去重，574行的 reply acceptWork=true 受理当前 intake。不同 intake 的语义分类仍依赖管理员；本次追问不属于 bareManagerMention 的 reminderFor 限制。不能把同收件幂等说成跨追问不会重复建卡，也不能按同名判重。

## P4：管理员共用入口，助理确已独立，执行尚无派工证据

- 管理员群会话为 session-e08cea8a-8d35-4c62-a414-07aacf2acc96；project-intake.js 的 projectDestination 解析 room.sessions[manager.id]。
- [原设计](../../12-02-task-scoped-bot-sessions/design.md#会话身份和归属) 明确把“管理员接收与对外答复”留在日常群会话；这是既有例外，不是已证明的新建失败。
- 两张新卡的助理绑定均为 coordination/ready，会话不同，且均不同于助理日常群会话 session-800f9755-836c-42ba-8d79-9653a258953a。
- 两卡 rounds=[]，不能声称开发、测试已创建或使用新会话。task-sessions.js 的 execution 分支按 dispatchId 绑定是静态合同，需真实派工回执验证。
- task-role-plugins.js 的管理员资格依赖当前群会话；task-sessions.js 的 purpose 只有 coordination/execution。若管理员也按卡隔离，必须修改归属、资格、路由和持久化约束，不能只调用 createSession。

## 状态展示的独立风险

groups.js 的 replyToProjectIntake 按 replyToSeq 查首条 Bot 回复，存在就不再追加。系统“已收到”若伪装管理员首答会占去重位置，吞掉真正受理回复。状态必须独立派生。

cells.js 的 RelayEvent 只识别固定事件；增加未知 notice.kind 不会显示。因此 R2 需要现有群消息区域的有限展示改动，不能把后端写文本当作可见反馈完成。

## 用户已确定的管理员会话边界

用户于 2026-12-03 明确答复“按照A走”：日常群入口仅轻量收件分类，正式受理后管理员也用原卡专用管理会话，改变此前管理员例外。B（继续共用群管理会话）不再作为本次候选。

P1/P2/P3 仍须分别修复；新会话不替代空调用治理、事实反馈或正确分类。用户同时要求用图解释根源，见 [根因图](root-cause.md)。选择 A 是范围决定，未被记录为对尚未展示的最终规划、界面原型或实施结果的批准。
