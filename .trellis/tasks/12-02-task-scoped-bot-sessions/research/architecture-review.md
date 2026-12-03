---
id: dsbot-task-scoped-bot-sessions-architecture-review-20261202
type: verification-report
title: 任务独立会话规划架构复核与修复边界
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-task-scoped-bot-sessions-design-20261202, dsbot-task-scoped-bot-sessions-implementation-20261202, dsbot-development, dsbot-thinkrail]
---

# 任务独立会话规划架构复核与修复边界

## 范围与结论

2026-12-02 按用户要求，在补齐 PRD 流程图后复核同一 Task 的 PRD、design、implement 与当前相关源码。关注任务身份、事务、并发输入、摘要版本、兼容与验收闭环；这是作者进行的规划复核，不是独立审核者或用户签署的批准记录。

原规划有四处 P1 合同缺口和一处 P2 验证缺口，已将下述修复方式写回正文。当前结论是文档修订完成、产品修复待实施；不能把规划门禁或 DDL 检查通过当作五项产品缺陷已消除。实施先验证公开能力门槛，无法满足的路径明确阻塞，不修改 DSH。

## AR1 — P1：协调身份固定值与重新任命冲突

- **原问题与依据：** 原 design 把协调 workId 固定为 coordination，同时规定 closed 绑定不能推进，数据库又唯一约束 task/Bot/purpose/work。助理被替换后重新任命同一 Bot 时，没有新工作身份。当前 project-handoffs.js 的管理交接 ID 还会随 sourceSeq/documentKey 变化，直接把每次交接 ID 当任期又会使普通需求补充误建会话。
- **边界与后果：** 同一有效任命的补充/结果必须续接；替换后重任必须失效旧权限并交接有效事实。管家认为单次请求已结束，不表示该卡协调任命结束。
- **修复方式：** 持久化本次任命的稳定协调 workId，首次正式交接可提供初始来源；补充不改变，实际替换后生成新值，closed 记录保留历史。执行工作继续使用原 dispatchId。
- **落点与验证：** PRD R1.5/O4；design 会话身份与 B1；implement I3、V02/V11、G02/G15。文档规则已补，运行验证待实施。

## AR2 — P1：换段缺少独立提交边界与历史归属检查

- **原问题与依据：** 原设计细化了首次创建的 allocating/ready/unknown，但换段只写“改变当前 sessionId”。当前 parts.js 的换段还会更新 room.sessions，并经 advanceProtocolPart 影响轮次；delivery.js 的 destination 在 await 前后重新解析当前群会话。仅替换其中一个指针无法定义切换期间补充、投递和重启的归属。DDL 的 session_id UNIQUE 也没有覆盖 parts 中的历史段及其他群。
- **边界与后果：** 目标创建后、提交前崩溃可能遗留空会话；提交后投递前崩溃可能丢输入或重复执行；旧段不能继续消费已经转交的新段输入。历史段不能借新索引重新获得写权限。
- **修复方式：** 为同一绑定保存 transition_json（原 operationId、from/to Session、版本、原待输入 ID 与可核实状态）。旧指针在提交前保留；暂停本绑定新执行，先保存输入，再核实旧消费、原子切换相关引用，成功保存后投递。未知结果沿原操作恢复。团队索引检查当前/历史/待目标归属冲突并阻塞，不依赖当前列唯一约束代替。
- **限制：** 公开接口不能证明旧段已停止消费或不能恢复必要输入时阻塞；不承诺任意外部副作用 exactly-once，不创建通用消息平台。
- **落点与验证：** PRD R4.4/O5/O8；design 换段提交协议、transition_json 与唯一归属；implement I2/I4、V04/V10/V11、G03/G10/G11/G15。DDL 的新增约束须重新做内存验证，不能复用旧七项结果。

## AR3 — P1：摘要覆盖范围不能代替消费与版本提交条件

- **原问题与依据：** 原设计已有 binding、compactionId 和覆盖 seq，但未明确摘要晚返回时与当前分段/任免/前次 checkpoint 的提交关系，也未把“被纳入摘要的输入”和“已处理的输入”拆开。当前 writeCheckpoint/summaryThrough 与 scopedModelInput 是不同阶段，原始日志存在不能证明普通请求已恢复结论。
- **边界与后果：** 压缩期间收到补充或版本变化，旧摘要可能覆盖新事实；收到但未处理的需求可能被误计为已完成；不同 Session 的裸 seq 不能构成可靠总顺序。
- **修复方式：** 生成时固定绑定、当前段、compactionId、前次 checkpoint、需求/候选版本和 session+seq 范围；成功完成后重新比对再提交。另存已确认消费的原输入 ID，未消费输入原样进入 pending/tail；过期结果不覆盖当前摘要。无变化的失败范围不得自动循环生成。
- **限制：** 结构及来源验证不证明摘要语义完整；F1/来源/下一步是否出现在下一次真实请求中仍须单独验证。必要状态变化后的重新核对是正常行为。
- **落点与验证：** PRD R4.4/O8；design 摘要提交条件；implement I5、V08/V09、G07/G08/G09/G14。

## AR4 — P1：整卡有无 taskSessions 无法处理新旧工作混合

- **原问题与依据：** 原 design 同时写“旧卡没有 taskSessions 则旧路由”和“切换后新增正式轮使用新绑定”。旧卡新增一轮后已拥有 taskSessions，旧轮的重试和迟到结果究竟走哪条路没有唯一规则。现有 round.executionSession、work.toSession 和 managementHandoff 分别保存工作级引用。
- **边界与后果：** 不允许迁移正在写入的旧工作；允许旧卡明确产生新工作；新绑定损坏不能被误认为旧工作，从而退回其他任务的群会话。
- **修复方式：** 用原正式交接/派工的持久身份区分路由。升级为既有工作登记 legacy；新工作同次事务写 task_binding 与 sessionBindingId 并预留绑定。同一卡的不同工作各自解析，不靠卡龄、标题或 taskSessions 是否非空推断。
- **落点与验证：** PRD R3.4/O6；design 事务迁移与回滚；implement I2/I4、V06/V11、G15。只增加所需路由元数据，不改变旧轮候选、执行或回执。

## AR5 — P2：图、验证矩阵与真实模型/CLI 证据未闭合

- **原问题与依据：** 原 PRD 只有线性流程，未展示绑定未知、压后仍超线、失败与换段不可行分支；V01–V12 是场景分类，缺少对每个判断节点的执行映射。执行命令只列单元测试/mock smoke，但 specs/development.md 明确要求修改管家及提示词后用真实模型检查。
- **边界与后果：** 正常路径或固定 mock action 通过不能证明全部判断正确；新 DSH Session 也不能证明新 CLI thread；语法和门禁通过不能勾选产品验收。
- **修复方式：** PRD 加 F-A/F-B、菱形判断、对应逻辑及 S1–S6；执行文档用 G01–G16 映射每条分支、V 与 O。增加 C/H/增长边界、过期摘要、换段中断、新旧混合路径；管家变更须真实模型评估，CLI 须实际 thread/输入证据。I1 先核实摘要事件、待输入交接和 CLI 的公开能力，缺失则报告受影响路径。
- **落点与验证：** PRD 按图验收约定；design 实施门槛；implement I1/I7、按图验收路径及真实模型检查要求。结构自检、作者图文自读和未来产品/独立验收分别记录。

## 复核边界

复用已有固定 upstream/dev fa988fed8b17e0004320b060dc79f78311c26586 的相关方案检索，不声称核对最新上游。当前没有实施新模块、迁移数据库、执行模型/CLI smoke 或操作日用团队。五项修复均为设计合同，不是运行结果；实现后的证据须回填原 Task，再由用户判断验收。
