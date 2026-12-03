---
id: dsbot-task-thinkrail-document-hierarchy
type: task-spec
title: 按六类层级整理 ThinkRail 文档
status: done
parent: "dsbot-task-thinkrail-hierarchy-index"
references: ["dsbot-thinkrail","dsbot-architecture","dsbot-features","dsbot-module-engineering"]
implements: ["dsbot-decision-thinkrail-hierarchy"]
---

# 按六类层级整理 ThinkRail 文档

## 目标

1. 按用户已确认的架构、task、规范、决策、ideas、资料六类整理当前 DS Bot 项目文档。架构按模块展开，task 关联相关模块；决策说明模块为何这样设计；ideas 保留尚未实现的用户想法。

## 需求

### R1 修改

- **R1.1 文档层级**：ThinkRail 中所有现有文档都能从统一项目入口进入六类之一，功能设计按所属模块展开。
- **R1.2 类型与归属**：规范、导航、任务和验证记录使用符合正文职责的类型；任务材料挂回所属任务。
- **R1.3 决策与想法**：决策与模块相互可追溯，ideas 纳入图且保留原话及未实施含义。
- **R1.4 内容保留**：保留已有稳定 ID、正文、未知 YAML、审查记录及任务状态；Trellis、技能和上游专项材料保存在原目录。
- **R1.5 验证**：校验身份、关系、父级环、六类归属、原文完整性及本次修改涉及的链接。

## 用户可见结果

- [x] **O1（R1.1、R1.2）** 读者能按六个入口及模块找到现有材料，任务记录归入对应任务。
- [x] **O2（R1.3）** 决策和想法可独立查阅，并能追溯相关模块或后续工作。
- [x] **O3（R1.4、R1.5）** 原文、身份和状态保留，结构和链接检查有结果；检查范围与宿主界面验收、业务实现验证分开。

## 基线与边界

2026-12-01，项目主目录 dev。实施前 ThinkRail 全量索引为 130 个节点，结构检查通过；工作区已有其他任务的代码与文档成果。本任务在现有文件上作定向整理，不提交或覆盖他人改动。

参考会话 01a2308a-8e82-7a42-8742-97a0ddf3cd79 的 Trellis 组合约定：不复制原始正文，保留 task-spec 与 trellis-prd 各自生命周期。本任务不升级项目的 Trellis 脚本，不修改 ThinkRail 插件或 DSH。
