---
id: dsbot-upstream-decision-details-20261203
type: verification
title: PR讨论与本地功能代码对比验证
status: draft
parent: dsbot-source-scripts-upstream-sync-readme
references: [dsbot-upstream, dsbot-upstream-changelog, dsbot-upstream-detail-drawer-20261203]
---

# 帮助判断是否采用上游功能

用户要求PR表显示可点击的上游合并时间、本地同类功能和主要代码差异；社区功能显示上游阶段、并排的实现PR链接/各自本地状态与本地同类功能。本轮在现有独立工作树codex/upstream-table-sorting继续完成，未动dev或采用产品代码。

## 已核实结果

- PR表保留原合并时间，改为可点击并在50%侧滑详情定位到PR讨论。PR表11列、社区表6列，新列均支持升降序；表格继续全宽。
- 详情分开显示上游实现、本地实现、代码差异、判断依据/时间、路径/行号/符号及已有片段，链接固定上游主要代码文件和完整PR diff。实现文件优先对应证据文件，不让翻译文件挤掉主要逻辑。
- GitHub正文、普通评论、reviews、代码行评论完整分页读入后，才同事务保存pr_discussion稳定键。已有缓存不联网；用户显式刷新才重读；失败保留旧缓存，未采集与已采集零条明确区分。来源文本按textContent显示，不执行其中HTML/脚本。
- 真实页面#2028合并时间入口显示36条评论/评审/代码行讨论；其本地对比显示SettingsOverview/SettingsSearch/AppearancePreview和settings-discovery.js:97依据。“设置总控台”行并排显示#2027暂缓、#2028采用、#2006需讨论，均有GitHub链接和本地详情。
- 筛选不需要仍只出现#2039/#2042，保留其并行会话决定、原状态/理由。PR local/difference各双向以及社区local双向均实际点击验证。功能行→PR本地详情、关闭返回与半屏宽度沿用验证通过。

## 信息覆盖与边界

626项对比均保存在共享SQLite独立pr_comparison键，字段local/upstream/difference/basis齐全；证据不足不自动推断。相同57、相关126、尚无4、不适用90、待核实349。349表示功能等价性证据仍不足，不是349项PR漏采集，也不是宣称它们没有本地功能；既有采用评估和新等价性维度独立。代码证据复用前核对上一批686份主目录源码指纹均未变。数据快照见[comparison-assessments.json](comparison-assessments.json)。

本批只缓存4项讨论，其余点击时间后按需采集，或下次同步运行discussions --all补缺；没有声称626项讨论已经完整缓存。合并后新增/编辑讨论不一定伴随新Git提交，需要显式刷新，页面展示每PR实际采集时间。缓存只读GitHub，不向社区发消息。

独立只读审核review_client核对缓存原子性/分页、来源与写权限、排序/API/表格列数、抽屉/异步以及XSS边界通过。review_capabilities抽查事实分类，发现5处范围/已有能力误推，已修正后复核通过：1678/1712/1914/1945不适用、2102待核实。摘要改用最近一次评估正文，不再把旧审计拼接历史中的过时描述当当前结论。

## 检查与资源

专项全组54项通过，见[tests.log](tests.log)；新增HTTP缓存/同源/禁止dev采集检查后，新专项组8项通过，见[decision-tests.log](decision-tests.log)，合计55个不同用例已覆盖。Node语法与git diff --check通过。仅工具/API/数据扩展，不运行未受影响的DSH插件全量回归。

本轮无额外浏览器进程或克隆，沿用原标签。测试用例使用隔离临时库/HTTP端口，结束时关闭服务并join线程；命令进程已结束。替换本任务旧页面进程19038并确认退出，当前4179服务保留供用户查看，信息见[service.json](service.json)。未新建日用SQLite；共享库仍位于主目录scripts/upstream-sync/upstream.sqlite3。写扩展元数据前的一致性备份见[backup.json](backup.json)。

采用/来源/偏好与本轮开始快照逐项一致，主目录dev引用与原工作区/暂存区指纹保持。事实与候选哈希见[verification.json](verification.json)。同步技能和工具说明记录字段、增量/刷新方式与未知边界，审计同批只保留一段；未提交、合并或推送。用户体验验收由用户判断。
