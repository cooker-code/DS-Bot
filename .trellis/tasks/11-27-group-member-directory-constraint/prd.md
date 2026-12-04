---
id: "dsbot-source-trellis-tasks-11-27-group-member-directory-constraint-prd"
type: "task-spec"
title: "修复群成员退出时的目录约束错误"
status: "draft"
parent: "dsbot-tasks-trellis"
---
# 修复群成员退出时的目录约束错误

用户在数据开发群的群设置遇到 `room_member_settings` 的目录规则 CHECK 约束错误。诊断记录显示该错误也阻断后续群消息保存。日用库只读完整性核查正常。

## 验收条件

1. 通过群设置移除有目录覆盖的成员能够保存，退出时清除本群的目录和模型覆盖；有无群成员会话均生效。
2. 重新加入成员时从继承开始，其他成员、其他群和 Bot 默认设置保留。
3. 删除有群内覆盖的 Bot 能保存，清除其所在群的成员设置。
4. 后续群设置仍能保存；隔离回归、存储测试及宿主冒烟通过，清理本次启动的进程。

## 变更边界

在 `store.js` 的 `dropGroupSession` 退出清理入口修复，补充 `work-dir.test.js` 的 API 到实际 SQLite 回归和团队设置接口说明。保持数据库约束及既有目录选择行为，不改 DSH、不写日用数据库。本次未授权集成、安装或发布。

基线为本地 `dev@39e3cdcb`，比 `origin/dev` 多 14 条已存在的提交；保留该历史和主目录所有未提交内容。工作树为 `fix/group-member-directory-constraint`。

## 上游检索

检索本地上游台账、`upstream-changelog.md`，并核对 `upstream/dev@cc46d679af85eeba76855fc56c57785582ec1b1a` 的设计索引、Bot 运行配置和 `store.js` 近期提交。上游团队仍保存为 JSON，本地按群拆库与显式成员覆盖没有可直接复用的修复。
