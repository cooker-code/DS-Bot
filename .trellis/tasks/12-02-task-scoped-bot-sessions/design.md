---
id: dsbot-task-scoped-bot-sessions-design-20261202
type: architecture-design
title: 任务独立会话与压缩接续技术设计
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-database, dsbot-task-roles, dsbot-architecture, dsbot-design-bot-handoffs]
---

# 任务独立会话与压缩接续技术设计

## 目标、依据与边界

产品合同只维护于 [PRD](prd.md)。用户已确定每个 Bot 接收正式任务后使用独立会话，并纳入压缩后保留本任务调查结论。当前证据与固定上游比较见 [调研记录](research/findings.md)。本文为待实施设计，全部新字段、模块与验证均不能当作已交付。

使用 DSH 0.2.2-rc.5 公开 Session 创建、模型/权限选择、读日志、投递及归档接口；不修改 DSH。复用 roster.createSession/makeWorkPart 创建空白会话，不 fork 群/私聊历史。Bot 持久身份不变，普通聊天和非项目委托路由不变。不新增后台任务产品、全局策略开关或独立管理页面。

## 会话身份和归属

增加宿主模块 `src/host/task-sessions.js`，拥有正式任务会话的解析、创建、归属检查与换段接续；增加 `team-storage/task-sessions.js` 负责其编解码。稳定绑定由本群 task、Bot、用途和正式工作标识共同确定：

| 用途 | 稳定工作标识 | 创建和复用规则 |
| --- | --- | --- |
| 助理协调 | 本次有效任命的稳定工作标识；首次管理交接 ID 可作为初始来源 | 同一任命的需求补充、问题和结果复用；替换后重新任命同一 Bot 产生新工作标识，不重开 closed 绑定 |
| 专业执行 | 原 round.dispatchId | 首次正式派工创建；同一派工重试、补充和未结束原轮续接复用；新正式轮使用新绑定并携带相关有效证据 |
| 管理员接收与对外答复 | 原日常群管理会话 | 尚未形成 task 的受理维持原入口；不把普通对话当执行项。管理员确实承担正式执行项时，同样创建 execution 绑定 |

会话分段只改变绑定中的当前 sessionId，不创建新任务或新派工。原会话进入该绑定的 parts，重试核对当前及历史分段。会话不能同时属于两个绑定。当前群成员会话 room.sessions 不再是任务收件目的地，但保留日常群聊和手动入口。

`store.indexSessions` 从合法绑定恢复身份索引，让系统提示、工具、记忆、活动展示和工作目录识别该会话所属 Bot 与群；角色选择还必须匹配绑定的 task、用途和工作项。closed、被移除成员、被取消或被替换的工作不能用旧绑定推进。

协调 workId 在本次任命首次正式交接时持久保存，不随需求版本或普通 managementHandoff 重发改变。当前交接实现可能因 sourceSeq/documentKey 变化生成新交接 ID，因此不能直接把每一个新的交接 ID 都解释为新协调任命。任免动作使旧任命失效；后续合法交接建立新 workId，并显式衔接原任务证据。管家认为“告一段落”只影响换段，不关闭绑定；协调工作可在同一卡后续结果到达时继续，真正终态、任免和正式替换才改变接收资格。

数据库 session_id UNIQUE 只约束当前列，不能证明历史分段和其他群没有复用该 Session。保存及重启索引时按团队检查当前段、parts 和待换段目标的唯一归属；同一 Session 被两个绑定认领时阻塞冲突绑定，不用后写索引覆盖。历史分段可查询，只有核实后的当前分段可继续执行。

## 接单选择与任务内接续的职责

两种创建新 Session 的动作分别处理：首次接手新工作创建空白任务会话；原工作因窗口压力换段创建后继分段，只携带本任务已核实的事实与未处理输入。后者保留 bindingId/workId，不是新任务或新派工。普通补充、答案、结果和原派工重试均复用原绑定。

### 接单判断表

| 节点 | 输入与判断 | 动作 | 可核对结果 |
| --- | --- | --- | --- |
| A0 已总体完成？ | 原卡总体阶段及已保存 formal result/outbox | 是：已有结果留原卡并结清，不唤醒 closed 协调；新业务不再执行。否：继续 A1 | 终态无新执行，原结果不丢；未完成/受阻结果仍交当前合法协调一次 |
| A1 正式工作识别 | task、Bot、用途、workId 及原分配/交接身份是否存在且合法 | 非正式消息维持原路由；合法工作进入 A2；非法分配拒绝 | 不能凭正文写卡号取得任务权限 |
| A2 绑定选择 | 是否已有精确匹配的稳定工作绑定 | 没有则按原创建流程预留并创建空白会话；已有进入 A3 | 即使旧会话很空，也不能复用它处理另一个新工作；不调用管家选择新任务会话 |
| A3 绑定核实 | 成员、角色、终态、当前分段和创建结果是否仍有效 | ready 则继续原会话；closed/被替换则拒绝迟到输入；allocating/unknown 先核实原结果 | 不以新建会话绕过未知投递或旧工作终态 |
| A4 交接输入 | 原话、明确来源的前文、版本、角色、目录、依赖结果与未处理输入 | 按该绑定构造实际输入并投递原 exchangeId | 不注入父会话 transcript 或整段混合摘要 |
| A5 后续输入 | 补充、答案、正式结果或原派工重试的任务/工作身份 | 返回 A3 核实后送原绑定 | 不因收到一条新消息重复创建工作 |

管家只在已选定绑定内部帮助选择压缩或换段。其 action/reason 不建立任务归属、不修改任务完成事实，也不能选择另一个任务的 Session。原受理会话负责创建正式任务事实，任务专用会话负责该事实交接后的具体工作。

## 创建、投递与恢复

1. 在原 rt.save 保存任务/派工的事务中预留唯一 bindingId，phase=allocating，并绑定原 managementHandoff 或 lifecycle delivery。重复请求取得同一绑定，进程内按 bindingId 串行。
2. 在事务外创建空白 DSH Session，设置原群实际模型、推理强度、权限与已授权目录。尚未确认正式绑定和投递前不唤醒模型。
3. 创建返回后，立即用 required save 保存 sessionId 和 phase=ready；与原 handoff、round.executionSession、work.toSession 等相关引用成组更新并有完整 undo。保存成功才投递原 exchangeId，不新造第二份执行义务。
4. 交付前重新核对任务仍有效、接收者仍合法、绑定未替换。deliver、work destination、formalCoordination outbox、澄清答案和问题通知按稳定绑定解析当前会话，不能再回落到 room.sessions[botId]。
5. 保存或确定投递失败保留原需求及可核实状态；已入队但回执保存失败时，恢复读取原日志/inbox 确认 exchangeId，沿同一绑定补回执，不重派。
6. 创建结果不明且未取得可核实 sessionId 时，phase=unknown，登记 allocation_unknown 问题并停止自动创建。当前公开创建接口没有已核实的跨 SQLite 事务幂等保证，不能声称严格保证“物理 Session 只创建一次”。可保证未知状态不会触发第二份模型执行；在恢复证据明确后才继续。创建完成但本地保存前进程崩溃，可能遗留未运行的空会话，须显式报告而非靠标题认领。
7. 若已知新会话创建成功但绑定保存失败，正常异常路径归档本次自建空会话；进程崩溃时只清理由公开事实确认属于本次创建的资源，不按名称扫描删除用户会话。

停止一张任务卡按绑定枚举其相关执行、队列和投递义务，核实实际停止；同 Bot 的其他任务保持运行。工作结束后绑定不再接受新执行，但会话和历史仍保留；既有自动/手动归档语义不变。

### 换段提交与并发输入

换段复用已有 parts/switching 的恢复义务，由绑定作为当前目的地真值；不把首次分配的 phase=allocating 直接套到已经运行的工作上。待换段操作使用下文 transition_json 持久化，原指针在提交前保持不变。

1. 按 bindingId 串行处理会话切换与投递决议，保存稳定 operationId、fromSessionId、需求/候选版本及待输入原 ID；暂停该绑定的新模型执行，不暂停其他绑定。
2. 从公开接口核实旧分段正在执行、已入 inbox 但未消费和本步已取出的输入。新到消息先保存原 outbox/投递义务，换段期间不绕过绑定直接唤醒旧段。不能仅按消息 seq 推断已消费。
3. 先确认单任务事实可恢复且新输入可容纳，再创建后继并记录目标 Session。创建或投递结果不明时保存 unknown，沿原 operationId 核实；不重新创建第二份执行。
4. 唤醒新段前重新核对绑定仍有效、fromSessionId 未变、版本仍适用、目标归属唯一、旧段已停止继续消费同批输入。用 required save 同时切换 current session、parts、round/work 引用与投递目标；失败撤销内存投影，保留可核实的待换段操作。
5. 保存成功后按原输入 ID 投递或核实已有投递，再清结切换义务。提交后到达的消息重新解析绑定，不能使用 await 前缓存的旧指针。崩溃恢复先核实提交与 inbox/log 事实，不能同时唤醒两个段。

不能通过 DSH 公开接口核实或停止旧段消费、恢复必要待输入时，保留有效事实并登记阻塞，不以读取宿主内部文件或仅改会话标题替代。这里只保证正式工作、投递身份与可核实消费不被重复创建，不宣称崩溃前已发生的外部工具副作用可无条件 exactly-once。

## 输入、角色与前文

- 初次输入由任务已保存原话、附件、需求/验收版本、角色快照、目录与固定候选、依赖结果组成。协调角色读取当前合法任命，执行角色沿原轮冻结快照；新建会话不扩大工具或 Git 权限。
- 已关联的前文以结构化来源引用保存：同群消息序号、需求版本、决定、结果和附件 ID。管理员在受理/交接时提供与“按前面说的”相关的公开前文；助理只有这些明确来源可跨 intake 读取，不开放任意跨任务群历史。无法确定前文时形成原卡问题，不编造取消语义。
- 确认需求时保存真正采用的来源。全量历史、其他任务的 checkpoint、父会话完整 transcript 均不复制；适用的 Bot/群/团队记忆沿现有公开规则加载，私聊消息不因 Bot 相同而自动进入任务。
- `project_task read/context` 沿原参数增加 taskSession 只读投影，含当前用途、bindingId、实际 sessionId 和历史段入口；在任务详情/交接中复用已有会话入口。确需最小展示适配时只显示会话归属，不新增设置或技术配置流程。
- 修正实际启用的 ds-bot-task-slicing 中新/旧卡分流，实施时经已授权业务 API 保存并全文核查；不借此覆盖用户的无关技能与个人说明。

## 压缩与调查结论接续

增加 `src/host/task-checkpoints.js`，负责建立和核验单一绑定的 checkpoint；复用 parts 的公开 summary hook、token 度量和原始日志，不另建通用记忆系统。

1. 压缩输入只能来自该绑定及其历史分段，先按 taskId、Bot、bindingId、workId 核对来源，再交给模型总结。messages、未覆盖 tail、toolHistory 和保留的原话都必须按同一范围选择；不能只过滤普通模型请求而让 purpose=compaction 的辅助请求使用整个 Session。通用会话级摘要不能仅因时间相邻就认定属于本任务。
2. checkpoint 保留已确认事实与来源、已读范围和关键调查结论、用户决定、已完成产物/检查、未完成步骤与真实阻塞。普通 read/grep 的输出属于调查证据，不能只恢复 write/edit/bash 轨迹。对会话未压缩的最近工具对继续保留必要原文。
3. 插件保存 checkpoint.compactionId、输入来源分段及覆盖序号、task/Bot/工作绑定和摘要正文到 binding.checkpoint。通过 summary hook 得到 compactionId 的具体时机，在正式 compaction/end 对应同一次范围确认后提交；失败不覆盖上一个有效记录。
4. `scopedModelInput` 仅在稳定绑定与 compactionId/覆盖范围都匹配时恢复其摘要，并合入压缩后的本任务 tail；不再无条件过滤本任务摘要并退回原始需求。历史混合摘要继续拒绝，必要时仅从该任务原始事件重建。
5. 压缩期间到达的用户补充、答案和结果保持原 ID，按覆盖边界放入 tail，不能被重复归纳为已处理。相关版本或候选变化时保留旧结论的版本语义，明确哪些需要重新核对，不照搬为最新证据。
6. 摘要生成失败时保留有效旧输入；若窗口无法继续则从任务持久事实受控换段，仍不能恢复事实时登记问题。空摘要、其他任务摘要或来源不明不能静默替代已有进展。
7. 同任务换段只带该绑定 checkpoint、必要原文、未处理输入和附件引用；不改变原 Bot、任务或派工身份。本地 CLI 也须创建独立 CLI thread，并按其公开上下文/压缩事件核实本任务事实；不能新建 DSH Session 却继续使用旧 CLI thread。

### 摘要提交条件与未处理输入

生成前固定 bindingId、workId、当前 sessionId、compactionId、上一个有效 checkpoint 标识、需求/候选版本，以及每个来源分段的覆盖区间。提交时逐项比对仍然有效，并要求正式 compaction/end 成功；任免、停止、换段、版本变化或已有更新摘要使本次结果过期时，不覆盖当前 checkpoint。旧结论保留其适用版本，需重核的结论不能充当新版本已完成证据。

coverage 来自同 compactionId 的正式 start、summary、end，持久化其事件 seq。shadowedRange 是 surface-position 的端点，shadowedSeqs 是权威表面顺序，允许 start 大于 end 或列表数值非递增；要求非空唯一安全整数及首尾匹配，不做裸数值区间判断。来源中服务注入的快照可能没有原 transcript seq，不能用其出现推断业务输入已处理。覆盖区间表示纳入摘要的记录，不等于其中所有输入都已完成。当前不结构化生成 consumedInputIds：摘要正文包含下一步；是否已处理由 DSH 原输入、tail、实际工具/结果回执及换段持久 marker 的 originalInputId 接续。仅到达 inbox、仍在等待、或生成期间收到的补充保持 pending，不能因被摘要覆盖而视为已消费。跨分段序号以 sessionId+seq 表示，不能比较两个 Session 的裸 seq。只有在本任务日志和宿主公开回执能证明消费时才移出 pending。

提交成功也必须验证下一次普通请求恢复了摘要和未覆盖 tail；结构、来源检查通过不证明模型保留了全部语义，验收仍检查 F1、来源和下一步。生成失败时保留上一有效摘要与原记录；在同一绑定、分段、覆盖范围和有效输入均无变化且无新恢复证据时，不自动反复生成同一失败摘要或换段。原输入仍可用则继续，不能继续则按 B6 恢复或报阻塞。

验证对象是下一次真实模型请求的输入和实际动作。检查点“事实 F1、来源 read-1、下一步发布需求”在压缩后仍可用，且第二张卡事实不出现；不能仅核查 compaction/summary 日志。此次不承诺所有模型绝不重复调用，不引入固定读取次数门槛或自动判业务完成。

## 任务内压力检查与分支

### 度量口径

沿用现有模型窗口与配置计算检查线 C、硬线 H，不在本次增加新的自动阈值。T 表示该绑定下一次实际请求的输入占用：包括系统规则、工具定义、本任务有效消息与附件计价，不包含其他任务原始日志；输出预留由可用窗口扣除，不能重复计入 T。当前源码的计算式与检查入口集中记录在 [调研记录](research/findings.md#当前压力规则与证据边界)。

任务输入构造、摘要输入选择和压力测量共享同一绑定与覆盖范围。优先使用宿主公开能力对有效请求计量；只能估算时标明估算来源并用实际请求/提供方用量校准。拿不到读数时记录未知，不能把完整 Session 的历史总量、界面百分比或缺失读数当作准确的本任务压力。本地 CLI 使用其公开报告的实际工作上下文，不把 DSH 记录全量当作 CLI 窗口。

增长基线和压缩次数按绑定的当前分段维护，保留既有增长/硬线跨越条件；不得以同 Bot 其他任务的读数触发本任务压缩。当前 tokenMeter.measure(session) 与普通请求过滤后的口径可能不同，这是需要真实请求验证的风险，尚非已证明的全部线上根因。

### 运行时判断表

| 节点 | 输入与条件 | 动作 | 结果或失败处理 |
| --- | --- | --- | --- |
| B1 检查资格 | 可写宿主、合法绑定、正式工作未终止且未被替换；无正在进行的压缩/换段 | 不满足则不开始新的上下文处理；已有输入保留 | 单次回复完成不等于协调工作终止；只读不发起处理，并发不重复消费输入 |
| B2 普通模型检查时点 | 回合中下一步 T 达 H，或正常回合结束 T 达 C，并满足增长等已有条件 | 未到条件继续；到达后进入 B3 | 压力线和增长条件的实际输入可追溯，不按读文件次数触发 |
| B3 策略和管家 | 已配置的 summary 接续方式在回合结束走原换段分支；其他情况只向管家提供该任务近期工作、阶段/未决义务、是否执行中及压缩次数 | 记录策略来源或管家 action/reason；compact 进入 B4，switch 进入 B6 | summary 策略不冒充管家选择；无可用回答/失败/缺压缩引擎沿原 fallback 尝试 B6，仍受空间和归属校验 |
| B4 摘要生成 | 锁定同一绑定、来源分段、覆盖 seq、版本及必要工具轨迹 | 只对该范围生成摘要，验证并保存可信归属 | 失败保留上一有效事实或未压缩输入；窗口仍可用则继续，不能继续则进入 B6；不得覆盖为仅原始需求 |
| B5 实际恢复与压后检查 | 有效 checkpoint、未覆盖 tail、未确认消费的输入及压后 T | 按提交条件核实后恢复到实际请求；低于 C 则继续原分段；仍有压力则进入 B6 | 过期结果不覆盖当前摘要；覆盖不匹配从本任务记录恢复，无法恢复登记缺口 |
| B6 同任务换段可行性 | 本任务交接内容、系统/工具成本、待输入与目标模型窗口 | 确认替换后确实更小且能容纳必要事实，才创建后继 Session 并转移输入 | 不能腾空间则保留事实并报告具体限制，不反复创建新段。首个换段也需核对，不能仅因没有旧 handoff 标记就认定可行 |
| B7 提供方溢出 | 明确的窗口拒绝或原有被截断恢复条件 | 沿现有恢复入口直接检查 B6，不等待业务完成或再次询问管家 | 不把连接失败、配额或普通模型错误误判为上下文溢出 |
| B8 本地 CLI | CLI 自身执行中负责压缩；DS Bot 在既有轮末入口核对实际 used/window/压缩事件 | 用该 CLI thread 的实际记录恢复本任务事实，需要换段时创建新 CLI thread | 新 DSH Session 沿用旧 CLI thread 不算隔离；无能力证明则保留未核实项 |

目录/模型路由变更、显式用户换段等现有入口不绕过任务绑定；它们改变运行环境时仍携带本任务有效事实，不能重分配另一个任务。B1–B8 是本次目标合同；具体适配以 DSH 公开接口和固定候选验证为准。

### 判断证据

复用任务原记录与现有诊断，不建立通用策略平台。每次处理能关联 bindingId、task/工作、原/新 session、触发时点、T/C/H 及度量来源、增长条件、策略或 action/reason、compactionId/覆盖范围、生成/恢复结果与错误。未生成新摘要时不伪造 checkpoint；业务完成仍取正式回执。

原始历史存在、摘要生成成功、摘要具有可信归属、实际请求已经恢复，是四项独立事实。验证时分别捕获摘要请求与恢复后的普通请求，核对 F1/来源/下一步以及未覆盖输入；内部诊断不暴露密钥或无关私聊正文。

## 数据模型

在原群 room.sqlite 增加 task_session_bindings，逻辑对应 card.taskSessions；task_pk 联结 tasks。binding 是任务会话归属真值，现有管理交接 sessionId、round.executionSession、work.toSession 保留为原合同中的引用/投影，同次保存同步，不允许各处自行选择当前群会话。checkpoint 保存在该归属记录中，不单独建立第二份阶段或完成状态。

### DDL

群库已在候选中追加 @room-upgrade 11，split-schema.sql 与同步设计 SQL 保持一致；旧日用数据未安装或迁移。DDL 如下，自动检查与运行验证另行记录。

```sql
-- task_session_bindings：一份正式任务工作与其当前/历史会话、来源和有效检查点的归属。
CREATE TABLE room.task_session_bindings (
    binding_id TEXT PRIMARY KEY NOT NULL, -- 稳定的任务会话绑定编号，创建重试保持不变。
    task_pk INTEGER NOT NULL REFERENCES tasks(task_pk), -- 本群任务的物理连接键。
    bot_id TEXT NOT NULL, -- 实际接收 Bot；跨 bots.sqlite 的合法成员由业务校验。
    purpose TEXT NOT NULL CHECK (purpose IN ('coordination', 'execution')), -- 助理协调或正式执行用途。
    work_id TEXT NOT NULL CHECK (length(work_id) > 0), -- 本次协调任命的稳定标识，或 execution 的原 dispatchId。
    session_id TEXT UNIQUE, -- 已创建的当前 DSH Session ID；未取得可核实结果时为空。
    phase TEXT NOT NULL CHECK (phase IN ('allocating', 'ready', 'unknown', 'closed')), -- 分配、可投递、结果不明或已关闭；不代替任务完成状态。
    parts_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(parts_json) AND json_type(parts_json) = 'array'), -- 同一绑定的历史分段及时间，不放其他任务会话。
    context_refs_json TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(context_refs_json) AND json_type(context_refs_json) = 'array'), -- 原话、前文决定、需求版本及依赖结果的稳定来源引用。
    checkpoint_json TEXT CHECK (checkpoint_json IS NULL OR (json_valid(checkpoint_json) AND json_type(checkpoint_json) = 'object')), -- 最近有效且核实归属的摘要、覆盖范围和下一步。
    transition_json TEXT CHECK (transition_json IS NULL OR (json_valid(transition_json) AND json_type(transition_json) = 'object')), -- 待换段操作及已核实目标；提交前不覆盖当前 Session。
    created_at INTEGER NOT NULL, -- 首次预留绑定时间，Unix 毫秒。
    closed_at INTEGER, -- 关闭时间；关闭不删除 transcript 或证据。
    extra_json TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(extra_json) AND json_type(extra_json) = 'object'), -- 未建模扩展字段，原样往返。
    UNIQUE (task_pk, bot_id, purpose, work_id),
    CHECK (phase <> 'ready' OR session_id IS NOT NULL)
) STRICT;
```

### 表与字段说明

task_session_bindings 保存正式工作与会话的唯一归属，原 tasks/task_rounds 继续拥有需求、执行及验收事实。

| 字段 | 类型 | 业务含义与约束 |
| --- | --- | --- |
| binding_id | TEXT | 稳定主键；由宿主生成，重试不得更换 |
| task_pk | INTEGER | tasks 外键，任务必须真实存在 |
| bot_id | TEXT | 实际成员；不允许模型凭参数提升权限 |
| purpose | TEXT | coordination 或 execution |
| work_id | TEXT | 本次协调任命稳定 ID 或原 dispatchId；补充不改变，重新任命生成新值 |
| session_id | TEXT/NULL | 当前 Session；非空时全表唯一，不能被另一绑定复用 |
| phase | TEXT | 资源分配状态；ready 要求真实 session_id |
| parts_json | TEXT/JSON array | 本绑定之前的 Session 及 startedAt/endedAt；只保存本任务换段链 |
| context_refs_json | TEXT/JSON array | 具有 roomId/seq 及可选 sourceTaskId/sourceIntakeId 的公共群原文来源；不靠无来源自由文本建立授权 |
| checkpoint_json | TEXT/JSON object/NULL | compactionId、bindingId、taskId、botId、workId、sessionId、previousCheckpointId、需求/候选版本、operationSeqs（start/summary/end）、coveredParts/seqs、text、sources、createdAt；不代替正式回执 |
| transition_json | TEXT/JSON object/NULL | operationId、fromSessionId、可空 toSessionId、state（allocating/prepared）、版本、已核实 handoff/segment 与原待输入 ID；allocating 尚无目标时按结果不明阻塞；按原操作恢复，成功提交后清结；不另造工作身份 |
| created_at | INTEGER | 首次预留时间，Unix 毫秒 |
| closed_at | INTEGER/NULL | 结束接受输入的时间，仍可读历史 |
| extra_json | TEXT/JSON object | 未知扩展原样往返，不能覆盖上述列 |

### 事务、迁移和回滚

- 群库升级和新建库沿 split-schema.sql、split.js 的同一版本序列及原写锁/跨库保存事务完成；布局、encode/decode、同步删除顺序和主键映射一并登记。Bot 外键跨库由原业务校验承担，不宣称 SQLite 直接保证。
- 升级时在原 handoff/round/work 可往返的扩展中标识既有工作 sessionRouting=legacy；切换后创建新正式工作的同次事务必须写入 sessionRouting=task_binding 与 sessionBindingId 并预留绑定。标识的归属是每次正式交接/派工，不是整张卡。旧轮重试沿原 executionSession，新轮沿绑定；新工作缺失或损坏绑定属于错误，不能退回 room.sessions。迁移只增加路由身份，不改变旧轮执行、候选和回执；没有历史正式工作的新卡不据卡龄推断模式。
- 自建新空会话失败按归属清理；已经运行的会话不能因一次保存错误被直接删除。回滚内存必须同时恢复绑定、投递与轮次引用。
- 上线前备份一致整套 state；数据库升级后的回退优先使用支持新表的候选修复。必须退到旧版本时，先按实际授权停止写入并处理新绑定任务，再恢复一致备份；不在线删表或只改 user_version。恢复备份会回退备份后的业务事实，必须提前说明。

## 模块影响与兼容契约

| 模块 | 拟调整责任 |
| --- | --- |
| task-sessions.js、team-storage/task-sessions.js（新增） | 稳定绑定、分配、分段与编解码；复用原会话服务 |
| project-handoffs.js、project-progress.js、work-lifecycle.js | 管理交接和全部正式派工都选择专用会话，保留原 delivery/work 义务 |
| delivery.js、work-protocol.js、project-questions.js、project-assistant.js、project-recovery.js、resume.js | 补充、回传、问题、恢复及重启按原绑定定位 |
| store.js、task-role-plugins.js、parts.js、session-list.js、memory.js | 新会话身份索引、合法角色/记忆、换段、归档和既有手动入口 |
| task-checkpoints.js（新增）、project-execution.js、task-routing.js | 来源明确的单任务摘要及实际模型输入恢复；仍隔离无关任务 |
| project-tasks.js、task-interactions.js、必要的现有客户端详情入口 | 原 read/context 与会话归属投影，旧记录缺字段可正常显示 |

不新增让模型任意指定其他 Session 的写权限。正式工具的身份、版本、测试独立性和用户 Git 授权检查保持原约束；只读操作者接口用于验证，不能靠接口写入伪造已开工。普通委托和私聊历史继续原协议。

## 取舍与风险

- 选择空白 Session 而非父会话 fork，以实现真正的跨任务历史隔离；代价是每张新任务需要一次准确的事实交接。稳定系统提示和现有缓存可继续复用，不以缓存命中作为验收目标。
- 持久化一张归属表，避免多处 current session 指针互相覆盖；不另造任务/阶段状态表。
- 只接受有绑定与压缩范围证据的 checkpoint，兼顾不串任务和不丢本任务结论；历史混合摘要不能自动转为新任务事实。
- 窗口度量、长工具输出、模型自身重复和错误技能都是可能影响调查效率的因素，本次只承诺隔离与接续合同，不承诺压缩为零。
- 创建结果不明的公开 API 限制见创建流程第6项；恢复规则允许显式问题，不通过第二次创建掩盖不确定结果。
- 需要模型服务和本地 CLI 两类实际请求证据；某路径没有可用环境时如实标记未核实，不能用普通模型结果代替 CLI thread 隔离。

## 架构复核后的实施门槛

问题与证据统一维护在 [架构复核](research/architecture-review.md)，对应规则已回写本文，不要求实施者只读评审记录自行猜修法。I1 先通过公开接口核实三项能力：摘要完成事件与覆盖对应关系；暂停/核实旧段消费并交接待输入；独立 CLI thread 与可核对的上下文事件。若能力不足，停止受影响路径并记录缺口，不修改 DSH 或把缺口静默改成新默认行为。

图 F-A/F-B 负责行为和判断路径，本文件负责事务、来源与存储合同，执行计划负责按图验证。变更任何分支需同时更新三者对应编号；节点通过必须由同版实际证据支持。真实模型验证与模拟路由验证各自负责语义和确定性分支，两者不能互相替代。

## 实施完成的判断

以 [执行计划](implement.md) 的 V01–V12 对照 PRD O1–O8，核对固定候选、完整来源、同版独立测试、实际模型输入和资源清理。本文评审通过、DDL 语法通过或 Trellis 门禁通过均不代表产品已经通过用户验收。

## 实施复核后的边界与修复

- 总体完成后的最终结果继续保留在原卡，正式 root work 结算并清空 outbox，不再投递给 closed 协调会话；未完成/受阻结果仍交当前合法协调员一次。生命周期已有 completed 通知交管理员报告，不新增“等待助理口头完成”状态。停止后沿原停止合同拒绝新执行。
- Session 创建结果不明时只登记 unknown 与 allocation_unknown；新式任务详情暴露安全错误。当前公开 API 缺少已核实的创建事务幂等键，此状态需要沿原操作核实公共证据或明确处理阻塞，不承诺自动找回未知物理 Session，不靠重新派工修复。
- switch marker 除 task/binding/operation，还保存已领取输入 payload，直到目标 flush/finish 成功才清除。marker-only、prepared、committed-before-finish 均能冷恢复；保存失败立即恢复原 inbox，仍有 transition 时不得删 marker。最后一次 drain 后同步切换接收方式，迟到旧段输入直接持久投递本绑定当前段，不再进入已 drain 的 carry。
- closed/unknown 在旧段转发逻辑之前拦截，不唤醒也不计时重试。可写恢复失败用 task_context 暴露具体缺口；写入本身失败保留 marker、原输入和原错误，不假装问题已持久登记。
- 普通子工作和 report_back 讨论保存原 fromPart；任务执行会话不会因也属于 groupOwners 而回到日用群会话。
- task 输入过滤必须幂等，否则 LLM stream 的公开重入会反复过滤而不抵达 provider。原始恢复按 id/originalInputId/exchangeId 同时对 tail 和历史分段去重；完整 tail 可直接继续，旧 read/grep 事实仍保留。
- 新任务不自动注入缺少任务归属的群记忆、动态记忆更新或自动召回。原 Bot 身份、系统规则和配置保持；相关前文经 contextSources 的公共来源显式交接，不靠整个群记忆绕过隔离。旧在途工作保持原记忆与会话路径。
- 绑定编解码同时保存原字段集合，SQL 默认空集合不会污染原来省略的字段，显式 null 与未知扩展仍原形往返。业务索引负责跨群、历史与待目标唯一性；SQLite 只保证当前表内约束。
