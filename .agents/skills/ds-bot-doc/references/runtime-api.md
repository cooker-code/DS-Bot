---
id: dsbot-runtime-api
type: api-contract
title: 项目工作、角色与运行接口
status: draft
references: ["dsbot-database","dsbot-task-roles","dsbot-skill-programmatic-settings"]
parent: "dsbot-module-tasks"
---

# 项目工作、会话与运行操作

这些操作和设置共用同一通道，有些会启动工作、发消息或终止执行。查看一个项目的进度用 `project-task-list`，从列表取 `taskId` 再读明细。主卡完成后，同群关联子卡（含多级）同步为 done；取消主卡保留主子卡关联、历史与证据，不级联取消其他卡；任务看板不提供物理删除。全队视图在 `state.rooms[].projectCards` 使用同一套摘要。Bot 会话中的 `project_task` 使用该 Bot 的身份和派工资格。新正式派工交给按 task/Bot/purpose/work 绑定的专用会话，旧在途工作保持原群会话，新派工可在 `project-task-detail` 返回的 `rounds[].executionSession` 查看实际收件会话 ID，开工核对该轮工作树。阻塞恢复核对原执行会话和候选负责人的本群会话。[通道处理器](../../../../ds-bot/src/host/channel.js)

## 群、task 与工作树

[project-tasks.js](../../../../ds-bot/src/host/project-tasks.js) 负责候选、原需求、复核和轮次。[project-branches.js](../../../../ds-bot/src/host/project-branches.js) 负责 Git 工作区。task、计划和执行轮次写群库，原群消息位于其账本。读取分支状态有明确的最近观察时间。

| 操作 | 业务与输入 | 服务和成功值 |
| --- | --- | --- |
| `room-context` | 传 `roomId`，只读当前成员群会话。 | `memberContext` 按 Bot ID 返回当前段 ID、最近请求模型、推理强度、支持情况、上下文百分比及换段状态。缺失字段表示无读数。群自身仅转发。 |
| `member-summary` | 传 `roomId,botId,sessionId`，指定成员及其当前群段；旧段请求被拒绝。 | `requestMemberSummary` 返回 true 表示受理，工作中等待空闲。轮询 `room-context` 查看 pending、failed 或新段 ID；新旧段映射持久化在群库。 |
| `delete-room` | `id` 删除指定群。 | `deleteRoom` 返回更新后的团队视图。按群 ID 查目录及回读名册。 |
| `room-todo` | `roomId,id,done` 设置共享待办，`action:"remove"` 删除一项，`action:"clear"` 清理已完成项。新建由群成员或主 Bot 在其会话调用 `group_todo` 的 `add`，保留创建者身份。 | `setRoomTodoDone/removeRoomTodo/clearDoneRoomTodos` 返回条目或清理数及剩余 `todos`，写 `room_todos`。[共享待办设计](../../../../docs/plans/2026-11-10-group-todos.md) |
| `project-task-list` | 按群查询进度。只需 `roomId`（字符串，项目群 ID）。只读宿主也能调用。 | `roomTaskSummaries/projectCardSummary/pendingIntakes` 读取目标群的 task、轮次、计划和收件。返回 `{roomId,revision,tasks,pendingIntakes}`。任务栏只显示正式任务；待分类与待澄清的收件仍可用 pendingIntakes 查询。revision 是这次读取的团队修订号。关联卡的列表和详情含 parentTaskId，指向本群主卡。规划者或正在处理用户关联请求的本群管理员用 project_task relate（taskId 为子卡，parentTaskId 为主卡）保存关系于子卡；各卡详情仍按原 ID 读取。tasks 含 taskId、状态、最近轮次的 ownerId 与时间和已有计划摘要，pendingIntakes 是尚在 pending/planning/clarify 的收件。两者分别计数；空群返回两个空数组，未知群返回 `bot/not-found`。startedAt 取本卡所有已保存轮次中最早的实际开工时间。回溯重试用下一行的明细。阻塞轮次的技术协调保留原卡与执行状态；仅群管理员明确声明缺少用户需求或团队外权限时，clarify 才标记待补充。 |
| `set-project-workspace-policy` / `project-branches` | 前者用 `roomId,policy`（auto/current/worktree）设置已启用 task 群的默认 Git 工作区策略。auto 由该群任命的任务助理决定，仅旧未迁移群未任命时由主 Bot 兼任；新群缺助理需先任命。后者用 `roomId,repository?` 读取分支。 | `setProjectWorkspacePolicy` 返回策略字符串；`branchReport` 返回 `count,observedAt,branches`。 |
| `task-reference` / `project-task-detail` | 引用用 `sessionId,roomId,kind,id`，kind 为 member/project/intake。明细用 `roomId,taskId`，可选 `interactionsOnly,withResults,receiptFile,imageId,documentId,textOnly,workspaceOnly,workspaceChoices` 指定投影。 | `readTaskReference` 返回同群可见摘要。`projectCardDetail` 默认返回需求、节点、版本、轮次及结果。interactionsOnly=true 时返回 messages、incomplete 和 planDispatchFailures。planDispatchFailures 只读恢复当前卡已保存计划对应的 project_task dispatch 失败回执，逐项返回 version、node、by（操作Bot）、at（回执时间）、sessionId、seq（原会话结果事件定位）和 error（原始错误全文）。来源是任务管理会话的工具调用及 isError=true 的对应结果；保存计划不代表派工成功，失败不生成交接或执行轮次。客户端结合计划 at/by/reason、rounds 的版本绑定与送达时间、messages 的实际交接，展示保存位置、派发状态和后续版本；缺少原因或会话历史时明确标记未知，不按相邻时间推断派工版本。用户入口通过本卡关联收件的 intakeSeq 与管理员接收会话确认，sender=user，kind=User request；结果返回标为 Result return；正式派工标为 Dispatch，并返回 round、node、planVersion、planReason 和 requirementVersion。新派工保存当次需求版本，历史依据不足时省略 requirementVersion。taskInteractions 按 taskId 及关联收件号返回已送达的 Bot 交接（from、to、text、exchangeId、可选 replyTo、postSeq、sentAt 和 retries）。replyTo 指向本次发送所处理的输入 exchangeId；postSeq 是原始群帖序号，sentAt 是原文发送时间，at 是交接投递时间。历史记录通过发送方会话的输入、成功工具调用和原帖全文恢复 replyTo；并行输出各自保留，不按全局相邻时间关联。群内按接收会话中已送达的定向原帖及有返回标记的调用结果识别双方，委派和询问仅展示交付正文；用户发言、群公告和宿主状态通知不生成交接。会话不可读时标记 incomplete。新派工在群库轮次中保留 dispatchInput（派工全文）和可选 inputFiles（附件名称）。同轮重试的 retries 按投递次序记录 at、input、可选 failedAt（前次失败时间）、previousOutput（前次错误或回复）和 restart；另开一轮恢复时 planNode.previousRound 指向原轮。requirements 按本卡关联的群消息返回 seq、text、files 和 images，供需求附件使用。历史版本有 documentSources 时，按其中的群消息序号还原原始文件和文件引用。withResults=true 随明细返回 results（编号结论 items 和附件 files），优先使用当前计划的独立验收节点。旧回执中的文件通过本卡 receiptFile 标识只读访问，限定在登记的工作目录中；文件不可读时返回 bot/not-found。imageId 读取本卡图片，documentId 读取本卡结果附件的完整 Markdown 字符串。跨卡读取返回 bot/not-found。 |
| `task-explanation` | `roomId,taskId,messageKey` 均为字符串，messageKey 取该卡 interactionsOnly 明细的 messages[].key。可选 `language` 为至多 80 字符的语言名称，缺省用界面语言，再缺省按原文。 | `explainTaskMessage` 从同群同卡的 taskInteractions 取完整消息，从 state.prefs.taskExplanationPrompt 读取自定义话术（未设置用共享默认），与固定的历史数据职责边界组合后，只按需调用发送者（缺失时接收者、管理员）的 `botShot`，使用其 Bot 基础设置的现有模型路由，当前不采用群成员模型覆盖；普通模型沿用已有默认路由回退，本地 CLI 保持本地。返回 `{messageKey,sourceHash,language,text,generatedAt,cached}`，text 为解释 Markdown，generatedAt 为毫秒时间。解释按消息内容、上下文、语言和解释规则版本校验缓存，原文或语言改变时重新生成；并发同源请求只调用一次。保存到插件 home 下的 task-explanations 派生文件，不修改消息、任务、执行状态或模型会话历史。只读宿主可复用有效缓存，缓存缺失时返回 bot/read-only；跨卡或未知消息、部分正文、无可用 Bot、模型失败或空答均拒绝并保留原文。相同请求回读 cached=true，原文仍通过 project-task-detail 查询。 |
| `task-role-catalog` / `get-task-role-bindings` / `set-task-role-bindings` / `update-task-role-prompt` / `update-task-role-definition` / `task-role-history` | history 只读；catalog 在可写宿主首次访问时通过原保存服务物化五个种子的定义、Prompt 与协议到各自 SQLite 表，只读宿主不初始化或写入升级；旧英文系统默认仍为当前项时仅附加 displayContent 中文译文，content/id/version 保持实际持久值，UI 标明译文并禁止编辑；已保存目录仅补齐内置角色缺失的中文简介，并对 source=builtin 且全文匹配旧英文模板的默认 Prompt 追加中文版本，保留用户内容、旧版本、稳定ID与在途快照，重复读取／重启不重复升级；群绑定读取传 `roomId`。绑定保存传 `roomId,expectedVersion?`、`members:[{botId,roleIds:[角色目录中的普通角色ID]}]`，可选 `testingRequired,integrationAuthorizations`。Prompt 更新传 `roleId,expectedVersion,content,purpose?`；普通角色定义更新传 `roleId,expectedVersion,name?,description?,enabled?,tools?,protocol?`。 | catalog 返回 `revision,roles,prompts,apiBindings,tools,protocols`（tools 是可选择的工具目录），HTTP catalog 与模型 project_task roles 读取均等待写队列提交／回滚，不返回未提交配置；其中protocols 给出受信任协议 id、名称、适用 stages、project_task 工具及 actions、默认 Prompt，自定义角色可选 development/testing/git-integration；同一默认 Prompt 沿用稳定 `id` 并递增 `version`，`id+version` 的 `roleId,content` 不变，协议动作来自受信任白名单。群绑定返回兼容的 `roles` 映射及 `adminBotId,coordinatorBotId,requiresTaskAssistant`（是否必须任命独立助理，由现有群迁移和生命周期规则判定，不能从配置版本号推算）；管理员只读投影自 `rooms.admin_bot_id`，助理只读投影自 `projectAssistantId`，不写入普通角色关系。普通角色保存验证群成员、版本和合法 role ID（包括新增角色），保存 `group_member_roles` 关系及变更历史；在途受影响卡会建 issue 给原助理，既有 round 快照与 required 合同不改。自定义角色更新 protocol 时追加 role_api_bindings 新版本；内置角色保持原协议。简介最多20000字符。Prompt/定义更新形成新版本，未来派工采用新版本，已派发 round 保留其 `description,promptBody,tools,protocol,apiActions,apiStages`，同一轮重试复用第一份快照；正式执行动作按 apiActions 校验，再校验原有任务／阶段／调用者和授权。旧 testing 五动作绑定保留历史并追加包含 record_merge 的协议修正版，目录 revision 推进；旧显式快照仅在原 mergeToDev 节点兼容该回执。submit_requirements 在写队列内复核目录 revision 和群绑定 version，拒绝采用分析期间已变化的配置。受保护 reception/coordination 的任命、名称、启停和承接协议不能由角色定义接口修改；用户可维护其简介、默认 Prompt；角色页不展示工具选择，正式 API 仍保留 tools。`tools:null` 沿用可用工具，字符串数组只放行这些工具及必需的 project_task/message_bot/ask_user，空数组仅保留必需工具；名称必须匹配 `[a-zA-Z0-9_.:-]{1,200}`，最多1000项，去重排序。tools 保存在 role_definitions.extra_json，并随派工写入 task_role_snapshots.extra_json；旧轮次保留原范围。DSH 执行 guard 检查工具范围，本地 CLI 原生工具由 CLI 管理，角色配置不授权限。群级 Prompt override 与任意 API 动作均拒绝；读取可由只读宿主完成，写入在只读宿主返回 `bot/read-only`。 |
| `create-task-role-definition` | 用户写入口，传 `name`（非空，最多120字符）、`protocol`（development/testing/git-integration），可选 `description`（Markdown，最多20000字符）、`content`（默认 Prompt，非空最多20000字符）、`tools`（同定义更新规则）。 | `createTaskRoleDefinition` 生成稳定 role-UUID，原子保存 source=user/version=1 的 role_definitions、稳定 Prompt ID 的 role_prompt_versions、受信任 project_task 动作与阶段的 role_api_bindings 以及 definition_created 事件；默认 Prompt 按所选协议取种子。相同名称不区分大小写拒绝，不允许创建管理员/协调身份或注册任意 HTTP/shell 权限。失败整体回滚；回读 task-role-catalog/get-task-role-bindings/task-role-history。 |
| `delete-task-role-definition` | 用户端共享角色删除，传 `roleId,expectedVersion`。 | `deleteTaskRoleDefinition` 在写锁和保存事务内核对当前版本，拒绝管理员／任务助理、群成员仍引用的角色和未完成任务所用角色；返回 `{id,deleted:true,version}`。目录库 role_definitions.extra_json 保留 deletedAt/deletedBy 并增加版本，role_config_events 追加 definition_deleted；指引版本、接口记录和历史任务快照保留。目录、可分配关系与编辑入口隐藏已删除角色，内置种子不恢复它；拒绝将已删除 ID 重新分配或编辑。回读 task-role-catalog；只读宿主返回 bot/read-only。本操作不加入 Bot 工具或本机后门白名单。 |
| `select-task-workspace` / `update-project-task-text` | 前者用 `roomId,taskId,previous,selection`，以已读工作区对照选择；后者用 `roomId,taskId,field,previous,value,addImages?,removeImages?` 修订 requirement 或 acceptance。 | `selectTaskWorkspace/updateProjectTaskText` 校验旧值和当前轮次；成功后回读 task 的工作区选择或文本。版本冲突重读。用户修改需求文字或图片、管理员 delegate 保存整理后的需求，以及 project_task plan 显式传 plan 更新需求时，群库任务同步追加修改前快照。v1 始终保留首条用户原文与附件，首次整理后的不同内容为 v2；相同内容重复保存不增版。执行计划版本与需求版本独立，计划只改节点且未传 plan 不增需求版本。requirement 取卡片正文，旧卡回退到首条原始收件或标题；关联消息可在完整明细的 requirements 中查阅。默认明细的 requirementHistory 按旧到新返回 {text,images}。缺少原始快照的旧卡若原始收件与已保存需求不同，读取时恢复原始收件为 v1，下次保存需求时一起持久化；无法恢复的中间编辑次数不推测。当前版本取 requirement、sourceImages 和 fieldImages.requirement。 |
| `answer-project-question` | `roomId,taskId,questionId` 为字符串，`answer` 含 `selected`（至多一个现有选项）和/或 `custom`（不超过 4000 字符）。 | `answerProjectQuestion` 在团队写锁和事务内保存到群库 `tasks.extra_json.questions[].answer`，返回 `{saved:true,questionId,delivered}`。重复同答案幂等，不同答案、撤回/未知题、跨群跨卡拒绝。保存后后台通知当前管理员和任务助理，固定消息 ID 去重，重启继续未完成投递；`delivered` 只表示协调 Bot 已收到，开工仍查正式轮次。回读 `project-task-detail.questions` 的题目、答案、`deliveredAt/error`；IM 来源与内部投递回执不返回公共接口。 |
| `continue-project-task` | roomId、taskId、text、requestId 均为字符串。 | 校验任务开启与本群任务归属后，按 requestId 去重，向群当前会话发送带 taskId 的用户消息。返回 true，回读群账本与卡片需求。群内 @ 项目卡并填写正文时，以首个引用为消息上下文，多卡引用保留各卡 ID 与正文顺序；明确点名其他成员时仍按群聊点名规则投递，交给本群管理员处理。 |
| `update-project-task-status` | 用户手动更正阻塞或失败卡，传 `roomId,taskId,previous,status,reason` 字符串；previous 是已读状态，reason 必填且最多 2000 字符。status 可为 clarify/planning/dispatching/active/review/blocked/failed/done/cancelled，必须不同于当前状态。 | `updateProjectTaskStatus` 在团队写锁及保存事务内核对群启用、卡归属、旧状态和可编辑状态；仅当前 blocked/failed 可保存，状态已变、空原因、未知卡、关闭任务管理或只读宿主均拒绝。返回最新完整卡片明细。群库 `tasks.extra_json.statusHistory` 追加 `{from,status,reason,at,by:"user",basis}`，派工轮次、结果、阻塞与失败证据不改，不启动或停止 Bot，不伪造节点验收。生命周期卡拒绝此标量覆盖；旧卡的主子卡也各自按原执行和验收合同推进，父卡改为 done 不改写子卡结果；cancelled 不级联。自动执行或计划推进后原更正失效，历史继续保留；`tasks.status` 使用同一状态投影。通过 project-task-detail 的 status、statusHistory（不含内部 basis）及 project-task-list 回读。 |
| `stop-project-task` | `roomId,taskId,expectedRevision,reason`。首次停止需当前 lifecycleRevision 与非空原因；同一停止原因可不带新修订号重试核验。 | 用户正式停止入口，复用 `project_task stop` 的 `stopProjectTask` 服务；即使助理不可用仍可使用。先原子保存 terminal（历史卡为 cancellation，不自动迁移）并取消待投递，再实际取消属于本卡的正式 work 和执行会话；拒绝跨群、删除卡、不同终止决定和过期首次请求。返回 canonical project detail，`terminal` 是停止决定，`stopVerification.state=unconfirmed|verified` 是实际执行核验；未核实显示停止中，不能只用 cancelled 宣称进程已退出。首存失败回滚整卡且不触发取消副作用；回读 project-task-detail 的相同字段。 |
| `set-task-node-constraint` | roomId、taskId、version、node、field（fixedOwner 或 independentReview）、value（布尔值）。 | 派工前在原计划上新增一版，保存节点约束；拒绝过期版本。成功返回 true，回读 project-task-detail 的 plans。 |
| `set-task-integration-finish` | 操作者指定 roomId、taskId、version、node，以当前计划的独立测试合并节点作为结单位置。 | 保留原计划和轮次，将未派发的后续节点显示为 omitted，并通知助理处理。拒绝变更已开始的下游或过期计划；回读详情 finishAfterIntegration。 |
| `set-task-predecessor` | roomId、taskId、followsTaskId 指定同群前置卡。 | channel 调用 setPredecessor 保存群库任务字段，拒绝循环。返回前置卡 ID，通过 project-task-list 回读。两卡各自完成。 |
| `set-task-human-acceptance` | roomId、taskId、required（布尔值）。 | 更新群库任务的 humanAcceptanceRequired，返回布尔值。待人工终验时传 false 会撤回请求并按自动交付条件处理，撤回记录保存在 previousReviews。用 project-task-detail 回读。 |
| `project-acceptance` | `roomId,taskId,reviewId,decision,feedback?`。decision 为 approve 或 return，退回需明确 feedback。 | `decideAcceptance` 仅处理当前候选的人工终验，回读 `humanReview` 和 task 状态。 |
| `room-progress` / `group-rows` / `group-search` | 查活跃群用 `roomId`；分页读群消息用 `roomId,from,to?,anchor?`；检索用 `roomId,query,before?,offset?`。 | `roomProgress/groupRowsView/groupSearch` 返回轮次及发言者、消息页或命中。活跃信息属运行时，持久依据是群账本。 |
| `group-rows-batch` | `roomId,ranges:[{from,to?,anchor?}]`，1–64 项，seq 为安全整数，anchor 最长 256 字符。 | 与 `group-rows` 同源的只读窗口接口；返回 `{views:[{rows,open,active?,speaking,calledIds?}]}`，顺序与请求一致。旧群分段 ID 可定位原群；不进入 Bot 工具清单。 |
| `group-relay-replies` | 读取被 save-token 省略的旧群回复。请求为 `sessionId:string,preview:string`，preview 最长65,536字符。 | `groups.groupRelayReplies` 仅从该群完整 ledger 记录恢复唯一可证明的回复数组，缺记录、边界不连续或匹配不唯一返回 `null`，不猜测恢复。`channel.js` 将其列为只读入口，无写入副作用。客户端 `team-actions.groupRelayReplies` 和 `parts` 历史读取共同使用，保留项目 scope 与收件回执过滤。回读示例为 `group-relay-replies --payload '{"sessionId":"<群会话ID>","preview":"<被省略的回复原文>"}'`。 |
| `goal-draft` / `goal-control` | 草拟用 `roomId,text`。操作已有目标用 `roomId,goalId,action,stopWork?`，显式的 stopWork 同时影响执行。 | `goalDraft/goalControl` 返回团队视图。从群目标和实际执行分别回读。[goals.js](../../../../ds-bot/src/host/goals.js) |
| `task-note` / `task-cancel` / `task-delete` | 留言用 `roomId,id,text`，成员卡取消用 `roomId,id`；看板批量取消沿用 `task-delete` 标识，传 `roomId,items:[{kind,id}]`。 | `taskNote/taskCancel/cancelBoardTasks`。批量先检查全部对象，再逐卡逻辑取消，返回 true；不物理删除、不解除关联。项目卡复用 `stopProjectTask`；成员卡只停止 live source 明确属于本卡的会话，保留历史并返回停止核验，未知或其他卡的执行保持 unconfirmed。[tasks.js](../../../../ds-bot/src/host/tasks.js) |
| `stop-chat` / `stop-member-work` / `stop-room-work` | 分别传 `botId,sessionId?`、`roomId,botId` 或 `roomId`，停止相应实际执行。 | `stopChat/stopMemberWork/stopRoomWork` 处理活动轮次。私聊指定 sessionId 时只停止该 Bot 拥有的对应活动会话，省略时停止当前会话。用 state.partsRunning 回读。 |
| `abandon-work` / `resume` | `id` 为待放弃的单次交接。恢复用 `botId`，指定项目失败轮次时传 `target:{roomId,taskId,round,failedAt}`。 | `abandonWork/resumeBot` 返回确认。核对目标轮次与错误时间，读当前执行判断是否真正恢复。 |

## 生命周期卡的 Bot 工具协议

新生命周期卡的 `project_task` 仍运行在群内 Bot 会话，不是 HTTP endpoint。取消是窄例外：本群管理员当前管理会话可以 stop；此例外不适用于其他协调动作。调用者必须是本群成员；新群及生命周期卡的协调动作必须由已任命、不同于管理员的任务助理当前群管理会话执行。缺助理可保存原话v1和配置问题，不能由管理员代交v2；仅完全未迁移旧群保留原兼容流程。HTTP 的 `task-role-catalog`、`get-task-role-bindings` 和 task detail 是用户/已认证宿主的只读查看入口，读取不改变模型或 Bot 的资格；`set-task-role-bindings` 是用户/已认证可写宿主的设置入口，不能由模型通过 HTTP 自授角色或 Git 权限。角色 Prompt、Bot 自述、`message_bot` 文本和 HTTP 读取都不授予 `project_task` 执行权限。宿主负责持久化、版本比较、有效 receipt、依赖、就绪队列及正式投递；Bot 负责基于事实分析、选择已配置负责人、记录问题与决定。历史卡未显式受控迁移时继续使用其旧 `plan → dispatch → message_bot → start/submit/approve` 合同，不能把新 action 强加给它。

| action（均属于 `project_task`） | 实际参数与成功语义 |
| --- | --- |
| roles | 无生命周期写入。返回当前角色 catalog、群绑定和调用 Bot 可用的知识技能。用于协调者在分析前确认人和可用 skill。 |
| submit_requirements | 协调者从 `read` 的 `lifecycleRevision` 提交 `taskId,expectedRevision,requirementsVersion?`、`plan`（分析后的需求 v2）、`acceptance`、非空 `analysisSources`、完整 `nodes`（可传 roleId 指定目录中的自定义角色）和 `completionPolicy`。政策必须含 development/testing/integration 的 `{required,reason?}`，可含 `independent`、Git 的 `repository,targetKind,targetRef,authorizationId` 及 `humanAcceptanceRequired`。可传 questionIds 明确采用本版所依赖的已答题；关键题未答或未采用时正常等待、不派工。可传 issueResolutions:[{issueId,decision,resolutionEvidence}]，与替代合同同事务解决指定旧阻塞，避免先解锁旧计划。宿主保存 v2、验收标准、执行链和角色快照，再发布 requirements completed；需要但尚无匹配用户 Git 授权时记录 integration issue，不能因 Prompt 或角色跳过。`analysisSources` 可以记录实际启用的 skill、文档和源码证据；当前实现不连接或查询 Neo4j。 |
| dispatch | 对 v2 已发布卡，协调者使用现有 `taskId,version,node` 派发就绪工作。宿主原子创建/复用正式轮次、快照输入并投递到负责人会话；调用者不再额外调用 `message_bot`。相同派发回原回执，投递不明由宿主保留并协调，不能用消息文字或重复 `message_bot` 伪造交卷。 |
| start / submit / checkpoint / block | 已派发负责人的执行会话使用绑定的 `round`（宿主可从正式投递关联补入）。`submit` 交固定产物、结果和证据；testing 必须带通过结论和 cleanup evidence，integration 不能用文本 `submit` 完成。普通 checkpoint 用 completed/remaining；独立代码验收的 validation 在派工前按冻结输入初始化，checkpoint 用 checking、passedCheck+evidence、checksComplete，可保存真实 cleanupEvidence。普通轮不得混入验收字段。`block` 记录 reason、evidence、waitingFor，可附 resultFiles；附件检查失败整次不保存，成功仍阻塞。block、issue 与正式结果同次关联保存，经原持久队列只形成一次必要协调输入。最终聊天文本、仅提及 commit 或自测都不是正式完成。 |
| resolve_issue | 协调者以 `taskId,expectedRevision,issueId,decision` 记录决定；可传 `issueState:open|decided|waiting|resolved`、`waitingFor`、`evidence`。可传 questionIds，题目须已回答、未撤回且作用于该 issue；采用不代表真实权限解除。只有 `resolved:true` 或 `issueState:"resolved"` 且含 `resolutionEvidence` 才真正解决。若补入 Git 授权，还需 `authorizationId` 对应同目标、由用户保存的授权；该 ID 本身不授予新权限。 |
| integrate | 已派发的 integration 负责人在其绑定轮次传 `taskId,round,expectedTargetCommit`。宿主核对 development completed、testing completed 或合法 not_applicable、唯一候选、角色快照和保存的用户授权，再执行本地 merge 或支持的 GitHub 远端集成；未知/冲突/目标变化都建 issue 并交助理协调。 |
| stop | 本群管理员当前管理会话或原合法协调者传 `taskId,expectedRevision,reason`。生命周期卡首次需当前修订；旧卡不迁移生命周期，保存 cancellation。同原因可重验。复用 `stopProjectTask` 停止本卡执行与后续派工，保留原卡、关联和证据。助理缺失不阻止管理员停止；不开放规划、恢复、结果改写或 Git 权限，不伪造 user 身份。 |
| reconcile_stage | 仅历史卡受控迁移使用。协调者传 `taskId,expectedRevision,adoptedRounds`，每个 round 必须已有实际 submitted、accepted、未失效的交付证据；不能传任意 done。 |

生命周期 summary 的五个状态组为 requirements、development、testing、integration、overall。整体完成只有所有必需阶段 completed 或有明确 not_applicable 且（要求时）人工终验 receipt 已记录后才成立；`decided` 或 `waiting` issue 仍不是 resolved。开发完成、测试完成、Git 合并完成和整体完成必须分别读各 stage，不能把其中任何一个代替另一个。

`project-task-list` 的 lifecycle 卡摘要及 `project-task-detail` 默认明细都投影同一组 `stages,todos,issues,lifecycleRevision,requirementsVersion,nextAction,scopeChanges,stopVerification?,formalResults`；TODO 至少含 itemId、title、stage、deliveryKind、ownerId、status、planVersion、round、issueIds、updatedAt。read/context 的 toolContract 在执行会话绑定原 round，管理者读取各轮合同；不能默认使用最后一轮。明细 timing 分别返回 receivedAt 和 firstStartedAt，有记录才显示耗时。`todos[]` 返回当前有效版本的 receiptIds、evidence 和适用 workspace；客户端只展示这些正式证据，不能从 completed 自行编造。

### Prompt P00–P09 与宿主边界

- P00 是所有启用岗位共享的正式协议：没有正式 action/receipt 就没有完成；受阻必须记录并交协调者，Prompt 不授予权限。
- P01 是接待保存用户需求 v1；P02 是协调者分析 v1 为 v2；P03 是开发交固定候选；P04 是独立测试；P05 是授权后的 Git 集成；P06 是协调者处理问题和恢复；P07 是小圈收集并保存助理请求的用户业务决定或外部授权；P08 是宿主在工作回合没有正式结果时注入的补救提示；P09 是小圈按宿主事实向用户说明五阶段结果。
- 宿主自动保证版本/成员/角色/会话绑定、工作项与轮次身份、持续 issue 通知、正式投递、状态派生、停机恢复和持久化。Bot 用 Prompt 判断需求目的、选择相关已启用 skill、制定 v2 与链路、给出问题决定与需要用户的业务/授权请求。Skill 的加载记录只能证明分析来源，不能证明 Neo4j 查询或替代正式完成 receipt。

## 会话、附件、请求与回复

`project-task-detail` 的 `withResults=true` 也返回当前轮次已在 `checkpoint.artifact` 或阻塞证据中明确登记的 Markdown 和截图。尚无正式回执的分组带 `partial:true`，`items` 为空，仅显示已有文件；这不改变卡片状态、提交时间或验收结论。普通节点的当前阻塞由 `rounds[].planNode.block` 提供原因和 `waitingFor`，详情按当前计划节点绑定的轮次显示。旧轮及已恢复轮的阻塞不覆盖当前节点。

会话由 DSH 服务持有，名册保存会话与 Bot、群的关联。消息正文、对话分段缓存、附件和用量各有专用服务。不要用 SQL 修改会话 ID 或删除记录来模拟归档、取消或实际发送。

| 操作 | 业务与输入 | 服务和成功值 |
| --- | --- | --- |
| `add-agent` / `remove-agent` | 新增 DSH Agent 用 `{}`，移除用 `agentId`。 | `addAgent/removeAgent` 返回 Agent 或团队视图，查 `state.agents`。 |
| `agent-session` / `agent-adopt` / `agent-archive` / `agent-rename` | 分别用 `agentId,workspaceId`；`agentId,sessionId`；`agentId,sessionId`；`agentId,sessionId,title`。 | Agent 服务创建、接管、归档、重命名。前两者返回 `{sessionId}`，后两者返回 true。[agents.js](../../../../ds-bot/src/host/agents.js) |
| `bot-new-part` / `bot-open-part` / `bot-delete-parts` / `bot-private-workspace` | 新分段用 `botId,roomId?`，打开用 `botId,sessionId`，删除用 `botId,sessionIds`。挂载现有私聊只传 `botId,sessionId`。 | 前三者走 `newPart/switchPart/deleteParts`。打开历史会话会解除其归档，使它成为当前会话；原会话保留在 openParts，运行轮次、卡片及调度继续归原会话。切换成功返回 true，已在目标会话返回 false。私聊挂载从现有会话的 `header.cwd` 确定目录，通过 `workspaceRegistry.create(path)` 和 `workspace.attachSession(id)` 挂载，成功返回 true。用会话所属工作区确认。[session-list.js](../../../../ds-bot/src/host/session-list.js) |
| `earlier` / `chat` / `session-times` / `thinking` / `run-stats` / `usage` | 历史分页用 `sessionId,cursor?`；私聊用 `botId,cursor?,steps?`；会话时间用 `botId,ids`；思考时间用 `sessionId,turn`；执行统计用 `botId`；用量可传 `timeZone`。 | `earlierPage/chatPage` 返回分页；`session-times` 返回本 Bot 会话映射；`thinking` 返回 `{ms}`、空对象或 null；其余返回会话投影或按区间的用量视图。 |
| `exchange` / `exchange-text` | 双方 ID `a,b` 列出协作往来，`id,a?,b?` 取指定交接。 | `exchangesOf/exchangeText` 返回往来概要或记录正文。 |
| `stage-image` / `file-text` / `file-download` | 暂存 `mediaType,data,name?`；提取纯文本传含 `attachmentId` 的 `file`；下载用 `sessionId` 与 `attachmentId` 或 `seq,index?`，可用 `version` 锁定。 | 暂存返回短期 `{id}`；`fileText/fileDownload` 从附件服务按会话及格式读取。下载按返回元数据和编码取文件。[file-download.js](../../../../ds-bot/src/host/file-download.js) |
| `send` / `answer-question` / `dismiss-question` / `view-reply` / `dismiss-view` / `approval-answer` | 发送用 `sessionId,text,images?`；答问题用 `sessionId,questionId,answer`；答交互视图用 `sessionId,viewId,action,values`（普通视图返回 true，缺陷报告确认返回 `{issueReportResult}`，并将同一结果写入模型答复）；关闭待答用 `sessionId`；批准用 `id,choice`。 | `sendUser/answerQuestion/viewReply/answerApproval` 触发对应用户动作，成功通常为 true。重复答复要检查原请求是否仍有效。缺陷报告仅精确匹配由 `prepare_ds_bot_issue` 生成的 `report_issue` 草稿及确认视图才可发布，正文与目标向用户完整展示；确认先持久消费，发布失败或结果不明也不重新打开草稿。 |
| `btw-delete` / `side-new` / `side-ask` / `side-cancel` / `side-close` | 删除旁问用 `sessionId,cardId`；新建旁聊用 `sessionId`；提问用 `sessionId,chatId?,recent?,text`；取消一条用 `chatId,entryId`；关闭用 `chatId`。 | `btwDelete/sideNew/sideAsk/sideCancel/sideClose` 返回对应旁问或旁聊操作结果，回读 `state.btwCards,sideChats`。[side.js](../../../../ds-bot/src/host/side.js) |

## 浏览器运行、诊断与更新

| 操作 | 业务与输入 | 服务和成功值 |
| --- | --- | --- |
| `browser-wait` / `browser-result` | 渲染端用 `clientId,open` 领取浏览器工作；result 回交对应请求的结果。 | `browserChannel.wait/result`，前者返回 `{requests,holds}`，后者确认收件。宿主关闭 Bot 浏览器时返回 `bot/browser-off`。 |
| `browser-takeover` / `browser-give-back` / `browser-stop` | `botId` 指定浏览器。交回可附具体操作的反馈，停止使控制权归用户。 | `browserChannel`、`stopChat` 等更新控制状态，回读 `browserHolds`。[browser.js](../../../../ds-bot/src/host/browser.js) |
| `changes-check` / `diagnostics` / `diagnostics-log` / `diagnostics-clear` | 查看某次变更用 `sessionId,seq`；诊断可传 `client,clientErrors`；读取及清理诊断日志用 `{}`。 | `changesAvailable` 返回布尔；`diagnostics.report` 返回 `facts,entries,total,markdown,issuesUrl`；log 读取日志，clear 清理后返回 true。[diagnostics.js](../../../../ds-bot/src/host/diagnostics.js) |
| `update-check` / `update-install` / `dsh-update-install` / `repo-stars` | 查版本可用 `fresh:true`，启动插件或宿主安装、查仓库星标用 `{}`。 | `updateCheck/updateStart/dshUpdateStart/repoStars` 返回检查结果、安装启动结果或仓库统计。发起安装后按实际加载版本确认。[update.js](../../../../ds-bot/src/host/update.js) |

### 管理员扫描与重试交接

项目卡的受理与交接分别记录。接单时提供的 `title,plan,acceptance` 先保存为标题、需求和验收，投递失败不撤回正文。`project_task list` 和操作者 `project-task-list` 的 `unassigned` 返回尚无计划、尚无执行轮次的卡，包含 `taskId,title,status,reason,retryable`。`pendingIntakes` 仍只表示尚待分类的收件，不能用于判断所有已受理任务是否已交接。

本群管理员或助理可用 `project_task {action:"scan"}` 扫描。状态包括 `needs_document`（缺规范需求或验收）、`not_sent`（尚未送当前助理）、`uncertain`（投递结果待核对）、`delivered`（已送达，等待助理规划）、`no_assistant`（管理员自行规划）、`invalid_assistant`（助理绑定失效）、`clarify`（确有待补业务问题）及 `missing_source`（缺完整正文且原材料不可读）。`reason` 给出实际原因，`retryable` 表示能否沿原卡重试；送达不等于开工。

管理员在自己的本群管理会话调用 `project_task {action:"retry_handoff",taskId,title?,plan?,acceptance?}`。可在恢复通知轮执行，不要求原始收件轮仍活动。需要更新正文时提供整理后的字段；服务只允许未派工原卡，保存正文后交给当前任命的助理。返回 `{delegated:true,taskId,assistantId}` 或 `{delegated:false,taskId,status,reason,retryable}`。`attach` 仅关联补充，不修改正文。原始用户材料仍在账本，实际执行轮次由助理正式计划与派工生成。

卡片扩展字段 `managementHandoff` 保留目标、固定消息ID、发送尝试、状态、错误和送达时间；`room.projectHandoffScan` 保存群级管理员批次恢复通知，保存在 `rooms.extra_json`，不出现在公开 state；卡片交接保存在 `tasks.extra_json`，详情和摘要的 `handoff` 回读最近一次交接记录，当前正文是否待重发以 `unassigned/scan` 为准。结果不确定时先核对目标队列及持久会话；相同目标、来源和正文已投递的不重复发送，修订正文后生成新交接，无法查明的保留错误。临时失败按30秒间隔通知管理员检查和接续，最多三轮自动通知；实际交接由管理员判断后调用 retry_handoff，不由操作者临时发命令。超过上限保留原因供管理员处理。

任命或更换助理、接单保存及插件重载后，宿主检查未交接卡并通知空闲管理员扫描、说明原因和重试。管理员仍在工作时延后；已规划、在途、已完成及确需用户补充的卡不重复派工。无需操作者重新发送用户需求或修改 SQLite。实现在 `project-handoffs.js`、`project-tasks.js`、`roster.js`；清理会释放扫描定时器并等待本次扫描和投递。

### 功能分支开发、独立测试与 dev 集成

新收件 v2 不允许用历史首版 `plan` 绕过正式受理与 reception；先 `reply acceptWork`，再由管理员专用会话交给任务助理。只有旧在途合同继续支持历史首版计划，恢复消息保留原 receptionContractVersion。助理随后离群不阻止当前管理员报告原卡已保存的结果；这项报告资格不授予继续派工或改需求的权限。

管理员独立接待：新卡 `reply acceptWork` 保存任务及 `managementReception` 后返回 `replied,taskId,transferred,sessionId?`；共享入口回合到此结束。`transferred=true` 表示已送入管理员专用会话，不表示已经领取、交助理或开工。`false` 时卡已保留，状态和原会话绑定供检查；不能改用另一 ID 重建。随后在本卡合法 `purpose=reception` 会话调用 `delegate/retry_handoff`，日常群入口不能代它推进本卡。新任命和普通同卡补充分别建立新任期与续用原任期。旧无 reception 记录的在途卡继续原路由。总体完成时只允许原完成通知对外报告，持久报告后关闭绑定，重复报告返回原结果；取消不保留报告窗口。

`group-rows` / `group-rows-batch` 的原 `rows/open/active` 投影可附 `intakePending:true`。原消息附近 `rows[].kind=intake-status` 包含 `intakeId,taskId?,status,receivedAt,waiting,warning,mutable`，由已保存收件、真实领取、精确失败及任务交接派生。状态行不是 Bot 回复，不占首答幂等，不写入账本或触发模型。已关闭消息范围若仍有 mutable 状态，随团队 revision 刷新；等待从 receivedAt 计算。

新生命周期卡中，小圈 `reply acceptWork=true` 保存原话 v1，再以 delegate 交助理；不提前制定验收。助理读取原卡与技能证据，以 submit_requirements 保存 v2、验收、阶段政策、完整节点及 Git 安排。宿主自动派发就绪节点，不重复 message_bot。以下关于手动 plan/approve 的细节仅用于无生命周期的历史卡。submit 和 return_for_changes 可用 resultFiles 提交工作目录内的 Markdown 与截图，宿主保存快照并在任务详情按轮展示。开发轮 submit 提交功能分支的完整 commit。功能任务的独立测试节点设置 independentReview=true、writePaths=[]，依赖已认可的开发轮。测试只读验证该功能分支的固定候选，按当前轮次记录逐项证据，submit 只读回执后由管理者认可结单，候选保留在功能分支。测试失败用 return_for_changes 提供 feedback 与 evidence，由助理安排开发返工后复测。环境故障用 block。需要集成时另行安排。新建计划或改版新增 mergeToDev 节点会被拒绝。已有历史 mergeToDev 节点仍按原约定使用 record_merge 和 testedCommit，可在 rounds 查看合并回执。群库保存节点设置、轮次证据及原始退回意见。实现见 project-tasks.js、project-plan.js 和 project-branches.js。

受理来源：`project_task.newWorkSourceSeq` 为同群原始用户需求的消息序号（安全整数，不晚于当前输入）。新生成的受理投递携带内部 `receptionContractVersion=2`，新建卡必须显式选择来源；旧在途输入未带该标记时允许沿原收件继续，不重写历史快照。`reply acceptWork`、隐式受理的 `delegate` 和历史首版 `plan` 统一核对来源。当前输入是催问而原需求尚未受理时，可选择前文原需求，卡与交接归原收件，回复仍针对催问。另一收件重复受理已有关联卡的来源时返回 `TASK_SOURCE_ALREADY_ACCEPTED`、`phase=input`、`commitState=not_saved`，错误含 `existingTaskId` 并在正文给出原卡 ID；调用方读取原卡并回复，不能改用催问序号绕过拒绝。同一原收件的重试复用原卡；来源解析与查重在原保存事务内再次执行。未来消息、系统/成员消息、纯提醒、被删除或不存在的来源拒绝；不按同名判重，不承诺判断所有自然语言意图。实现为 `project-tasks.js/acceptanceSource,acceptWork`，消息版本经 `project-intake.js → delivery.js` 保留；沿用原 tasks/task_intakes 与交接记录，无新增数据库字段。


新版计划派回原开发归档时，若前驱测试已认可并记录集成，宿主核实旧轮已经改版、原执行已停止、同一工作树干净且仍指向刚集成的候选，才将重叠路径交回原开发。原轮 rounds[].ownershipTransfer 记录接收节点、候选和集成轮。

编辑新生命周期卡的需求或验收后，requirements 变为 stale，并保存 requirement_edit issue；需助理协调并重新 submit_requirements。编辑旧计划卡的需求或验收后，系统通知任务助理（未配置时通知管理员）读取最新卡片、更新受影响节点并继续派工；同一字段编辑重试复用通知。换版后，任务助理直接派发当前版本的就绪节点。派工事务核实同一开发人的旧执行已停止且无待处理的原派工消息、同一工作树干净、分支仍在旧轮开工提交或已有独立集成凭据，随新派工登记旧轮的 ownershipTransfer。同节点、同人、同一开工提交上的未提交修改若全部位于新旧两版共同授权的路径内，会原地保留并在派工消息中提示接续。旧回执保留在旧轮；新开工看当前版本轮次的 startedAt。

### 功能分支只读测试回执

独立只读功能测试开工时，宿主把已认可输入中的候选提交固定到 `rounds[].validation.candidates`。原执行者在该派工会话用 `project_task` 更新当前轮次，沿用卡号及轮号：

- 开始某项验收，调用 `checkpoint` 并传 `checking`。通过时传 `passedCheck`（相同项名）及 `evidence`（实际观察、已存在的测试结果或证据路径）；可以在同次调用填入下一项 `checking`。最后一项通过时传 `checksComplete: true`，卡片显示验收已通过、待清理。失败使用原有返工或环境阻塞动作。
- 全部验收通过后，调用 `submit` 并传 `cleanupEvidence`，说明已核实的清理结果。未创建资源时据实说明。若已在 checkpoint 登记清理证据，submit 只需卡号和轮号。宿主以原候选、各项已存结果和清理证据生成 `rounds[].result`；最后一项交付触发结单或人工终验；无需另建报告文件或填写代码提交字段。
- `project-task-list` 的 `validationProgress` 给出当前轮次的进行项、最近通过项和回执状态；`project-task-detail` 的 `rounds[].validation` 含逐项证据。旧轮继续按已有 completed、remaining 和 result 回读。结果随原轮保存在群库。验证方法、环境和样本数量按本卡需要选取。

这段功能分支测试回执与“当前计划所有有效节点交付后自动完成”只适用于旧卡合同。生命周期卡分别按 requirements、development、testing、integration、overall 的有效 receipt 和已保存政策派生状态，要求人工终验时还要有验收 receipt；不能用最后一个旧式 submit 或自然语言把整体写成完成。中间节点按依赖复核。


## 显式协作与缺陷报告工具

`work-protocol.js` 在既有团队工具中注册五项：`delegate_work(to,goal,request_id?,taskId?,card_round?)`、`ask_back(work_id?,question)`、`answer_work(work_id,answer)`、`cancel_work(work_id,reason?)`、`note_bot(to,message)`。它们不是新增 HTTP endpoint，使用当前 Bot 的工具身份、隐私保护与团队写锁。旧卡的正式 card_round 派发转交现有 message_bot；新生命周期卡的正式派发由 `project_task dispatch` 的宿主交付义务完成，不能再直接调用 message_bot。负责人再委托协助核实时，结果返回后沿原卡、原轮提交或登记阻塞，不能继承管理通知的消息标识，协助者也不能替负责人提交。其他委托存入团队基础 SQLite 的 works_json，带原调用/收件线程、taskId 和 dispatchId。追问保持 open，答复续原线程，最终回复自动返回；已取消回执禁止迟到回传。确定投递失败回滚等待，已入队后保存结果不明保留身份且不自动重发。note_bot 只注入消息和写账本，不启动模型。项目卡提交/复核/批准不变。

正式提交或阻塞已经通知原派工人时，根协议 work 在既有 `works_json` 保存 `projectNotice:{event,toId}`。结束回合仅关闭该 work，避免再次唤醒同一助理；通知失败保留自动结果回传，最终交付分别通知管理员和派工助理。旧版已经送达的派工不靠重发迁移身份，沿原卡的阻塞检查和恢复轮次接续，并复用原公开结果与已认可成果。

`issue-report.js` 的 `prepare_ds_bot_issue(title,what,steps,diagnostics?)` 只准备脱敏草稿，需配合 show_view 的 report_issue 和用户确认；目标固定 cooker-code/DS-Bot。GitHub 连接器有写权限时才发布，没有时生成该仓库人工草稿链接。公开请求不允许调用者覆盖 API 目标。图片由用户在 GitHub 页面手动附加，接口不接收二进制上传。相关设计与验证见根目录 upstream-changelog.md。


## 委托工作生命周期控制

这些写入口沿用 `/api/bot` 的宿主认证、团队写锁和只读保护，不改变项目卡审批。`state.work.delegated[]` 返回 `id/ref/from/to/sessionId/toSession/roomId/taskId/dispatchId/status/goal/question/reason`，status 为 open、need_input、paused；已结束工作不再出现在此列表。完整正文只在团队存储保留，IM 路由信息不进入列表或会话事件。

| 操作 | 业务与输入 | 服务和成功值 |
| --- | --- | --- |
| `answer-work` | `{id,answer}`，id 来自 delegated 列表，只答复 need_input 工作；空答和 paused 拒绝。 | `answerDelegatedWork` → 原 caller/worker 会话，返回原工具回执字符串。原 work 回到 open；同卡 taskId 和 dispatchId 不变。 |
| `resume-work` | `{id}`，只继续 paused 工作。 | `resumePausedWork` 返回 true；追问暂停转 need_input 并把原问题交回 caller；委托暂停转 open 并投递原目标。重复 Continue 报错，不再发一次。 |
| `cancel-work` | `{id,reason?}`，取消该 work 及其子树。 | `cancelDelegatedWork` 返回取消回执字符串。保存有界 cancelled receipt，移除精确 inbox/停止精确 active，迟到结果和项目提交被拒绝；其他卡与手动会话继续。 |
| `resume-room-pause` | `{roomId}`，用户确认继续无进展暂停的群。 | `resumeRoomPause` 返回 true；通过现有群输入链路继续 parked calls。不是新建或删除项目卡。 |

状态使用现有 split SQLite 的 `team.extra_json`（works、pairLoops、workOutbox、protocolSends、silentNotes）和 Bot openParts；没有改动项目卡 schema。`inflight.json` 同时保存 workProtocol、parentExchangeId、senderPart、workQuestion、workAnswer、protocolReturn、protocolDeliveryId。便笺只在空闲时 inject，source.silent 不构成恢复工作或未读提醒。结果 outbox 在 work 关闭时保存完整正文，恢复时按 protocolDeliveryId 对 receiving inbox/事件日志去重。

回读：`python3 .agents/skills/ds-bot-doc/scripts/request.py state --desktop --jq '.work.delegated'`。仅在已授权目标实例验证，不将测试指向日用 profile；测试使用隔离目录和模拟模型。

### 项目执行清单与结构化澄清

`project_task plan.nodes[].itemId` 取 `read` 当前节点的稳定身份，改版重排时保留，新工作省略。已认可且工作契约、输入一致的产物自动填 `reuseRound`，其状态为 verified；未改变的在途轮次继续引用原 round。身份与轮次引用分别存于任务 `extra_json.planItemLinks/planCarriedRounds`，无需改表。原始计划、派工版本与轮次保留。不能以新完成标准复用旧核验。

`project_task clarify.questions` 每项含 `question`、可选 `detail`、`options:[{label,description?}]` 和 `nodes:[当前节点号]`。节点省略表示全卡业务决定；有节点时保存对应 itemIds，改版不因重排挡错节点。新 lifecycle 卡由合法助理或管理员直接登记需用户回答的题；执行者报告阻塞，由协调方决定是否提问。需求阶段即可提问，不能统一推迟到执行中。无 lifecycle 的旧阻塞卡仍保留原人工问题权限边界。questionOperation 省略为 append；revise/withdraw 必须指定 questionId 和 reason，只操作该题。questionRequestId 优先绑定原生 callId，否则显式提供，每个新请求唯一，重试不变；缺可靠身份不写入。同请求内容冲突拒绝，修订旧题的迟到答案拒绝，其他待答题保留。无 questions 的 reason 保存为一题。群库 `tasks.extra_json.questions` 保存问题历史；`project-task-detail.questions` 与 state 各项目卡的 questions 返回去除 IM 路由的公开记录。旧卡 clarification 可在界面逐题答复，首次答复时保存结构化记录。普通任务补充不会自动关闭未答的结构化问题。

IM 收件的原连接、聊天、绑定和提出人保存在群库 `rooms.extra_json.projectIntakeOrigins`，不出现在公共 state。项目问题通过队首卡回到原来源；默认只有原提出人能用按钮、数字或 `/answer 正文` 回答。普通群 ask_user/show_view 的 IM 来源同样隐藏，答复回发问 Bot；复杂表单和普通群自由输入仍保留原限制。无 IM 来源的项目问题在 Desktop/Web 输入框上方回答。答案先持久化，主要唤醒当前合法助理；已被当前合同／原 issue 决定采用则不再额外唤醒。当前 issue 是业务等待的权威来源，题目不另建 waiting/resolved 状态。

业务层 project_task 拒绝按 code 区分输入、上下文、版本、正常等待和真实故障；具名拒绝提供 phase/commitState。明确 not_saved 才可纠正一次；unknown 先回读；saved 且通知失败只恢复原投递，不重做 block/submit。DSH 的参数结构检查在插件 execute 前发生，保留 INVALID_ARGS，不冒充插件保存结果。

## 任务专用 Session 与来源字段

`project-task-detail` 默认明细及 Bot 的 `project_task read/context` 投影包含 `taskSessions:[{bindingId,purpose,workId,botId,phase,sessionId,parts,error?,contextFailure?}]`，仅供读取归属和安全错误；不允许客户端设置 binding/current Session。相同工作的补充、澄清答复和结果续接精确绑定，新工作由宿主预留/创建。新式绑定缺失、用途错误或创建结果不明不回退日用群会话，`allocation_unknown` / `task_context` 在 lifecycle issues 中提供具体等待条件。

受理/明确交接可提供 `project_task contextSources:[公共群消息seq]`；宿主核实同群原文，保存 `contextRefs:[{roomId,seq,sourceTaskId?,sourceIntakeId?}]`，在明细 `relatedContext` 与交接中返回原文。它不是“读取整个群历史”开关，也不从自由文本标题推断关联。当前正式需求、版本、角色与候选仍沿各自原字段。

总体完成后的最终正式结果留在原卡、结清原 root work/outbox，不重新唤醒 closed 协调会话；未完成/阻塞结果交当前合法协调员一次。Session 分段不改变 taskId、dispatchId 或正式阶段，不能从 Session 创建/CLI 线程创建推导业务已完成。


## 2026-12-03 开工前派工恢复与展示

### 模型失败后的同轮续行与自动恢复

continueStarted:true也支持有可信系统失败和execution_interrupted关联的原已开工轮次。系统失败保留by=system/cause=failure，不伪装成开发主动reported；首次checkpoint前的失败从原派工与工作树续接，不虚构completed。旧.52缺issueIds时，只在原dispatch、系统issue、失败正文与formalResult创建时间范围唯一匹配后识别，在恢复事务中补齐关联。每次续行均绑定当前阻塞及正式结果，同一checkpoint再次失败不能复用旧delivery。

临时过载、限流和网络错误在原轮rounds[].modelFailure保存与blockAt精确绑定的结构化错误（code、message、可选status/providerRetryAfterMs），在rounds[].modelRecovery保存pending（number、blockAt、formalResultId、dueAt）及attempts（number、at、blockAt、formalResultId、continuationId）。这些字段沿task_rounds.extra_json往返，不依赖固定字段的block表扩展。每原轮最多3次自动续行，逐次至少等待1、2、5分钟；有结构化providerRetryAfterMs时尊重更长等待。次数与到期时间随SQLite保留，重启不清零。每次恢复先证明原绑定、签收及开工未变，原writer空闲且无该轮排队/子任务；保存事务内核对当前检查与待重试身份，只登记一次delivery，发送前再核对。停止、换版、其他未解依赖、认证/额度/权限和未知错误均不自动重试。耗尽保留原问题和代码，通知原助理；手工恢复仍走inspect_recovery/resume，不更名派工。

请求层与任务层不同：本地CLI路由providerRetryPolicy保留maxRetries=0，避免整次CLI工具重放；普通API默认公开policy为5次、500ms指数退避、上限10秒及10%抖动，实际依provider配置。代码自测限制写入开发角色指引，独立验收不由自测替代。

原 project-task-list/detail、state.rooms[].projectCards 与 project_task read/list 返回可选 recovery：state=working/waiting、issueIds、functionStarted、可选 workId/workRef/ownerId/waitingFor。来自原卡未解决问题与关联辅助work，不能代替正式轮次或表示修复已加载。delegate_work 可选 issueId，限同卡未解决问题。

对尚未开工的生命周期派工，`inspect_recovery` 返回 `kind=undelivered_dispatch`、原轮次、派工编号、目标负责人、检查过的会话、`deliveryState` 和 `inspection`。`resume` 必须由当前卡的合法管理会话提交，绑定同一计划版本、节点、原轮次、负责人和本次 inspection。在同一次保存中按 `issueResolutions` 处置原派工问题，并用 `questionIds` 采用属于当前节点的答案。

| 核查结果 | 原卡如何推进 |
| --- | --- |
| `not_sent` | 原尝试明确记录在发送前失败，收件侧无反证。恢复原身份并保留请求历史。 |
| 已收件且有 `receivedSessionId` | 目标执行会话、协议 work 和收到的消息互相对应。恢复只登记原轮收件事实，沿已有 work 继续。 |
| 结果未知且 `replacementEligible:true` | 对已登记派工准备问题、保有两层旧 uncertain 请求且没有尝试回执、执行绑定、活动工作或收件迹象的旧轮，管理者可明确传 `replaceUnconfirmed:true`。在同一事务保留原请求、撤销旧轮执行资格，并为相同计划节点和负责人登记一个后继轮次。旧投递结果仍为未知。 |
| 其余情况 | 保留阻塞，报告检查范围及仍缺少的依据。 |

任务详情的 `rounds[].deliveryReceipt` 提供已确认收件的派工编号、会话、时间和确认依据。执行会话首次开工时，`rounds[].startReceipt` 保存派工编号、会话和开工时间。后续重复调用保留首次记录。替换关系由旧轮的 `planNode.supersededBy` 和新轮的 `planNode.previousRound` 互相指向。已开工轮次保存检查点并正式报告阻塞后，任务助理可在原卡调用 `inspect_recovery` 和 `resume`，两次均传 `continueStarted:true`、当前计划、节点、轮次和原负责人。检查结果的 `formalResultId` 标识本次暂停的正式回执。恢复时附检查标识、理由及本次暂停所关联未解问题的处置证据。同一轮再次暂停时，按新检查点重新检查，先前回执保留在历史中。续行沿原执行绑定，保留原签收与开工时间，在新收件回执中记录续行通知，开发提交的结果与原阻塞结算分别保存。更换负责人与其他阻塞恢复继续使用原有合同。
