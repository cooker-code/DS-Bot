---
id: dsbot-thinkrail
type: "policy"
status: draft
title: Thinkrail 与规格维护规范
parent: "dsbot-docs-standards"
references: [dsbot-project, dsbot-ui-design, dsbot-database, dsbot-development, dsbot-release, dsbot-upstream, dsbot-adr]
tags: [specs, thinkrail, workflow]
---

# Thinkrail 与规格维护规范

ThinkRail 在当前集成中提供供人浏览、搜索和编辑的规格面板。本项目采用其 spec graph（规格图）格式：Markdown 保存正文，文件顶部的 YAML 元数据声明身份和关系，面板从文件组织关系图。规格文件是持久记录，图和索引是派生结果；自动刷新索引不等于自动更新正文。

本规范约束 DS Bot 仓库内的文档维护。Thinkrail、Trellis 和 DS Bot 项目卡分别承担规格导航、开发记录和业务任务跟踪；使用其中一个，不代表已经完成另两个的记录或验收，也不要求为同一工作再建一张业务卡。

用户级 AGENTS.md 要求所有新建或修改的 `.md` 文档均按 ThinkRail 的 Markdown＋YAML 元数据方式保存，适用范围不只限于 specs。已有 frontmatter、工具所需字段、注释及审查历史要保留；历史文件在本次实际修改时补齐，不因此批量改写未涉及的旧文档。尚未带身份的既有索引通过文件编辑补齐元数据，再检查身份、关系和正文。

## 文档分别负责什么

| 位置 | 保存内容与维护边界 |
| --- | --- |
| `AGENTS.md` | 简短的关键边界和必读入口；专题规则写在所链正文。 |
| `specs/goal-and-requirements.md` | 系统定位、核心模块、架构边界、通信与任务协作、现行设计导航及维护要求。排期、待办和某次执行进度随任务记录。 |
| `specs/architecture.md` | 模块与目录职责、文件归属和项目运行边界。 |
| `specs/project-understanding.md`、`code-structure.md`、`runtime-flows.md` | 分别负责当前需求到交付的主链路、代码装配与重要方法、跨模块机制与交互时序；主链路指南归 docs 阅读分类，架构与实现保留原父链。 |
| `specs/docs/node-state-interactions.md` | 主链路业务节点的状态、状态拥有者与交接条件，归既有 docs 分类；不另建第二个 docs 导航身份。 |
| `specs/features/` | 功能边界与源码核验入口、按功能分组的详细设计正文与变更历史。每份设计保持稳定 ID。 |
| `specs/database-design.md`、`database-tables.md` | 当前数据模型、实际 ER 关系、物理表与字段；数据库操作约束继续由 database.md 负责。 |
| `specs/git.md`、`design-ui.md`、`database.md`、`development.md`、`release.md`、`upstream.md`、`adr/` | Git、UI、API 与存储、开发验收、发布安装、上游检索及架构决策的规范正文；文件不能只写目录外规范的链接或留待以后补齐。 |
| `docs/` | 已有使用手册、图片、讲解和历史评审；`docs/plans/` 是旧路径导航，正文已归 specs/features。具体位置遵循[目录归属](architecture.md#5-文档任务材料与证据)。 |
| `.trellis/spec/`、`.trellis/tasks/`、`.diffmap/specs/` | 分别保存 Trellis 注入导航与源码层约定、具体任务材料与验收证据、Diffmap 导览；注入导航须读到 specs 中的完整规范。上游专项工具和材料仍归 `scripts/upstream-sync/`。 |

**一条规则只有一份负责维护的正文。** 项目级规范和功能设计的完整正文放在 `specs/`，不能以跳到 docs 读取规范代替归位。原 `docs/plans/` 保留导航以承接历史链接，不继续写设计正文；完整功能与设计索引在 `specs/features/README.md` 维护，目标文档链接该索引。发现矛盾时对照维护者决定、适用版本及源码修正，不能把实现现状自动当作新设计批准。

## 读取与编辑

1. 按本次问题定位相关规格。先读项目目标与拥有该边界的正文；局部问题只展开相关父级、依赖和详细设计，不要求通读整个仓库。
2. 当前 ThinkRail 技能说明规格工具仅供面板内部使用，不向 Agent 开放。Agent 用 `rg` 定位并读取实际 Markdown；不调用内部 `spec_*` 接口，不为编辑文档启动面板内部服务。以后公开能力变化时按当时接口重新核对。
3. 通过文件编辑维护正文和元数据，保留已有字段、注释及审查记录。新增规格按职责边界划分，不为每个代码文件建一篇。
4. 用实际工作树内可用的校验核心或文件检查验证身份、关系、父级环及链接，并记录替代检查覆盖范围。工具不可用不表示没有规格，也不要求修改 ThinkRail 安装文件。
5. 新建、移动、改 ID 或调整关系后，校验唯一身份、目标和父链；正文还须核对源码语义、文件链接和标题锚点。结构检查不能代替内容核验、面板显示检查或用户验收。

## 七类层级与文档类型

[项目入口](README.md)直属 AGENTS.md 普通文档入口（dsbot-agent-entry，title 为 AGENTS.md，真实 parent 为 dsbot-specs-index，navigation order 为 0），其后固定按 architecture、standards、adr、docs、ideas、tasks、skills 排列七类目录。直接子节点共 8 个，AGENTS.md 不作为第八类目录。七个分类入口使用 `navigation`，其 frontmatter 数值 `order` 依次为 10、20、30、40、50、60、70，避免编辑时间打乱顺序；分类内未指定顺序的文档仍按修改时间倒序。模块和子模块描述真实职责边界，目录、开发规范和任务报告不以模块类型充数。分类是阅读层级，`type` 是文档职责，二者分别维护。七类 title 与目录 H1 必须逐项使用上述小写英文；architecture 表示架构，standards 表示规范，adr 为 Architecture Decision Records（架构决策记录）。分类文件沿用原 ID、生命周期、路径与其他元数据。

| 分类 | 入口与组织方式 | 正文类型 |
| --- | --- | --- |
| architecture | `architecture/README.md`；从 `features/README.md` 按七组模块展开 | `goal-and-requirements`、`architecture-design`、`module-design`、`submodule-design`、`detailed-design`、`api-contract` |
| standards | `standards/README.md`；项目通用规范与 Trellis 源码层规范分别维护 | `policy`、`trellis-spec`；纯发现入口用 `navigation` |
| adr | `adr/README.md`；记录选择理由和代价，通过稳定 ID 关联模块 | `decision` |
| docs | `../docs/README.md`；旧址导航、使用和沿革材料 | `navigation`、`guide`、`release-log`、`audit-log` |
| ideas | `ideas/README.md`；保留尚未实现的用户想法，采用后关联任务和设计 | `idea` |
| tasks | `tasks/README.md`；任务材料按原内部父链保存，Trellis 任务与日志从 tasks/trellis 展开 | `task-spec`、`trellis-prd`；材料用 `verification-report`、`verification`、`delivery-record`、`guide` |
| skills | `skills/README.md`；Trellis 技能从 skills/trellis 展开，源文件保持工具原路径与协议 | 受保护 `skill` 使用导航映射；参考资料沿技能父链 |

新增文档先确定负责的事实及分类，再设置唯一 `parent`。跨模块任务用 `references` 或真实的 `implements` 关联多个设计，不复制任务正文，也不把跨分类关联塞成第二条父链。决策与模块互相可读，持续模块正文负责当前行为，决策正文负责理由。ideas 纳入图仍保持草稿及未实施含义，不自动变成 task。

历史 `task-spec` 和新的 `trellis-prd` 统一归 tasks 阅读分类。历史任务可以继续保存在 docs、上游任务或原 Trellis 目录，新任务由 Trellis 维护；目录链接和面板类型标签都指向原始文件，不是两套需求。新建或补齐任务关系时，Trellis 任务或任务目录指向 `dsbot-tasks-trellis`，其他任务归 `dsbot-docs-tasks`，子材料继续沿原任务父链；不要仅因类型不同让新 PRD 游离在 tasks 之外。类型标签分别为“任务”和“任务（Trellis）”，保留各自生命周期和状态维护者；长期功能设计仍按架构职责归类，不能仅按保存路径判断为 tasks 分类文档。

项目 `.thinkrail/types.json` 只使用当前插件支持的 `label`、`directory`、`path`、`headings` 配置展示与创建模板，不引入尚未支持的分组字段。类型调整必须同时核对生命周期；已有 `task-spec` 保留原状态。采用 Trellis 原生新类型的任务使用 `trellis-prd`，由 Trellis 将 completed 映射为 implemented；本文档整理不迁移任务执行状态或升级任务脚本。

## 元数据与关系

现有规格集中在 `specs/`；不为套用 Thinkrail 的默认根目录布局而搬走。文件名沿用仓库约定，关系用稳定 `id`，可点击的正文导航用相对文件链接。

后续新建普通项目文档默认进入 `specs/`，优先沿用当前主题拥有者和已有目录约定；类型创建默认路径在 `.thinkrail/types.json` 配置。资料类新文档可进入 `specs/docs/` 并以 `dsbot-docs-index` 为父入口，已有 `docs/README.md` 和原始资料保留原位。Trellis 原始 PRD、任务证据和技能沿工具固定路径保存，通过实际父链或链接关联，不复制正文。根 `AGENTS.md` 的 ThinkRail 文档维护区块链接本规范，供后续会话读取；这些规则和类型默认值不构成所有编辑器的写入拦截。

```yaml
---
id: dsbot-thinkrail
type: policy
status: draft
title: Thinkrail 与规格维护规范
parent: dsbot-docs-standards
references: [dsbot-project]
tags: [specs, thinkrail]
---
```

- `id` 在当前工作树内唯一，移动文件时保持不变。`id`、`type`、`title` 必填；未知目标不能先编一个 ID 占位。
- `parent` 是一个父规格 ID；`depends-on`、`references`、`implements` 是 ID 列表，分别表示依赖、关联阅读和实现关系。普通 Markdown 链接不会自动变成这些图关系，父子关系不能成环。
- `type` 按上表的正文职责使用；已有自定义类型可保留并配置可读名称。旧址入口用 `navigation`，项目操作约束用 `policy`，任务与验证记录分别声明，不把它们写成长期架构模块。
- 新增或推断出的文档保持 `draft`，经维护者审阅后才能改为 `active`。当前面板的手工状态选择本身不证明已经审查或与代码一致；保留已有审查历史，不伪造新记录。持续规范不标为 `done`；已知偏离须写出具体证据再修正或标为 `stale`，被取代时用 `deprecated` 并指向新规则。已有 `draft` 不取消 AGENTS.md 明确引用规则的约束力。
- 不写占位章节，不把未验证的实现、规划或推断写成已交付能力。本文使用的 `draft` 等状态描述文档生命周期，不是项目卡状态。
- 图的扫描根须是本次工作的实际工作树。若主目录下还有 `.worktrees/` 等其他检出副本，应避免把多个副本一起索引为一个项目；先核对扫描范围，不能通过改掉另一工作树的稳定 ID 消除假重复。

## 架构变化时谁更新

**文档更新是引起变化的任务的一部分，由实施者完成；架构责任人负责项目全貌持续准确。** 不等用户另开文档任务，也不等 Thinkrail 根据代码自动重写。

| 角色 | 在当前改动中负责什么 |
| --- | --- |
| 实施者或开发负责人 | 修改前定位受影响规格；随代码更新正文、设计索引和关系，交付时列明更新项、证据和未核实项。没有影响文档时说明判断依据。 |
| 架构责任人 | 核对跨模块依赖、消息与数据流、权限和存储边界，并维护对应版本的项目导览；发现历史漂移时协调补齐。可以由熟悉该范围的开发或数据成员兼任。 |
| 独立审核者或验收负责人 | 对同一候选检查实现、规格与详细设计是否一致，结构和链接是否有效；不能仅以索引刷新或元数据校验代替语义审查。 |
| 任务助理 | 把相关文档列入原任务交付，汇总检查结果；确有阻塞时记录遗漏、影响与下一负责人，不把“以后补文档”当作已经完成。 |
| 维护者 | 决定产品方向、架构及已定设计或协作规则的变更；现有明确授权仍有效，不因例行同步文档重复请求批准。 |

未指定架构责任人时，管理员为当前任务指定可核对该范围的成员；实施者仍负责同步文档，不能以岗位空缺为由跳过。单人开发时由实施者完成更新和自检，按项目原有要求安排独立复核，不虚构已有人审核。

### 什么变化要改哪些文档

| 本次变化 | 同步位置 |
| --- | --- |
| 产品能力、范围、协作原则或通信路由 | `goal-and-requirements.md` 对应章节及相关详细设计。 |
| 模块、目录、文件归属、依赖或运行边界 | `architecture.md`；涉及决策取舍时更新 `adr/`，涉及项目导览时更新 Diffmap。 |
| API 请求、响应、权限、存储或实际生效方式 | 对应专题规格、详细设计及 [ds-bot-doc](../.agents/skills/ds-bot-doc/SKILL.md) 的接口记录。 |
| 界面约定、编码规则或 Git 流程 | 分别更新 `design-ui.md`、`development.md` 或 `git.md`；Trellis 导航同步指向相应规范，不把同一规则复制到多个入口。 |
| 只改实现细节，没有改变已有规则或边界 | 核对相关规格仍准确；任务记录注明无需修改的理由即可。 |

例如，若以后把 Bot 消息从“解析当前群成员会话后直接投递”改为“先保存投递义务，再按逻辑地址恢复投递”，实施者必须同步通信章节和消息详细设计；架构责任人核对存储、重启和结果回传路径；审核者复验同一候选。只刷新规格图，文档更新仍未完成。

## 格式依据与验证边界

本规范核对了 Thinkrail 源码提交 `c10f8808cee693e4abffeeb1844a132ed0a91cc5` 的 [spec-graph 说明](https://github.com/JetBrains/thinkrail/blob/c10f8808cee693e4abffeeb1844a132ed0a91cc5/packages/spec-graph/skills/spec-graph/SKILL.md)、[规格写作要求](https://github.com/JetBrains/thinkrail/blob/c10f8808cee693e4abffeeb1844a132ed0a91cc5/packages/pi-thinkrail-workflow/skills/writing-specs/SKILL.md)及校验核心。DS Bot 的目录位置、详细设计归属与任务流程以本仓库约定为准。升级 Thinkrail 时先核对格式与工具合同，不自动用默认模板覆盖项目规则。

结构校验关注悬空 ID、重复 ID 和父级环；它不会自动证明正文与代码一致，也不会代替用户验收。具体任务的检查结果写回任务记录，不写成本文的长期“已通过”结论。

## 七类抽取合同的现行补充

按最新面板合同，根 AGENTS.md 以普通文档直属项目入口并首先显示，七类固定顺序为 architecture、standards、adr、docs、ideas、tasks、skills；七类 title 和 H1 使用同一英文名称。旧六类及中文分类名作为历史材料保留，不再作为现行分类名。技能原文件不搬动，只补缺失 id/type 并统一 active；其余字节、源 parent 与工具字段保留，通过 navigation.json 进入 skills。此特殊规则优先于本文普通文档的 title/status 通则。

完整分类、类型表与生命周期统一见[文档类型与关系](standards/document-types.md)；开发和组件版本见[项目规范](standards/project.md)，模块及目标见[模块总览](features/README.md)。新任务和技能分别进入 tasks/trellis、skills/trellis 阅读层级，原任务和技能路径不变。项目总目标不替代模块目标，固定顺序只组织阅读，不授予实施或发布权限。
