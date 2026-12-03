---
id: dsbot-group-intake-reliability-upstream-20261203
type: guide
title: 群受理稳定性可参考的上游 PR
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-upstream, dsbot-task-scoped-bot-sessions-research-20261202]
---

# 群受理稳定性可参考的上游 PR

固定来源为本地保留的 upstream/dev `248016ffa118f68b3fd79dffe1495bbcbe33f13d` 及现有上游 SQLite 台账。已读相关设计、提交差异和实现片段，不宣称远端最新，不启动全量同步或修改整项采用状态。本任务已局部适配 #2207 的失败唤醒及 move/discard 语义，并补充顺序保持、失败还原及单次唤醒检查；不是完整移植该 PR。#2951、#1887 仍是设计参考，不宣称采用其整套实现。验证和适用范围见[本次实施验证](implementation-validation.md)。

## PR #2207：模型失败后继续处理排队消息

- 来源：[PR #2207](https://github.com/Fei-Craft/DS-Bot/pull/2207)，合并提交 f7e1bfe1ba5729257f22be3bb43106628db21ac3。上游已合入，本地暂缓。
- 场景：传输失败结束后，需求、追问或结果仍在收件箱，驱动却停止，用户不得不另发一句唤醒。
- 实现：[parts.js 固定提交](https://github.com/Fei-Craft/DS-Bot/blob/f7e1bfe1ba5729257f22be3bb43106628db21ac3/ds-bot/src/host/parts.js) 的 wakeFailedTurnInbox 仅对仍 idle、最后失败轮未改变的会话，在原位置移出再插回一条消息以唤醒；resume.js 区分消息移动和用户取消。
- 本地差异：已有 inflight、任务绑定、原轮恢复和换段；当前 idle 分支没有对应失败唤醒。历史暂缓原因是本地恢复身份和实现重叠，需要适配，不能改成重派任务或新建卡。
- 借鉴及验证：失败后唤醒原输入、保留ID和顺序、区分移动和取消；核对失败与下一轮竞态、换段、重启，不重复唤醒或误删恢复行。

## PR #2951：送达、领取与结算依据真实凭据

- 来源：[PR #2951](https://github.com/Fei-Craft/DS-Bot/pull/2951)，合并提交 248016ffa118f68b3fd79dffe1495bbcbe33f13d。上游已合入，本地暂缓。
- 场景：A派B/C，B限流或暂停时C的结果仍回原A；重启、迟到和flush失败不造成假送达、重复结算或错误唤醒。
- 实现：[dsh-adapter.js](https://github.com/Fei-Craft/DS-Bot/blob/248016ffa118f68b3fd79dffe1495bbcbe33f13d/ds-bot/src/host/dsh-adapter.js) 用workId/claimToken/deliveryKey核对代次；收到user/message后仍等持久flush再退休恢复行。work-result.js统一终态正文，提交含对应恢复测试。
- 本地差异：上游coordination.sqlite/claim/ready/inbox与本地原卡/round/dispatch/exchange和阶段回执不同。直接引入会形成第二事实源，work done不能代替卡验收。
- 借鉴及验证：分清保存、投递、领取和开工；恢复查原身份、持久凭据和当前资格；据事实显示状态。只映射相关机制，不引入整套协调数据库。
- 限制：该PR不证明修复本地startRound筛选为空仍启动的问题，不能称作现成根因补丁。

## PR #1887：独立工作会话与结果回传

- 来源：[PR #1887](https://github.com/Fei-Craft/DS-Bot/pull/1887)，合并提交f85773506037e38644d6327f738f73525b2f56fb。上游已合入，本地暂缓；后续方案有演进，旧PR不是当前全貌。
- 场景：长工作用独立后台会话，前台可接消息，结果沿稳定工作身份回原调用方，可查询、跟进、停止和恢复。
- 已核对的固定实现与边界见[原任务调研](../../12-02-task-scoped-bot-sessions/research/findings.md#上游相关方案)。其可能继承/分叉父会话，不等同于本地要求的空白任务会话。
- 本地差异：已有 task_session_bindings、正式项目卡和 work 协议，不需另造后台任务产品；本次用户已选择 A，管理员正式受理后的工作也纳入专用绑定，普通群收件分类仍保留。
- 借鉴：稳定工作身份、独立会话、同工作续接与精确回传；不复制父会话全历史、不删除并行入口、不把建Session当开工。

## 对本任务的影响

本地空轮次在groups.js直接修正，#2207补失败接续，#2951补证据边界，#1887参考会话归属。采用状态与本地修复分别记录，实施并验证后才在原台账登记真实采用范围。
