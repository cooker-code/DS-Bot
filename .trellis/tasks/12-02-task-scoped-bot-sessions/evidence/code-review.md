---
id: dsbot-task-sessions-code-review-20261202
type: verification-report
title: 任务会话候选的独立架构与代码复核
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-task-scoped-bot-sessions-design-20261202, dsbot-task-scoped-bot-sessions-architecture-review-20261202]
---

# 独立架构与代码复核

独立 reviewer 为 collaboration 的 task_session_review，按项目开发规范只读审查本任务相对 implementation-start 备份的增量，未把工作区其他既有修改当成本任务。它先作隔离复现，再窄核修复；这是自动审查记录，不是用户审阅或验收记录。

## 发现、边界与修复

| 发现与触发条件 | 问题边界和当前修复 | 验证 |
| --- | --- | --- |
| 分配在 writer 等待或物理创建期间替换了 round；引用写到脱离对象 | 两次 required mutate 均重新核对当前 card/round/owner/binding；过期创建不发布 ready，只清理已知未被其他会话认领的 fresh | task-sessions 两个 barrier 样本 |
| handoff 的 binding ID 存在但用途/任期错；同 Bot 多任期混淆 | exact coordination binding 校验，多个 current 冲突拒绝；换任用新 workId，补充复用原任命 | wrong-purpose/bot/closed/appointment 与并发首次通知 |
| marker 只保存 room/Bot 或只存输入 ID，崩溃后误回 daily / 丢 claimed payload | 持久 task/binding/operation/carry payload，准备后继保存 handoff/segment；marker-only、prepared、committed 可冷恢复 | group-work 冷恢复与 split 原形往返 |
| 最后 drain 到 finish 的 await 中收到新输入；失败 finally 删除仍有 transition 的 marker | 切换接收屏障后迟到输入按 current 直接持久转交；transition 未清结不能删 marker；保存失败立即恢复旧 inbox | late finish barrier、finish 拒绝再恢复 |
| closed 仍在 active index，或先进入 generic past 导致误转发/丢输入 | 保存后重建索引；task phase 在 generic past 前拦截；不唤醒、不设置无进展重试 timer | closed-after-reindex pre-step，provider=0、原输入仍在 |
| 摘要恢复每次新建对象，LLM stream 重入永远不抵达 provider | 可信输入转换幂等；已验证消息保留对象身份 | 单元恒等断言；实际宿主首次发现并修复后捕获普通请求 |
| 无 start/coverage 仍接受摘要；把 surface 当数字区间 | 要求同操作 start/summary/end 和事件顺序，持久 operationSeqs；端点/seqs 非空、唯一、安全整数；允许非数值顺序 | 缺字段、错端点/顺序拒绝；反向端点通过；真实连续两次 compaction |
| 恢复跨段重复 forwarded 输入，或把 tail 的 assistant/tool 再放 anchor | id/originalInputId/exchangeId 对 tail 与历史共同去重；完整 tail 直接继续；旧段独有 read 事实仍保留 | user/assistant/tool 各一次、跨段同 originalInputId 各一次 |
| checkpoint 无效时自动记忆绕过正常过滤，把 B 带回 A | scopedMemory 同时用于可信恢复及原日志恢复；新 task 不自动注入无 task 归属的动态 memory | 正常与 invalid-checkpoint 两条过滤回归；reviewer 独立运行 checkpoint 文件 20/20 |
| task 会话也在 groupOwners，普通子工作/讨论误回 daily | callerPart 保留实际 task Session；report_back 的 fromPart/task scope 贯穿 post 与队列 | execution report_back 只回 A，daily=0 |
| 总体完成后仍要求唤醒已经 closed 的协调员，outbox 永远积压 | A0：结果保留原卡、root/outbox 结清；不唤醒 closed 协调，已有 completed 通知管理员报告；受阻/中间结果仍协调一次 | formal result 终态/非终态回归，PRD/design/V03/G02 对齐 |
| codec 默认空集合破坏原字段省略/null 形态 | task shape 保存原字段集合，未知扩展与 null 原形往返 | sparse legacy binding deepEqual |
| unknown / 失败仅留 warning，用户不知道等待什么 | 可写时登记 allocation_unknown/task_context，详情投影安全错误；未知物理创建不自动重建，不能核实则明确阻塞 | unknown 重试拒绝、可读状态；恢复失败 marker 保留 |
| 既有日用历史或待目标被 task 认领 | 业务索引核对 current/history/pending 与其他所有会话；创建/准备前同样拒绝已认领 ID，不能误归档别人的资源 | store conflict + bad physical acknowledgement 回归 |

最终窄核结论：reviewer 未再发现明确代码 P1/P2；文档 A0、operationSeqs/surface、正文下一步和 pending 原 ID 已对齐。最后提示的候选 hash 新鲜度由主流程刷新 candidate-files.json。

## 审查限制

reviewer 没有跑全库或日用环境验收。它执行了若干最小隔离复现及 checkpoint 的正式测试，其余通过项采用主流程的 targeted regression、实际隔离 DSH/CLI 证据。真实模型语义不由 mock 决策代替；故障状态注入/冷恢复不等于实际断电或证明外部工具副作用无条件 exactly-once。
