---
id: "dsbot-module-tasks"
type: "module-design"
title: "项目任务与专业角色"
status: "draft"
parent: "dsbot-docs-architecture"
references: [dsbot-admin-task-cards, "dsbot-task-roles","dsbot-project-task-dispatch","dsbot-group-roles-requirements","dsbot-design-task-lifecycle-role-plugins","dsbot-design-task-flow-reliability"]
tags: ["module","tasks"]
---

# 项目任务与专业角色

组织任务受理、计划、执行轮次、专业角色与交付认可的设计。当前职责、源码入口和验证边界统一见[功能核验总览](../README.md)。

## 设计正文

- [计划二 · 从一期项目任务到任务详情、分配与终验](2026-11-19-project-task-dispatch.md)
- [群内多角色与默认指引需求](2026-11-30-group-roles-and-prompts-requirements.md)
- [群任务执行与群内多角色体系：API、Prompt、SQLite 和完整实施 Plan](2026-11-30-task-lifecycle-role-plugins.md)
- [任务流程稳定性改进：讨论结论、修改方案与开发 TODO](2026-12-01-task-flow-reliability.md)（本地候选已实现，含代码入口、T/V 进度与证据；0.3.10.46 已安装，待启动／重启加载，未发布或经用户验收）

## 关联阅读

[系统总览](../../goal-and-requirements.md) · [运行流程](../../runtime-flows.md) · [设计与代码对照](../../implementation-comparison.md) · [task](../../tasks/README.md)

任务通过稳定 ID 关联本模块；历史设计中的计划和既往验证保留原范围，模块归类不表示整篇设计已经实现或验收。

## 目标与接口入口

[本模块目标与范围](goal-and-requirements.md)说明使用者、能力、非目标和完成条件；当前接口、数据归属与依赖仍以[模块总览](../README.md)的本模块核验章节和源码为准。

- [管理员任务卡取消与名称](2026-12-03-admin-task-cards.md)：管理员取消、看板取消和历史卡保护；与任务专用会话一同集成。
