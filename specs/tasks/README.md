---
id: "dsbot-docs-tasks"
type: "navigation"
title: "tasks"
status: "draft"
parent: "dsbot-specs-index"
order: 60
references: ["dsbot-task-thinkrail-document-hierarchy","dsbot-task-project-documentation-audit","dsbot-task-bot-capability-description-20261201","task-role-definitions-ui-1201","task-project-question-heading","dsbot-task-merge-dev-package-20261201","dsbot-task-think-full-content-20261201","dsbot-task-requirement-version-content-20261201","dsbot-task-flow-reliability-implementation","dsbot-task-scoped-bot-sessions-20261202"]
---

# tasks

这里汇集已带 ThinkRail 身份的开发任务及其材料。Trellis 原始 PRD、方案和验收证据继续保存在对应任务目录，上游专项任务继续归 scripts/upstream-sync。它们与 DS Bot 产品中运行的业务任务卡分别管理。

历史 task-spec 与新的 trellis-prd 都属于本目录；“任务（Trellis）”是类型标签，“tasks”是阅读分类。同一需求只维护原始 PRD，本页与面板打开的都是同一文件。历史任务可保留在 docs 或其他原目录，新任务由 Trellis 维护；类型与状态的兼容规则见 [ThinkRail 规范](../thinkrail.md#七类层级与文档类型)。

| 任务 | 原始记录 |
| --- | --- |
| ThinkRail 六类文档整理 | [任务目录](../../.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/README.md) |
| 项目文档归位与源码核验 | [PRD](../../.trellis/tasks/12-01-project-documentation-audit/prd.md)、[核验回执](../../.trellis/tasks/12-01-project-documentation-audit/report.md) |
| Bot 能力说明与加载核查 | [PRD](../../.trellis/tasks/12-01-bot-capability-description/prd.md)、[核查报告](../../.trellis/tasks/12-01-bot-capability-description/report.md) |
| 角色定义与共享 | [PRD](../../.trellis/tasks/12-01-role-definitions-ui/prd.md)、[验证与交付](../../.trellis/tasks/12-01-role-definitions-ui/verification-0.3.10.43.md) |
| 项目提问标题 | [PRD](../../.trellis/tasks/12-01-project-question-heading/prd.md) |
| 原始需求版本展示与内容核查 | [原始 PRD](../../.trellis/tasks/12-01-requirement-version-content/prd.md) |
| 任务流程稳定性改进实施 | [原始 PRD](../../.trellis/tasks/12-01-task-flow-reliability/prd.md)、[实施与证据](../../.trellis/tasks/12-01-task-flow-reliability/implement.md) |
| 每个 Bot 接收任务后使用独立会话 | [规划草案](../../.trellis/tasks/12-02-task-scoped-bot-sessions/prd.md)、[源码与运行证据](../../.trellis/tasks/12-02-task-scoped-bot-sessions/research/findings.md) |
| 分支集成与本地打包 | [PRD](../../.trellis/tasks/12-01-merge-dev-package/prd.md)、[.45 交付](../../.trellis/tasks/12-01-merge-dev-package/delivery-45.md) |
| Think 内容完整保留 | [任务目录](../../scripts/upstream-sync/tasks/2026-12-01-think-content/README.md) |

任务用 references 或 implements 关联相关模块与设计；parent 表达文档归属。验证、评审和交付记录归所属任务。已完成 task-spec 的原始状态保留；永久任务目录入口保留证据的上下文。本次已按七类抽取合同为扫描到的旧任务补齐缺失元数据并纳入原文件阅读树；这不改变原任务状态，也不将任务记录变为已审查的长期规范。

## tasks 与 Trellis 层级

分类标题统一为 tasks，稳定 ID 继续使用 dsbot-docs-tasks。Trellis 当前任务、归档任务和工作日志从[trellis](trellis/README.md)展开；其他专项任务保留原内部层级。任务状态不因文档归类改变。
