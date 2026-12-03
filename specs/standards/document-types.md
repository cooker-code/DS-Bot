---
id: "dsbot-document-types"
type: "policy"
title: "文档类型与关系"
status: "draft"
parent: "dsbot-docs-standards"
references: ["dsbot-thinkrail","dsbot-project-policy","dsbot-specs-index"]
---

# 文档类型与关系

## 名称、类型、归属与状态

`title` 是对象名称，`type` 是文档职责，`parent` 是源语义归属。根 AGENTS.md 是直属项目入口的普通文档，标题为文件名、order 为 0，不计入分类。其后七类 navigation 的 title 与 H1 固定为 architecture、standards、adr、docs、ideas、tasks、skills，只组织阅读；目录名或文件所在 docs 不能代替类型判断。所有关系目标使用已存在的稳定 ID，普通路径链接不自动成为图边。

本表取当前 Codex ThinkRail 0.4.12 的默认类型、项目 types.json 及本次全部自有文档类型的并集。Codex 接受自定义类型，九种默认类型不是扩展上限。项目未使用独立 DSH ThinkRail 适配器，不能把该工具的旧五类型校验规则套用到此面板；DSH 是 DS Bot 宿主，与 ThinkRail 的类型支持分开判断。

## 本项目完整类型表

| 类型值／中文名称 | 来源与职责 | 常见父级／关系 | 默认位置 | 生命周期维护者 | 真实例子 |
| --- | --- | --- | --- | --- | --- |
| api-contract · 接口／数据契约 | 项目扩展或扫描到的自有类型；调用或持久结构的字段与边界 | 对应业务／存储模块或技能参考；跨类用 references/implements | specs/features | 维护者；Schema 与正文分别核对 | [.agents/skills/ds-bot-doc/references/runtime-api.md](../../.agents/skills/ds-bot-doc/references/runtime-api.md) |
| architecture-design · 架构设计 | Codex 内置／工具类型；实际组件、交互、数据流和内部结构 | 架构分类或所属模块；跨类用 references/implements | specs/architecture.md | 维护者；不能用测试通过代替审查 | [.trellis/tasks/12-02-task-scoped-bot-sessions/design.md](../../.trellis/tasks/12-02-task-scoped-bot-sessions/design.md) |
| audit-log · 采用记录 | 项目扩展或扫描到的自有类型；上游检索与采用沿革 | 资料或相关任务；跨类用 references/implements | 未配置；显式路径 | 维护者；不因抽取改变采用状态 | [scripts/upstream-sync/upstream-changelog.md](../../scripts/upstream-sync/upstream-changelog.md) |
| decision · 决策 | Codex 内置／工具类型；背景、选择理由、代价与影响 | 决策分类，引用相关模块；跨类用 references/implements | specs/adr | 维护者；新增 draft | [specs/adr/2026-12-01-thinkrail-document-hierarchy.md](../../specs/adr/2026-12-01-thinkrail-document-hierarchy.md) |
| delivery-record · 交付记录 | 项目扩展或扫描到的自有类型；候选、安装和加载证据 | 所属任务；跨类用 references/implements | 未配置；显式路径 | 沿原记录与授权，不从文件状态推断已加载 | [.trellis/tasks/12-01-merge-dev-package/delivery-45.md](../../.trellis/tasks/12-01-merge-dev-package/delivery-45.md) |
| detailed-design · 功能设计 | 项目扩展或扫描到的自有类型；一个功能的规则与取舍 | 所属模块；跨类用 references/implements | specs/features | 维护者；保留原日期、版本与状态 | [specs/features/capabilities/2026-10-08-browser-and-secrets.md](../../specs/features/capabilities/2026-10-08-browser-and-secrets.md) |
| feature-design · 功能设计（扩展） | 项目扩展或扫描到的自有类型；项目注册的功能设计类型 | 所属模块；与 detailed-design 的沿革需按正文判断；跨类用 references/implements | specs/features | 维护者；不批量互换历史类型 | 项目仅注册，尚无实际文档 |
| goal-and-requirements · 目标与范围 | Codex 内置／工具类型；项目或模块用途、能力、非目标与完成条件 | 项目目标归架构；模块目标归对应模块；跨类用 references/implements | specs/goal-and-requirements.md | 维护者／用户；本次整理 draft | [specs/goal-and-requirements.md](../../specs/goal-and-requirements.md) |
| guide · 指南 | 项目扩展或扫描到的自有类型；阅读讲解、模块总览或工具说明 | 按职责归架构、资料、任务或技能参考；跨类用 references/implements | specs/docs | 维护者；新增 draft | [.agents/skills/ds-bot-doc/references/integration-api.md](../../.agents/skills/ds-bot-doc/references/integration-api.md) |
| idea · 想法 | 项目扩展或扫描到的自有类型；未实施的构想、待确认项与采用决定 | ideas；跨类用 references/implements | specs/ideas | 用户决定是否实施；记录本身不授权开发 | [specs/ideas/2026-11-28-bot-capability-group-routing.md](../../specs/ideas/2026-11-28-bot-capability-group-routing.md) |
| module-design · 模块说明 | Codex 内置／工具类型；独立职责、接口与状态边界 | 架构分类；跨类用 references/implements | specs/features | 维护者；新增 draft | [specs/features/capabilities/README.md](../../specs/features/capabilities/README.md) |
| navigation · 目录 | Codex 内置／工具类型；阅读层级与入口 | 分类为项目根；普通导航归所属分类；跨类用 references/implements | specs | 普通导航由维护者维护，新增 draft | [.trellis/spec/backend/database-guidelines.md](../../.trellis/spec/backend/database-guidelines.md) |
| policy · 项目规范 | 项目扩展或扫描到的自有类型；工程和文档的操作约束 | 规范分类；跨类用 references/implements | specs/standards | 维护者／用户；保留既有生命周期 | [.agents/skills/trellis-meta/references/local-architecture/workflow.md](../../.agents/skills/trellis-meta/references/local-architecture/workflow.md) |
| release-log · 版本记录 | 项目扩展或扫描到的自有类型；上游或本地版本沿革 | 资料；跨类用 references/implements | 未配置；显式路径 | 维护者；历史版本不是当前运行证明 | [CHANGELOG.md](../../CHANGELOG.md) |
| skill · 技能 | 项目扩展或扫描到的自有类型；工具按入口读取的执行指南 | 阅读父级用 navigation.json 映射；保留源 parent；跨类用 references/implements | 项目实际技能入口 | 本次按明确要求统一 active，其他字节保护；不新增审查记录 | [.agents/skills/analyze-task-progress/SKILL.md](../../.agents/skills/analyze-task-progress/SKILL.md) |
| submodule-design · 子模块说明 | Codex 内置／工具类型；真实包含关系中的职责与接口 | 真实父模块；跨类用 references/implements | specs/features | 维护者；新增 draft | [specs/database-design.md](../../specs/database-design.md) |
| task-spec · 任务 | Codex 内置／工具类型；历史任务需求或执行材料 | tasks 或原任务父链；跨类用 references/implements | specs/tasks | 沿原工具或用户；done 表示旧任务完成 | [.trellis/tasks/00-bootstrap-guidelines/prd.md](../../.trellis/tasks/00-bootstrap-guidelines/prd.md) |
| test-report · 测试报告 | 项目扩展或扫描到的自有类型；项目已使用的任务测试回执类型 | 所属任务；跨类用 references/implements | 未配置；显式路径 | 已有扩展；仅表示记录职责，非全局标准 | [.trellis/tasks/12-01-task-flow-reliability/verification.md](../../.trellis/tasks/12-01-task-flow-reliability/verification.md) |
| trellis-prd · 任务（Trellis） | Codex 内置／工具类型；工具管理的原始 PRD | tasks/trellis 或原任务目录；跨类用 references/implements | .trellis/tasks（由工具创建） | Trellis 维护 draft/implemented，面板状态只读 | [.trellis/tasks/12-01-requirement-version-content/prd.md](../../.trellis/tasks/12-01-requirement-version-content/prd.md) |
| trellis-spec · Trellis 规范 | Codex 内置／工具类型；源码层约定或工作流指南 | 规范或其对应层级；跨类用 references/implements | .trellis/spec | 项目维护者；任务完成不自动使其生效 | [.trellis/spec/backend/error-handling.md](../../.trellis/spec/backend/error-handling.md) |
| verification · 验证记录 | 项目扩展或扫描到的自有类型；既有简短验证／复核记录 | 所属任务；跨类用 references/implements | 未配置；显式路径 | 沿原记录维护，不批量改 type | [.trellis/tasks/12-01-role-definitions-ui/evidence-shared/independent-review.md](../../.trellis/tasks/12-01-role-definitions-ui/evidence-shared/independent-review.md) |
| verification-report · 核验报告 | 项目扩展或扫描到的自有类型；一次核对的事实、证据与未验证范围 | 所属任务；跨类用 references/implements | 原任务或 specs/tasks | 作者记录结果；本次新增 draft，不代表用户验收 | [.trellis/tasks/11-20-group-members-collapse/evidence/self-test.md](../../.trellis/tasks/11-20-group-members-collapse/evidence/self-test.md) |

## 关系、技能保护与排序

- parent 是唯一父规格 ID，父链不得成环；depends-on、references、implements 分别表达依赖、相关阅读和实现关系。兼容读取 dependsOn，冲突时先核对，不静默覆盖。
- navigation.json 的 parents 只映射受保护技能到 skills 或 skills/trellis，不写回技能 parent；order 按真实 ID 固定 AGENTS.md 为 0、七类为 10 至 70，以及 architecture 内的目标、架构、模块总览和模块阅读顺序。它是阅读树配置，不冒充源图语义。
- 技能仅补缺失 id/type 并统一 active；不补 title/parent、不改其他字段或正文。普通文档的元数据要求不能覆盖这一保护分支。
- 新增普通文档为 draft；保留历史状态与审查数据，不生成审查记录。Trellis 的 implemented、旧任务 done 与长期规范 active 含义不同。
- 项目入口与架构入口按明确顺序组织；其余同级文件继续按面板实际修改时间倒排。类型创建默认值只控制路径和模板，不自动填写父链，也不拦截其他编辑器。

既有 docs 分类复用 docs/README.md 与 dsbot-docs-index；新参考文档默认进入 specs/docs/，不搬动原始资料。历史源 README 的旧分类文字按当时语境读取，现行归属以真实 parent 与受保护技能导航映射为准。

## 单例与模块目标

项目目标与总架构的默认 path 是项目单例；模块目标和内部架构必须使用各自明确路径，并连接实际模块。新建前先找同主题和既有 ID；历史未知类型或注册但未使用的类型保留，不为消除校验提示删除文档或改掉稳定身份。

维护入口：[ThinkRail 规范](../thinkrail.md)、[项目规范](project.md)、[类型配置](../../.thinkrail/types.json)、[阅读映射](../../.thinkrail/navigation.json)。
