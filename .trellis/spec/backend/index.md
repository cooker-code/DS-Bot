---
id: trellis-spec-backend
type: module-design
status: draft
title: Backend 开发指南
parent: dsbot-architecture
tags: [trellis, spec, backend]
---

# Backend 开发指南

> 本项目 Backend 开发的最佳实践。

---

## 概览

本目录用于 Trellis 上下文发现。开发前先读[项目目录](../../../specs/architecture.md)、[数据库与 API 规范](../../../specs/database.md)及[开发验收规范](../../../specs/development.md)。下表尚未填写的模板不代表已经形成项目约定。

---

## 指南索引

| 指南 | 说明 | 状态 |
|------|------|------|
| [目录结构](./directory-structure.md) | 模块组织与文件布局 | 待填写 |
| [数据库指南](./database-guidelines.md) | 原生 SQLite、API 写入、锁、升级及离线维护；正文在 specs/database.md | 已归位 |
| [错误处理](./error-handling.md) | 错误类型、处理策略 | 待填写 |
| [质量指南](./quality-guidelines.md) | 代码标准、禁止模式 | 待填写 |
| [日志指南](./logging-guidelines.md) | 结构化日志、日志级别 | 待填写 |
| [项目卡交接](./project-handoffs.md) | 接单持久化、管理员扫描、原卡重试及正式开工证据 | 已核实 |

---

## 如何填写这些指南

对于每个指南文件：

1. 记录项目的**实际约定**（而不是理想状态）
2. 包含代码库中的**代码示例**
3. 列出**禁止模式**并说明原因
4. 补充团队遇到过的**常见错误**

目标是帮助 AI assistant 和新成员理解你的项目如何运作。

---

**语言**：所有文档都应使用**中文**编写。
