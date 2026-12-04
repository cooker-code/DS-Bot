---
id: dsbot-agent-entry
type: policy
title: "AGENTS.md"
status: draft
references: [dsbot-specs-index, dsbot-architecture, dsbot-project, dsbot-development]
parent: "dsbot-specs-index"
---

# AGENTS.md

DS Bot 是由 DeepSeek Harness（DSH）Desktop/Web 加载的插件。本页是关键边界与读取入口；按任务必读所链正文，其规则同效，不得只读摘要。

## 关键边界

- 只用 DSH（0.2.2-rc.5）公开插件 API；禁止修改宿主或依赖其安装内部文件，能力缺失先停止并说明。升级 DSH 时核对公开 API 的变化及可复用的新能力。
- 不泄露密钥、令牌、Cookie 或 DSH 私有数据。
- 不手改 `ds-bot/client.js`；改 `ds-bot/src/client/` 后构建并核对生成物。

## 测试阶段与交付边界

- **功能开发和验收默认验证本需求及直接影响范围。** 按 PRD 验收目标选择必要用例；涉及宿主链路时做对应路径的局部冒烟，不因修改 `index.js` 或 `src/host/` 就默认运行通用冒烟或全量回归。
- **跨功能回归集中在合并 main 前的固定集成候选上执行。** 功能阶段提前扩大范围须说明具体风险或沿用用户明确要求；已通过且仍适用的结果复用，独立检查可隔离并行。与本功能无关的既有失败单独记录，不扩成本需求的修复清单；本需求无法验证的部分仍须如实报告。
- 测试分类、执行时点、失败处理及完成条件以[开发规范的测试阶段与范围](specs/development.md#测试阶段与范围)为准；适用的 CI、合并和发布门禁继续按原规范执行。功能测试、回归测试及用户验收分别报告，不用测试总数代替完成判断。

## 按任务必读

| 情形 | 文档及约束 |
|---|---|
| 深入理解项目、梳理功能或寻找代码 | [specs 阅读入口](specs/README.md)：现状、功能核验、运行时序、数据库 ER、代码结构与目录归属。功能设计正文统一在 `specs/features/`，`docs/plans/` 只保留旧址导航。 |
| Git 与 GitHub 操作 | [git.md](specs/git.md)。 |
| 模块、目录、文件及数据归属 | [architecture.md](specs/architecture.md)，先确定归属。 |
| 用户明确说明是想法（如「先记个想法」） | 按[想法记录规则](specs/ideas/README.md)写入 `specs/ideas/`；没有另行授权时只记录，不立项、不实施。 |
| 讨论需求、修缺陷、改行为 | 先读[系统架构、通信机制与设计索引](specs/goal-and-requirements.md)，再读命中的设计正文，并执行[上游检索规范](specs/upstream.md#需求讨论与代码修改前的上游检索)；更改已定设计须维护者认可。 |
| 使用 Thinkrail；读取或修改 specs；改变架构、契约或边界 | [Thinkrail 与规格维护规范](specs/thinkrail.md)：先定位相关规格，随改动同步正文和关系；实施者更新，架构责任人核对，审核者检查。 |
| 涉及界面 | 再读 [UI 设计规范](specs/design-ui.md)，包含主题、设置、组件、动效、文案及可访问性要求。 |
| 修改前判断 API 与存储影响；操作日用团队 | [数据库与 API 规范](specs/database.md)，再按 [ds-bot-doc](.agents/skills/ds-bot-doc/SKILL.md) 操作；沿用正式授权和写锁，简介与公告不用 Computer Use。 |
| 开发、验证与验收 | [开发、验证与验收规范](specs/development.md)，按影响选测试，原卡登记结果，清理自建资源。 |
| 打包、部署或日用安装 | [发布与本地交付规范](specs/release.md#本地二次开发与日用安装)，打包包含获准的日用安装和核对，不主动重启 DSH。 |
| 盘点或采用上游更新 | [上游检索与采用规范](specs/upstream.md)，再按 [sync-upstream](.agents/skills/sync-upstream/SKILL.md) 执行，记录真实状态，不部署半套功能。 |

<!-- THINKRAIL:DOCUMENTS:START -->
## ThinkRail 文档维护

普通新文档默认进入根 specs/，同主题维护原文；项目唯一入口为[文档导航](specs/README.md)（dsbot-specs-index）。根 AGENTS.md（dsbot-agent-entry）是直属该入口的普通文档，title 为 AGENTS.md，navigation order 为 0，显示在七类之前；它不是第八类目录。

七个分类的 title 与目录 H1 固定使用下表的小写英文名称，通过真实 parent 连接项目入口。architecture 表示架构，standards 表示规范，adr 是 Architecture Decision Records（架构决策记录）。已有任务和模块内部父链继续保留，跨分类用 references 或 implements。

| order | 分类与实际入口 | 稳定 ID |
| --- | --- | --- |
| 10 | [architecture](specs/architecture/README.md) | dsbot-docs-architecture |
| 20 | [standards](specs/standards/README.md) | dsbot-docs-standards |
| 30 | [adr](specs/adr/README.md) | dsbot-adr |
| 40 | [docs](docs/README.md) | dsbot-docs-index |
| 50 | [ideas](specs/ideas/README.md) | dsbot-ideas |
| 60 | [tasks](specs/tasks/README.md) | dsbot-docs-tasks |
| 70 | [skills](specs/skills/README.md) | dsbot-docs-skills |

- 新增模块、目录或文件前先读取[项目架构中的目录职责与文件放置约束](specs/architecture.md)（dsbot-architecture），按真实归属保存，职责变化时同步原文；新增模块同步模块入口、独立目标与[模块总览](specs/features/README.md)（dsbot-features）。
- 修改组件选型、依赖版本、数据库或构建约定前读取[项目规范与组件版本](specs/standards/project.md)（dsbot-project-policy），变更时同步清单和必要架构说明。
- 类型、关系、生命周期和创建默认值见[文档类型与关系](specs/standards/document-types.md)（dsbot-document-types）及[ThinkRail 规范](specs/thinkrail.md)（dsbot-thinkrail）。普通 Markdown 保留或补齐唯一 id、合适 type、明确 title、真实 status，新增及推断保持 draft，写入后核对正文、来源、ID、父链、关系和链接。
- 技能仅补缺失 id/type、统一 status: active；不补 title/parent，不改变其他字段、注释、正文或格式。通过 .thinkrail/navigation.json 映射到 skills，Trellis 技能进入 skills/trellis。此保护规则优先于普通 Markdown 元数据通则，不新增审查记录。
- Trellis 原始 PRD、任务证据、技能与用户指定资料保留工具原路径，不搬动或复制；Trellis 任务与日志从 tasks/trellis 展开。原始 README 正文保留；分类入口仅同步必要英文 title 和 H1，项目导航与规范在原 specs 维护。
- docs 分类复用现有 docs/README.md（dsbot-docs-index），新建参考文档默认进入 specs/docs/；不创建另一份资料正文或另一个 docs 导航身份。
- .thinkrail/types.json 控制创建路径与模板；navigation.json 控制受保护技能的阅读父级及固定顺序。根 AGENTS.md 用真实 parent 直属入口；配置不自动填 parent、不拦截所有编辑器或脚本，不能声称持续规则已被强制执行。
<!-- THINKRAIL:DOCUMENTS:END -->
