---
id: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-architecture-modules-review"
type: "verification-report"
title: "协作模块展开与 A 给 B 派工示例"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-prd"
---
# 协作模块展开与 A 给 B 派工示例

日期：2026-11-28。对应需求：R9.1、R9.2。

## 完成结果

- 用展开后的整体架构图替换旧图中的笼统协作块，分别展示群路由、任务与轮次、委托工作、会话上下文、长期记忆。
- 图中画明任务与 work 的轮次关联、委托解析接收者、群路由到统一投递、上下文更新群会话、上下文刷新记忆快照、上下文和记忆支撑 DSH 会话执行的关系。
- 新增独立派工时序图，以 A 为本群任务助理、B 为当前空闲的开发 Bot，开发后还有验收节点为前提，展示原轮次登记、委托、投递、开工提交、结果回传与开发产物认可。
- 规格正文同步拆开核心模块表中的群路由与统一投递、上下文与长期记忆，补充 B 忙时可能另选执行会话的边界。
- 主目录和被批注工作树分别更新，两份图和图注相同，各自其他正文继续保留。需求已登记 R9、O9。

图源由规格直接引用：`docs/images/ds-bot-architecture-overview.svg`、`docs/images/ds-bot-task-handoff.svg`。沿用项目规定的长期文档图形目录。

## 源码与语义核对

本轮以 rg、源码只读追踪和文件编辑完成；环境没有 spec_get/spec_graph/spec_update 等工具。UI、插件装配及模型适配的基础边界沿用前轮已核对内容，本轮重点核对新增模块关系和派工顺序。

| 关系或步骤 | 源码依据与判断 |
| --- | --- |
| plan/dispatch 保存计划及轮次，尚未投递 | `project-tasks.js:771` 的规划和派发分支；工具契约要求取得 dispatchRound 后再 message_bot。 |
| delegate_work 绑定正式轮次 | `work-protocol.js:123` 带 card_round 时复用 message_bot，并设置 protocolDispatch。 |
| 正式合同校验、群成员及当前群会话解析 | `tools.js:300` 起的群、任务和轮次合同校验，`:377` 起解析 memberSession；`groups.js:559` 的群成员独立会话与 memberSession。 |
| 工具登记委托后投递 | `tools.js:401` 的 registerProtocolDispatch 后调用 rt.deliver；`work-lifecycle.js:162` 保存 work 的关联与等待状态。时序图将登记 work 画为业务调用。 |
| 投递封装输入、刷新会话并保存送达 | `delivery.js:86` 起的 source、附件和目标会话处理，`:174` 的 followup/steer 与 flush，`:200` 起保存 executionSession、sentAt。 |
| B 忙时可另选执行会话 | `work-lifecycle.js:26` 的 executionSession；忙碌时 makeWorkPart，空闲时沿用原会话。示例明确 B 当前空闲，正文说明其他策略查实际记录。 |
| 上下文接续与群、任务会话关联 | `parts.js:1359` 更新 room.sessions，`:1383` 调用 advanceProtocolPart；`work-lifecycle.js:151` 更新相应轮次的实际会话绑定。 |
| 上下文刷新记忆快照 | `parts.js:822`、`:855`、`:1208` 调用 renewMemory；`memory.js:882` 起使下一次提示词渲染重新冻结快照。 |
| 记忆支撑会话执行 | `memory.js:891` 注册 bot-memory 提示词段；`:903` 的 agent/pre-step 加载群记忆快照、更新与召回，遵守 Bot/群/团队作用域。 |
| work 结果回到 A | `work-lifecycle.js:74` 起的回传 outbox 和 complete，调用 work-protocol 的 send，再通过 rt.deliver 回到原关联会话；不代替 project_task submit/approve。 |

## 渲染与成图自读

使用已安装的 Puppeteer 和系统 Chrome，以本轮专用 profile 渲染两张 SVG，各有 1600 和 1000 像素宽度。页面错误为 0。自读以 1000 像素成图进行，最终证据如下：

- [展开后的整体架构图](evidence/architecture-modules-1000.png)：能独立指出五个模块及其关键关系，沿群路由到投递找到目标成员会话，并区分上下文/记忆支撑与主消息路径。
- [A 给 B 派工的时序](evidence/task-handoff-1000.png)：能按①～⑨复述原轮次登记、委托、正式合同与接收者解析、work 登记、输入送达、开工提交、回传和认可；A、B 的会话及插件边界清楚。

图中标注任务登记不会自动投递，以及上下文与记忆并非派工消息的中转站。时序示例明确 B 空闲且后续还有验收节点，避免将某一种执行会话选择或开发产物认可扩成无条件规则。字号、边界、标签和箭头在成图中已自读核对。用户是否认为清楚，仍由用户阅读验收。

## 结构与原文保留

- 两张 SVG 的 XML 可解析，具有可读 title/desc，无脚本、foreignObject 或外部素材；仓库 SVG 与实际渲染输入一致。
- 新增图片引用、标题、Markdown 围栏和新增内容尾随空格检查通过；两份图源和图块一致。
- 两份目标文档各自以编辑前内容为基线：还原图块和明确选中的模块表改动后，均与各自基线逐字节相同，末尾换行状态保留。
- 未改规格 ID、状态及关系元数据；本轮不需要重新执行规格关系结构校验，也没有把以往结果记为本轮重跑。

文档增量见 [architecture-modules.patch](evidence/architecture-modules.patch)，检查记录见 [architecture-modules-checks.json](evidence/architecture-modules-checks.json)。

## 资源清理与验证范围

四次渲染调用均以退出码 0 结束，脚本用嵌套 try/finally 等待上下文和浏览器关闭。与渲染前进程清单对比，新增系统 Chrome 进程为 0；按本轮 profile 和脚本路径检查，自建浏览器与渲染进程残留为 0。专用临时目录、Chrome profile、脚本和中间图已删除，未连接或关闭用户已有浏览器。

本轮验证覆盖文档结构、源码对应关系和成图自读，不涉及产品运行测试、日用配置、数据库操作、提交或推送。
