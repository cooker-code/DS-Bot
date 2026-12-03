---
id: dsbot-task-bot-capability-description-20261201
type: task-spec
status: draft
title: Bot 能力说明与技能加载核查
references: ["dsbot-ui-design","dsbot-task-roles","dsbot-tools","dsbot-module-team","dsbot-module-capabilities","dsbot-module-tasks"]
parent: "dsbot-tasks-trellis"
---
# Bot 能力说明与技能加载核查

## 目标

1. 用户能在 Bot 设置中看懂每项能力的用途，长说明可完整查看。
2. 澄清角色工作指引的存储、P02/P03 含义与技能目录／正文的加载边界，避免把注册技能误认为全文注入。

## 需求

### R1 能力说明展示

- **R1.1** 在 Bot 设置的「能力」名称下显示共享能力现有 description，长文本单行省略，悬浮和键盘聚焦显示完整原文。
- **R1.2** 说明独立于启用和连接状态；保留开关与原状态提示，空说明不生成内容。不新增存储字段。

### R2 加载机制核查

- **R2.1** 解释代码内置种子、SQLite 默认指引版本、执行轮次快照和 P02/P03 的区别。
- **R2.2** 核对技能目录摘要与按需正文读取，并对照上游 #2019/#2035 的能力装卸边界。本次不整体移植上游能力运行时，不更改日用角色指引或技能绑定。

## 用户可见结果

- [x] **O1（R1.1）** 真实隔离 DSH Web 中名称下可见说明，长说明省略后悬浮和键盘聚焦均可见完整原文。见 [验证记录](report.md)。
- [x] **O2（R1.2）** 开关操作保持可用，状态提示与用途说明同时可见；空说明、窄布局不遮挡开关。见 [UI 断言与清理](evidence/ui-verification.json)。
- [x] **O3（R2.1、R2.2）** 已核对源码与官方来源，区分角色种子、SQLite 当前版本、轮次快照、技能目录和按需正文；上游能力装卸未移植，日用助理耗时根因未验证。见 [核查与交付范围](report.md)。
