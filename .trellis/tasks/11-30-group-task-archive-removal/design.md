---
id: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-design"
type: "guide"
title: "核验口径"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-prd"
---
# 核验口径

代码存在、自动化通过、日用配置已采用、真实Bot完成是四种证据，分别记录。既有3715/3715结果可覆盖未变源码的自动检查；不能代替本次真实需求运行。

以原DS Bot taskId串联收件、管理交接、requirements/plan version、itemId、round/dispatchId、实际执行会话、固定commit、验收和Git回执。只有正式结果才勾任务工作项。受限socket查询不改变工作状态；所有问题和恢复决定归助理。未获得发送入口时停在原始输入之前，不借续跑另一旧卡创建假样本。

正常路径：用户原话/图 → 小圈reply acceptWork/v1 → delegate → 助理skill/源码分析、prepare_worktree → submit_requirements/v2+验收+执行链+政策 → 宿主advance/dispatch → 开发start/checkpoint/submit → 指定测试checkpoint/submit或return_for_changes → 适用Git integrate/record_merge → 整体条件/适用用户终验 → 小圈report。任何问题block/自动issue → 助理resolve_issue → 受控恢复原项。
