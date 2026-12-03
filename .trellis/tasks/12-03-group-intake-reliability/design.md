---
id: dsbot-group-intake-reliability-design-20261203
type: architecture-design
title: 群受理稳定性与管理员任务会话技术方案
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-task-scoped-bot-sessions-design-20261202, dsbot-database, dsbot-ui-design]
---

# 群受理稳定性与管理员任务会话技术方案

## 当前缺口与边界

事实和源码锚点归[调研](research/findings.md)。用户已选择 A：管理员正式受理后也使用任务专用会话，并于 2026-12-03 明确回复“将刚才的解释和图，补充prd中。批准执行。”本候选依此实施，只使用 DSH 0.2.2-rc.5 公开 Session、inbox、事件和 flush 能力。

## 群调度和失败恢复

groups.js拥有准入。在startRound区分“没选中post”和“选中一条无任务范围的普通post”；没选中或筛选后批次为空，保存原等待并退出。只有明确kickoff、goal或真实输入才启动轮次，空字符串后备不能制造用户发言。

接续沿相关turn/end、agent/status或明确新输入等状态变化；核对room、成员和等待工作有效，同次条件变化只准入一次，不零延时自调度反复试探。

参考#2207，在失败轮确已结束、会话idle且有真实待输入时唤醒原消息，保留ID和队列顺序。活动轮、已换段、取消或失效工作不被旧失败回调唤醒。移动不当取消，持久flush后才退休恢复记录。

日用遗留空调用须先经公开会话接口核对实时inbox、原exchange和持久记录；仅可处置能证明为程序空轮且无真实正文、附件及正式工作义务的输入。不能按关键词批量清空、不能手改inflight或在线SQLite。是否日用处置和具体目标在授权后另列。

## 状态反馈

状态复用projectInbox的receivedAt/planningAt/disposition、原卡交接与正式轮次，以及精确关联的会话活动和错误派生。当前待处理量不能拿过期投递记录当准确剩余工作，不给预计完成时间。

在原需求群消息区域复用事件行、刷新和主题；不增加设置页或另一套任务。派生状态不发送模型消息、不伪装管理员答复、不占replyToSeq首答位置；刷新只更新同一收件状态。英文源文案和中文i18n分别维护，client.js构建生成。

状态原型见 [原消息状态示意](prototype/intake-status.svg)及[原型说明](prototype/brief.md)，状态由真实事实互斥选择。收到不代表受理，交接不代表开工。状态为派生行，不落第二套状态表；原消息所在历史区间即使被后续消息关闭，未完成收件的状态仍须按 revision 刷新，不能被 settledRows 缓存冻结。复用现有刷新通道，不因新增状态增加全群逐行轮询。

## 分类和重复受理

本项的 [Prompt 与代码职责分工](research/duplicate-task-review.md#解决方式与职责分工)及分别验收方式在专项评审稿维护：意图分类和工具选择由 Prompt 指导；可证明来源去重、事务、幂等和权限由代码保证；输入结构与拒绝后的续接需两者配合。用户已在本会话批准该分工进入实施；代码自测、实际模型验证和日用加载分别核实，见专项执行记录。

分别核对原始 intake、当前用户输入、contextRefs 与 cardForIntake。受理动作显式提供 newWorkSourceSeq，指明本次要受理的原始交付；服务核实同群可见原文、来源与原 intake。若该来源已关联任务，返回原卡和具名 not_saved 拒绝，不为当前追问创建另一张卡。对未受理来源，正常保存唯一卡并保留来源引用；当前消息与被引用来源不是同一个概念。

管理员处理追问时先读原卡，用 reply/chat 回答；确为补充才 attach，不能把所有提问都当补充工作。新受理指引和角色协议同时更新，旧已保存任务及在途快照沿原读/恢复合同继续。程序不能证明自然语言独立性时仍需正确分类或澄清，来源校验不冒充完整语义理解。

程序校验可证明的身份、来源及重复受理，不能只按标题/关键词判断自然语言；不确定时澄清。用原话、追问、补充、同名独立需求和重启重放作正反样本。现有同名卡不能自动取消或合并，处置前重新核对当前执行与产物，沿正式合同保留证据。

## 已选择 A：管理员任务会话

日常群入口只进行轻量分类、确认原始来源并保存正式受理。新卡保存时，在原 required save 中同时预留 purpose=reception 的绑定及 managementReception 投递义务。事务成功后才创建空白 Session、准备原话和明确前文、通过公开接口投递并 flush；成功回执写回原义务。原群轮得到已经保存的 taskId 和已转交状态后结束，不在共享轮继续做需求分析或再发一份 delegate。

管理员专用会话仍使用当前真实管理员的 Bot 身份、模型、能力、权限和群规则，工具资格还须核对卡、purpose=reception、当前 Session 和有效任命；不能仅因 Bot 是管理员就允许其他任务会话操作本卡。task-role-plugins 为该绑定提供 reception 指引，project_task 的 contact 检查接受精确合法绑定；它与助理 coordination 资格分开。

在 reception 会话中，管理员沿同一卡完成交给助理、原卡澄清和对外报告。助理的 coordination 与各执行者 execution 继续现有合同。新需求的不同卡使用不同 reception 绑定；同一任务后续输入回原合法绑定。普通群聊天仍走日常入口，不为每句话建 task。

总体完成后的结果仍需报告：复用原 lifecycle 的完成通知身份，reception 仅在该通知尚待对外报告时保留受限的 read/context/report 能力，不因此允许新需求分析、派工或改任务。原报告持久送到群后关闭 reception，重复通知按同一通知身份去重；已关闭的绑定不被普通迟到结果重开。取消沿原停止合同立即收口，不借最终报告恢复已取消执行。既有 project-handoffs 的卡交接、project-questions 的管理通知及生命周期最终通知均须解析到本卡管理员绑定，群级扫描仍只做轻量分派。

本次管理员任期的 work_id 首次受理时生成并保存，需求补充或重发不改变它。管理员更换使旧 reception 绑定关闭；后续合法承接产生新的任期标识和明确事实交接，重新任命同一 Bot 不重开旧绑定。权限变更、会话创建和网络投递跨 await 后均重核当前任命。

卡保存成功但 Session 创建或投递失败时，受理事实保留，状态显示等待恢复；creating/unknown 不退回日常群会话执行，也不再创建第二份工作。结果不明沿原 allocation/delivery 身份核实。原始群回复和系统状态继续分开，卡后续报告按 taskId 发送，不抢占原 intake 的首答位置。

切换前已经进行的卡和派工不自动迁移。只有新正式受理保存 managementReception.sessionRouting=task_binding 后才启用新路由；缺失/损坏新绑定明确阻塞，不能静默回退。

## 数据模型

复用现有群库 task_session_bindings，仅把 purpose 合法值扩为 reception、coordination、execution，群库从 v11 升到 v12；不新增任务、收件或完成状态表。SQLite 的 CHECK 约束需重建该表，不能只改 user_version。

### DDL

下述为升级后真实目标表结构；正式迁移由现有存储适配器在写锁及事务内执行。

```sql
-- task_session_bindings：原任务各角色工作的当前会话、历史分段和恢复归属。
CREATE TABLE room.task_session_bindings (
    binding_id TEXT PRIMARY KEY NOT NULL, -- 稳定绑定编号，重复恢复保留原值。
    task_pk INTEGER NOT NULL REFERENCES tasks(task_pk), -- 所属任务的群库物理连接键。
    bot_id TEXT NOT NULL, -- 当前管理员、助理或正式执行 Bot；业务层检查合法成员。
    purpose TEXT NOT NULL CHECK (purpose IN ('reception', 'coordination', 'execution')), -- 管理员任务接待、助理协调或正式执行用途。
    work_id TEXT NOT NULL CHECK (length(work_id) > 0), -- 管理任期或协调任期的稳定工作编号，执行用途为原 dispatchId。
    session_id TEXT UNIQUE, -- 当前已核实 Session；未知分配时允许为空。
    phase TEXT NOT NULL CHECK (phase IN ('allocating', 'ready', 'unknown', 'closed')), -- 会话资源状态，不代替任务业务阶段。
    parts_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(parts_json) AND json_type(parts_json) = 'array'), -- 本绑定历史分段及时间，不混入其他任务。
    context_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(context_refs_json) AND json_type(context_refs_json) = 'array'), -- 原始需求、公开前文及必要结果的稳定来源。
    checkpoint_json TEXT CHECK (checkpoint_json IS NULL OR (json_valid(checkpoint_json) AND json_type(checkpoint_json) = 'object')), -- 本工作有效检查点、覆盖范围与下一步。
    transition_json TEXT CHECK (transition_json IS NULL OR (json_valid(transition_json) AND json_type(transition_json) = 'object')), -- 原换段操作、目标和未处理输入的交接。
    created_at INTEGER NOT NULL, -- 首次预留时间，Unix 毫秒。
    closed_at INTEGER, -- 关闭时间，Unix 毫秒；不删除历史。
    extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json) AND json_type(extra_json) = 'object'), -- 未建模扩展、原始形态及可信分配信息原样往返。
    UNIQUE (task_pk, bot_id, purpose, work_id),
    CHECK (phase <> 'ready' OR session_id IS NOT NULL)
) STRICT;
```

### 表与字段说明

task_session_bindings 仍是原绑定归属的唯一事实源；日常群入口与其不重合，tasks/task_rounds 继续拥有需求、派工、开工和验收事实。

| 字段 | 类型 | 业务含义和约束 |
| --- | --- | --- |
| binding_id | TEXT | PRIMARY KEY，分配和恢复期间不变 |
| task_pk | INTEGER | 非空，外键指向原 tasks.task_pk |
| bot_id | TEXT | 非空，跨库成员与当前角色由业务层核实 |
| purpose | TEXT | 非空，新增 reception，其余两种语义保留 |
| work_id | TEXT | 非空且非空串；本次任期或正式派工的稳定身份 |
| session_id | TEXT/NULL | 当前会话唯一；业务层还核对历史段及跨群全局归属 |
| phase | TEXT | allocating/ready/unknown/closed，ready 要求实际 session_id |
| parts_json | JSON array | 本工作历史会话分段，默认空数组 |
| context_refs_json | JSON array | 只含被明确采用的本任务来源，默认空数组 |
| checkpoint_json | JSON object/NULL | 有归属和覆盖证据的本工作摘要，不是完成凭据 |
| transition_json | JSON object/NULL | 原换段操作的持久恢复材料 |
| created_at | INTEGER | 首次创建时间，不随重试改写 |
| closed_at | INTEGER/NULL | 失效或完成后关闭时间，历史保留 |
| extra_json | JSON object | 未知键、分配尝试和原形态原样往返，默认空对象 |

tasks.extra_json.managementReception 保存本次管理员交接：id（稳定工作编号）、adminId（合法任命）、sourceIntakeId/sourceSeq（原始用户来源）、sessionRouting（task_binding）、sessionBindingId（指向 reception 绑定）、exchangeId（稳定投递身份）、status（pending/delivering/delivered/unknown）、attempts（原尝试历史）和必要的安全错误。完成报告引用原 notificationId，并记录其群发送回执及 reportedAt，不建立第二个完成通知身份。它们是原卡的交接与报告义务，不复制任务业务状态；未知扩展继续由原编码器保留。newWorkSourceSeq 是受理动作的来源选择参数，核实后沿卡的原来源引用保存，不另建同名真值字段。

### 迁移与回滚

1. 先核对群库版本和表结构。v11 在原 required save 的事务内创建具有新 CHECK 的临时同构表，逐列复制全部旧行，核对行数和约束，删除旧表并重命名，最后设置 v12；其他版本沿声明升级链，未知更高版本拒绝旧代码加载。
2. 字段未删除或重命名，旧 coordination/execution、parts/checkpoint/transition 和 extra_json 逐字往返；存储夹具覆盖旧库加载、迁移中失败回滚及只读宿主。
3. 迁移失败整个事务回滚，不能留下半张表或仅提高版本。既有源码迁移序列及新建群模式都更新，不能只改升级脚本。
4. 未新增 reception 事实前可用升级前完整一致副本回退；存在 reception 后，旧二用途程序不支持该库，不能把 purpose 改成 coordination 或删行伪装兼容。正式回退需停止受影响写入并使用获准的一致备份或经过验证的兼容处理，保留新版本产生的工作证据。
5. 内存草稿、绑定、交接义务和 SQLite 同次保存；Session 创建和投递在事务外执行。任一步结果不明时保留原身份，禁止二次执行。

## 必要文件与职责

| 范围 | 为什么需要 |
| --- | --- |
| host/groups.js、turns.js | 空轮次准入、条件变化接续、精确领取和失败关联 |
| host/parts.js、resume.js | 失败唤醒、移动/取消区分、持久恢复去重 |
| host/project-intake.js、project-tasks.js | 收件投影、当前输入与引用前文区分、原卡关联 |
| host/project-handoffs.js、project-questions.js及原生命周期通知分派 | 管理交接、澄清、最终报告解析到本卡管理员绑定；完成后仅报告，不重开业务执行 |
| client/cells.js、i18n.js及必要的现有群行请求层 | 显示状态、保留真实回复、复用刷新与主题 |
| client.js | 从客户端源码构建，不手改 |
| 对应group/project/plugin-reload/task-sessions测试 | 验证空转、失败、误分类、展示、会话归属 |
| task-sessions、task-role-plugins和team-storage | 已选 A 的管理员用途与资格、稳定绑定和 v12 兼容存储 |
| 原规格和ds-bot-doc对应接口表 | 按最终行为同步状态、例外和恢复合同 |

不重构整个协调协议，不引入coordination.sqlite，不修改群内原“任务卡设置”功能分支，不安装或重启日用宿主。
