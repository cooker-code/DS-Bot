---
id: "dsbot-ideas"
type: "navigation"
title: "ideas"
status: "draft"
parent: "dsbot-specs-index"
order: 50
references: ["dsbot-idea-bot-capability-group-routing", "dsbot-idea-multi-project-bot-collaboration", "dsbot-idea-test-scope-and-observability"]
---

# ideas

这里保存尚未实现的用户想法，保留用户原意、背景、期望和待确认项。记录不代表需求获批、设计定稿或授权实施。

- 每个想法单独写一篇 Markdown，文件名用 YYYY-MM-DD-主题.md；用户补充同一个想法时更新原文件。
- 想法使用稳定 id、type: idea、明确 title 和 status: draft，通过 parent: dsbot-ideas 纳入本分类；保留用户原话和已有字段。
- 已明确采用、暂缓或放弃时记录真实决定及原因；采用后关联 task 或设计，不删除原想法，也不把未明确的细节补成已定需求。

## 当前想法

- [按 Bot 能力承接群内功能，并建议补充缺少的角色](2026-11-28-bot-capability-group-routing.md)：先看 C1–C4 前后行为、选人流程及补人状态图，能看清改什么、何时等待、如何继续原任务；下文保留产品与架构依据，尚未实施。
- [多个开发 Bot 使用不同项目工作区，在同一群内协作开发与联调](2026-12-01-multi-project-bot-collaboration.md)：先看 M1–M4 改动与组合状态；接口维护已按用户委托选择提供方单份契约、消费方固定引用与版本变更流程，附 Mermaid，尚未实施。
- [区分功能测试与回归测试，减少重复执行并统一观察失败影响](2026-12-03-test-scope-and-observability.md)：新增想法，说明何时测、代码放哪、何时写用例，以及明确计划、复用结果、统一总览和失败影响的实现方案，尚未实施。
