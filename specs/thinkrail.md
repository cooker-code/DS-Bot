---
id: dsbot-thinkrail
type: module-design
status: draft
title: Thinkrail 与规格维护规范
parent: dsbot-architecture
references: [dsbot-project, dsbot-ui-design, dsbot-database, dsbot-development, dsbot-release, dsbot-upstream, dsbot-adr]
tags: [specs, thinkrail, workflow]
---

# Thinkrail 与规格维护规范

Thinkrail 是智能体开发工作台。本项目采用其 spec graph（规格图）格式：Markdown 保存正文，文件顶部的 YAML 元数据声明身份和关系，工具从文件生成可检索的关系图。规格文件是持久记录，图和索引是派生结果；自动刷新索引不等于自动更新正文。

本规范约束 DS Bot 仓库内的文档维护。Thinkrail、Trellis 和 DS Bot 项目卡分别承担规格导航、开发记录和业务任务跟踪；使用其中一个，不代表已经完成另两个的记录或验收，也不要求为同一工作再建一张业务卡。

用户级 AGENTS.md 要求所有新建或修改的 `.md` 文档均按 ThinkRail 的 Markdown＋YAML 元数据方式保存，适用范围不只限于 specs。已有 frontmatter、工具所需字段、注释及审查历史要保留；历史文件在本次实际修改时补齐，不因此批量改写未涉及的旧文档。对尚未带身份、因此 spec_get 无法定位的既有索引，可用文件编辑补齐初始元数据，再纳入结构校验。

## 文档分别负责什么

| 位置 | 保存内容与维护边界 |
| --- | --- |
| `AGENTS.md` | 简短的关键边界和必读入口；专题规则写在所链正文。 |
| `specs/goal-and-requirements.md` | 系统定位、核心模块、架构边界、通信与任务协作、现行设计导航及维护要求。排期、待办和某次执行进度随任务记录。 |
| `specs/architecture.md` | 模块与目录职责、文件归属和项目运行边界。 |
| `specs/git.md`、`design-ui.md`、`database.md`、`development.md`、`release.md`、`upstream.md`、`adr/` | Git、UI、API 与存储、开发验收、发布安装、上游检索及架构决策的规范正文；文件不能只写目录外规范的链接或留待以后补齐。 |
| `docs/` | 详细设计的行为、原因与变更历史，使用手册、开发和发布指南、长期图解与专项评审。详细设计正文继续保存在 `docs/plans/`。具体位置遵循[目录归属](architecture.md#5-文档任务材料与证据)。 |
| `.trellis/spec/`、`.trellis/tasks/`、`.diffmap/specs/` | 分别保存 Trellis 注入导航与源码层约定、具体任务材料与验收证据、Diffmap 导览；注入导航须读到 specs 中的完整规范。上游专项工具和材料仍归 `scripts/upstream-sync/`。 |

**一条规则只有一份负责维护的正文。** 项目级现行规范的完整正文放在 `specs/`，不能以从 specs 跳到 docs 读取规范代替归位；`docs/` 保留具体功能设计、原因与历史、使用手册和讲解材料。旧规范路径可以保留阅读导航，不能继续维护第二份规则。`docs/plans/README.md` 保留目录入口，完整设计索引在项目目标文档维护。发现两处矛盾时对照维护者决定与适用版本修正，不自行挑一处当成已授权的新设计。

## 读取与编辑

1. 按本次问题定位相关规格。先读项目目标与拥有该边界的正文；局部问题只展开相关父级、依赖和详细设计，不要求通读整个仓库。
2. 环境提供 `spec_grep`、`spec_get`、`spec_graph` 时，用它们定位内容、元数据及相邻关系，再按返回路径读取 Markdown 正文。只看图或元数据不足以理解规则。
3. 有规格工具时，用 `spec_create` / `spec_update` 管理元数据和关系，用文件编辑工具修改正文；`spec_update` 不修改正文。新增规格按真正的职责边界划分，不为每个文件建一篇。
4. 当前环境未提供这些工具时，允许用 `rg` 和文件读写完成同等维护，并检查元数据及关系；说明实际采用的方法。不能把工具不可用写成“没有规格”，也不要求为编辑文档另启 Thinkrail 或修改其安装文件。
5. 新建、移动、删除、改 `id` 或调整关系后，执行结构校验。优先 `spec_validate`；无该工具时可用已可用的 Thinkrail 校验核心，或明确记录替代检查的范围。正文修改仍须核对语义、文件链接和标题锚点，图校验通过不证明行为正确。

## 元数据与关系

现有规格集中在 `specs/`；不为套用 Thinkrail 的默认根目录布局而搬走。文件名沿用仓库约定，关系用稳定 `id`，可点击的正文导航用相对文件链接。

```yaml
---
id: dsbot-thinkrail
type: module-design
status: draft
title: Thinkrail 与规格维护规范
parent: dsbot-architecture
references: [dsbot-project]
tags: [specs, thinkrail]
---
```

- `id` 在当前工作树内唯一，移动文件时保持不变。`id`、`type`、`title` 必填；未知目标不能先编一个 ID 占位。
- `parent` 是一个父规格 ID；`depends-on`、`references`、`implements` 是 ID 列表，分别表示依赖、关联阅读和实现关系。普通 Markdown 链接不会自动变成这些图关系，父子关系不能成环。
- `type` 按职责使用 `goal-and-requirements`、`architecture-design`、`module-design` 或 `submodule-design`。临时任务不写成长期规格。
- 新增或推断出的文档保持 `draft`，经维护者审阅后才能改为 `active`。持续有效的规范不标为 `done`；发现偏离时按影响修正或标为 `stale`，被取代时用 `deprecated` 并指向新规则。已有文件的 `draft` 不取消 AGENTS.md 明确引用规则的约束力。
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
