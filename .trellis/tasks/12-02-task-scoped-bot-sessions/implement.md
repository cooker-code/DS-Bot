---
id: dsbot-task-scoped-bot-sessions-implementation-20261202
type: task-spec
title: 任务独立会话实施与验证计划
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-task-scoped-bot-sessions-design-20261202, trellis-spec-project-handoffs, dsbot-development, dsbot-database]
---

# 任务独立会话实施与验证计划

## 状态与实施前条件

用户已明确回复“开始执行吧”，本任务已通过 task.py start 进入 in_progress。实现与本任务按图自动检查完成，进入 review。后续用户要求“编译，打新包”，0.3.10.47 已构建、验证并安装到日用 desktop／web，待用户重启加载，见[交付记录](delivery-47.md)。本轮未改变运行中的日用会话。实现、自动检查与用户验收分别记录，未完成的路径不得勾选。

进入实施前读取 trellis-before-dev 的相关规范，重新核对工作树、实际 DSH 公开接口与 Schema 最高版本，保留其他任务改动。本文保留实施顺序与验收条件；当前执行进度见 evidence/implementation-progress.md，最终证据按 G01–G16 逐分支登记。

## 有序实施

| 编号 | 工作与依赖 | 主要位置 | 交付与检查 |
| --- | --- | --- | --- |
| I1 | 建立 V01/V07/V08 的最小失败样本；先核实设计中的公开能力门槛，再对照完整 Session 度量、摘要辅助请求和实际普通请求的范围；无前置 | project-execution、project-handoffs、group-work 相关测试；拟新增 task-sessions 和 task-session-checkpoint 测试 | 核实 compaction/end 与覆盖、旧段待输入交接、独立 CLI thread；能力不足显式阻塞受影响路径。区分观察、源码事实和推断，不以修改断言掩盖现状 |
| I2 | 持久化唯一会话绑定、待换段操作和读写往返；依赖 I1 | 新增 team-storage/task-sessions.js，split-schema.sql、split.js 及原编解码 | 升级、唯一性、外键、transition_json、每个旧工作路由身份、未知扩展、保存失败回滚与重启；历史/当前/待目标跨群唯一归属须由业务索引核实 |
| I3 | 按设计 A1–A5 确定性选择首次空白会话或原绑定续接，登记合法身份、角色、模型/目录/权限；依赖 I2 | 新增 task-sessions.js，roster/makeWorkPart、store、task-role-plugins、memory | 首次分配在投递前完成，不问管家；补充/答案/结果/同次重试只续原绑定；协调 workId 随任命稳定，替换后重任不得复活旧权限 |
| I4 | 接通补充、结果、问题、澄清、停止、重试与恢复；依赖 I3 | project-handoffs、project-progress、delivery、work-protocol/work-lifecycle、questions、assistant、recovery、resume、parts | 原 exchangeId/dispatchId 幂等；按换段提交协议处理并发与崩溃；停 A 不停 B；新绑定损坏不得回落到群当前会话；同卡旧轮和新轮分别选路 |
| I5 | 按设计 B1–B8 实现任务内压力判断、摘要和换段，统一有效输入与测量范围；依赖 I3，联调依赖 I4 | 新增 task-checkpoints.js，parts/steward、project-execution、task-routing、project-tasks；实际 ds-bot-task-slicing | 核对 messages/tail/toolHistory；按绑定、分段、前次 checkpoint、版本和覆盖条件提交，拒绝过期结果；区分已覆盖与已消费；保留 read/grep 结论；普通模型与 CLI 分别验证 |
| I6 | 更新原有只读详情、交接与会话历史入口的归属；同步文档；依赖 I4/I5 | task-interactions、project-tasks、必要客户端源码；原设计/架构/数据库/API/角色/上下文规范与实际共享技能 | 复用现有入口，不新增设置页；若出现实际 UI 变更，在完成候选前补原型/界面验收要求，不跳过项目 UI 规范 |
| I7 | 同版隔离宿主主线、故障和独立复核；依赖 I6 | 拟新增 dev/task-scoped-sessions-smoke.mjs、任务 evidence/；现有 steward-eval/llm-tap | 固定候选，V01–V12 与按图 G01–G16 逐条留证据；改管家时追加真实模型评估；资源清理核实；用户验收独立判断 |

## 验证矩阵

| 编号 | 要发现的失败与应有结果 | 关联结果 |
| --- | --- | --- |
| V01 | 同一 Bot 在空闲/繁忙及低/高占用下接 A/B 正式任务；B 均在交接前取得独立空白会话，首次分配没有管家调用；补充/原派工重试只复用精确原绑定 | O1 |
| V02 | 助理、开发、测试或集成在任务会话中无权限，或其他会话越权；替换后重新任命同一 Bot 应使用新协调 workId，普通补充仍用原 workId；closed/历史段不能恢复执行权限，非作者测试不放宽 | O1/O4 |
| V03 | 补充、问题答案和正式结果误投到 Bot 当前另一任务；应继续原工作会话并只推进原卡。A0 分支：总体完成的原结果留原卡+结清 outbox、closed 协调不唤醒；终态新业务拒绝；未完成/受阻结果仍交当前合法协调一次 | O3 |
| V04 | 重复交接、并发同请求、派工送达后保存失败和重启造成双执行；换段创建后、提交前、提交后投递前分别崩溃，并在过程中到达补充；按原 operation/exchange 身份核实，只唤醒合法当前段，unknown 不重复创建执行 | O5/O8 |
| V05 | 停 A 影响 B，或 A 停止后后继仍派发；应核实 A 的进程/执行与队列真实停止，B 正常继续 | O6 |
| V06 | 旧在途任务被迁移打断，或手动/并行入口丢失；同卡同时有旧轮和新绑定工作时，各按持久工作身份选路；新绑定缺失不能回退到群会话，旧轮重试保持原候选、原轮与历史 | O4/O6 |
| V07 | “按前面说的”任务读不到已确认决定；用真实形态的咨询→受理来源样本，首次输入包含相关原文和原图，其他任务历史不进入 | O2 |
| V08 | 分别捕获 A 的摘要请求和普通模型请求：摘要 messages/tail/toolHistory 不含 B，保存归属匹配 binding/compactionId/覆盖范围，首次及连续两次压缩后的请求仍含 A 的 F1、来源和下一步；对照压力度量与实际请求范围，标记估算来源 | O8 |
| V09 | 覆盖压力/增长边界、compact/switch/管家失败、summary 策略、摘要失败/空摘要/归属不明、压后仍超线及换段无法腾空间；摘要晚返回时发生任免、停止、换段、新 checkpoint 或需求/候选改版，不得覆盖现有事实；已纳入摘要但未消费的输入仍保留 pending，无进展不循环 | O8 |
| V10 | 覆盖同任务换段、提供方真实溢出、重启与只读宿主：绑定/派工保持，投递到正确后继、队列只处理一次；普通模型与本地 CLI 分别核对实际 thread、used/window、压缩事件和恢复。新 DSH Session 复用旧 CLI thread 必须失败，不用 API 模型证据替代 CLI 隔离证明 | O3/O5/O8 |
| V11 | 新表升级/读写/回滚丢失原形态或未知扩展；独立 SQLite 样本验证全部引用、transition/checkpoint 往返、协调重任新 workId、integrity_check/foreign_key_check及重启；历史段或跨群 Session 归属冲突须由索引检测，不能冒称 SQL UNIQUE 已覆盖 | O4/O5/O6 |
| V12 | 新会话再次加载旧派工技能，或交付只给代码检查无运行证明；实际新卡只走宿主自动投递，固定候选独立复核，清理自建资源后交卷 | O7/O8 |

## 按图验收路径

用户要求实现后按图验收。以 [PRD 两张流程图及场景](prd.md#交互变化) 为行为入口，设计 A0–A5/B1–B8 为判断合同；下表补齐每个菱形的分支，不改变原 V 编号。以下均为待执行，不能据本轮文档检查填写通过。

| 路径 | 图中节点与样本 | 必须观察到的结果与证据 | 对应验证 |
| --- | --- | --- | --- |
| G01 | F-A：A1 合法、A2 无绑定、创建成功；S1/S3 | A-1/B-1 分离，空闲/繁忙、低/高占用均成立；首次交接前完成绑定，无管家接单判断；捕获实际初始请求 | V01/V07 |
| G02 | F-A：A0 总体完成/未完成；A1 非任务/非法，A3 ready/allocating/unknown/closed/被替换；S2 | 终态原结果落卡/结算且不 wake，新业务不执行；未完成/受阻仍协调一次。其余分别原路由/拒绝、续接、核实等待或拒绝迟到执行；重任新 workId；旧任期不能继续 | V02/V03/V04 |
| G03 | F-A：创建失败、返回不明、保存失败、重复交接 | 保留原身份及问题；只清理本次已知资源，不启动第二份执行；并发和重启沿原记录核实 | V04 |
| G04 | F-B：B1 可写/只读/失效/处理中；B2 轮末 T=C-1、C，增长不足/恰好满足 | 未达条件不调用管家或压缩；达条件只处理本绑定。记录 T/C/H、基线和计量来源，不能只看界面百分比 | V09/V10 |
| G05 | F-B：B2 步前 T=H-1、H，以及从 H 以下跨越 H | 正常路径不到 H 不插入中途处理；达 H 且有资格进入 B3；同 Bot 的 B 不受 A 读数影响 | V09 |
| G06 | F-B：B3 compact/switch/失败，轮末 summary 策略 | 分别进入 B4/B6/B6/B6；策略分支无虚构管家 action；捕获路由理由，模型返回 switch 不关闭工作绑定 | V09 |
| G07 | F-B：B4 成功、B5 有效且压后 T<C；S4，连续两次 | 原段续接；摘要请求及下一次普通请求都只有本任务范围，后者含 F1、来源、下一步及必要 tail | V08 |
| G08 | F-B：B4 失败/空摘要/无可信归属，但原有效输入仍可继续 | 保留上一有效事实与原输入；不退回仅原需求；输入/恢复状态无变化时不重复同一失败处理 | V09 |
| G09 | F-B：B5 压后 T=C 或更高，或原输入已不能继续 | 进入 B6，不把等于 C 当作已腾空间；必要事实恢复失败时报告具体缺口 | V09 |
| G10 | F-B：B6 可以腾空间、提交成功；S5 | 新建 A-2，task/work/binding 和原投递身份不变；实际请求含 A 事实与待输入，无 B；B-1 保持原路由 | V08/V10 |
| G11 | F-B：B6 不可腾空间，或换段确认菱形否；S6 | 覆盖单任务事实过大、目标创建/保存不明及提交时停止/换人；按原操作恢复或阻塞，不丢输入、不双消费、不循环创建 | V04/V05/V09/V10 |
| G12 | F-B：B7 明确窗口拒绝与普通连接/配额错误对照 | 只有真实窗口溢出走直接 B6；连接或配额故障不冒充上下文不足；仍核实本任务必要事实 | V10 |
| G13 | B8 CLI 自压缩与 DS Bot 轮末接续 | 新任务/新段映射独立实际 CLI thread；检查其真实上下文和 F1。DSH Session 改了而 thread 未变须失败；无环境标未验证 | V08/V10 |
| G14 | B4/B5 生成中补充、已覆盖但未消费的输入、停止/任免/候选改版及旧摘要晚返回 | 对照原输入 ID、session+seq 覆盖及版本提交条件；pending 不丢或重复消费，过期摘要不覆盖新事实 | V04/V08/V09 |
| G15 | F-A 与 F-B 的新旧工作混合；跨群/历史段归属冲突 | 旧轮重试沿 legacy，新轮按绑定；损坏的新绑定不得回群会话；索引冲突明确阻塞，不后写覆盖 | V06/V11 |
| G16 | S1–S6 主线及管家真实模型语义检查 | 固定同版候选回放完整场景，保留实际动作和恢复后请求；若修改管家/请求/提示词，运行真实模型评估，模拟 action 不能替代 | V01–V12 |

每个 G 项保存候选 SHA 与未提交差异、节点/分支、输入条件、预期/实际、task/binding/work/session/thread 关联、脱敏请求或事件片段、结论和资源清理。一个 G 项有多个分支时逐分支给结论，不能用一条总通过掩盖未覆盖项。可复用同一证据文件的具体片段，不要求每条路径另建服务或重复运行已有效的同版样本。

交付时先报告 G 路径覆盖，再映射 V01–V12 与 O1–O8；失败须修复后复验受影响路径，未验证保留原因及影响范围。全部适用路径有证据且清理完成才能称本任务实现验证完成；用户验收由用户判断。

## 计划使用的验证命令

以下均在实施完成相应文件后执行，不是本轮已通过记录。测试目录为 ds-bot/。

```sh
npm test -- test/task-sessions.test.js test/task-session-checkpoint.test.js test/project-execution.test.js test/project-handoffs.test.js
npm test -- test/group-work.test.js test/work-protocol.test.js test/project-progress.test.js test/task-lifecycle-flow.test.js test/task-lifecycle-git-flow.test.js
npm test -- test/split-team-storage.test.js test/team-storage.test.js test/store.test.js test/threads.test.js test/parallel-parts.test.js test/archived-parts.test.js test/local-agent-context.test.js
npm run lint
node dev/task-scoped-sessions-smoke.mjs
```

若修改 steward.js、管家输入或提示词，按 specs/development.md 使用现有 dev/steward-eval.mjs 运行真实模型评估，并用 dev/llm-tap.mjs 或等效的公开请求捕获核查实际输入。具体参数按候选脚本说明和测试路由填写；只记录密钥环境变量名，不把密钥写进命令或证据。此项与模拟模型 smoke 分开记录，不能用固定返回 compact/switch 的 mock 声称判断语义已通过。

若 I6 修改客户端源码，追加项目构建与相关详情/交接/会话测试；不手改 client.js。若没有产品 UI 变化，不为本任务创建无关原型或截图门槛。扩展的 API 契约以 `python3 .agents/skills/ds-bot-doc/scripts/check_contract.py` 核对操作覆盖，字段语义另行审查。

宿主 smoke 使用独立 `.dsh-test-task-scoped-sessions/`、模拟模型端口及脱敏请求捕获；API 模型和本地 CLI 路径分别给出覆盖证据。脚本必须在 finally 停止并等待本次宿主/mock/CLI 子进程结束，核对 PID、端口和临时目录；不能触碰日用团队、用户浏览器或其他任务。若后续加入 Playwright，启动浏览器后立即使用嵌套 try/finally，依次等待 context 和 browser 关闭，并按项目要求核实脚本/浏览器进程及临时克隆清理。

## 证据、风险和回退

- evidence/ 按 V 编号保存候选 SHA、实际工作树差异、命令与退出码、模型请求中的任务事实和会话归属、故障与清理结果；仅保留所需脱敏输入，不输出令牌或私聊正文。
- 固定候选的独立复核对 PRD O1–O8 和设计不变量给出实际结论；仅摘要生成成功、工具返回成功或代码测试通过均不代替真实投递/模型输入检查。
- 高风险位置是 delivery/work destination、groupOwners/角色解析、parts/模型过滤、跨库编解码；修改成组验证后再推进，不在每个小编辑后全仓重跑。
- 判定验证按设计 A1–A5、B1–B8 留输入、条件、动作和实际结果；“管家失效”“测量口径导致线上七次压缩”等归因没有逐次请求/判断证据不得写成已证实。实际新任务隔离与同任务窗口处理分别验收。
- 架构复核 AR1–AR5 的边界与修复合同见 [复核记录](research/architecture-review.md)。修复合同写入文档不代表实现已修复；I1 能力门槛和 G01–G16 的真实证据必须分别交付。
- Schema 更新前保留一致 state 备份；不得在运行中倒改 user_version。新会话创建结果不明时保留问题和原身份，不通过重新派工消除错误。
- 本任务未自动授权 commit/push/PR、集成、安装或重启日用 DSH；正式交付沿用户后续实际授权执行。

## 文档同步清单

实现者随候选更新原 `specs/features/tasks/` 的任务合同、`specs/features/context/` 的接续规则、runtime-flows、task-roles、database/database-tables、API reference 及命中的 Trellis backend 规范。只在拥有事实的正文维护现行约定；本任务目录保留需求、设计及验证证据，不复制为另一份“最新规范”。

## 规划与实施交付检查

- 规划画像七项均为 true，推导 complex；ui=false，表示本次不设计新界面。
- PRD 的 R1–R4、O1–O8、F-A/F-B 图与 S1–S6 场景，设计 A0–A5/B1–B8 及执行 G01–G16 保持对应；用户已决定同时纳入压缩接续。
- 用户已批准实施，Task 处于 in_progress；规划与文档结构检查不等于实现验证，更不等于用户验收。最终按图证据另行登记。

## 当前执行回执

最终按图对应、自动检查与公开旧 smoke 的已知边界统一见 [verification.md](evidence/verification.md)，独立审查见 [code-review.md](evidence/code-review.md)。候选 hash 与任务开始前差异在 evidence/candidate-files.json；清理记录在 evidence/resource-cleanup.json。用户验收仍由用户判断，O 项未由 agent 代勾。
