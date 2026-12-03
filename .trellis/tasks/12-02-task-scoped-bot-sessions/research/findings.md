---
id: dsbot-task-scoped-bot-sessions-research-20261202
type: verification-report
title: 任务独立会话规划的源码与运行证据
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-task-roles, dsbot-design-bot-handoffs, dsbot-design-task-lifecycle-role-plugins]
---

# 任务独立会话规划的源码与运行证据

## 用户决定与本次范围

- 2026-12-02，用户明确要求“使用 trellis 规划 每个bot接收task后新起session来完成”。这是规划授权，不是实现、安装或迁移日用任务授权。
- 用户批注询问新建会话是否能解决反复压缩。答案：可减少初始历史负担；当前输入过滤仍可能使任务在第一次压缩后失去调查结果，所以不能保证只改会话分配即可消除重复调查。
- 随后用户答复“一并纳入（推荐）”，确认本轮同时规划任务内压缩后的调查结论保留修复。
- 当前讨论中的 task 是 DS-Bot群正式项目任务。普通私聊及非项目委托不自动纳入；在途写入不自动迁移。
- 用户授权从侧聊补充上下文管家的职责、任务级摘要边界和全部条件分支；并入本 Task 的规划，不另建同主题任务或进入实施。
- 随后用户要求将两张流程图补入 PRD，并在实现后按图验收；补充后从架构角度复核 PRD 与执行文档，指出问题、影响边界和修复方式。结果见 [架构复核](architecture-review.md)，本轮仍为文档修订。

## 已核查的当前实现

| 边界 | 证据 | 对规划的影响 |
| --- | --- | --- |
| 管理交接复用当前群成员会话 | `ds-bot/src/host/project-handoffs.js:85` 调用 memberSession；`groups.js:557` 起的 groupSessionFor 和 `groups.js:594` 仅在没有当前会话时创建 | 新任务需有自己的持久会话绑定；不能只换标题或修改 Bot 简介 |
| 投递解析回当前群会话 | `ds-bot/src/host/delivery.js:134` 的 destination 根据 room.sessions 查当前收件会话 | 新的任务会话必须成为投递的明确目的地，否则依然会回到旧群会话 |
| 管理角色绑定当前群会话 | `ds-bot/src/host/task-role-plugins.js:314` 以 room.sessions[botId]===sessionId 识别 reception/coordination | 新助理任务会话需合法角色绑定，不能靠全局放宽权限 |
| 执行已有精确会话事实 | `ds-bot/src/host/project-progress.js:185` 起准备目录并保存 round.executionSession、planNode.session | 复用轮次的实际会话与原候选校验，不建立第二套开工状态 |
| 任务范围过滤 | `ds-bot/src/host/task-routing.js:9` scopeOf；`groups.js:2080` 按当前任务范围过滤 read_group_chat | 前文咨询与正式任务范围不同，必须明确交接相关来源，不能取消隔离来读取全群历史 |
| 私聊历史与群历史不同 | `groups.js:2014` read_own_chat 与 `parts.js:406` partsOfThread；群会话查的是 Bot 当前私聊线程 | 不能把 read_own_chat 当作本群任务调查结果的恢复入口 |
| 压缩摘要与实际模型输入不同 | `project-execution.js:204` scopedModelInput 过滤会话级 checkpoint；`project-execution.js:113` recoveryInput 重建原输入和部分执行轨迹 | 必须在下一次实际模型请求验证本任务事实是否保留，不能只检查摘要文件 |
| 工具调查结果的恢复缺口 | recoveryInput 记录修改路径、部分 bash 回执、末两条文本和待办，没有保留普通 read/grep 的完整结论 | 任务独立会话本身不能修复该缺口；用户已确认一并纳入本次 |
| 压缩与换段判断 | `parts.js:1450` agent/pre-step 与 `steward.js:35`：工作未结束时倾向 compact | 新会话不意味着长任务永不压缩，不以“压缩次数恒为零”作为验收 |

以上行号为本轮工作树读取位置，实施前按符号和候选版本重新定位。工作树已有大量用户改动，本轮只新增规划材料并按需追加导航，不覆盖既有修改。

## 已完成的只读复现与日用观测

1. 前一轮通过已启用的本机只读入口定位原卡 `ae437c35-46e3-455b-8e88-7d197b60e6f8`，14:30 回读仍为 requirementsVersion=1、lifecycleRevision=0、rounds=[]、验收及计划为空。该观测是历史时点，不作为本轮实时状态。
2. 公开会话诊断显示 14:11 至 14:28:59 的 turn 18 发生七次压缩，累计 712.72 秒；前31步至少179次工具调用，其中多次重复技能、原卡与规范读取。诊断标签已关闭，界面返回原群任务详情。
3. 采用仓库 `test/harness-resolve.mjs`，以内存构造的 source、read 结果和 checkpoint 调用 scopedModelInput。输入摘要含“已确认事实-F1，下一步发布需求”；输出仅含系统规则、原始需求和通用继续提示，hasCheckpoint=false、hasReadFinding=false。该复现未连接日用宿主、未创建浏览器或写数据库。最初直接导入缺少 peer 依赖，随后补用仓库解析器并完善测试桩后完成。
4. 只读核对群账本第255–260条，其 scope 都是咨询/受理 intake，而非本卡 taskId；按当前 read_group_chat 条件，当前任务范围不会直接看到这些前文。没有逐份回放日用七次压缩后的模型输入，仍保留线上因果核实缺口。
5. 日用 skill-text 回读的 ds-bot-task-slicing 仍指导 plan→dispatch→message_bot；新卡应使用 submit_requirements 和宿主自动投递。该冲突在 `specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md` 的 TD-20 已登记为“日用实测需补齐”，不以代码默认 Prompt 更新代替实际技能同步。

## 当前压力规则与证据边界

本节是本轮只读核实的当前代码事实，不是新任务会话行为已经落地的证明。新任务首次接单的确定性会话选择与运行中的压力处理应分开：前者由正式归属决定，不能等待管家看到窗口压力后再猜。

### 规则和入口

| 当前判断 | 已核查行为与来源 |
| --- | --- |
| 压力线 | `steward.linesFor:25`：可用 U=max(W-输出预留, W/2)，硬线 H=floor(0.95U)，检查线 C=min(默认0.8U,H,默认380000或配置上限)。W 未声明时回退500000；输出预留取 route.maxTokens 或模型 defaultMaxTokens |
| 增长条件 | `parts.js:1013–1023`：测量收缩时降低基线；T>=base+C/4，或 T>=H 且基线原先低于 H，才允许再次处理 |
| 回合中 | `parts.js:1450–1486`：普通 API 模型在下一步开始前，T>=H、满足增长和可写等条件才询问管家；本地 CLI 在此入口直接继续 |
| 回合结束 | `parts.js:1648–1683`：跳过只读、错误结束、已有切换/检查等情形，T>=C 且满足增长才继续；summaryMode 时不问管家，走摘要交接换段 |
| 管家输入 | `parts.askSteward:745` 与 `stewardRequest:61`：近期文本、群/私聊、是否执行中、累计压缩次数；未按稳定 task/work binding 决定首次接单会话 |
| 管家语义 | `steward.STEWARD_SYSTEM:35`：工作未结束/还有待答倾向 compact，告一段落倾向 switch。没有日用逐次 action/reason 证据，不能把七次 compact 全部判为管家模型故障或全部判为正确 |
| 管家失败 | `parts.decide:791`：无可用回答、调用失败或无可用压缩引擎时返回 switch，后继仍受现有换段入口约束 |
| 压缩结果 | `parts.condense:806`：生成后重测，低于 C 才返回成功；仍高于 C 或失败则走后继换段判断；忙碌/取消的特定轮末路径返回 undefined，交后续检查 |
| 换段空间 | `parts.canMakeRoom:240`：有 handoff 标记时比较替换体积和窗口；无该标记时直接 true。因此不能声称当前所有首次换段都已证明实际腾空间；目标任务路径要求一致核验 |
| 溢出和 CLI | `parts.js:1635` 的明确溢出走专用恢复入口；`checkLocal:1689` 在轮末参考 CLI 实际上下文和压缩事件。新 DSH Session 不代表实际创建了新 CLI thread |

### 摘要请求与实际输入

- `groups.js:2553` 的 llm/stream hook 对 purpose 非空的辅助请求提前放行，普通任务请求才调用 scopedModelInput。
- `parts.summaryThrough:702` 以 purpose=compaction 发起摘要请求，使用 head/tail、session.toolHistory 和当前工具定义。普通请求已按 task 过滤，不能推导该辅助请求的所有来源都已按 task 过滤。
- `parts.tokensOf:231` 调用 tokenMeter.measure(session)，异常时估算 Session.deriveMessages；与普通请求经 scopedModelInput 后的有效消息可能不同。该差异需用同一实际请求核实，当前未将其归因于全部七次线上压缩。
- 要证明任务级接续，需要同时检查摘要请求 messages/tail/toolHistory 不含 B、可信绑定与覆盖范围、生成后记录以及恢复后的实际请求仍含 A 的 F1。只把 taskId 写进摘要正文、只看生成成功或原始历史仍在，都不足以证明。

目标设计中的 A1–A5 和 B1–B8 分别给出接单及运行时每个判断的输入、动作和结果；不增加新的默认阈值，也不通过放开全群历史或 Prompt 防重读代替实际归属与接续机制。

## 上游相关方案

固定来源：本地远端引用 upstream/dev `fa988fed8b17e0004320b060dc79f78311c26586`，本轮已读取规划正文、实现入口与相关提交记录；未声称核对远端最新状态，未全量同步或移植。

- [独立后台任务 task_start](https://github.com/Fei-Craft/DS-Bot/blob/fa988fed8b17e0004320b060dc79f78311c26586/ds-bot/src/host/bot-tasks.js#L4884)：上游固定版本已有实现。独立 Session 默认尽可能继承完整父会话，无法分叉时带近期摘要；不能等同于“不继承其他任务历史”。可参考稳定任务身份、结果回传和资源归属，不能直接替代本地正式项目卡。
- [上下文与记忆设计](https://github.com/Fei-Craft/DS-Bot/blob/fa988fed8b17e0004320b060dc79f78311c26586/docs/plans/2026-10-09-context-and-memory.md)：已在固定版本的 ContextRuntime/context-pack 中反映实现。按窗口占用选择分叉或重建近期上下文，并在压缩代次恢复快照；本地无同名统一底座，已有项目过滤、SQLite和并行会话差异。可参考真实工作上下文度量和任务内事实接续，不能仅移植其中一次 fork。
- 本地上游台账的 #1887、#2275、#2286 仍记录为暂缓，分别说明后台任务底座、活跃任务换段保护及统一上下文运行时的本地适配缺口。既有“暂缓”不是本轮用户要求的否决，也不是已经授权移植；本轮只借鉴机制。

## 规划需覆盖的验证

- 新任务不同会话、同任务补充续接、不同角色和候选隔离。
- 创建/保存/投递各阶段失败、重启与结果不明后的幂等恢复。
- 用户补充、澄清、正式结果、问题及最终报告返回精确原任务。
- 停止 A 不影响同 Bot 的 B；旧在途任务不被自动打断；历史及手动入口保留。
- 模型输入不含其他任务历史，并具有本任务相关前文与附件。
- 按已确认的 R4.1，验证压缩后的实际请求含已确认调查事实，而非只验证存在摘要日志。
- 按侧聊补充核对摘要生成输入、可信归属及压力测量口径；覆盖管家失败、摘要失败、换段不能腾空间、压缩中补充及 CLI 实际 thread，而不是用普通请求的隔离结果替代整条链路。
- 按 PRD F-A/F-B 图、S1–S6 场景和执行 G01–G16 路径核对每个判断分支；架构复核另补协调重新任命、换段提交、摘要过期/消费边界及每个工作的新旧路由身份。

## 本次架构复核的源码锚点

以下是当前工作树的只读证据，原规划缺口与修法以 [架构复核](architecture-review.md) 为准；不能把发现设计缺口直接称为已经复现的线上事故。

| 用途 | 当前来源与事实 |
| --- | --- |
| AR1 协调 workId 的来源边界 | project-handoffs.js:147–164，管理交接按 toId/sourceSeq/documentKey 复用，否则生成 randomUUID；一个新 handoff ID 不必然等于一次新任命 |
| AR2 换段与投递引用 | parts.js:1341–1383，创建后的异步核对及群/线程指针、advanceProtocolPart 更新；delivery.js:133–153，destination 按当前群会话解析并跨 await 再核实；work-lifecycle.js:181–189 更新轮次会话引用 |
| AR3 摘要与请求分层 | parts.js:629/702 的摘要生成，与 project-execution.js:204 的实际恢复处于不同阶段；仅有 compactionId/日志不足以证明版本仍适用或输入已消费 |
| AR4 旧轮工作级引用 | project-execution.js:73/90 的 planNode.session/executionSession 与 protocol.toSession；设计应按原工作身份选路，不能只凭整卡有无 taskSessions |
| AR5 真实模型要求 | specs/development.md:80，修改管家或提示词须真实模型检查；dev/steward-eval.mjs 文件头提供实际参数和 token 消耗说明 |

## 范围结论

用户已将任务内压缩后的调查结论保留一并纳入，R4.1/R4.2 和 O8 均为正式规划内容。没有尚待决定的产品范围；仍需用户审阅最终规划摘要后明确批准实施，本轮不运行 task.py start。
