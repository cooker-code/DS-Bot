---
id: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-architecture-review"
type: "verification-report"
title: "系统架构总览重组与四条批注处理"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-prd"
---
# 系统架构总览重组与四条批注处理

- 日期：2026-11-27（Asia/Taipei）。
- 范围：同一任务的 R7；用户选中 goal-and-requirements.md 的四条批注。
- 结果：文档改为《DS Bot 系统架构与设计》，同时更新主项目与被批注的工作树文件；未提交或推送，用户验收另行判断。

## 四条批注的结果

| 批注 | 修改后的说明 |
| --- | --- |
| 任务卡、计划节点和执行轮次分开；task 是任务 | 正文先定义 task（任务）与任务卡的关系，再按三行分别说明任务卡、计划节点和执行轮次，并用同一个“任务详情显示开始时间”案例解释节点和恢复轮次。全文不再使用“项目卡”；现有 project_task、projectCards 等实现标识保留。 |
| exchange 和 work 缺少直观案例 | A 为任务助理、B 为开发、C 为验收；exchange 关联 A 发给 B 的派工消息、送达与答复，work 跟踪 A 委托 B 的等待、追问与结果交回。B 交回开发结果时，整张任务卡仍可能等待 C 验收。明确为机制示例，没有声称实际派发或完成该需求。 |
| 插件工具和投递服务需要讲清 | 分别定义注册给 Bot 的业务函数 project_task、message_bot、delegate_work，以及 delivery.js 的运行时入口 rt.deliver；说明两者在同一插件运行时内的业务校验、输入封装、会话投递和送达记录职责。 |
| 文档割裂，应该把握系统架构与重要模块 | 主线改为系统定位与边界、核心模块与依赖、核心对象、通信流程、数据权限、工程使用、架构原则及设计索引。补齐 9 组核心模块，岗位和项目观察作为这些能力的使用方式，不再并列另一份工程团队愿景。 |

## 内容与源码核对

读取当前主目录的模块装配入口 index.js，以及 tools.js、delivery.js、project-plan.js、project-tasks.js、project-recovery.js、work-protocol.js、work-lifecycle.js、roster.js、local-agents/index.js 等实际代码，核对关键职责和调用方向；不把陈旧注释、历史案例或工作树中不同版本的提示词当作当前运行审计。

重点确认：delegate_work 带 card_round 时复用 message_bot 的正式派工校验并登记协议工作；任务状态由 project_task 维护；rt.deliver 封装来源、写账本并送入 DSH 输入队列；恢复保持原任务和节点，后继轮次另有派工标识。Bot 身份、群成员会话、实际执行工作树分别核对。

本轮按当前源码解释机制，没有采用召回案例中的未查明根因，也没有把 plan 新建卡写成绕过入口限制的办法。

## 检查结果

- 4 条批注均有对应正文，9 组核心模块各说明职责与协作关系。
- 原十条核心要求、六条共同规则按正文逐项比对保留；原设计索引 40 个目标保留，无遗漏。
- 修改涉及 9 份规范与导航文档；174 个本地链接和标题锚点检查无误，空白检查无误。
- 主目录与被批注工作树的 9 份最终内容逐文件一致；当前主目录已有的想法记录规则和入口保留。
- Thinkrail 校验核心对实际项目 specs/ 和 .trellis/spec/ 范围识别 14 个节点；悬空 ID、重复 ID、父级环均为 0。
- 以文档自读检查 A 派工、B 执行、阻塞恢复、开发交回、C 验收的路径，能够分别判断当前记录描述的是任务、节点、轮次、消息还是委托关系。

[本轮差异](evidence/architecture-reorganization.patch) · [检查数据](evidence/architecture-reorganization-checks.json) · [主文档](../../../specs/goal-and-requirements.md)

本轮只改 Markdown，未运行应用构建、单元测试或真实模型流程，未操作日用团队，也未启动浏览器或业务服务。结构和自读检查不代替用户验收。临时基线在生成差异并完成主目录应用核对后清理；任务记录和工作树保留。
