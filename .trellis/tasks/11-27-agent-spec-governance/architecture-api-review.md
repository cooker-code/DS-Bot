---
id: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-architecture-api-review"
type: "verification-report"
title: "架构 API 索引与派工调用链补充"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-prd"
---
# 架构 API 索引与派工调用链补充

日期：2026-11-28。对应需求：R10.1、R10.2。

## 完成内容

在 `specs/goal-and-requirements.md` 的核心模块与依赖之后新增“关键 API 与源码入口”，区分 HTTP 业务动作、Bot 工具、内部运行时服务和 DSH 公开接口调用位置。按架构模块列出界面、任务、委托、群路由、统一投递、上下文、长期记忆、持久化和本地 CLI 适配的入口与源码文件；任务和委托分别标明 Bot 工具与界面动作。

“ A 给 B 派任务的 API 调用链”逐项对应时序图①～⑨，列出实际调用、实现文件及该环节的状态证据。特别补入 `turns.js` 的 `answerSender` → `rt.completeProtocolWork` → `complete` / `drainOutbox` → `send(work, 'from', ...)` → `rt.deliver` 的结果回传链，保留登记、送达、开工、提交、回传和认可的区别。

图注和阅读顺序均已增加章节跳转；原先分散的源码入口段落收敛到模块索引，保留名册入口。详细参数、返回值与权限继续链接到 ds-bot-doc 的现有接口契约。主目录和原工作树分别修改，各自其他正文保留。原任务 PRD 已登记 R10、O10。

## 源码与接口检查

- 沿用前轮已核对的公开宿主、上下文和记忆边界，本轮补查实际派发、登记 work、结束与回传函数及调用者。
- 两个检出目录分别核对 15 份源码文件中的 53 个关键符号，以及摘要涉及的 12 个 HTTP 动作；新增索引的动作、工具与函数能定位到对应源码。
- 两个目录分别执行现有 `check_contract.py`，均返回 `191 operator endpoints documented exactly once`，退出码 0。该结果验证既有完整接口目录与分派器一致；本架构索引只列关键入口。
- 本环境没有 spec 图工具，使用 rg 和文件编辑。规格元数据及关系未变，本轮无需重跑关系结构校验。

## 文档结构与原文保留

- 每份新增章节中的 50 次文件引用、22 个不同文件或目录目标均存在；章节锚点有效，阅读顺序和图注跳转可定位。
- 派工调用链含完整①～⑨，各一步；上下文、记忆和界面查询作为执行支撑与状态读取另行说明。
- 新增内容无尾随空格，Markdown 围栏配对；两份新增章节相同。
- 将新增章节、图注跳转、导航和源码入口段落还原后，两份目标文档分别与各自编辑前内容逐字节一致，原末尾换行状态和规格元数据保留。
- 两张 SVG 未修改，复用上一轮已完成的渲染和成图自读结果。

文档增量见 [architecture-api.patch](evidence/architecture-api.patch)，具体检查见 [architecture-api-checks.json](evidence/architecture-api-checks.json)。

## 范围与清理

本轮只更新规格正文和原任务记录，验证覆盖源码对应、接口目录和文档引用。未启动产品、浏览器或测试宿主，未调用日用团队接口。临时编写与检查目录已删除；保留的差异和结果归原任务 evidence。用户阅读验收由用户判断。
