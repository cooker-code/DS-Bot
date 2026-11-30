---
id: dsbot-adr
type: module-design
status: draft
title: 架构决策记录
parent: dsbot-architecture
tags: [adr, decisions]
---

# 架构决策记录

本目录保存已经形成、需要长期追溯的架构与工程决策。每份决策文档只记录一个决策，并保留背景、选项、结论、后果和适用状态。

决策文档使用唯一的 `id`，通过 `parent: dsbot-adr` 挂到本目录入口；尚未确认的判断保持 `status: draft`，已确认并仍有效的决策标为 `active`，被替代的决策标为 `deprecated`。
