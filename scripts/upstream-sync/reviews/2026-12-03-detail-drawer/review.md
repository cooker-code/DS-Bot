---
id: dsbot-upstream-detail-drawer-20261203
type: verification
title: 上游台账全宽表格与半屏详情验证
status: draft
parent: dsbot-source-scripts-upstream-sync-readme
references: [dsbot-upstream, dsbot-upstream-changelog, dsbot-upstream-table-sorting-20261203]
---

# 全宽表格与半屏详情

用户要求两张表充分利用内容区，点击后从右侧滑出50%宽度介绍功能或PR。本轮在既有独立工作树 `codex/upstream-table-sorting` 继续实现，保留上一轮逐列排序结果。主目录dev及其原有工作区/暂存区未改变；本轮不涉及DSH插件代码、打包或安装。

## 已核实结果

| 用户可见行为 | 实际检查结果 |
| --- | --- |
| 两表占满内容区 | 1233px窗口中，社区表和PR表均为1167px，内容容器1169px（边框占2px），无常驻详情空列。 |
| 桌面右侧50% | 面板616.5px／窗口1233px，使用原生dialog显示并隔离背景交互，标题和关闭按钮固定在顶部。 |
| 窄屏阅读 | 临时680px窗口中，面板680px；内容clientWidth和scrollWidth均679px，无面板内横向溢出。随后恢复用户原1233px视口。 |
| 关闭与定位 | Esc、关闭按钮、桌面外侧点击均关闭；第二页打开“隐私Bot”后关闭，仍为51–54／54，排序仍按上游变化时间降序，scrollY保持。 |
| 功能与PR互跳 | Classic设计→关联PR2937→PR选择表单→查看功能全貌均可用；URL在entry和#pr之间清除旧标识，刷新详情可恢复。 |
| 键盘 | Enter打开，Tab/Shift+Tab在面板内循环；PR末尾summary再Tab返回关闭按钮。普通关闭返回原按钮，跨视图后返回当前可见导航，避免聚焦hidden旧列表。 |
| 保存选择 | 共享SQLite一致性复制到临时隔离库，4182真实页面内将PR2937设为不需要并保存理由，重新打开及刷新均读回0。日用真实库前后逐项比较：全部采用结果/统计、来源、选择、理由和修订未变。 |

## 实现与独立复核

改动限于管理工具assets/index.html、app.js、style.css及说明/审计。两份详情内容移出原workspace，共用原生dialog；使用现有渲染函数和preference接口。入退场只改变transform，系统减少动态效果时跳过动画。关闭使在途详情请求过期；保存回调仅在原PR仍处于打开状态时刷新详情，避免关闭后自动重开。

独立只读审核review_client核对本轮markup、布局、入退场、reduced-motion分支、URL/互跳、选择表单、过期请求与焦点逻辑。发现的跨表关闭焦点缺口已修复并复核通过；浏览器发现的native Shift+Tab边界问题增加明确循环后，实际检查及独立源码复核通过。Node语法、唯一DOM ID、dialog初始关闭及git diff --check通过。

复用上一轮未改变的后台47项专项测试；本轮未修改后台查询、同步、SQLite结构或写接口。减少动态效果分支只做静态复核，未改变系统偏好进行实测。直接提交共用面板的分支做源码核对，日用来源当前无直接提交，因此未伪造日用条目。

## 数据与资源清理

隔离测试服务器PID28684已核实退出，专属SQLite副本目录已删除，临时浏览器标签已关闭；沿用用户原标签且未创建额外浏览器进程/克隆。用户页面4179服务保留供继续查看。事实、选择、候选文件哈希及清理核查见[verification.json](verification.json)，本轮开始前的日用台账状态见[data-before.json](data-before.json)。审计摘要更新前另作一致性备份，路径见verification。

结果已记录到本工作树upstream-changelog.md。代码未提交、合入dev或推送；这里记录自动与实际界面检查，用户体验验收由用户判断。
