---
id: "dsbot-source-scripts-upstream-sync-reviews-2026-11-26-upstream-weight-help"
type: "verification-report"
title: "权重说明交付回执"
status: "draft"
parent: "dsbot-docs-tasks"
---
# 权重说明交付回执

记录时间：2026-11-26T14:59:55+08:00。独立分支`chore/upstream-weight-help`，基线`ea48db06`，已独立验收的实现候选`6d273daf`。未合回dev，其提交与原有已跟踪差异保持原样。

1. 社区表头、PR表头和最低/最高权重筛选四处增加圆圈问号，支持悬停、键盘聚焦与点击查看。Esc、外部点击与焦点移出关闭；与原依赖组帮助互斥，窄屏内可滚动阅读。
2. 说明现有PR权重由同步评审者综合判断（可由AI辅助），范围1–10，没有自动公式；列出严重性、本地相关性、影响场景及依赖价值，提供分档参考与高分暂缓例子。历史分数未重算。社区主题取关联实现PR最高分，无关联时1分仅占位。README和skill同步维护口径。
3. 真实浏览器通过四入口、口径内容、hover/focus/click、Esc/外部关闭、双帮助互斥和390px窄屏布局检查；页面无脚本错误。JS语法、skill结构与Git差异格式检查通过，独立只读复核通过。后端/数据层无变化，复用既有验证，不重复34项后端回归。
4. 交付服务4179已切换到本分支，HTTP确认HTML与JS逐字匹配候选。4185预览和上一版自有服务已停止，浏览器脚本与Chrome临时进程/目录已核实清理。日用DSH未被停止或重启；插件包不变，无需重装。

[浏览器证据](evidence/2026-11-26-upstream-weight-help.json) · [实际界面](evidence/2026-11-26-upstream-weight-help.png) · [管理页](http://127.0.0.1:4179/?view=prs)
