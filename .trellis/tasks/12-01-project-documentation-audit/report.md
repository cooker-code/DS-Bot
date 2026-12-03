---
id: dsbot-report-project-documentation-audit
type: verification-report
title: 项目文档归位与源码核验回执
status: draft
parent: dsbot-task-project-documentation-audit
references: [dsbot-project-understanding, dsbot-features, dsbot-runtime-flows, dsbot-database-design, dsbot-code-structure, dsbot-architecture, dsbot-implementation-comparison]
---

# 项目文档归位与源码核验回执

2026-12-01，本轮完成长期技术文档归位、主调用链静态核验、当前团队数据库建模说明、代码职责及目录规则整理。交付入口为 [specs/README.md](../../../specs/README.md)。本回执记录本轮实际范围，不将文档生成或静态检查等同于功能运行通过、独立审核或用户验收。

## 1. 按用户四项要求交付

| 要求 | 已交付结果 | 证据与边界 |
| --- | --- | --- |
| ThinkRail 文档、清晰功能、源码核验与图解 | 新增项目主线、功能对照及运行流程；41 份详细设计按七类归入 specs/features；同步目标、目录、ThinkRail、技能与 Trellis 导航 | 每份迁移正文和已有 YAML 字段完整比较；新增阅读边界提示、相对链接调整。旧址只作导航，439 个原章节锚点均有入口。 |
| 数据库设计及 ER 图 | 当前分库拓扑、任务计划／执行／角色 ER、事务与模式演进、完整团队表和字段字典 | 直接执行仓库 DDL 到内存，3 种库、28 张表、341 字段；23 条图中物理 ER 边分别对应实际 FK。跨库逻辑引用单独表示。 |
| 代码结构说明 | plugin/package/runtime 装配、host/client/shared/office/browser-plugins、模块职责和按需求阅读路径 | 依据实际入口及调用方；明确 rt 动态挂接和 MODULES 顺序，不把模块、会话及进程混同。 |
| 项目结构与文件归属 | 更新目录树、长期设计、源码、测试、工具、生成物、任务证据与本地数据的放置表 | 根目录不新增通用收纳区；specs 维护长期技术真值，任务记录与上游专项材料分别留在原归属。 |

## 2. 文档、迁移与规格关系检查

- [document-checks.json](evidence/document-checks.json)：使用项目现有 `yaml` 解析器检查合法 YAML、必需身份、唯一 ID、关系目标、父级环、技能 name/description、本地路径及 Markdown 锚点；结果中 failures 为空。计数以该文件为准，包含本回执。
- [design-migration.json](evidence/design-migration.json)：41 份旧／新路径、稳定 ID、正文完整性及已有元数据保留记录。`verify-docs.mjs` 从 Git 原文重新推导相对链接后，逐份比较完整正文，检查原章节锚点仍可访问。
- 新建的当前技术正文未保留待填写模板。原设计中的计划和历史验收原样保留，且明确不作为本轮运行结果。
- 初次文档归档阶段 `git diff --check` 通过，没有运行应用构建、单元测试或冒烟。用户追加代码逻辑对比后执行了第 6 节的针对性检查，不能把两个阶段混为同一验证范围。
- skill-creator 自带 Python 校验器因缺少 PyYAML 无法启动；未安装或改动全局依赖，改用上述已安装 YAML 解析器检查实际技能字段与全部链接。

## 3. 数据库检查

[schema-snapshot.json](evidence/schema-snapshot.json) 保存执行 DDL 后的实际列、外键及索引结构；[er-edge-checks.json](evidence/er-edge-checks.json) 保存图边与真实 FK 的对照。内存库的 integrity_check 为 ok，foreign_key_check 为空。

这证明新库结构能够由当前仓库 DDL 构造、字段与 ER 边有依据；不证明含真实数据的升级、并发写入、投递恢复或日用团队数据完整性。本轮没有打开日用数据库、读取凭证或启动 DSH。

## 4. 图解渲染与自读

使用本机已有 mmdc 11.12.0／Puppeteer 和缓存的 Chrome for Testing，成功渲染 20 张图，其中本轮新增 13 张，原详细设计保留 7 张。源图保存在 Markdown；[渲染记录](evidence/diagram-rendering.json)和 [PNG 检查图](evidence/diagrams/)留在本任务证据目录，避免同一份技术正文出现两种真值。

自读时逐张打开本轮新增图，只凭成图复述下列问题；检查了标签、箭头、条件和阅读方向。根据观察拆开了远端模型／存储全景与本地 CLI 通信图，补齐用户终验等待分支，并以并行区标明送达回执与成员开工不保证先后。

| 图 | 只凭图应能回答的问题 | 本轮观察 |
| --- | --- | --- |
| 项目主线 | 一项需求的正式结果回到哪里？记忆和能力支持谁？ | 原卡保存正式事实，会话执行，支持能力不替代验收。 |
| 插件装配 | 源码、生成物和宿主 API 分别是什么？ | plugin 动态导入 runtime；client／office 构建方向清楚。 |
| 运行边界两图 | 哪些是宿主组件，哪个才是 CLI 进程？ | 明确标注 DSH 环境与外部执行端，工具经桥回宿主。 |
| 用户输入时序 | 输入通过谁进入会话？团队状态如何刷新？ | HTTP send 和宿主会话服务区分，state 轮询单独表达。 |
| 新旧任务分界 | 派工后谁负责消息投递？ | 新卡自动投递，旧卡显式投递，未合并成单一协议。 |
| 自动派工时序 | 哪些步骤先保存？送达不确定后怎么办？ | 保存 round／delivery 后投递；不确定结果保存 issue，不能换 ID 盲重派。 |
| 阶段完成 | 测试／集成不适用、问题和用户终验怎样影响整体？ | 明确政策理由、等待、用户退回和回到原卡的路径。 |
| 业务保存时序 | 小范围增量与整套发布的分界在哪里？ | 八群阈值、群集合变化、事务与回读均可定位。 |
| 数据拓扑及三张 ER | 哪些是物理 FK，哪些是跨库关系？ | 跨库引用画虚线并有标签；ER 只画真实声明，省略边另有说明。 |

这是本机 Mermaid 的成图自读；没有把它宣称为 ThinkRail 面板逐页验收。原详细设计的 7 张图仅完成渲染检查，其历史行为仍按原记录解释。

## 5. 资源、已有改动与待用户审阅项

渲染使用独立临时 profile，不连接用户浏览器。每次 mmdc 结束后核实本次 profile 相关进程为空，再清理本次 profile；最终渲染记录中的 owned_processes_remaining 为空、scratch_removed 为 true。没有启动业务服务、浏览器调试服务或模型调用；没有清理其他任务资源。

已有 `specs/development.md` 的审查元数据保留，本轮不改其正文；上游 think-content 任务和其他并行写入不属于本次改写。未提交、推送、安装或发布。主插件与浏览器插件业务源码未搬移、未改变运行逻辑。

新整理文档保持 draft。源码事实与建议已分开：项目下一阶段建议优先验证真实需求的完整交付和统一可见事实；是否采纳这条优先级由维护者决定。`index.js` 的旧 JSON／单会话注释和 Trellis 其余空模板已明确记录为理解风险，本轮没有将它们误当成现行架构依据，也没有为文档整理擅自做业务重构。

## 6. 用户追加：文档与当前代码逻辑对比

用户追问“这些文档你都验证过么，和现在的代码逻辑需要做个对比”。追加交付为 [implementation-comparison.md](../../../specs/implementation-comparison.md)：41 份设计逐份记录主路径、对应源码、明确差异及未验证边界，并复核 6 份当前导览。不是逐项运行全部历史设计的验收清单。

主要发现包括群 @ 的发送路径差异、旧项目任务描述与新合同不一致、上下文固定检查上限、异步 dev 集成方案与当前入口不同、缺 key 团队首选模型的底层创建例外，以及物理存储／IM 群视图等描述过时。保留原设计正文与历史验证，没有把代码现状直接改写为维护者的新决定。

### 6.1 行为检查

- [semantic-targeted-tests.tap](evidence/semantic-targeted-tests.tap)：14 个群展示／点名用例及 1 个已有缺 key 默认回退用例通过；Node 另计一个未匹配用例文件的文件级成功，报告 16 项、0 失败。steward 的具体阈值由下一项模块调用直接核实，不用文件级记录冒充用例通过。
- [semantic-probes.json](evidence/semantic-probes.json)：[semantic-probes.mjs](semantic-probes.mjs)直接导入实际模块，使用假模型目录与内存状态；确认 380,000 默认检查上限、defaultBotModel 的缺 key 首选例外，以及关联子卡不会自动完成。没有网络、团队数据或磁盘业务写入。
- [goal-routing-test.tap](evidence/goal-routing-test.tap)：Goal 当前轮次的管理员最终回复 @ 成员仍会调用的 1 个用例通过。该反证补齐 memberTurn／callFrom 分支，已纠正初查仅依据 openingCall 得出的过度概括。最终文档明确普通帖子／迟到文字与当前轮次正常最终回复的不同。
- 测试桩存在 workspaceRegistry／作用域工具注册缺失的 warn，未把测试结果当作真实 DSH 完整服务、真实模型或日用验收。未运行全仓回归，未触发真实集成。

### 6.2 文档与图解检查

[semantic-coverage.json](evidence/semantic-coverage.json)由对照表抽取 41 行，与原迁移清单逐份一一核对，无遗漏或重复。这只是覆盖记录的结构检查，正文正确性仍由源码分支阅读及上述反例提供依据。文档身份、关系、路径、锚点及 41 份迁移正文再次检查，结果以 [document-checks.json](evidence/document-checks.json)为准。

本页引用的新增“群 @ 路由分支”图由 render-diagrams.py 单独渲染为 [7-1.png](evidence/diagrams/7-1.png)。已只看成图自读：可以分别回答“当前轮次正常最终回复怎样调用”“普通帖子没有显式标记时怎样处理”“显式工具经什么协议调用”；箭头与条件紧邻对应分支。图不把 Goal 概括为失效。首次图在补充反证前生成，已用修正后图重新渲染并替换。

渲染记录保留前 20 张图，新增 1 张；新增渲染的自有进程已退出，profile 已删除，最终 scratch_removed 为 true、owned_processes_remaining 为空。使用 Chrome for Testing 而非系统 Chrome，没有创建用户日常浏览器克隆。所有新增文档保持 draft，业务问题没有在此次文档审查中擅自修复。
