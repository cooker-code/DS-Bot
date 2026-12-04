---
id: "dsbot-source-scripts-upstream-sync-readme"
type: "guide"
title: "上游更新台账"
status: "draft"
parent: "dsbot-docs-index"
---
# 上游更新台账

本目录集中管理同步上游仓库所需的全部工具和材料。技能入口仍在`.agents/skills/sync-upstream/SKILL.md`，以后新增同步相关文件都放在这里。页面和命令不会自动合代码、回滚插件或重启DSH。

| 内容 | 固定位置（相对仓库根目录） |
| --- | --- |
| 命令与预检 | `scripts/upstream-sync/upstream-catalog.py`、`preflight.py` |
| 网页与HTTP服务 | `scripts/upstream-sync/upstream_catalog/assets/`、`upstream_catalog/web.py` |
| SQLite主库 | **主工作目录**的`scripts/upstream-sync/upstream.sqlite3` |
| 一致性备份 | **主工作目录**的`scripts/upstream-sync/backups/` |
| 去重审计导出 | **本批工作树**的`scripts/upstream-sync/upstream-changelog.md` |
| 评估、设计、任务、验证 | 本目录下`docs/`、`plans/`、`tasks/`、`reviews/`与`references/` |

Git工作树清单的第一项是主工作目录，程序据此定位共享库。换同步分支/工作树仍使用同一份PR资料与用户选择，受Git管理的源码和导出则保留在各自工作树。主目录仍在dev时，仅写精确忽略的共享库和备份，不改dev代码或文档；SQLite与事务日志不提交。它与DSH团队数据库无关。历史回执保留执行当时的路径；当前命令和文档链接已迁移。

## 需求讨论与代码修改前的上游检索

项目级检索规范正文统一见 [specs/upstream.md](../../specs/upstream.md#需求讨论与代码修改前的上游检索)。本目录维护工具、台账、专项评估与操作说明；不再另存一份检索规则。

## 先读功能，再判断是否采用

页面新增“社区新功能与设计”和“PR采用清单”两个入口。没有指定PR链接时默认看社区功能；原#pr链接继续打开PR清单。社区按功能主题和无设计的单项变更显示用途、场景、变化摘要、上游阶段/证据/限制、本地相关实现PR状态及原因和完整解法，可按关键词、类型、阶段、相关实现PR状态、适用范围和上次有变化批次筛选。

设计原文及该PR设计差异均可本地阅读，并附固定版本GitHub原文与PR链接。设计整理PR另列，不把它的跳过当成本地功能不存在；后续综合设计也不冒充原PR补丁。未知阶段明确待核实，旧说明与新版源内容不匹配时标重审。未携带设计的新功能与修复仍可见。

首次从已缓存来源补齐设计用`community-sync`；它不fetch或改变采用状态。之后普通sync自动处理设计增量，待补设计说明返回pendingDesigns。上游阶段和PR四状态独立，不增加“部分采用”。完整命令及评估字段见[技能说明](references/community-designs.md)。

## 判断功能是否需要加入本地

PR表增加“本地同类功能”和“主要代码实现差异”。点击原有“上游合并时间”，右侧面板定位到该PR正文及讨论：展示作者、评论/评审类型、时间、代码路径/行号和上游原文链接。已有缓存直接读取；缺失时采集并存入SQLite，“刷新上游讨论”显式更新缓存。完整分页覆盖普通评论、reviews和代码行评论；读取失败保留旧缓存，缺缓存不显示为零讨论。讨论只读GitHub，页面不会向上游发评论。

功能等价性有五种说明：已有相同能力、已有相关能力仍有差异、尚无同类能力、本地不适用、待核实；与四种采用状态独立。详情分别给出本地实现、上游实现、代码差异和判断依据，已有证据可展开路径/符号/行号及片段，并链接固定上游文件和PR完整diff。没有足够代码证据的旧记录仍标待核实，不伪造已实现或未实现结论。

社区表保留上游实现阶段，相关PR横排显示上游链接、每项本地状态及不需要标记；“本地详情”在同一侧滑面板打开。新增本地同类功能列；设计整体不从一个PR已采用直接推断完整等价。

命令：`discussions 2028 2130`采集指定PR，`discussions --all`补齐未缓存项，`--refresh`重新核对已有缓存；`compare-annotate <PR> <JSON>`维护本地代码对比。两个扩展分别存于现有metadata表的pr_discussion/pr_comparison稳定键，保持schema版本、采用记录和用户选择不变。顶部覆盖信息单列讨论已缓存数和功能等价性分布，不能将其与原PR来源采集或已采用数量混为一谈。

## 全宽列表与右侧详情

两张表都占满内容区，列表旁不常驻空白详情列。点击功能名称或PR编号，从右侧滑出窗口50%宽度的详情；760px及以下使用全宽。面板分别显示功能设计或PR内容，保留原文、关联链接、具体差异、采用原因和选择表单；功能与PR互相跳转时复用同一面板。

面板内容独立滚动，顶部关闭按钮始终可见。关闭按钮、Esc和桌面面板外侧均可关闭；关闭保持原列表筛选、排序、页码和滚动位置，移除详情URL标识。Tab/Shift+Tab在面板内循环，关闭后焦点回到可见触发按钮；跨视图跳转后回到当前视图入口。系统开启减少动态效果时跳过滑动动画。URL含entry或#pr时，刷新仍打开相应详情。

## 打开页面

日常查看从项目主目录启动；导入与上游同步仍在本批专用工作树执行。首次导入使用已经完整盘点的固定终点，不把新的上游终点冒充已有覆盖范围。

```sh
python3 scripts/upstream-sync/upstream-catalog.py bootstrap
python3 scripts/upstream-sync/upstream-catalog.py serve --port 4179
```

终端返回本地URL、实际执行分支和数据库位置。浏览器打开`http://127.0.0.1:4179`，停止服务用该终端的Ctrl+C。无需安装第三方Python依赖。主目录在dev时可以运行serve查看和标记需要/不需要，选择直接保存到共享SQLite；来源抓取、评估和Markdown导出仍要求专用同步工作树。日常页面不向dev写审计记录，导出按钮不可用并提示通过同步技能执行。

主表新增“PR创建时间”和“同步时间”，均显示为Asia/Taipei。提交时间取GitHub创建PR时间（createdAt），同步时间取来源资料实际写入本台账的时间；仅修改选择或分析不刷新它，代码采用和安装时间另记。缺失显示“待补齐”，不拿合并时间替代。时间缓存在prs.upstream_json的createdAt/sourceSyncedAt字段，查询接口提供pr_created_at/synced_at；无需修改现有SQLite表结构。

主表显示SQLite中全部已采集PR及其功能说明和来源，详情提供场景、差异、方案、验证和历史。可组合筛选关键词/PR号、状态、我的选择、权重、依赖组、类型与需重审；默认状态→权重降序→PR号升序。时间按实际时刻比较时区，旧URL的sort=time仍表示本地评估更新时间。

两张表的每个表头都可点击排序，文字后显示 ↑↓：高亮箭头表示当前方向，再次点击同列切换方向；可用 Tab 聚焦、Enter 或空格操作。排序作用于全部筛选结果，再按每页50条分页；换排序回第一页，筛选和用户选择不变。PR表排序与上方“排序”“方向”控件联动，两张表各自的排序写入URL，刷新保留。

- PR表：编号按数值；功能作用按标题文本；采用结果升序为采用→需讨论→暂缓→跳过，同状态仍按权重降序；我的选择升序为需要→不需要→待评估；权重按数字；依赖组按Gxx编号；创建、合并、同步时间按实际时刻。日期和权重首次点击从高到低，其他列首次点击升序。
- 社区表：功能/用途按标题文本；上游阶段升序为已实现→进行中→设计/计划→已废除→待核实；本地相关实现PR按采用→需讨论→暂缓→跳过中最靠前的非零状态，同状态再按相关PR总数；权重按数字，上游变化时间按实际时刻。无关联PR的状态、缺失日期及待评分项始终排末尾。升降序都用稳定编号打破并列，分页不会随机重排。
- 旧链接保持原默认排序：PR的`sort=status`为状态→权重；`created/merged/time`未指定方向仍从新到旧，`time`仍表示本地评估更新时间；社区未选表头时保留待重审→权重的原优先顺序。新增PR来源同步时间排序键为`synced`，社区时间排序键为`changed`；API与CLI均接受`direction=asc|desc`。社区URL使用`community-sort`和`community-direction`，互不覆盖PR排序。

筛选框、表格和PR详情的依赖组统一显示“编号 · 中文名称”，例如“G01 · 测试基线、翻译与测试维护”和“G16 · 设置导航、搜索与组件入口”。中文名称直接取自scripts/upstream-sync/docs/upstream-remaining-review.md的分组标题，由/api/meta的groupNames提供；数据库及筛选参数仍使用Gxx。未分组显示“—”，缺少名称的编号明确显示“名称待补齐”。

“权重”旁的圆圈问号解释评分：PR的1–10分是同步评审者综合判断（可由AI辅助）的本地采用优先级，当前没有自动计算公式。综合严重性、本地相关性、常用场景影响与依赖价值判断，分数越高越值得优先评估；分档为9–10关键可靠性/核心流程、7–8重要修复/增强、5–6常规体验/效率、3–4低频/维护、1–2低相关/排除范围。分档用于理解和后续评审，历史分数未重新计算。高分不代表能直接合入，需结合状态、差异和验证判断。社区设计主题取关联实现PR最高分，无关联PR时1分是占位。社区表头、PR表头和最低/最高筛选均可悬停、点击或键盘聚焦查看，Esc/点击外部关闭。

“依赖组”将同一功能、需要配套适配或验证的PR归到一组，用于安排处理顺序；例如G16为设置导航、搜索与组件入口。同组不表示必须全部合入，具体前置关系看每项PR的原因和完整解决方式。筛选栏与表格表头均有圆圈问号：悬停、点击或键盘聚焦可看说明，Esc或点击外部关闭。

“我的选择”保存待评估、需要、不需要以及理由，可以撤销。不需要项不会被下一次来源刷新覆盖或重新推荐；已安装代码仍保留真实采用结果。点击“导出本地审计记录”只更新当前同步分支的`scripts/upstream-sync/upstream-changelog.md`，不自动提交。若文件被其他会话改动，导出拒绝覆盖，先对账后再继续。

## 补齐历史时间

```sh
python3 scripts/upstream-sync/upstream-catalog.py metadata
```

需要可用且已登录的GitHub CLI（gh）。按最多50个PR一次读取GitHub官方GraphQL，核对仓库ID、PR号及URL；只补缺失的createdAt，重复运行零远程读取、不刷新时间。失败不补造时间；不改变状态、选择或完整盘点游标。bootstrap首次导入和sync新增来源同样缓存时间。

## 后续只补增量

```sh
python3 scripts/upstream-sync/upstream-catalog.py inspect
python3 scripts/upstream-sync/upstream-catalog.py list --q 设置
python3 scripts/upstream-sync/upstream-catalog.py show 2028
python3 scripts/upstream-sync/upstream-catalog.py sync --fetch --to upstream/dev
python3 scripts/upstream-sync/upstream-catalog.py reassess
```

`sync`的默认行为不联网；`--fetch`明确刷新上游。它只读取上次终点到指定终点的第一父链，缓存PR合入点、正文、改动路径和设计差异。同一SHA直接复用缓存；新区间失败不推进游标，失败批次保留原因。无变化不新增同步批次。上游历史不连续或来源地址不符时停止核对，不用全量重扫掩盖问题。

有新PR时，先补功能说明和本地判断，再推进完整盘点。未解释的条目显示待评估，不能因为已缓存代码而称为采用。按命令返回的`pendingAnalysis`更新对应PR：

```sh
python3 scripts/upstream-sync/upstream-catalog.py annotate 2028 scripts/upstream-sync/reviews/evidence/2026-11-26-upstream-2028-assessment.json
python3 scripts/upstream-sync/upstream-catalog.py sync --to upstream/dev
python3 scripts/upstream-sync/upstream-catalog.py export
```

评估JSON允许purpose、scenario、effect、category、status、weight、dependency_group、dependencies_json、reason、local_difference、solution、verification。采用必须有本次候选验证证据。状态仅采用、需讨论、暂缓、跳过；重复的相同评估不刷新时间或新增事件。直接提交以完整SHA缓存，命令`review-commit <SHA> <JSON文件>`登记功能/原因/方案/状态及采用证据；导出按SHA去重。

本地基线或未提交文件变化时，`reassess`只标记与缓存改动路径相交的PR，不把上游没有更新等同于本地仍兼容。用户标记不需要的项不进入重审建议。

## 备份与核查

```sh
python3 scripts/upstream-sync/upstream-catalog.py backup
python3 scripts/upstream-sync/upstream-catalog.py --help
```

备份通过SQLite一致性备份接口生成，不直接复制运行中的主文件。`--database`仅用于隔离临时验证库，日用库使用上述固定位置；程序拒绝给已有非台账数据库创建表。`inspect`不访问网络。详情中的原始来源、当前功能解释和历史部署证据分别显示；类型初值来自历史标题，完整评估可修订。

## 本地管理接口

| 请求 | 参数和结果含义 |
| --- | --- |
| GET /api/community | q、kind(design/pr)、stage、status(相关实现PR状态)、scope、recent、offset/limit；返回total、rows、designCount、standaloneCount、lastUpdate。阶段与本地状态分开。 |
| GET /api/design/id | 返回用途/场景/阶段依据/限制、本地注意事项、当前固定原文、实现PR与设计更新PR、版本列表；needs_review时effective_stage为待核实。 |
| GET /api/pr/N | 原字段保持，追加designs：包含固定原文、PR对应版本、change_kind及本地缓存全文。related明确为后续/关联设计，不能倒算到原补丁。 |

这些是独立管理工具的只读接口，DSH插件API不变。写选择和导出的原同源接口继续使用。首次升级schema v2应先备份、community-sync，再用本批或后继版本启动管理页；旧v1工具不支持新库。

本次完整结果见[实施回执](reviews/2026-11-26-upstream-community-implementation.md)。

## 台账覆盖与远端核对

顶部覆盖时间取完整盘点终点提交的时间，不是PR创建时间、缓存入库或管理页更新时间。远端核对保留独立的checkedAt/tip；只有来源、PR说明和设计评估完整后才推进checkpoint。未同步数量按checkpoint→最近核对tip的第一父链去重统计PR与直接提交，已缓存但未评估完整也属于未同步。零项只表示截至核对时间已登记完整，不承诺实时，也不表示功能已合入。未核对、网络失败或历史不连续时明确显示未知/异常，不用0代替未知。

```sh
python3 scripts/upstream-sync/upstream-catalog.py check-upstream
python3 scripts/upstream-sync/upstream-catalog.py list --sort created
python3 scripts/upstream-sync/upstream-catalog.py list --sort merged
```

check-upstream核对远端dev（缺少Git对象时获取），只保存观察，不推进完整盘点，不合并代码。只读页面与inspect不联网；常规sync --fetch也保存远端观察。GET /api/meta追加coverage；PR查询增加pr_merged_at（GitHub合并时间，缺失时回退固定合入提交时间），createdAt/sourceSyncedAt/updated_at含义不变。新增PR导出包含场景、本地差异、验证与用户选择，按仓库ID+PR号去重。

页面顶部直接显示上游仓库完整可点击地址，取自已确认来源的canonical_url；链接新窗口打开并带noopener。界面不展示本地/上游分支或含分支名的执行工作树，内部元信息仍用于写入保护。

## 下次打开管理页

在项目主工作目录运行：

```sh
python3 scripts/upstream-sync/upstream-catalog.py serve --port 4179
```

保持该终端运行，在浏览器打开 http://127.0.0.1:4179/ 。已有本项目服务运行时直接打开网址，无需再启动；端口冲突时保留原服务并选空闲端口。Ctrl+C停止自己启动的服务。此命令只启动本地管理页，不联网抓取或合并代码，也不调用模型。需要新增评估时执行sync-upstream技能，新批次默认从最新dev创建独立工作树。

## 资料采集、评估与导出分别表示什么

用户要求同步上游 GitHub 时，从专用工作树执行 `python3 scripts/upstream-sync/upstream-catalog.py sync --fetch --to upstream/dev`。这一步先把全部新增 PR 原文和时间、直接提交、功能/修复及设计正文/版本关系存入共享 SQLite；无需等待所有本地采用评估完成，页面即可阅读和筛选。`check-upstream` 只观察远端，不能代替采集。

顶部“上游资料已采集”要求完整采集成功标记与最近远端核对终点一致，且来源无缺口；旧缓存缺成功标记时显示采集终点待核实。“待完成本地评估”另列 PR 和设计数量，原有完整盘点终点不因此前移。尚未评估的新 PR 显示“来源已采集 · 尚未评估”和“待评分”；默认暂缓不表示已经确定有代码冲突。

右上角“审计记录：无待导出变更”仅表示没有待导出的台账变更；“导出本地审计记录”按钮只写本地 Markdown，不抓取 GitHub、不合并代码。采集/评估/导出各自报告结果，不再使用笼统的“同步记录已对齐”。用户“不需要”选择与既有采用记录始终保留。

PR 详情和社区单项详情可展开 GitHub 原文，设计详情可阅读固定版本的本地原文。没有 PR 的直接提交在社区内容来源中选择“直接提交”查看，不会被忽略。
