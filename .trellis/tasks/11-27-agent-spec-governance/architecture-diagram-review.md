---
id: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-architecture-diagram-review"
type: "verification-report"
title: "整体架构图补充与自检"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-prd"
---
# 整体架构图补充与自检

日期：2026-11-28。对应需求：R8.1、R8.2。

## 完成结果

- 在 `specs/goal-and-requirements.md` 的系统定位引言之后、阅读顺序之前加入一张整体架构图，并把图加入阅读顺序。
- 图的源文件为 `docs/images/ds-bot-architecture-overview.svg`，由规格直接引用，沿用目录规范中文档图形的归属。图按软件职责分组，区分 DSH 宿主、DS Bot 插件、公开会话和模型能力，以及宿主外的远端模型与本地 CLI 进程。
- 图中展示团队界面、协作业务、任务与委托、统一投递、插件工具、团队数据、本地 CLI 适配、DSH 会话和模型路由；模块细分继续由正文的模块表解释。
- 图注用 A 向本群 B 交接的案例说明会话隔离和消息去向，并明确 plan/dispatch 记录状态、消息工具负责实际交接，以及本地 CLI 的团队工具请求回到宿主工具执行入口。
- 主目录和 `docs/agent-spec-governance` 工作树分别修改；两者图块与 SVG 相同，各自原有正文继续保留。

## 源码与语义核对

| 图中关系 | 当前源码依据 |
| --- | --- |
| DS Bot 的模块由一个插件运行时装配 | `ds-bot/index.js` 中业务模块的 install 调用和运行时对象。 |
| 团队界面通过 api/bot 调用业务动作 | `ds-bot/src/client/api.js:5` 的路由常量与 POST 请求；`ds-bot/src/host/channel.js` 的业务分派。 |
| 群与 Bot 定位各自会话，用户输入进入投递 | `ds-bot/src/host/groups.js:559` 的 room.sessions、成员会话解析与群输入投递。 |
| 插件投递封装来源和附件，写账本后接入公开会话 | `ds-bot/src/host/delivery.js:86` 的 deliver、目标会话重查、createUserMessage、agent.followup/steer、sessions.flush 与 delivered 记录。 |
| 会话通过插件工具进入业务和跨 Bot 交接 | `ds-bot/src/host/tools.js:260` 的 message_bot 及其校验、rt.deliver；`work-protocol.js:111` 的 delegate_work 与正式轮次复用。 |
| 计划和派发记录不等于消息送达 | `ds-bot/src/host/project-tasks.js:342` 的工具契约及 plan/dispatch 分支；实际交接继续调用消息工具。 |
| 本地 CLI 经 DSH 模型路由和适配器接入 | `ds-bot/src/host/local-agents/index.js:152` 创建适配器、筛选团队工具，`:209` 注册公开 LLM adapter。 |
| CLI 团队工具调用回到 DSH 的工具执行 | `ds-bot/src/host/local-agents/adapter.js:457` 的 MCP 调用入队，`:907` 起将其作为 tool-calls 返回宿主，工具结果继续回传 CLI。 |
| 插件数据与宿主会话数据分开 | `ds-bot/src/host/store.js`、`team-storage/`、`ledger.js`、`memory.js`，以及 delivery 中的公开 Session 持久化调用；正文已有数据边界沿用。 |

图按软件职责划分，不把 Bot、群、模块或 Session 误画为各自的独立操作系统进程。①～⑦标识交互环节，工具调用为按需发生；不以编号暗示每次输入都会建立任务或走完委托。

## 渲染与成图自读

- 最终交付使用固定布局 SVG，避免自动排版造成的边界标题和回连线标签冲突。
- 使用本机 Puppeteer 与系统 Chrome 的专用临时 profile 渲染，分别生成 1440 和 1000 像素宽度的图；在 1000 像素成图上自读。保留证据：[1000 像素成图](evidence/architecture-overview-render-1000.png)。
- 仅看成图可以回答：DS Bot 在宿主内拥有哪些模块；①用户从哪里输入；②～④怎样到达目标成员会话；⑤远端模型和本地 CLI 如何选择；⑥工具如何回到插件业务再交接；⑦回复如何回到界面；两类存储分别归谁。
- 自读核对标签、箭头端点、方向、边界和图例。主消息路径、工具回调、模型分支及存储关系均能直接定位，未见标签遮挡或穿过节点的连线。
- SVG XML 可解析，具有 title/desc，无脚本、foreignObject 或外部素材依赖。新增图片路径、阅读顺序锚点与 Markdown 围栏检查通过。

## 正文保留与规格关系

- 以本轮编辑前的两份文件分别为基线：移除新增图块和阅读顺序入口后，均与各自基线逐字节相同，包括原文件末尾换行状态。
- 主目录保留原设计索引和架构原则；工作树原有正文长度不同，本轮没有用主目录正文覆盖或补回其尾部。
- 未修改规格 ID、状态或关系元数据；先前规格关系检查结果继续适用，本轮没有重复运行，也不将其记为本轮重新通过。
- 需求与自检结果已登记到原任务 PRD 的 R8、O8。后续架构变化由实施者按 Thinkrail 责任约定同步更新本图、模块表与通信正文。

文档增量：[architecture-diagram.patch](evidence/architecture-diagram.patch)。结构、正文保留和清理记录：[architecture-diagram-checks.json](evidence/architecture-diagram-checks.json)。

## 资源清理与验证范围

- 最终渲染脚本退出码为 0；上下文和浏览器在嵌套 try/finally 中等待关闭。
- 以渲染前进程清单对比，新增系统 Chrome 进程为 0；按专用 profile 路径和渲染脚本路径检查，残留自建进程为 0。
- 本轮专用临时渲染目录、Chrome profile、脚本和中间图均已删除；只保留最终 SVG 与必要自检证据。没有接入或关闭用户已有 Chrome。
- 本轮验证覆盖文档结构、源码对应关系和成图阅读，不涉及产品流程运行、运行配置、数据库写入、提交或推送。用户阅读验收仍由用户判断。
