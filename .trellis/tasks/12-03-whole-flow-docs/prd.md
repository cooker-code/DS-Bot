---
id: dsbot-task-whole-flow-docs
type: task-spec
title: 全流程学习文档与源码图解
status: draft
parent: dsbot-tasks-trellis
references: [dsbot-project-understanding, dsbot-node-state-interactions, dsbot-runtime-flows, dsbot-code-structure, dsbot-database-design]
---

# 全流程学习文档与源码图解

用户目标是理解整个项目流程。本任务以当前工作树为依据补充并重组学习文档，说明主链路、各业务节点状态与交互、代码层级、重要类和方法；使用 Mermaid 图，并在图下解释含义及源码依据。过期使用说明删除或改为旧址导航，历史任务、决策和原始设计保留其历史身份。

## 完成条件

1. 读者能从一项具体需求出发，说清受理、需求分析、计划、派工、执行、提交、复核、适用集成、用户终验与通知的关系。
2. 区分卡片、问题、节点、轮次、投递、会话绑定、阶段与用户终验的状态，覆盖阻塞、恢复、换段与停止。
3. 阅读入口、正文、ThinkRail 身份和父链一致，不复制另一套当前事实。
4. 重要类、工厂和函数对应当前实现，说明输入、输出或副作用、调用位置。
5. 校验 Markdown 元数据、唯一 ID、关系、父链、文件和锚点链接、Mermaid 实际渲染；对照图自读和独立审查纠正语义。

## 验证范围

仅修改学习文档及导航配置。检查当前源码，必要时执行隔离内存 DDL；不启动业务宿主、读取日用团队、调用真实模型、提交或发布。文档图解验证与业务运行、用户验收分别报告。证据保存于本任务 evidence/，最终核实范围见 report.md。
