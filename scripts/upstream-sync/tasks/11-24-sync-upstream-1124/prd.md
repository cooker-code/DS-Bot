---
id: "dsbot-source-scripts-upstream-sync-tasks-11-24-sync-upstream-1124-prd"
type: "task-spec"
title: "11 月 24 日上游同步"
status: "draft"
parent: "dsbot-docs-tasks"
---
# 11 月 24 日上游同步

来源区间为 c08ca3ab..fb0d3c03，共 38 个 PR。以本地 ac9f8877 为比较基线。

1. 逐项记录状态、权重、本地差异及重审条件，按来源去重并记 Asia/Taipei 时间。
2. 说明新增 Bot 插件、审批预审和派活交卷设计，以及其他设计正文、索引的变化。
3. 在 macOS 插件范围内采用独立修复。保留本地 SQLite 写入、项目卡归属和历史会话语义。
4. 用定向测试、隔离冒烟和独立审查验收候选，合入 dev 后分配本地版本并核对日用安装内容。

无关联的 DS Bot 群任务卡，本次回执保存在此目录和 upstream-changelog.md。
