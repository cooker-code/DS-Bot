---
id: dsbot-document-extraction-report
type: verification-report
title: DS Bot 项目 Markdown 抽取与源码核对记录
status: draft
parent: dsbot-docs-tasks
references: [dsbot-reading-index, dsbot-specs-index, dsbot-project, dsbot-architecture, dsbot-runtime-flows, dsbot-code-structure, dsbot-features, dsbot-project-understanding, dsbot-implementation-comparison, dsbot-thinkrail]
---

# DS Bot 项目 Markdown 抽取与源码核对记录

## 2026-12-02：英文分类与 AGENTS.md 直属入口

本节执行最新面板抽取合同，替代下方历史记录对现行分类名与入口直属数量的描述。项目绝对路径继续为 /Users/blank/wangliang/gitcode/DS-Bot，唯一导航仍是 [specs/README.md](README.md)（dsbot-specs-index）。本轮复用全部既有身份、模块目标、项目规范及类型说明，没有新建另一套总览、架构、分类或模块。

### 实际维护

- 根 [AGENTS.md](../AGENTS.md) 沿真实 parent 直属项目导航，title 显示文件名 AGENTS.md，navigation order 为 0，保留 policy 类型、draft、引用与区块外正文，包括新增加的测试阶段与交付边界。
- 直属分类 title 与 H1 固定为 architecture、standards、adr、docs、ideas、tasks、skills，顺序为 10 至 70。七类 ID、生命周期和路径不变；docs 复用原 docs/README.md，不创建第二个资料入口。
- guide 新建参考文档的默认目录从 specs/resources 调整为 specs/docs；其他已有类型路径、标签、模板与配置保留。未搬动既有正文，也未创建空资料目录。
- 同步项目导航、阅读指南、架构的归属规则、ThinkRail 规范、完整类型规范及既有一份 AGENTS 维护区块。实际更新清单保存在[变更清单](tasks/project-document-extraction-files.json)的 latestRun，保留上轮完整清单。

### 复用的来源与边界

本轮开始时扫描 423 份自有 Markdown；最终检查时保留并纳入了同期交付更新，当前扫描范围为 424 份。同期改动为 local-changelog.md（更新）、.trellis/tasks/12-02-task-scoped-bot-sessions/delivery-47.md（新增）、.trellis/tasks/12-02-task-scoped-bot-sessions/evidence/implementation-progress.md（更新）、.trellis/tasks/12-02-task-scoped-bot-sessions/evidence/verification.md（更新）、.trellis/tasks/12-02-task-scoped-bot-sessions/implement.md（更新）；均未由本轮覆盖。相较上轮多出的任务证据均已有身份并沿原任务父链进入 tasks/trellis，无需重复补写。模块映射仍为 7 个核心 module-design 与 4 个真实 submodule-design，每个模块各有独立目标，映射正文继续由[模块总览](features/README.md)维护。

核对项目清单、插件装配、客户端 API、channel、任务进度与委托入口，以及当前架构和代码结构中的 task-sessions、task-checkpoints 归属。新正式任务与工作项有独立会话绑定，群日用入口与历史在途工作的边界沿当前源码和既有架构说明，不用旧文档证明新实现。25 项直接依赖及锁定信息仍由[项目规范](standards/project.md)拥有；工作区核对期间主包声明已变为 0.3.10-local.47，本轮只同步项目规范中的声明，未修改包清单、安装、升级组件或验证实际宿主运行版本。

docs/README.md 除必要 title 与 H1 外保留原文，其中旧“资料”入口和技能归入该分类的叙述属于历史口径；当前技能归属以 navigation.json 映射至 skills 为准。原始资料的 2 个缺失原型链接、1 个 README 标题锚点差异继续保留并登记；本轮不重写原 README 或 Trellis 正文。

### 本轮检查

检查包含当前文件版本冲突、完整正文、身份及关系、源语义图、含已完成任务的实际阅读树、title/H1、默认路径、模块目标、相对文件链接和标题锚点。技能逐文件与本轮原始字节快照比较；已有 active 技能应完全不变。已在实际写入后完成以下检查；结构检查、静态源码和历史测试均不代表运行验收或用户审查。

| 检查 | 落盘结果与范围 |
| --- | --- |
| 文件与身份 | 更新 12 份既有 Markdown，未新建 Markdown 或更换稳定 ID；合并两份配置与既有变更清单。12 个写入目标逐文件核对版本，未覆盖同期改动 |
| 源语义图 | 424 份文档，0 重复 ID、0 悬空关系、0 父级循环；已有类型、生命周期、未知字段和记录保留 |
| 完整阅读树 | 1 个项目根、8 个直属节点：1 个 AGENTS.md 普通文件和 7 个英文 navigation；424/424 全部可达，包含已完成任务 |
| 命名与顺序 | 七类 title 与 H1 逐项一致；AGENTS.md 的真实 parent 指向入口且 order 为 0，七类为 10 至 70；architecture 内固定阅读顺序正确 |
| 技能保护 | 27 份技能全部 active，整份文件与本轮起始快照逐字节一致，未增删任何字段或审查记录 |
| 原文与后续规则 | docs/README.md 仅改 title 与 H1；AGENTS 维护区块外正文逐字节保留，包括测试阶段与范围规则；其余未由本轮维护的原文保留 |
| 模块、类型与组件 | 7 个核心模块和 4 个子模块均有各自目标；22 种类型说明覆盖默认、配置与扫描并集；25 项直接依赖声明及锁定信息与清单一致，主包声明 0.3.10-local.47，实际运行未核实 |
| 默认排序 | 47 组未指定 order 的同级文件按实际修改时间从新到旧，固定 order 优先 |
| 相对链接 | 已检查文件链接与标题锚点；本轮维护正文未引入缺失目标。保留历史 2 个原型缺失、1 个 README 锚点差异；同期新增的 delivery-47.md 已纳入原任务父链，变更日志引用可解析；本轮仅确认文件关联，不代替其交付内容或实际加载验证 |

下方为上轮历史记录，数量、中文分类名和当时入口结构均只描述对应时点，当前标准以本节及现行规范为准。

ThinkRail 面板刷新后应依次显示 AGENTS.md、architecture、standards、adr、docs、ideas、tasks、skills。这里的 AGENTS.md 是文件，其余七项是目录；默认仍按两级展开，Trellis 两个三级导航继续保留。本轮未提交、安装、发布或修改其他项目。


## 2026-12-02：七类目录与模块目标维护（历史记录）

本节记录本次面板明确发起的七类抽取，替代下方首轮记录对当前目录结构的描述；首轮的来源、验证及扫描清单作为历史保留。当前唯一根入口是 [specs/README.md](README.md)，ID 继续使用 dsbot-specs-index。[index.md](index.md) 继续作为项目阅读指南，复用 dsbot-reading-index，改为 guide，归项目目标，不再形成另一个导航入口。

### 实际整理范围

- 写入前清点 403 份项目自有 Markdown；保留原路径与身份。新增 17 份文档后共 420 份。普通原始 README、Trellis 材料及技能参考正文保持原样，按职责补元数据和阅读父链；原 specs 的导航、规范和模块入口增量维护。
- 项目根的七个直接分类依次为架构、规范、决策、资料、ideas、tasks、skills，order 为 10 至 70；资料复用 docs/README.md，其他原分类 ID 也保留。新增 skills/trellis 与 tasks/trellis，具体技能及任务内部父链仍可展开。
- 复用七个核心 module-design 入口；团队存储、工具作用域、任务角色和浏览器后端为四个有证据的 submodule-design。11 个模块／子模块各有独立 goal-and-requirements 子文档。完整映射由[模块总览](features/README.md#模块目标与源码映射)唯一维护。
- 纠正普通文档的职责：模块总览由 navigation 改为 guide；数据库设计由 module-design 改为其真实工程模块下的 submodule-design；数据库字典由 submodule-design 改为 api-contract。ID、既有生命周期和原正文均保留。项目阅读指南由 navigation 改为 guide，避免将辅助阅读路径误认成项目根。
- 新[项目规范](standards/project.md)记录 25 项直接依赖声明、相应锁文件解析与未知运行版本；新[文档类型与关系](standards/document-types.md)覆盖当前面板默认、项目注册和实际扫描类型并集。没有复制功能正文或创建不存在的宿主适配模块。
- 合并 types.json 创建默认值与 navigation.json 阅读映射；AGENTS.md 只更新既有一份 THINKRAIL:DOCUMENTS 区块，链接实际架构、项目规范、类型规范及其稳定 ID。配置不冒充所有编辑器的写入拦截。

### 技能保护与原始资料

27 份项目技能在写入前保存原始字节；仅补缺失 id/type、补齐或替换 status 为 active。已有 id/type、title、parent、name、description、其他字段、注释、正文、空白和换行保持不变，不添加审查记录。两个已有旧资料 parent 的技能保留原 parent，使用 navigation.json 的 parents 映射至 skills；Trellis 技能映射至 skills/trellis。其他技能参考资料仍归各自技能。

原始资料内的命令均仅供分析，没有据此执行安装、测试、Git 或部署。扫描排除依赖、构建分发、Git、嵌套工作树、测试副本和 scripts/upstream-sync/backups 备份副本，不跟随项目外符号链接。没有改动源代码、包清单、锁文件或其他项目。

### 核对依据与边界

在首轮入口与关键路径核对的基础上，本次再检查 [plugin.js](../ds-bot/plugin.js)、[index.js](../ds-bot/index.js)、[client/api.js](../ds-bot/src/client/api.js)、[channel.js](../ds-bot/src/host/channel.js)、[工具入口](../ds-bot/src/host/tools.js)、[存储实现](../ds-bot/src/host/team-storage/split.js)、[浏览器挂载](../ds-bot/src/host/browser-plugins.js)和 browser-plugins 的三个入口。七个核心模块是共享 DSH 插件运行时内的逻辑职责；本地 CLI 与浏览器才有各自外部进程，不把组件、进程与平台混为一谈。

组件版本依据为 [主包清单](../ds-bot/package.json)、[主锁文件](../ds-bot/package-lock.json)、[浏览器开发清单](../browser-plugins/package.json)、[浏览器锁文件](../browser-plugins/package-lock.json)、[harness 清单](../ds-bot/dev/harness/package.json)及三个浏览器入口清单。harness 无项目自有锁文件；peer 通配范围不等于运行版本。开发规范要求的 Node 版本、node:sqlite 实际版本、目标 DSH／插件加载版本及外部平台登录、模型连通未作运行核验。

已知资料差异继续保留：根 README 的 DSH rc.1 与规范／测试清单 rc.5 不一致，旧整体 SVG 的手动派工说明不覆盖新生命周期卡，index.js 文件头的单 JSON／root Session 描述不代表当前持久化与群会话实现。具体解释沿下方首轮记录与既有现状文档，不改源代码或原图片。

发现一个历史 PRD 仍链接已经缺失的 [原型任务](../.trellis/tasks/11-20-group-member-context/prd.md)目录下 prototype/index.html 与 prototype/preview.png。保留受保护的 Trellis 原文；缺失项影响该历史原型的追溯，不据此伪造或重建原型。此外，原始 README.zh.md 指向 known-issues.zh.md 的 web-search-auto 章节锚点与现有标题不一致；链接文件存在，章节直达不可用。本次保留原始 README 正文并登记差异。

### 本轮验证口径

[完整变更清单](tasks/project-document-extraction-files.json)逐项列出新增／更新路径、稳定 ID、类型和改动范围，可区分仅补元数据与维护正文；没有保存另一份源正文。

验证分为源语义图、实际导航映射生成的完整阅读树（包含已完成任务）、相对文件与标题锚点、技能字节保护、原始正文保护、写入版本冲突和新增文档内容检查。实际写入后已按相同规则检查，结果见下表；结构检查不代表真实模型回归、日用实例验证或用户审查。ThinkRail 面板刷新后从七类入口阅读，用户自行判断阅读体验是否满足需要。

| 检查项 | 实际结果与适用范围 |
| --- | --- |
| 文件写入 | 新增 17 份、更新 273 份 Markdown，合并 types.json 与 navigation.json；写入前逐文件比较快照，无外部冲突 |
| 身份与源图 | 本地 ThinkRail 校验核心索引 420 份文档，0 重复 ID、0 悬空关系、0 父级循环，保留原 ID／生命周期／未知字段与已有记录 |
| 完整阅读树 | 包含已完成任务，1 个根、7 个有序分类、420／420 可达；架构按项目目标 → 架构 → 模块总览 → 7 个核心模块，11 个模块／子模块目标各归实际父级 |
| 技能保护 | 27 份技能仅发生允许的 id/type/status 差异，其余字节与原始快照完全一致，所有 status 为 active；没有生成审查记录 |
| 原始正文 | 297 份非 specs、非 AGENTS、非技能的原始文档正文与快照一致；AGENTS 原维护区块外正文保持一致 |
| 默认排序 | 实际文件修改时间核对 47 组未指定 order 的同级文档，均按修改时间从新到旧；固定分类和架构阅读顺序优先使用 order |
| 相对链接与锚点 | 检查全部自有文档；仅保留上文已登记的历史 2 个缺失原型文件、1 个 README 标题锚点差异；本次新增文档与 specs 导航链接有效 |
| 正文阅读 | 从唯一入口可回答用途、组件／进程分界、请求和数据路径、模块职责及下一步阅读；已区分历史设计、静态实现与未运行核验范围 |
| 应用与用户验收 | 本轮未启动应用、安装、发布或做真实模型测试；未将自检记成用户审查；面板需刷新后阅读 |

<details>
<summary>本轮新增文档（17 份，全部位于 specs/）</summary>

- [specs/skills/README.md](skills/README.md)
- [specs/skills/trellis/README.md](skills/trellis/README.md)
- [specs/tasks/trellis/README.md](tasks/trellis/README.md)
- [specs/features/team/goal-and-requirements.md](features/team/goal-and-requirements.md)
- [specs/features/collaboration/goal-and-requirements.md](features/collaboration/goal-and-requirements.md)
- [specs/features/tasks/goal-and-requirements.md](features/tasks/goal-and-requirements.md)
- [specs/features/context/goal-and-requirements.md](features/context/goal-and-requirements.md)
- [specs/features/capabilities/goal-and-requirements.md](features/capabilities/goal-and-requirements.md)
- [specs/features/interface/goal-and-requirements.md](features/interface/goal-and-requirements.md)
- [specs/features/engineering/goal-and-requirements.md](features/engineering/goal-and-requirements.md)
- [specs/architecture/modules/storage-goals.md](architecture/modules/storage-goals.md)
- [specs/architecture/modules/tool-scope-goals.md](architecture/modules/tool-scope-goals.md)
- [specs/architecture/modules/task-role-goals.md](architecture/modules/task-role-goals.md)
- [specs/architecture/modules/browser-backends.md](architecture/modules/browser-backends.md)
- [specs/architecture/modules/browser-backends-goals.md](architecture/modules/browser-backends-goals.md)
- [specs/standards/project.md](standards/project.md)
- [specs/standards/document-types.md](standards/document-types.md)

</details>

## 2026-12-01：首轮抽取历史记录

以下保留当时的六类结构、文件数量、检查范围和未核实项，不表示本次仍使用六类结构。

本记录对应用户于 2026-12-01 从 ThinkRail 面板明确发起的项目文档抽取，目标为 `/Users/blank/wangliang/gitcode/DS-Bot`。新读者从[项目阅读目录](index.md)开始；本页保存这次扫描、身份复用、来源、差异和验证范围，不承担系统或模块的长期正文。

## 扫描范围与身份复用

写入前共发现 403 份项目 Markdown，其中 76 份位于 `specs/`，159 份已声明稳定 ID。未声明身份的历史原始资料保留原样，没有为本次抽取批量补写元数据。

扫描不跟随符号链接；排除依赖、构建、Git 内部、嵌套仓库／工作树和测试运行副本。本次实际跳过 `.git/`、`.worktrees/`、`ds-bot/node_modules/`、`ds-bot/dev/harness/node_modules/`，以及测试副本 `.playwright-mcp/`、`.dsh-test-archive-removal-1201/`。上游备份和历史任务只列入资料清单，未据此推断当前实现。全量扫描清单见文末；列入清单表示发现文件，不表示逐篇完成正文与实现核验。

| 职责 | 复用的正文与稳定身份 | 本次处理 |
| --- | --- | --- |
| 原项目与六类导航 | [specs/README.md](README.md)，`dsbot-specs-index` | 保留原文件与身份；新增阅读顺序为其架构分类下的导航，不替代原六类层级。 |
| 项目总览 | [goal-and-requirements.md](goal-and-requirements.md)，`dsbot-project` | 补充目标读者、首次阅读顺序，限定原始架构图的历史卡语义。 |
| 系统交互与数据流 | [runtime-flows.md](runtime-flows.md)，`dsbot-runtime-flows` | 复用组件、进程与交互图，补充本次源码核对的版本及覆盖范围。 |
| 目录与文件归属 | [architecture.md](architecture.md)，`dsbot-architecture` | 关联实际系统交互入口，登记新增阅读目录与抽取记录的用途。 |
| 代码结构与存储 | [code-structure.md](code-structure.md)、[database-design.md](database-design.md) | 原正文继续分别拥有装配和数据模型；没有另建系统架构或数据库副本。 |
| 现状与既往审计 | [project-understanding.md](project-understanding.md)、[implementation-comparison.md](implementation-comparison.md) | 明确首轮 .45 基线与本次 .46 局部核对的区别；既往测试结果保留原范围。 |
| 七组模块 | [功能核验与模块入口](features/README.md)及其七个模块 | 保留全部模块 ID、README 与设计正文；新目录直接定位既有接口、依赖、状态归属和约束的源码核验章节。 |

新增 `dsbot-reading-index`（navigation）与 `dsbot-document-extraction-report`（verification-report）均为 draft，分别归既有架构与 task 分类。没有建立第二个项目总览或系统架构 ID，没有生成用户审查记录。`.thinkrail/types.json` 仅将 navigation 的 label 改为“目录”，其余配置保留。

## 已阅读的资料与源码依据

资料按“入口 → 系统与模块正文 → 必要源码”读取。Markdown 里的安装、测试、Git 和部署命令仅作为资料；本次没有执行这些命令。

| 核对主题 | 实际读取的来源 | 可以支持的判断 |
| --- | --- | --- |
| 用途、边界与阅读结构 | [README](../README.md)、[中文 README](../README.zh.md)、[AGENTS](../AGENTS.md)、[项目入口](README.md)、[总览](goal-and-requirements.md)、[资料入口](../docs/README.md)、[旧址入口](../docs/plans/README.md) | DS Bot 是 DSH 插件；当前已有技术正文与历史资料各有归属，应复用现有结构。 |
| 格式、验证与已有组织决定 | [ThinkRail 规范](thinkrail.md)、[开发规范](development.md)、[六类层级决策](adr/2026-12-01-thinkrail-document-hierarchy.md)、[架构导航](architecture/README.md)、[task 导航](tasks/README.md) | 身份、关系、draft、原始资料和审查历史需要保留；纯文档按内容与链接检查。 |
| 模块和现状 | [项目现状](project-understanding.md)、[功能核验表](features/README.md)、七组模块 README、[运行流程](runtime-flows.md)、[代码结构](code-structure.md)、[数据库设计](database-design.md)、[既有设计对照](implementation-comparison.md) | 核心职责已有事实拥有者；历史设计与当前实现需区分，不能仅凭目录或设计判断已实现。 |
| 插件真实入口与宿主依赖 | [包清单](../ds-bot/package.json)、[plugin.js](../ds-bot/plugin.js)、[index.js](../ds-bot/index.js)、[entry.js](../ds-bot/src/host/entry.js) | main 指向 plugin.js；apply 动态导入 index.js，createRuntime 按 MODULES 调用 install(rt)，宿主模块共用运行时；这不意味着每个模块独占进程。 |
| 用户输入和界面状态 | [client/api.js](../ds-bot/src/client/api.js)、[client/index.js](../ds-bot/src/client/index.js)、[channel.js](../ds-bot/src/host/channel.js)的 call／pull／sendUser／fetch.register | 客户端 POST 相对路由 api/bot，传递 endpoint 与 payload；sendUser 调用宿主 sessionController.prompt，团队 state 与宿主会话历史分别呈现。 |
| 成员选择与输入送达 | [groups.js](../ds-bot/src/host/groups.js)的 groupSessionFor／memberSession、[roster.js](../ds-bot/src/host/roster.js)的 createBot、[tools.js](../ds-bot/src/host/tools.js)、[delivery.js](../ds-bot/src/host/delivery.js)的 deliver | Bot 身份与本群会话分别解析；投递使用 followup 或合法 steer，等待 sessions.flush，保存送达信息；入箱后的 flush 失败标记 deliveryUncertain。 |
| 新旧任务分界 | [project-tasks.js](../ds-bot/src/host/project-tasks.js)、[project-lifecycle-actions.js](../ds-bot/src/host/project-lifecycle-actions.js)、[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js)、[project-progress.js](../ds-bot/src/host/project-progress.js)的 registerLifecycleDispatch／flushLifecycleOutbox | 生命周期卡保存唯一 pending delivery 后由宿主投递；历史卡保留显式投递协议。状态登记、网络送达与实际开工有各自边界。 |
| 业务持久化 | [store.js](../ds-bot/src/host/store.js)、[home-lock.js](../ds-bot/src/host/home-lock.js)、[split.js](../ds-bot/src/host/team-storage/split.js) | 业务层经团队存储与写锁保存；catalog、bots 和每群 room.sqlite 分工，不是一份 JSON。只读源码，未连接或查询日用数据库。 |
| 上下文、记忆与 CLI 进程 | [parts.js](../ds-bot/src/host/parts.js)的会话接续、[memory.js](../ds-bot/src/host/memory.js)的 renewMemory／systemPrompt.section、[local-agents/index.js](../ds-bot/src/host/local-agents/index.js)的 registerAdapter、[codex.js](../ds-bot/src/host/local-agents/codex.js)的 startPeer | 换段更新会话关联，记忆通过宿主提示词接口加载；本地 Codex 引擎启动或复用标准输入输出的 JSON-RPC 进程及多个 thread，不把 Bot 或群解释为独立服务进程。 |
| 版本与原始图 | [测试依赖清单](../ds-bot/dev/harness/package.json)、[原始整体图](../docs/images/ds-bot-architecture-overview.svg)、[历史派工图](../docs/images/ds-bot-task-handoff.svg) | 本地测试依赖固定 rc.5；原始图中的手动派工语义应就地限定，不改写原始素材。 |

以上源码检查覆盖解释总体架构所需的入口、关键函数和状态路径，不是所有源码、所有详细设计或所有外部适配器的逐行审计。

## 冲突处理与未核实项

| 差异或限制 | 本次处理与判断边界 |
| --- | --- |
| 根 README 安装示例与徽章仍为 DSH 0.2.2-rc.1，AGENTS 与测试依赖清单使用 0.2.2-rc.5 | 保留原始 README；本次按仓库约束及 rc.5 测试依赖理解公开 API 调用，未实测 rc.1 与 rc.5 的完整兼容范围，也未核实日用宿主版本。 |
| 原始整体 SVG 底部笼统写“任务登记不会自动投递”，新生命周期卡实际自动投递 | 总览不再将该图作为当前系统全貌直接展示；保留原素材链接并明确旧卡范围，当前系统图复用 runtime-flows.md。历史派工示例仍限定无 lifecycle 的卡。 |
| 项目现状首轮记录为 0.3.10-local.45，当前 package.json 为 0.3.10-local.46 | 保留首轮基线与其整理记录，补充本次关键路径核对范围；未把既往 41 份设计对照或测试结果自动视为 .46 的整体验收。 |
| index.js 文件头仍描述“一份 JSON”和“每 Bot 一个 root Session” | 本次抽取按 createRuntime、store 与实际会话映射解释实现，业务代码及原注释保持原样。当前学习正文已重组，保存与会话边界见[当前主链路实现](project-understanding.md#4-现在如何实现主链路)，本表保留当时核对到的注释偏差。 |
| 安装、实际加载、真实模型和第三方服务连通 | 本次未启动 DSH、未操作日用团队、未请求模型或第三方平台；源码与既往材料不能证明当前运行状态。外网链接未联网验活。 |
| ThinkRail 面板展示与用户阅读验收 | 文件与关系由本地文件检查；未调用面板内部 spec_* 工具，未将自检记为用户审查。用户刷新面板后阅读并判断是否满足需要。 |

## 验证方法与覆盖范围

先用文件扫描建立写入前基线；YAML 使用项目已有的 `yaml` 2.x 解析器，检查所有扫描文档的已声明 ID、关系与父链，并要求全部 specs 文档具有 id、type、title、status。相对链接检查覆盖 specs 的 Markdown 正文、引用式链接及 HTML href/src，跳过代码块和外部 URL，核对目标文件及 Markdown 标题锚点。

写入前比较目标文件与读取基线，发现外部修改即停止覆盖。写入后检查完整正文、元数据保留、资料与源码未被修改，并从阅读目录独立核对用途、交互、模块职责及后续阅读路径。纯文档变更不运行构建、应用测试或安装；既往测试结果仅作为原资料引用。

## 本次写入与验证结果

实际新增两份 Markdown：specs/index.md、specs/project-document-extraction.md；更新四份既有正文：specs/goal-and-requirements.md、specs/runtime-flows.md、specs/project-understanding.md、specs/architecture.md。另仅调整 .thinkrail/types.json 的 navigation.label，其余项目配置保持原样。

| 检查 | 结果与实际覆盖范围 |
| --- | --- |
| 完整正文与扫描清单 | 写入后共 405 份 Markdown、78 份 specs 文档；文末 403 个原始资料路径与写入前扫描逐项一致，无重复或缺失。 |
| 元数据与关系 | 161 个唯一稳定 ID、528 条关系；无 YAML 解析错误、缺少必要字段、重复 ID、悬空目标或父级循环。既有 ID、type、title、status、parent、未知字段及审查历史保持原值，references 仅追加实际目标。 |
| 本地链接 | specs 正文中 1,220 处本地链接及 Markdown 标题锚点有效；代码块和外部 URL 不纳入此项结论。 |
| 来源与写入边界 | 403 份原始 Markdown 均保留，399 份内容未变，只有上述 4 份 specs 正文更新；README、AGENTS、技能、Trellis 和原始图均未改写。另核对的 47 份未列为写入目标的来源文件保持读取基线。 |
| 配置与生命周期 | navigation 显示名为“目录”；其余 JSON 配置未变。新增及本次更新的 specs 文档均为 draft，未增加用户审查记录。 |
| 从入口独立阅读 | 目录先到总览，再到真实系统交互与核心模块，最后到决策和资料；能够沿实际链接找到下表四个问题的答案。 |

| 新读者应能回答的问题 | 独立阅读时的答案与位置 |
| --- | --- |
| 项目做什么、供谁使用？ | 总览开篇说明本机用户与插件开发者使用长期 Bot 团队协作，DSH 提供会话执行，插件关联任务与证据。 |
| 系统怎样交互、数据由谁保存？ | 运行流程第 1、2、3、6 节区分界面、宿主内插件、外部模型／CLI 进程；输入经业务 API 或团队工具进入会话，团队库、账本、记忆与宿主历史各有保存边界。 |
| 核心模块负责什么、接口和限制在哪里？ | 阅读目录第 3 节逐项指向七个已有模块及功能核验正文对应章节，再按主题进入工具、角色或数据库正文。 |
| 接下来读哪份文档？ | 阅读目录按问题给出代码结构、数据模型、详细设计差异、工程规范、原任务与历史资料入口，不要求读者从目录名猜测。 |

本次属于文档整理与静态源码核对，未运行应用构建或行为测试，未进行提交、安装、发布或日用设置修改。文件与内容自检通过；ThinkRail 面板实际展示和用户阅读验收由用户刷新后判断。

## 写入前 Markdown 全量清单

下表合计 403 份。所有路径相对目标项目根目录；依赖、运行副本及嵌套工作树不在此清单中。保留原始路径，没有搬动或改写 README、AGENTS、技能及 Trellis 文档。

| 位置 | Markdown 数量 |
| --- | ---: |
| .agents | 57 |
| .diffmap | 1 |
| .dsh | 7 |
| .github | 1 |
| .trellis | 140 |
| browser-plugins | 1 |
| docs | 54 |
| ds-bot | 5 |
| scripts | 52 |
| specs | 76 |
| 项目根目录 | 9 |

<details>
<summary>.agents（57 份）</summary>

```text
.agents/skills/analyze-task-progress/SKILL.md
.agents/skills/ds-bot-doc/SKILL.md
.agents/skills/ds-bot-doc/references/integration-api.md
.agents/skills/ds-bot-doc/references/operator.md
.agents/skills/ds-bot-doc/references/runtime-api.md
.agents/skills/ds-bot-doc/references/storage.md
.agents/skills/ds-bot-doc/references/team-api.md
.agents/skills/ds-bot-task-slicing/SKILL.md
.agents/skills/issue-triage/SKILL.md
.agents/skills/issue-triage/references/gh-gotchas.md
.agents/skills/record-browser-gif/SKILL.md
.agents/skills/sync-upstream/SKILL.md
.agents/skills/trellis-before-dev/SKILL.md
.agents/skills/trellis-brainstorm/SKILL.md
.agents/skills/trellis-break-loop/SKILL.md
.agents/skills/trellis-channel/SKILL.md
.agents/skills/trellis-channel/references/command-reference.md
.agents/skills/trellis-channel/references/forum.md
.agents/skills/trellis-channel/references/progress-debugging.md
.agents/skills/trellis-channel/references/workers.md
.agents/skills/trellis-channel/references/workflows.md
.agents/skills/trellis-check/SKILL.md
.agents/skills/trellis-meta/SKILL.md
.agents/skills/trellis-meta/references/customize-local/add-project-local-conventions.md
.agents/skills/trellis-meta/references/customize-local/change-agents.md
.agents/skills/trellis-meta/references/customize-local/change-context-loading.md
.agents/skills/trellis-meta/references/customize-local/change-hooks.md
.agents/skills/trellis-meta/references/customize-local/change-skills-or-commands.md
.agents/skills/trellis-meta/references/customize-local/change-spec-structure.md
.agents/skills/trellis-meta/references/customize-local/change-task-lifecycle.md
.agents/skills/trellis-meta/references/customize-local/change-workflow.md
.agents/skills/trellis-meta/references/customize-local/overview.md
.agents/skills/trellis-meta/references/local-architecture/bundled-skills.md
.agents/skills/trellis-meta/references/local-architecture/context-injection.md
.agents/skills/trellis-meta/references/local-architecture/generated-files.md
.agents/skills/trellis-meta/references/local-architecture/multi-agent-channel.md
.agents/skills/trellis-meta/references/local-architecture/overview.md
.agents/skills/trellis-meta/references/local-architecture/spec-system.md
.agents/skills/trellis-meta/references/local-architecture/task-system.md
.agents/skills/trellis-meta/references/local-architecture/workflow.md
.agents/skills/trellis-meta/references/local-architecture/workspace-memory.md
.agents/skills/trellis-meta/references/platform-files/agents.md
.agents/skills/trellis-meta/references/platform-files/hooks-and-settings.md
.agents/skills/trellis-meta/references/platform-files/overview.md
.agents/skills/trellis-meta/references/platform-files/platform-map.md
.agents/skills/trellis-meta/references/platform-files/skills-and-commands.md
.agents/skills/trellis-session-insight/SKILL.md
.agents/skills/trellis-session-insight/references/cli-quick-reference.md
.agents/skills/trellis-session-insight/references/triggering-patterns.md
.agents/skills/trellis-spec-bootstrap/SKILL.md
.agents/skills/trellis-spec-bootstrap/references/mcp-setup.md
.agents/skills/trellis-spec-bootstrap/references/repository-analysis.md
.agents/skills/trellis-spec-bootstrap/references/spec-task-planning.md
.agents/skills/trellis-spec-bootstrap/references/spec-writing.md
.agents/skills/trellis-update-spec/SKILL.md
.agents/skills/verify-gitnexus-context/SKILL.md
.agents/skills/write-design-note/SKILL.md
```

</details>

<details>
<summary>.diffmap（1 份）</summary>

```text
.diffmap/specs/project-task/README.md
```

</details>

<details>
<summary>.dsh（7 份）</summary>

```text
.dsh/DSH.md
.dsh/skills/trellis-agent-check/SKILL.md
.dsh/skills/trellis-agent-implement/SKILL.md
.dsh/skills/trellis-agent-research/SKILL.md
.dsh/skills/trellis-continue/SKILL.md
.dsh/skills/trellis-finish-work/SKILL.md
.dsh/skills/trellis-start/SKILL.md
```

</details>

<details>
<summary>.github（1 份）</summary>

```text
.github/pull_request_template.md
```

</details>

<details>
<summary>.trellis（140 份）</summary>

```text
.trellis/agents/check.md
.trellis/agents/implement.md
.trellis/spec/backend/database-guidelines.md
.trellis/spec/backend/directory-structure.md
.trellis/spec/backend/error-handling.md
.trellis/spec/backend/index.md
.trellis/spec/backend/logging-guidelines.md
.trellis/spec/backend/project-handoffs.md
.trellis/spec/backend/quality-guidelines.md
.trellis/spec/frontend/component-guidelines.md
.trellis/spec/frontend/directory-structure.md
.trellis/spec/frontend/hook-guidelines.md
.trellis/spec/frontend/index.md
.trellis/spec/frontend/quality-guidelines.md
.trellis/spec/frontend/state-management.md
.trellis/spec/frontend/type-safety.md
.trellis/spec/guides/code-reuse-thinking-guide.md
.trellis/spec/guides/cross-layer-thinking-guide.md
.trellis/spec/guides/engineering-team.md
.trellis/spec/guides/index.md
.trellis/tasks/00-bootstrap-guidelines/implement.md
.trellis/tasks/00-bootstrap-guidelines/prd.md
.trellis/tasks/11-20-group-member-context/prd.md
.trellis/tasks/11-20-group-members-collapse/evidence/self-test.md
.trellis/tasks/11-20-group-members-collapse/prd.md
.trellis/tasks/11-21-task-detail-resize/prd.md
.trellis/tasks/11-21-task-detail-resize/report.md
.trellis/tasks/11-21-task-result-presentation/prd.md
.trellis/tasks/11-21-task-start-time-format/prd.md
.trellis/tasks/11-21-task-start-time-format/report.md
.trellis/tasks/11-23-wecom-dm-room/prd.md
.trellis/tasks/11-24-bot-only-handoffs/prd.md
.trellis/tasks/11-24-handoff-plain-language/design.md
.trellis/tasks/11-24-handoff-plain-language/implement.md
.trellis/tasks/11-24-handoff-plain-language/prd.md
.trellis/tasks/11-24-handoff-plain-language/research/verification.md
.trellis/tasks/11-24-task-blocked-artifacts/prd.md
.trellis/tasks/11-24-task-blocked-artifacts/report.md
.trellis/tasks/11-24-task-handoffs/prd.md
.trellis/tasks/11-24-task-interaction-flow/prd.md
.trellis/tasks/11-26-codex-local-access/design.md
.trellis/tasks/11-26-codex-local-access/implement.md
.trellis/tasks/11-26-codex-local-access/prd.md
.trellis/tasks/11-26-codex-local-access/report.md
.trellis/tasks/11-26-gpt-fast-mode/design.md
.trellis/tasks/11-26-gpt-fast-mode/implement.md
.trellis/tasks/11-26-gpt-fast-mode/prd.md
.trellis/tasks/11-26-gpt-fast-mode/verification.md
.trellis/tasks/11-26-task-assistant-handoff/design.md
.trellis/tasks/11-26-task-assistant-handoff/implement.md
.trellis/tasks/11-26-task-assistant-handoff/prd.md
.trellis/tasks/11-26-task-plan-questions/acceptance.md
.trellis/tasks/11-26-task-plan-questions/design.md
.trellis/tasks/11-26-task-plan-questions/implement.md
.trellis/tasks/11-26-task-plan-questions/prd.md
.trellis/tasks/11-26-task-requirement-status/prd.md
.trellis/tasks/11-26-task-requirement-status/verification.md
.trellis/tasks/11-27-agent-spec-governance/architecture-api-review.md
.trellis/tasks/11-27-agent-spec-governance/architecture-diagram-review.md
.trellis/tasks/11-27-agent-spec-governance/architecture-modules-review.md
.trellis/tasks/11-27-agent-spec-governance/architecture-review.md
.trellis/tasks/11-27-agent-spec-governance/prd.md
.trellis/tasks/11-27-agent-spec-governance/report.md
.trellis/tasks/11-27-execution-handoff/prd.md
.trellis/tasks/11-27-execution-handoff/report.md
.trellis/tasks/11-27-group-member-directory-constraint/prd.md
.trellis/tasks/11-27-group-member-directory-constraint/report.md
.trellis/tasks/11-27-task-reply-composer/prd.md
.trellis/tasks/11-27-task-reply-composer/report.md
.trellis/tasks/11-30-bot-handoff-profiles/prd.md
.trellis/tasks/11-30-bot-handoff-profiles/report.md
.trellis/tasks/11-30-group-history-first-paint/design.md
.trellis/tasks/11-30-group-history-first-paint/evidence/package-delivery.md
.trellis/tasks/11-30-group-history-first-paint/evidence/review.md
.trellis/tasks/11-30-group-history-first-paint/implement.md
.trellis/tasks/11-30-group-history-first-paint/prd.md
.trellis/tasks/11-30-group-history-first-paint/report.md
.trellis/tasks/11-30-group-task-archive-removal/delivery-42.md
.trellis/tasks/11-30-group-task-archive-removal/design.md
.trellis/tasks/11-30-group-task-archive-removal/implement.md
.trellis/tasks/11-30-group-task-archive-removal/implementation-2026-12-01.md
.trellis/tasks/11-30-group-task-archive-removal/prd.md
.trellis/tasks/11-30-group-task-archive-removal/report.md
.trellis/tasks/11-30-resume-blocked-tasks/prd.md
.trellis/tasks/11-30-resume-blocked-tasks/report.md
.trellis/tasks/11-30-role-definitions-settings/evidence/review.md
.trellis/tasks/11-30-role-definitions-settings/prd.md
.trellis/tasks/11-30-role-definitions-settings/report.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/design.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/assignment-history.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/checks.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/diagram-check.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/final-smoke.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/i1-baseline.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/independent-review.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/package-delivery.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/release-review-request.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/resource-cleanup.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/verification.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/implement.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/lifecycle-detail-adjustment.md
.trellis/tasks/11-30-task-lifecycle-role-plugins/prd.md
.trellis/tasks/12-01-bot-capability-description/delivery-44.md
.trellis/tasks/12-01-bot-capability-description/prd.md
.trellis/tasks/12-01-bot-capability-description/report.md
.trellis/tasks/12-01-merge-dev-package/delivery-41.md
.trellis/tasks/12-01-merge-dev-package/delivery-45.md
.trellis/tasks/12-01-merge-dev-package/evidence/independent-review.md
.trellis/tasks/12-01-merge-dev-package/evidence/setup-notes.md
.trellis/tasks/12-01-merge-dev-package/prd.md
.trellis/tasks/12-01-merge-dev-package/report.md
.trellis/tasks/12-01-project-documentation-audit/prd.md
.trellis/tasks/12-01-project-documentation-audit/report.md
.trellis/tasks/12-01-project-question-heading/prd.md
.trellis/tasks/12-01-requirement-version-content/prd.md
.trellis/tasks/12-01-requirement-version-content/verification.md
.trellis/tasks/12-01-role-definitions-ui/evidence-shared/independent-review.md
.trellis/tasks/12-01-role-definitions-ui/evidence/independent-review.md
.trellis/tasks/12-01-role-definitions-ui/prd.md
.trellis/tasks/12-01-role-definitions-ui/report.md
.trellis/tasks/12-01-role-definitions-ui/verification-0.3.10.43.md
.trellis/tasks/12-01-task-flow-reliability/delivery-46.md
.trellis/tasks/12-01-task-flow-reliability/implement.md
.trellis/tasks/12-01-task-flow-reliability/prd.md
.trellis/tasks/12-01-task-flow-reliability/verification.md
.trellis/tasks/archive/2026-11/11-20-ds-bot-operator-doc/design.md
.trellis/tasks/archive/2026-11/11-20-ds-bot-operator-doc/implement.md
.trellis/tasks/archive/2026-11/11-20-ds-bot-operator-doc/prd.md
.trellis/tasks/archive/2026-11/11-20-ds-bot-operator-doc/report.md
.trellis/tasks/archive/2026-11/11-20-engineering-team-onboarding/prd.md
.trellis/tasks/archive/2026-11/11-20-engineering-team-onboarding/report.md
.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/README.md
.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/design.md
.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/implement.md
.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/prd.md
.trellis/tasks/archive/2026-12/12-01-thinkrail-document-hierarchy/report.md
.trellis/workflow.md
.trellis/workspace/index.md
.trellis/workspace/wangliangbj01/index.md
.trellis/workspace/wangliangbj01/journal-1.md
```

</details>

<details>
<summary>browser-plugins（1 份）</summary>

```text
browser-plugins/README.md
```

</details>

<details>
<summary>docs（54 份）</summary>

```text
docs/README.md
docs/bot-and-group-writing.zh.md
docs/bot-role-handbook.zh.md
docs/bot-role-profiles.zh.md
docs/bot-task-workflow.zh.md
docs/design/ui-standard.md
docs/dev/release-checklist.md
docs/group-task-routing.zh.md
docs/jiagou.md
docs/known-issues.md
docs/known-issues.zh.md
docs/plans/2026-10-07-group-chat.md
docs/plans/2026-10-07-roles-and-permissions.md
docs/plans/2026-10-08-browser-and-secrets.md
docs/plans/2026-10-09-context-and-memory.md
docs/plans/2026-10-10-bot-runtime.md
docs/plans/2026-10-13-dsh-concessions.md
docs/plans/2026-10-16-bot-handoffs.md
docs/plans/2026-10-16-long-messages.md
docs/plans/2026-10-20-widget-views.md
docs/plans/2026-10-21-browser-plugins.md
docs/plans/2026-10-21-btw.md
docs/plans/2026-10-22-message-layout.md
docs/plans/2026-10-23-avatar-library.md
docs/plans/2026-10-27-agents-md-upkeep.md
docs/plans/2026-10-27-office-documents.md
docs/plans/2026-10-27-private-bots.md
docs/plans/2026-11-01-group-goal.md
docs/plans/2026-11-01-memory-restore.md
docs/plans/2026-11-04-computer-use.md
docs/plans/2026-11-04-connectors.md
docs/plans/2026-11-04-im.md
docs/plans/2026-11-04-local-agents.md
docs/plans/2026-11-04-sidebar-sections.md
docs/plans/2026-11-09-memory-layers.md
docs/plans/2026-11-10-group-todos.md
docs/plans/2026-11-10-message-ledger.md
docs/plans/2026-11-12-encrypted-secrets.md
docs/plans/2026-11-12-group-changes.md
docs/plans/2026-11-12-group-task-board.md
docs/plans/2026-11-13-bot-models.md
docs/plans/2026-11-13-bot-slash-commands.md
docs/plans/2026-11-13-long-reply-reading.md
docs/plans/2026-11-13-parallel-sessions.md
docs/plans/2026-11-14-search-summaries.md
docs/plans/2026-11-19-project-task-dispatch.md
docs/plans/2026-11-19-team-sqlite-storage.md
docs/plans/2026-11-21-async-dev-integration.md
docs/plans/2026-11-26-backdoor.md
docs/plans/2026-11-26-gpt-fast-mode.md
docs/plans/2026-11-30-group-roles-and-prompts-requirements.md
docs/plans/2026-11-30-task-lifecycle-role-plugins.md
docs/plans/README.md
docs/vision.zh.md
```

</details>

<details>
<summary>ds-bot（5 份）</summary>

```text
ds-bot/README.md
ds-bot/src/host/skills/goal-grill/SKILL.md
ds-bot/src/host/skills/report-ds-bot-issue/SKILL.md
ds-bot/src/office/skills/office-tools/SKILL.md
ds-bot/src/office/skills/office/SKILL.md
```

</details>

<details>
<summary>scripts（52 份）</summary>

```text
scripts/upstream-sync/README.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/.agents/skills/sync-upstream/SKILL.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/.agents/skills/sync-upstream/references/verification.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/.github/pull_request_template.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/AGENTS.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/CONTRIBUTING.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/CONTRIBUTING.zh.md
scripts/upstream-sync/backups/2026-11-26-154644-before-dev-tools-integration/files/upstream-changelog.md
scripts/upstream-sync/docs/upstream-remaining-review.md
scripts/upstream-sync/plans/2026-11-25-local-upstream-decisions.md
scripts/upstream-sync/plans/2026-11-26-upstream-catalog.md
scripts/upstream-sync/references/community-designs.md
scripts/upstream-sync/references/verification.md
scripts/upstream-sync/reviews/2026-11-26-project-questions-2014.md
scripts/upstream-sync/reviews/2026-11-26-upstream-2028-implementation.md
scripts/upstream-sync/reviews/2026-11-26-upstream-2028-review.md
scripts/upstream-sync/reviews/2026-11-26-upstream-2130-complete-flow.md
scripts/upstream-sync/reviews/2026-11-26-upstream-2130-implementation.md
scripts/upstream-sync/reviews/2026-11-26-upstream-catalog-times.md
scripts/upstream-sync/reviews/2026-11-26-upstream-community-implementation.md
scripts/upstream-sync/reviews/2026-11-26-upstream-directory.md
scripts/upstream-sync/reviews/2026-11-26-upstream-incremental.md
scripts/upstream-sync/reviews/2026-11-26-upstream-tools-dev.md
scripts/upstream-sync/reviews/2026-11-26-upstream-weight-help.md
scripts/upstream-sync/reviews/2026-11-29-upstream-capture.md
scripts/upstream-sync/reviews/2026-11-29-upstream-review.md
scripts/upstream-sync/tasks/11-24-sync-upstream-1124/prd.md
scripts/upstream-sync/tasks/11-24-sync-upstream-1124/report.md
scripts/upstream-sync/tasks/11-25-sync-upstream-1125/prd.md
scripts/upstream-sync/tasks/11-25-sync-upstream-1125/report.md
scripts/upstream-sync/tasks/11-25-upstream-local-decisions/acceptance.md
scripts/upstream-sync/tasks/11-25-upstream-local-decisions/prd.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/acceptance.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/design.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/implement.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/prd.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/prototype/brief.md
scripts/upstream-sync/tasks/11-26-upstream-2028-catalog/verification.md
scripts/upstream-sync/tasks/11-26-upstream-2130-complete/acceptance.md
scripts/upstream-sync/tasks/11-26-upstream-2130-complete/design.md
scripts/upstream-sync/tasks/11-26-upstream-2130-complete/implement.md
scripts/upstream-sync/tasks/11-26-upstream-2130-complete/prd.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/acceptance.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/design.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/implement.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/prd.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/prototype/brief.md
scripts/upstream-sync/tasks/11-26-upstream-community-design/verification.md
scripts/upstream-sync/tasks/2026-12-01-think-content/README.md
scripts/upstream-sync/tasks/2026-12-01-think-content/prd.md
scripts/upstream-sync/tasks/2026-12-01-think-content/verification.md
scripts/upstream-sync/upstream-changelog.md
```

</details>

<details>
<summary>specs（76 份）</summary>

```text
specs/README.md
specs/adr/2026-12-01-thinkrail-document-hierarchy.md
specs/adr/README.md
specs/architecture.md
specs/architecture/README.md
specs/code-structure.md
specs/database-design.md
specs/database-tables.md
specs/database.md
specs/design-ui.md
specs/development.md
specs/features/README.md
specs/features/capabilities/2026-10-08-browser-and-secrets.md
specs/features/capabilities/2026-10-21-browser-plugins.md
specs/features/capabilities/2026-10-27-office-documents.md
specs/features/capabilities/2026-11-04-computer-use.md
specs/features/capabilities/2026-11-04-connectors.md
specs/features/capabilities/2026-11-04-im.md
specs/features/capabilities/2026-11-04-local-agents.md
specs/features/capabilities/2026-11-12-encrypted-secrets.md
specs/features/capabilities/2026-11-14-search-summaries.md
specs/features/capabilities/2026-11-26-gpt-fast-mode.md
specs/features/capabilities/README.md
specs/features/collaboration/2026-10-07-group-chat.md
specs/features/collaboration/2026-10-16-bot-handoffs.md
specs/features/collaboration/2026-11-01-group-goal.md
specs/features/collaboration/2026-11-10-group-todos.md
specs/features/collaboration/2026-11-10-message-ledger.md
specs/features/collaboration/2026-11-12-group-changes.md
specs/features/collaboration/2026-11-12-group-task-board.md
specs/features/collaboration/README.md
specs/features/context/2026-10-09-context-and-memory.md
specs/features/context/2026-11-01-memory-restore.md
specs/features/context/2026-11-09-memory-layers.md
specs/features/context/README.md
specs/features/engineering/2026-10-13-dsh-concessions.md
specs/features/engineering/2026-10-27-agents-md-upkeep.md
specs/features/engineering/2026-11-19-team-sqlite-storage.md
specs/features/engineering/2026-11-21-async-dev-integration.md
specs/features/engineering/2026-11-26-backdoor.md
specs/features/engineering/README.md
specs/features/interface/2026-10-16-long-messages.md
specs/features/interface/2026-10-20-widget-views.md
specs/features/interface/2026-10-21-btw.md
specs/features/interface/2026-10-22-message-layout.md
specs/features/interface/2026-11-04-sidebar-sections.md
specs/features/interface/2026-11-13-bot-slash-commands.md
specs/features/interface/2026-11-13-long-reply-reading.md
specs/features/interface/README.md
specs/features/tasks/2026-11-19-project-task-dispatch.md
specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md
specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md
specs/features/tasks/2026-12-01-task-flow-reliability.md
specs/features/tasks/README.md
specs/features/team/2026-10-07-roles-and-permissions.md
specs/features/team/2026-10-10-bot-runtime.md
specs/features/team/2026-10-23-avatar-library.md
specs/features/team/2026-10-27-private-bots.md
specs/features/team/2026-11-13-bot-models.md
specs/features/team/2026-11-13-parallel-sessions.md
specs/features/team/README.md
specs/git.md
specs/goal-and-requirements.md
specs/ideas/2026-11-28-bot-capability-group-routing.md
specs/ideas/2026-12-01-multi-project-bot-collaboration.md
specs/ideas/README.md
specs/implementation-comparison.md
specs/project-understanding.md
specs/release.md
specs/runtime-flows.md
specs/standards/README.md
specs/task-roles.md
specs/tasks/README.md
specs/thinkrail.md
specs/tools.md
specs/upstream.md
```

</details>

<details>
<summary>项目根目录（9 份）</summary>

```text
AGENTS.md
CHANGELOG.md
CONTRIBUTING.md
CONTRIBUTING.zh.md
PRODUCT.md
README.md
README.zh.md
SECURITY_MODEL.md
local-changelog.md
```

</details>
