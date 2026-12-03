---
id: "dsbot-source-trellis-tasks-11-26-task-requirement-status-verification"
type: "verification-report"
title: "需求版本与手动状态修改验收回执"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-26-task-requirement-status-prd"
---
# 需求版本与手动状态修改验收回执

代码候选：`b213a56ed3043e665a114ef74dd34ff15bd519c5`，分支 `feat/task-requirement-status`。2026-11-26 独立测试者只读复核通过；本回执仅记录已核实范围，用户验收由用户判断。候选保留在功能分支，未合入 dev，未安装、发布，也未改日用数据。

| 编号 | 实际观察与结论 | 证据 |
|---|---|---|
| O1 | 用户原文为 v1，管理员整理为 v2，再编辑为 v3；重复保存同内容及仅改计划不增需求版本，历史版本无编辑按钮。通过。 | 管理员 plan、delegate、重复保存与新派工需求版本单测；隔离服务页面实测 v1/v2/v3 切换与只读历史。 |
| O2 | sentence_score 原卡 `535473c9-7126-41a3-827b-6eb66c8bb570` 原文来自 #176，持久需求快照数为 0；只读用候选逻辑恢复后当前版本为 v2，v1 原文逐字一致，现有需求仍为四条。通过。 | 指定原卡的 SQLite 只读字段和关联群消息；`requirementHistory` 纯读取核对，无正式数据写入。计划 v2 的原因仅为修正调查节点类型，需求版本与其独立。无法恢复的中间编辑次数不推测。 |
| O3 | 状态区位于分支与工作树后；当前 blocked/failed 可编辑，active 不可编辑，只读宿主隐藏编辑入口。通过。 | 实际页面与组件测试；[编辑界面](evidence/status-edit.png)。 |
| O4 | 空原因不能保存，取消不写入；失败保留草稿；保存成功后有反馈及原因历史，页面刷新和服务重启回读均保留。通过。 | 浏览器真实保存、取消、刷新；后端重启和旧请求拒绝测试；[保存结果](evidence/status-saved.png)。 |
| O5 | 手动更正不改派工、结果、原始阻塞证据，也不启停 Bot；数据库锁失败回滚全部修改。完成主卡在同一事务同步子卡和孙卡，取消不级联；后续执行推进恢复自动状态并保留手动历史。通过。 | 新增有计划卡完成与取消的 2 项测试；tasks + group-work 共 184/184 通过，独立测试者复核保存事务、状态投影和级联。 |

相关检查：独立测试者首次执行任务、交接、详情、状态编辑器五个测试文件，204/204 通过；新增关联同步补丁后，复跑受影响 tasks + group-work，184/184 通过，其他有效证据复用。另有按群 SQLite 存储的 7 项回归通过。客户端生成文件一致性、184 个接口文档覆盖检查、`git diff --check` 均通过。lint 退出 0，仅有仓库已有警告。

隔离模拟模型冒烟为 56/57 通过。失败项为 `Writer condensed in place, not switched: Writer switched (3 -> 4 earlier parts)`；当前基线的 `local-changelog.md` 和 `upstream-changelog.md` 已记录相同条件下的同一失败。本次没有修改会话压缩逻辑，该问题仍未解决。

页面验证使用本功能工作树的构建产物、隔离 DSH 服务和专用样本卡。宿主采用本机已安装的 DSH CLI，测试模型为仓库 mock；浏览器启用系统的 reduced-motion 偏好。截图只覆盖实际控件和目标值。页面证据对应的客户端与最终候选一致，后续补丁仅涉及主卡完成时的服务端关联同步，已由独立回归覆盖。

资源清理已核实：本次 web/mock 进程组、页面脚本、浏览器均已退出，3196/8896 无监听，Chrome 临时克隆目录前后差异为 0，原有两个克隆保留；隔离测试数据目录已删除。执行日志和脚本留在工作树被忽略的 `.playwright-mcp/task-requirement-status/`，便于本地追溯。
