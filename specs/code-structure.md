---
id: dsbot-code-structure
type: architecture-design
title: 代码结构、装配关系与修改入口
status: draft
parent: "dsbot-architecture"
references: [dsbot-features, dsbot-runtime-flows, dsbot-database-design, dsbot-development]
tags: [code, modules, onboarding]
---

# 代码结构、装配关系与修改入口

主代码在 `ds-bot/`，它是由 DSH 加载的 JavaScript 插件包。`src/host/` 是宿主内的插件模块，`src/client/` 是界面源码；这些目录不代表独立部署的服务。仓库根目录没有另一套需要启动的 DS Bot 服务。文件放置规则见[项目结构](architecture.md)。

## 1. 从真实入口读代码

```mermaid
flowchart TD
    PKG["ds-bot/package.json<br/>main、exports、dsh.bundle"] -->|"宿主加载服务端"| PL["plugin.js · apply"]
    PL -->|"动态 import"| RT["index.js · createRuntime"]
    RT -->|"按 MODULES 顺序 install(rt)"| HOST["src/host 业务模块"]
    PKG -->|"宿主加载 ./client 导出"| BUNDLE["client.js · 生成文件"]
    CLIENT["src/client/index.js 及组件"] -->|"build-client.mjs / esbuild"| BUNDLE
    OFFICE["src/office/cli.js"] -->|"同一构建脚本"| OB["office.js · 生成文件"]
    HOST -->|"会话、工具、模型与连接服务"| DSH["DSH 公开插件 API"]
    BUNDLE -->|"公开界面插槽、会话与组件"| DSH
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class PL,RT,HOST,CLIENT focus;
```

读图应能区分输入和输出：改界面要改 `src/client/` 并构建；`client.js` 和 `office.js` 是可提交的生成物。`web-search.js` 则是独立注册的搜索提供方源码，不能因它在包根目录就当成构建输出。

证据：[package.json](../ds-bot/package.json)、[plugin.js](../ds-bot/plugin.js)、[index.js](../ds-bot/index.js)、[entry.js](../ds-bot/src/host/entry.js)、[build-client.mjs](../ds-bot/scripts/build-client.mjs)。插件默认数据目录由 `createRuntime` 的 `config.home ?? join(dshHome, 'bot')` 决定。

## 2. 宿主内如何组织

模块通过 `install(rt)` 注册工具、监听和清理，并把业务方法挂到共享运行时 `rt`；`ctx` 是 DSH 提供的上下文。跨模块调用常为 `rt.xxx()`，所以只追 ES import 不能看到全部依赖。`MODULES` 的顺序影响权限检查、工具目录和模型请求统计，不应按文件名重排。

| 职责 | 先读哪些源码 | 拥有的数据或边界 |
| --- | --- | --- |
| 启动、保存与写权 | [store.js](../ds-bot/src/host/store.js)、[home-lock.js](../ds-bot/src/host/home-lock.js)、[team-storage/](../ds-bot/src/host/team-storage/) | 团队内存、保存队列、修订号、跨宿主写锁、拆库与导入。 |
| 成员、目录、身份与权限 | [roster.js](../ds-bot/src/host/roster.js)、[folders.js](../ds-bot/src/host/folders.js)、[permissions.js](../ds-bot/src/host/permissions.js)、[privacy.js](../ds-bot/src/host/privacy.js) | Bot、群配置、成员覆盖、主 Bot 与隐私权限。 |
| 会话与回合 | [turns.js](../ds-bot/src/host/turns.js)、[parts.js](../ds-bot/src/host/parts.js)、[threads.js](../ds-bot/src/host/threads.js)、[resume.js](../ds-bot/src/host/resume.js) | 当前／并行／历史会话、活动状态、换段与恢复。 |
| 群路由和消息 | [groups.js](../ds-bot/src/host/groups.js)、[delivery.js](../ds-bot/src/host/delivery.js)、[ledger.js](../ds-bot/src/host/ledger.js)、[task-routing.js](../ds-bot/src/host/task-routing.js) | 接收成员、结构化来源、消息账本、实际送达和任务隔离。 |
| 工具与委托 | [tools.js](../ds-bot/src/host/tools.js)、[work-protocol.js](../ds-bot/src/host/work-protocol.js)、[work-lifecycle.js](../ds-bot/src/host/work-lifecycle.js)、[handoffs.js](../ds-bot/src/host/handoffs.js) | Bot 工具、委托等待与追问、结果回传。 |
| 任务会话归属 | [task-sessions.js](../ds-bot/src/host/task-sessions.js)、[task-checkpoints.js](../ds-bot/src/host/task-checkpoints.js)、[team-storage/task-sessions.js](../ds-bot/src/host/team-storage/task-sessions.js) | 正式工作独立 Session、精确归属、可信任务摘要与原形编解码；parts 负责同绑定换段。 |
| 项目任务 | [project-tasks.js](../ds-bot/src/host/project-tasks.js)、[project-plan.js](../ds-bot/src/host/project-plan.js)、[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js)、[project-progress.js](../ds-bot/src/host/project-progress.js) | 正式任务工具、计划依赖、阶段事实、持久投递与自动推进。 |
| 任务专业分工 | [task-role-plugins.js](../ds-bot/src/host/task-role-plugins.js)、[task-role-prompts.js](../ds-bot/src/host/task-role-prompts.js)、[project-assistant.js](../ds-bot/src/host/project-assistant.js) | 角色定义、版本、快照、助理任命；角色名称不授予沙盒或 Git 权限。 |
| 项目恢复与验收 | [project-recovery.js](../ds-bot/src/host/project-recovery.js)、[project-validation.js](../ds-bot/src/host/project-validation.js)、[project-integration.js](../ds-bot/src/host/project-integration.js)、[project-handoffs.js](../ds-bot/src/host/project-handoffs.js) | 阻塞、接管、固定候选复核、真实 Git 回执和管理交接。 |
| 模型与本地智能体 | [models.js](../ds-bot/src/host/models.js)、[providers.js](../ds-bot/src/host/providers.js)、[local-agents/adapter.js](../ds-bot/src/host/local-agents/adapter.js)、[local-agents/mcp.js](../ds-bot/src/host/local-agents/mcp.js) | DSH 模型路由、CLI 会话与工具桥。 |
| 记忆与上下文 | [memory.js](../ds-bot/src/host/memory.js)、[steward.js](../ds-bot/src/host/steward.js)、[memory-tidy.js](../ds-bot/src/host/memory-tidy.js)、[parts.js](../ds-bot/src/host/parts.js) | 分作用域记忆、整理、压缩／换段，区别于原始会话历史。 |
| 外部能力 | [browser.js](../ds-bot/src/host/browser.js)、[computer/index.js](../ds-bot/src/host/computer/index.js)、[connectors/index.js](../ds-bot/src/host/connectors/index.js)、[im/index.js](../ds-bot/src/host/im/index.js) | 浏览器、电脑、连接器及 IM；能力按权限启用。 |
| 界面和管理入口 | [channel.js](../ds-bot/src/host/channel.js)、[local-operator.js](../ds-bot/src/host/local-operator.js)、[diagnostics.js](../ds-bot/src/host/diagnostics.js) | HTTP 动作分派、本机受限操作与诊断；不能绕过业务保存路径。 |

这张表是阅读入口，不表示逐行审计了全部辅助模块。功能与测试对照在[功能核验表](features/README.md)。

## 3. 客户端、共享模块与工具包

| 位置 | 作用与读法 |
| --- | --- |
| [client/index.js](../ds-bot/src/client/index.js) | 装配团队视图、状态源和宿主界面扩展；`pull()` 获取团队快照。 |
| [client/api.js](../ds-bot/src/client/api.js) | `call(endpoint,payload,signal)` 向相对地址 `api/bot` 发 POST，处理业务失败与网络失败。 |
| [client/project-task-detail.js](../ds-bot/src/client/project-task-detail.js)、[task-plans.js](../ds-bot/src/client/task-plans.js)、[task-results.js](../ds-bot/src/client/task-results.js) | 项目需求、节点和产物详情；阶段判断源于宿主返回的事实。 |
| [client/settings-shell.js](../ds-bot/src/client/settings-shell.js)、[task-role-settings.js](../ds-bot/src/client/task-role-settings.js)、[prompts-page.js](../ds-bot/src/client/prompts-page.js) | 设置组织、角色配置及指引编辑。 |
| [src/shared/](../ds-bot/src/shared/) | 前后端确实共用的任务视图、消息来源、文件及脱敏规则；不要把宿主专用 SQLite 或进程代码放进这里。 |
| [src/office/](../ds-bot/src/office/) | 文档处理实现及随包技能，生成 `office.js`。 |
| [browser-plugins/](../browser-plugins/README.md) | 可选独立浏览器插件 `refs`、`script`、`task`，有自己的包、测试及基准；不等于主插件的 `host/browser/`。 |

团队状态主要由 `pull()` 轮询，`revision`、模型目录标识及 `liveKey` 分别决定更新范围。DSH 会话历史还通过宿主会话服务呈现。因此不能把整个聊天系统描述成只有 HTTP 轮询，也不能把 `revision` 不变解释成没有活动变化。

## 4. 改一个行为应沿哪条链

以“任务详情的开始时间不对”为例：

1. 从 `project-task-detail.js`／`task-execution-status.js` 看它显示哪个字段。
2. 从 `channel.js` 的详情动作追到 `projectCardDetail` 和状态派生。
3. 从 `project-progress.js` 的 `prepareLifecycleExecution` 或 `project_task start` 查实际开工校验，区分 `assignedAt`、`sentAt`、`startedAt`。
4. 从 `team-storage/fields.js`、`project-plans.js` 和 `split-schema.sql` 查字段编码及轮次归属。
5. 根据具体变化选择 `project-start-time.test.js`、`project-progress.test.js` 或相关存储用例；本轮文档整理没有运行这些行为测试。

新增源码先搜索同名功能及现有 `rt` 方法，再归入拥有该状态的模块。不要因为 `channel.js` 或 `tools.js` 是入口，就把新的业务规则全部堆进分派器。

## 5. 什么情况下才调整代码目录

当前 `host/` 和 `client/` 大量采用按功能命名的平铺模块，深层子目录用于明确的能力或存储子系统。现有结构可以定位；本轮没有批量搬移源码或改变 `MODULES`。当一个具体功能需要拆分时，先明确状态拥有者、调用接口和测试范围，再移动实现并更新导入、构建输入及本文。仅把大文件改名或换目录，并不能减少其职责耦合。
