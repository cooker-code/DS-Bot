---
id: dsbot-design-pointer-task-lifecycle-role-plugins
type: navigation
title: "群任务执行与群内多角色体系：API、Prompt、SQLite 和完整实施 Plan（旧址导航）"
status: draft
references: [dsbot-design-task-lifecycle-role-plugins]
parent: "dsbot-legacy-designs-index"
---

# 设计正文已归位

本页仅保留旧链接入口。正文已迁至 [群任务执行与群内多角色体系：API、Prompt、SQLite 和完整实施 Plan](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md)，后续只维护新位置。当前实现与源码核验范围见 [功能导航](../../specs/features/README.md)。

## 原章节入口

- <a id="群任务执行与群内多角色体系apipromptsqlite-和完整实施-plan"></a>[群任务执行与群内多角色体系：API、Prompt、SQLite 和完整实施 Plan](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#群任务执行与群内多角色体系apipromptsqlite-和完整实施-plan)
- <a id="1-要解决的问题与已确认流程"></a>[1. 要解决的问题与已确认流程](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#1-要解决的问题与已确认流程)
- <a id="11-术语用普通话说明"></a>[1.1 术语用普通话说明](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#11-术语用普通话说明)
- <a id="12-上游相关方案与整合边界"></a>[1.2 上游相关方案与整合边界](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#12-上游相关方案与整合边界)
- <a id="2-群内多角色管理员职责与任务政策"></a>[2. 群内多角色、管理员职责与任务政策](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#2-群内多角色管理员职责与任务政策)
- <a id="21-群角色是什么"></a>[2.1 群角色是什么](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#21-群角色是什么)
- <a id="22-管理员保留什么拆出什么"></a>[2.2 管理员保留什么，拆出什么](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#22-管理员保留什么拆出什么)
- <a id="23-谁配置谁选择如何加载-prompt"></a>[2.3 谁配置、谁选择、如何加载 Prompt](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#23-谁配置谁选择如何加载-prompt)
- <a id="24-sqlite-持久化与版本"></a>[2.4 SQLite 持久化与版本](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#24-sqlite-持久化与版本)
- <a id="25-测试是否必经必须明确判断"></a>[2.5 测试是否必经，必须明确判断](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#25-测试是否必经必须明确判断)
- <a id="3-五种完成与有效证据"></a>[3. 五种完成与有效证据](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#3-五种完成与有效证据)
- <a id="31-执行-todo-必须随派工和结果回标"></a>[3.1 执行 TODO 必须随派工和结果回标](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#31-执行-todo-必须随派工和结果回标)
- <a id="4-图的阅读方式与主流程"></a>[4. 图的阅读方式与主流程](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#4-图的阅读方式与主流程)
- <a id="41-apiprompt-与宿主分别负责什么"></a>[4.1 API、Prompt 与宿主分别负责什么](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#41-apiprompt-与宿主分别负责什么)
- <a id="图一从用户原话到整体完成"></a>[图一：从用户原话到整体完成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#图一从用户原话到整体完成)
- <a id="5-助理的需求分析与执行链路"></a>[5. 助理的需求分析与执行链路](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#5-助理的需求分析与执行链路)
- <a id="图二从需求-v1-到需求完成"></a>[图二：从需求 v1 到需求完成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#图二从需求-v1-到需求完成)
- <a id="6-开发可选测试与正式完成工具"></a>[6. 开发、可选测试与正式完成工具](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#6-开发可选测试与正式完成工具)
- <a id="图三派工到开发测试完成"></a>[图三：派工到开发／测试完成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#图三派工到开发测试完成)
- <a id="7-git-合并与整体完成"></a>[7. Git 合并与整体完成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#7-git-合并与整体完成)
- <a id="图四合并真实发生后才记录合并完成"></a>[图四：合并真实发生后才记录合并完成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#图四合并真实发生后才记录合并完成)
- <a id="8-全过程问题统一由助理协调"></a>[8. 全过程问题统一由助理协调](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#8-全过程问题统一由助理协调)
- <a id="图五报告协商决定恢复"></a>[图五：报告、协商、决定、恢复](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#图五报告协商决定恢复)
- <a id="9-api-目录触发输入权限结果与实现状态"></a>[9. API 目录：触发、输入、权限、结果与实现状态](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#9-api-目录触发输入权限结果与实现状态)
- <a id="91-接收能力配置与需求分析"></a>[9.1 接收、能力配置与需求分析](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#91-接收能力配置与需求分析)
- <a id="92-执行测试合并与结单"></a>[9.2 执行、测试、合并与结单](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#92-执行测试合并与结单)
- <a id="93-问题协调恢复与辅助通信"></a>[9.3 问题协调、恢复与辅助通信](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#93-问题协调恢复与辅助通信)
- <a id="94-共通输入输出和错误"></a>[9.4 共通输入输出和错误](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#94-共通输入输出和错误)
- <a id="95-bot-之间实际传什么如何区分展示与执行"></a>[9.5 Bot 之间实际传什么，如何区分展示与执行](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#95-bot-之间实际传什么如何区分展示与执行)
- <a id="96-关键调用参数与返回合同"></a>[9.6 关键调用参数与返回合同](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#96-关键调用参数与返回合同)
- <a id="10-完整-prompt-配合文本"></a>[10. 完整 Prompt 配合文本](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#10-完整-prompt-配合文本)
- <a id="101-prompt-放在哪里何时注入"></a>[10.1 Prompt 放在哪里，何时注入](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#101-prompt-放在哪里何时注入)
- <a id="p00所有角色通用规则"></a>[P00：所有角色通用规则](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p00所有角色通用规则)
- <a id="p01小圈的需求接收"></a>[P01：小圈的需求接收](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p01小圈的需求接收)
- <a id="p02助理的需求分析与执行规划"></a>[P02：助理的需求分析与执行规划](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p02助理的需求分析与执行规划)
- <a id="p03开发或其他实现者"></a>[P03：开发或其他实现者](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p03开发或其他实现者)
- <a id="p04独立测试"></a>[P04：独立测试](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p04独立测试)
- <a id="p05git-集成"></a>[P05：Git 集成](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p05git-集成)
- <a id="p06助理的问题协调"></a>[P06：助理的问题协调](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p06助理的问题协调)
- <a id="p07小圈向用户提出决定"></a>[P07：小圈向用户提出决定](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p07小圈向用户提出决定)
- <a id="p08宿主任务上下文与漏交卷补推"></a>[P08：宿主任务上下文与漏交卷补推](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p08宿主任务上下文与漏交卷补推)
- <a id="p09小圈的结果说明"></a>[P09：小圈的结果说明](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#p09小圈的结果说明)
- <a id="11-存储版本投递与恢复的实现要求"></a>[11. 存储、版本、投递与恢复的实现要求](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#11-存储版本投递与恢复的实现要求)
- <a id="12-详细实施顺序与代码落点"></a>[12. 详细实施顺序与代码落点](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#12-详细实施顺序与代码落点)
- <a id="121-可分配可回标的实施-todo"></a>[12.1 可分配、可回标的实施 TODO](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#121-可分配可回标的实施-todo)
- <a id="122-实施清单的分配与回标规则"></a>[12.2 实施清单的分配与回标规则](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#122-实施清单的分配与回标规则)
- <a id="13-验收场景与证据要求"></a>[13. 验收场景与证据要求](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#13-验收场景与证据要求)
- <a id="14-旧卡处理与当前代码证据"></a>[14. 旧卡处理与当前代码证据](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#14-旧卡处理与当前代码证据)
- <a id="141-一项正常群需求如何走完"></a>[14.1 一项正常群需求如何走完](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#141-一项正常群需求如何走完)
- <a id="142-指定聊天中的旧卡与当前源码"></a>[14.2 指定聊天中的旧卡与当前源码](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#142-指定聊天中的旧卡与当前源码)
- <a id="15-不做什么限制与待核实项"></a>[15. 不做什么、限制与待核实项](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#15-不做什么限制与待核实项)
- <a id="16-变更"></a>[16. 变更](../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md#16-变更)
