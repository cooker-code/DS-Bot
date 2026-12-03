---
id: "dsbot-source-scripts-upstream-sync-tasks-11-25-upstream-local-decisions-acceptance"
type: "verification-report"
title: "独立只读验收回执"
status: "draft"
parent: "dsbot-source-scripts-upstream-sync-tasks-11-25-upstream-local-decisions-prd"
---
# 独立只读验收回执

日期：2026-11-25。测试者：本会话独立 acceptance agent。固定源码候选：44b3e7997772657e5a0ca1b8910b82c5f0ec83c8。结论：通过，可进入本次日用测试安装；用户验收仍由用户判断。

1. 协作工具复用works，正式card_round转原message_bot，未直接推进projectCards的提交/批准。先前指出的投递失败、dispatch来源、会话消失取消问题均已修复并有回归。
2. 关闭回执上限100；source/workAsker持久workProtocol，裁剪后仍拒绝协议晚到结果，旧的未标记handoff行为保留。120次裁剪样本实际通过。
3. 设置保留现有导航和表单，概览/搜索/预览定向通过；2006整体导航仍需讨论。
4. 报告固定cooker-code/DS-Bot，脱敏文本、一次确认、取消与fallback通过；图片手动附加，无真实公开发帖。

独立执行：本轮定向组合56/56，最后work-protocol15/15和生成一致性通过。主实施方随后补充legacy子handoff混用样本16/16，未改获验收源码。

主部署实际结果：候选专项163/163、关闭回执增量61/61；全量首跑3442项中3436通过，6项既有基线失败。57项冒烟56通过，既有原地压缩失败保留。SQLite私有副本、真实设置交互通过；web/desktop各176包文件一致。自建进程组、端口和临时浏览器均清理。日用运行加载未核实，未重启DSH。

原始日志在/tmp/ds-upstream-decisions-*；长期逐PR依据与版本回执见根目录upstream-changelog.md。
