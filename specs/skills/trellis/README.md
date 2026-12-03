---
id: "dsbot-skills-trellis"
type: "navigation"
title: "Trellis 技能"
status: "draft"
parent: "dsbot-docs-skills"
---

# Trellis 技能

这里组织 .agents/skills/trellis-* 与 .dsh/skills/trellis-* 的真实技能和参考资料。阅读父级来自 navigation.json，不修改技能的原始 parent。

- [trellis-before-dev](../../../.agents/skills/trellis-before-dev/SKILL.md)：在实现开始前发现并注入 .trellis/spec/ 中的项目专属编码规范。读取目标包的 Spec 索引、开发前检查清单和共享思考指南。适用于开始新的编码任务、编写代码前、切换包或需要刷新项目约定与标准时。（dsbot-source-agents-skills-trellis-before-dev-skill）。

- [trellis-brainstorm](../../../.agents/skills/trellis-brainstorm/SKILL.md)：在实现前引导协作式需求发现。创建 Task 目录、初始化 PRD、逐个提出高价值问题、研究技术选择，并收敛最小可行范围。适用于需求不清晰、存在多种有效方案，或用户描述新功能或复杂任务时。（dsbot-source-agents-skills-trellis-brainstorm-skill）。

- [trellis-break-loop](../../../.agents/skills/trellis-break-loop/SKILL.md)：进行深度缺陷分析，打破“修复—遗忘—复发”循环。分析根因类别、既有修复为何失败、预防机制，并将知识沉淀到 Spec。适用于修复缺陷后预防同类问题再次发生。（dsbot-source-agents-skills-trellis-break-loop-skill）。

- [trellis-channel](../../../.agents/skills/trellis-channel/SKILL.md)：使用 Trellis channel 进行实时多智能体协作、派生 worker、跨代理审查、进度检查、论坛通道和通道日志排障。（dsbot-source-agents-skills-trellis-channel-skill）。

- [trellis-check](../../../.agents/skills/trellis-check/SKILL.md)：执行全面质量验证：Spec 合规性、lint、type-check、测试、跨层数据流、代码复用和一致性检查。适用于代码完成后需要质量验证、提交前，或长会话中需要发现上下文漂移时。（dsbot-source-agents-skills-trellis-check-skill）。

- [trellis-meta](../../../.agents/skills/trellis-meta/SKILL.md)：了解并自定义用户项目内的本地 Trellis 架构。在修改 .trellis 及平台 hooks、设置、agents、skills、commands、prompts，或由 trellis init 生成的 workflows 时使用。（dsbot-source-agents-skills-trellis-meta-skill）。

- [trellis-session-insight](../../../.agents/skills/trellis-session-insight/SKILL.md)：通过 `trellis mem` CLI 检索过去的 AI 对话。当用户询问“上次如何解决 X”“之前讨论过吗”“关于 X 的决定是什么”“本任务做了什么”，或开始与既有工作重叠的 brainstorm、排查熟悉的缺陷、跨会话继续工作、复盘任务时使用。命令返回原始历史对话；应根据当时情境决定更新规范、追加任务注记、在回答中引用，还是仅作为理解背景。（dsbot-source-agents-skills-trellis-session-insight-skill）。

- [trellis-spec-bootstrap](../../../.agents/skills/trellis-spec-bootstrap/SKILL.md)：使用平台中立的单 agent workflow 引导项目特定的 Trellis 编码 specs。在创建或刷新 .trellis/spec 指南、通过 GitNexus、ABCoder 或源码检查分析代码库、分解包/层 spec 工作，并编写真正由代码库支撑且没有占位文本的 spec 文档时使用。（dsbot-source-agents-skills-trellis-spec-bootstrap-skill）。

- [trellis-update-spec](../../../.agents/skills/trellis-update-spec/SKILL.md)：将可执行契约和编码约定沉淀到 .trellis/spec/ 文档。适用于从调试、实现或讨论中学到值得为后续会话保留的重要知识时。（dsbot-source-agents-skills-trellis-update-spec-skill）。

- [trellis-agent-check](../../../.dsh/skills/trellis-agent-check/SKILL.md)：仅供子 Agent 使用的 Trellis 质量检查角色。主会话不得直接加载此技能。 它会按规范审查代码改动，并自行修复问题。 （dsbot-source-dsh-skills-trellis-agent-check-skill）。

- [trellis-agent-implement](../../../.dsh/skills/trellis-agent-implement/SKILL.md)：仅供子 Agent 使用的 Trellis 实现角色。主会话不得直接加载此技能。 它理解规范和需求，然后实现功能。不允许执行 git commit。 （dsbot-source-dsh-skills-trellis-agent-implement-skill）。

- [trellis-agent-research](../../../.dsh/skills/trellis-agent-research/SKILL.md)：仅供子 Agent 使用的 Trellis 研究角色。主会话不得直接加载此技能。 它会查找文件、模式和技术方案，并将每项发现持久化到当前任务的 {TASK_DIR}/research/ 目录。不得在该目录之外修改代码。 （dsbot-source-dsh-skills-trellis-agent-research-skill）。

- [trellis-continue](../../../.dsh/skills/trellis-continue/SKILL.md)：恢复当前任务。加载 workflow Phase 索引，判断应从哪个 Phase/Step 继续，再通过 get_context.py --mode phase 获取该步骤的详细说明。适用于返回进行中的任务并需要明确下一步时。（dsbot-source-dsh-skills-trellis-continue-skill）。

- [trellis-finish-work](../../../.dsh/skills/trellis-finish-work/SKILL.md)：结束当前会话：确认质量门禁已通过，提醒用户提交，归档状态为 completed 的 Task，并将会话进度记录到开发者日志。适用于编码完成并准备结束会话时。（dsbot-source-dsh-skills-trellis-finish-work-skill）。

- [trellis-start](../../../.dsh/skills/trellis-start/SKILL.md)：通过读取 workflow 指南、开发者身份、Git 状态、当前 Task 和 .trellis/ 中的项目规范来初始化 AI 开发会话。对传入任务进行分类，并路由到需求探索、直接编辑或 Task workflow。适用于开始新的编码会话、恢复工作、启动新任务或重新建立项目上下文。（dsbot-source-dsh-skills-trellis-start-skill）。
