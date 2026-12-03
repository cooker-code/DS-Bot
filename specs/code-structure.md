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

主代码在 `ds-bot/`。它是 DeepSeek Harness（DSH）加载的一个 JavaScript 插件：`src/host/` 与宿主进程同进程运行，`src/client/` 是浏览器界面源码；两者不是两个独立服务。理解项目时先顺着一条任务卡的主线读本页，再到[运行流程](runtime-flows.md)看状态与时序。

## 1. 装配：插件怎样变成可工作的团队

```mermaid
flowchart TB
    subgraph DSH["DSH 宿主进程内"]
      direction TB
      P["plugin.js · apply(ctx, config)"] -->|"动态导入"| I["index.js · apply / createRuntime"]
      I --> R["共享 rt<br/>ctx、config、home、statePath、teamTools、defaults"]
      R --> M["MODULES 依序 module.install(rt)"]
      M --> TS["task-sessions / project-reception / task-checkpoints<br/>最后安装"]
      TS --> S["syncScopedTools 与 adoptLiveWork"]
      A["DSH 公开宿主 API"]
      S -->|"会话、工具、LLM、连接服务"| A
    end
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class P,I,R,M,TS focus;
    style DSH fill:#eef6ff,stroke:#2563eb,color:#0f172a
```

这张图只看宿主装配：DSH 进入 `plugin.apply`，它动态加载真正的 host；`createRuntime` 创建共享 `rt`，再依顺序安装模块。`rt` 是同一 host 进程内的模块接口，不是类或远程 RPC。各模块监听 DSH 事件、注册工具或向 `rt` 加方法，跨模块业务调用在运行期通过这些方法衔接。安装顺序有语义：隐私检查早于可展示调用，用量统计处于模型请求改写之后；最后同步工具作用域，并异步接管插件重载前仍在执行的工作。

```mermaid
flowchart TB
    subgraph B["构建阶段：仓库输入与生成物"]
      direction TB
      C["src/client/index.js 及组件"] -->|"build-client.mjs"| CB["client.js 生成物"]
      O["src/office/cli.js"] -->|"同一构建脚本"| OB["office.js 生成物"]
    end
    subgraph UI["DSH 界面端：浏览器或 Desktop 渲染环境"]
      CL["客户端扩展运行<br/>团队视图、任务详情与设置"]
    end
    CB -->|"DSH 加载客户端导出"| CL
    style B fill:#f8fafc,stroke:#64748b,color:#0f172a
    style UI fill:#f5f3ff,stroke:#7c3aed,color:#4c1d95
```

这张图单独看构建与界面加载：浅灰区域是仓库构建关系，紫色是界面端。`client.js` 由 DSH 加载到界面环境，不在 host 模块进程内运行，也不由 host 在运行时编译。`office.js` 是文档能力的命令行生成物，不是另一个客户端界面。

入口依据：[plugin.js](../ds-bot/plugin.js)、[index.js](../ds-bot/index.js)、[entry.js](../ds-bot/src/host/entry.js)。界面改动应改 `src/client/` 再构建；`client.js` 与 `office.js` 是包内生成物，`web-search.js` 则是独立源码入口。

## 2. 运行期分层与谁拥有状态

| 层 | 主要位置 | 真正拥有的东西 | 阅读时的边界 |
| --- | --- | --- | --- |
| DSH 适配层 | `plugin.js`、`entry.js`、`index.js` | 注入的 DSH 服务和本插件 `rt` | 不创建第二个 HTTP 服务或另一个 Bot 运行时。 |
| 写入与加载 | [store.js](../ds-bot/src/host/store.js)、[team-storage/split.js](../ds-bot/src/host/team-storage/split.js) | `rt.state` 的加载、串行保存、revision、SQLite 拆库发布 | 业务模块先改内存对象，再经 `rt.save({ mutate })` 持久化；`mutate` 返回撤销函数。 |
| 团队与对话 | `roster.js`、`groups.js`、`turns.js`、`parts.js`、`ledger.js` | Bot、群、日用会话、回合及消息账本 | 一个 Bot 可有多个普通会话；不能把任务会话混作群的默认会话。 |
| 任务卡 | `project-tasks.js`、[project-plan.js](../ds-bot/src/host/project-plan.js)、[project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js) | 卡片需求版本、计划节点、轮次、阶段收据和验收事实 | 卡片是持久业务对象；计划节点、round 和 lifecycle 阶段不是同一个状态机。 |
| 管理员任务交接 | [project-reception.js](../ds-bot/src/host/project-reception.js)、[project-intake.js](../ds-bot/src/host/project-intake.js) | 已受理卡的管理员交接义务、恢复及接收状态投影 | 先保存卡和绑定，再创建与投递；unknown 保留原身份。 |
| 正式执行 | [project-progress.js](../ds-bot/src/host/project-progress.js)、[task-sessions.js](../ds-bot/src/host/task-sessions.js)、`project-execution.js` | 已保存的投递义务、执行绑定、开工记录和恢复判断 | 派工成功、送达成功、开始执行分别写不同字段。 |
| 通信与委托 | [delivery.js](../ds-bot/src/host/delivery.js)、[work-protocol.js](../ds-bot/src/host/work-protocol.js)、`task-routing.js` | 消息投递、工作父子关系、提问/回答/返回义务 | 普通 Bot 委托与任务生命周期投递共用送达能力，持久对象不同。 |
| 能力与上下文 | `models.js`、[memory.js](../ds-bot/src/host/memory.js)、`local-agents/`、`capabilities.js` | 模型路由、记忆资料、CLI 会话映射、MCP/skill/pack 配置 | 本地 Agent 是 DSH LLM 适配路由，不是每个任务卡的独立服务。 |
| 界面通道 | [client/api.js](../ds-bot/src/client/api.js)、[client/index.js](../ds-bot/src/client/index.js)、[channel.js](../ds-bot/src/host/channel.js) | 客户端状态源、`api/bot` POST 分派、面板所需派生视图 | 客户端只请求；业务校验和保存由 host 执行。 |

## 3. 一次界面动作怎样抵达任务执行

```mermaid
sequenceDiagram
    participant UI as client/index.js
    participant API as client/api.js
    participant CH as host/channel.js
    participant T as project-* 模块
    participant ST as store.js / split storage
    participant PR as project-progress.js
    participant WP as work-protocol + delivery
    participant S as 任务专属 DSH Session
    UI->>API: call(endpoint, payload, signal)
    API->>CH: POST api/bot {endpoint, payload}
    CH->>T: 权限、版本和业务动作分派
    T->>ST: rt.save({required, mutate})
    ST-->>T: 写入成功并发布 state revision
    T->>PR: taskLifecycleChanged：排入生命周期推进
    PR->>ST: advanceTask 保存已就绪节点和通知
    PR->>T: dispatchLifecycleReady → project_task dispatch
    T->>ST: 保存 round 与 pending delivery
    PR->>WP: flushLifecycleOutbox 尝试投递已保存义务
    WP->>S: message_bot 或协议投递
    S-->>T: start / submit / issue 等任务工具
    T->>ST: 保存轮次、收据、产物和问题
    UI->>API: state 轮询（revision、models、liveKey）
```

`call()` 固定向文档相对的 `api/bot` 发送 POST，网络、HTTP 与业务拒绝分别处理。`channel.js` 是入口分派器，不应堆放领域规则；例如计划合法性在 `project-plan.js`，阶段迁移在 `project-lifecycle.js`。`state` 拉取使用 revision、模型 key 与 liveKey 缩小返回范围，因此“没有新的完整快照”不能推断没有回合活动。

生命周期动作先保存需求、政策或人工决定；保存成功后 `taskLifecycleChanged` 将推进排入队列。`advanceTask` 在自己的 `rt.save` 中由 `advancePlanLifecycle` 求出就绪节点，随后 `dispatchLifecycleReady` 调用 `project_task dispatch`；正是后一个动作在其独立保存路径中建立 round 和 `pending` delivery，最后 `flushLifecycleOutbox` 才尝试对外投递。投递有 `pending`、`sent`、`uncertain` 等自己的记录。`prepareLifecycleExecution(..., start:false)` 是发送前的预检查和工作目录准备，`start:true` 的路径会在检查后写入 `startedAt`；执行者也可通过当前 round 的 `project_task start` 写入开工时间。因此“已经投递”“预检查成功”“已经开工”必须分别判断。源码见 [project-lifecycle-actions.js](../ds-bot/src/host/project-lifecycle-actions.js)、[project-progress.js](../ds-bot/src/host/project-progress.js)、[project-tasks.js](../ds-bot/src/host/project-tasks.js)、[delivery.js](../ds-bot/src/host/delivery.js)。

## 4. 主链的关键函数合同

| 入口／方法 | 输入与前置条件 | 写入或副作用 | 下一跳／应继续读哪里 |
| --- | --- | --- | --- |
| `createRuntime(ctx, config)` | DSH 注入服务及插件配置 | 创建 `rt`，按固定顺序安装模块，接管仍活跃工作 | `store.install`、各 `install(rt)`；见 [index.js](../ds-bot/index.js)。 |
| `call(endpoint, payload, signal)` | 界面动作与可取消信号 | POST `api/bot`，规范化拒绝与网络错误 | `channel.install` 的 endpoint switch；见 [api.js](../ds-bot/src/client/api.js)。 |
| `rt.save({ required, mutate })` | 已加载状态；可选可撤销内存变更 | 串行化写入；失败按 mutate 返回的 undo 回滚内存 | `storage.write(next, guard)`；其内部按变更范围选择 `edit` 或 `publish`，业务代码不直接调用内部函数。 |
| `savePlan(card, args, room, actor)` | 当前需求、节点、责任人和工作区满足校验 | 更新卡片计划及节点定义 | `advancePlanLifecycle` 根据依赖和阶段事实求就绪节点。 |
| `publishRequirements(card, args, actor)` | 有效需求内容与行为人 | 递增需求版本，记录政策与需求快照 | `ensureLifecycle`、计划与收据必须匹配这个版本。 |
| `advanceTask(roomId, taskId)` | 已保存的生命周期卡 | 在保存事务中推进计划、暂存通知；随后逐个派发已就绪节点，并处理已有 outbox | `dispatchLifecycleReady` 触发的 `project_task dispatch` 自己保存 round/delivery；随后 `flushLifecycleOutbox`。 |
| `flushLifecycleOutbox(roomId, taskId)` | lifecycle 中仍 active 的 pending delivery | 调用 `message_bot`/`deliver` 后标记 `sent`；不确定时保留 `uncertain` 与 issue | 被叫执行者的会话；它消费已保存义务，不负责凭空创建新 round。 |
| `prepareLifecycleExecution({...})` | 当前 card/round/delivery、合法执行 Session | `start:false` 记录本次预检查并设置工作目录；`start:true` 在检查后写入 `startedAt`、`executionSession` | `tools.js` 在 handoff 前走 pre-step；`project-execution.lifecycleTurnEnd` 把对应 DSH 回合交给生命周期处理。 |
| `taskSessionOf` / `allocate` | `roomId/taskId/botId/purpose/workId` 的正式绑定 | 先写 allocating 预留，再创建 DSH part，最后变 ready | `task-sessions.js`；保持一份绑定，找不到或冲突须停止并检查原操作。 |
| `delegate` / `ask_back` / `answer_work` | 当前协议工作与被允许的目标 | 保存 work 父子关系、问题或结果，再投递消息 | `work-protocol.js`；这是通用工作协议，任务卡规则仍由 project 模块拥有。 |

这里的“状态拥有者”是实际写入和校验的模块，界面和 `channel.js` 仅是入口。完整的卡、节点、round、delivery、session 各自状态图在[节点状态与交互](docs/node-state-interactions.md)。

## 5. 重要类与工厂：本地 Agent 和团队存储

项目大部分核心实现是 `install(rt)` 闭包和纯函数，不能为了面向对象式讲解虚构“任务类”。下面两项是真正跨越资源生命周期的类／工厂：一个管理本地 CLI 与 DSH 流之间的桥，另一个管理团队 SQLite 拆库。

### `LocalAgentAdapter extends LlmAdapter`

由 [local-agents/index.js](../ds-bot/src/host/local-agents/index.js) 创建并注册为本机已发现 CLI 的 DSH LLM 适配器；它把一个 DSH Session 映射到一个可恢复的 CLI 会话。普通 DSH 回合、权限和工具循环仍在宿主中，CLI 不是一个新的任务调度服务。

| 方法 | 输入与输出 | 资源与副作用 | 调用关系／阅读意义 |
| --- | --- | --- | --- |
| `constructor(deps)` | 注入 `rt`、CLI 查找/驱动工厂、持久记录读写、工具与工作目录提供者 | 建立按 route 的 driver、按 Session 的 live bridge、模型缓存和探测集合 | [adapter.js](../ds-bot/src/host/local-agents/adapter.js)；构造本身不启动 CLI。 |
| `engine(route)`、`probeModels(route)`、`resolveModel(route, model)` | route/model → driver、模型目录或 DSH 模型描述 | probe 使用临时目录；无活跃引用时关闭 driver 并清理该目录 | 设置页与 DSH 模型目录读取路径；未知 route 返回 LLM 错误或空列表，不能假定 CLI 已安装。 |
| `liveFor(options, preset)` | 当前 DSH Session、route/model、权限 preset → live bridge | 复用可用 bridge；模型、preset 或技能目录变化且空闲时关闭旧 bridge；恢复保存的 CLI session ID | 决定一条 DSH 会话是否接续 CLI，而不是按任务卡创建一个进程。 |
| `stream(options)` | DSH 的 LLM 流请求 → async chunk 流 | title/compaction 走确定性本地输出；正常请求打开或恢复 CLI、建立 loopback MCP、将 CLI 事件排队为 DSH chunk | 核心请求入口；新 CLI 会重放有限历史，已交付后只发送 delta。 |
| `sendInput` / `startTurn` | prompt blocks、abort signal、reasoning effort → 被接收的输入或新 CLI turn | Codex/Claude 可 steer 活跃 turn；ACP 将后续输入排队；启动失败转换为适配器错误 | 解释同一 Session 的连续请求为何不是都直接 `spawn`。 |
| `ensureMcp(live, tools)` | 本回合工具提供者 → loopback MCP | CLI `tools/call` 变为待结算的 DSH 工具调用；结果回填 CLI | 这是 CLI 工具到 DSH 工具的桥，工具权限仍由 DSH/DS Bot 处理。 |
| `stopTurn` / `closeSession` / `closeLive` / `dispose` | 停止原因或 Session ID | 取消 CLI turn、失败待结算调用、关闭 MCP；空闲关闭进程但保留可恢复的 CLI 记录 | 资源清理与“会话换段后仍可恢复”的边界；`closeSession` 不删除保存的原生会话标识。 |

### `splitTeamStorage(home)`

这个工厂由 [store.js](../ds-bot/src/host/store.js) 在未注入测试存储时创建。它返回的对象将团队根数据、Bot 数据和按群拆分的 SQLite 文件作为一个逻辑快照读写；业务代码不直接操作这些文件。

| 公开方法 | 输入与输出 | 副作用与一致性边界 | 调用者／下一步 |
| --- | --- | --- | --- |
| `path`、`databaseExists()`、`stamp()` | 提供 catalog 路径、是否有可读 state 目录及变更戳 | 只检查当前或保留的 previous 目录；不加载业务状态 | `store.install` 的加载与外部变化判断。 |
| `read()` / `readLegacy()` | 无参数 → 解码后的团队快照或旧格式快照 | 前者读取拆分的 catalog、Bot 与 room 文件；后者在迁移前检查旧 SQLite 与 `state.json` 是否冲突 | `store.load()` 将结果装入 `rt.state`；读取失败不是业务模块可绕过的空状态。 |
| `write(team, guard)` | 候选完整团队快照和锁/版本 guard | 变更群集合或超过八群时构建 candidate 目录并原子换名；其他改动将关联数据库 ATTACH 后在 `BEGIN IMMEDIATE` 中写入 | `rt.save` 的最终持久化步骤；`guard` 在提交前再次阻止过期写入。 |
| `import(team, guard)` / `recover()` / `backup(destination, team)` | 旧快照、恢复目标或显式备份目标 | `import` 用完整候选发布迁移结果；`recover` 恢复上一次保留目录；`backup` 在指定位置构建可验证的拆分副本 | `store.load` 仅在可写且确有旧格式时调用 `import`；这些不是普通任务卡的写入入口。 |

`splitTeamStorage` 的 `publish`、`edit`、`build` 是工厂内部协作函数，不是业务 API：前者为全目录候选构建与交换，后者为有限群集合的多库事务更新。它们说明为什么任务模块必须经 `rt.save`，而不能把某张卡直接写到 room SQLite。

<a id="3-客户端共享模块与工具包"></a>

## 6. 辅助能力如何接到主链

| 需求 | 从哪里进入 | 关键实现 | 不应误读为 |
| --- | --- | --- | --- |
| 模型或本地 CLI | `models.js`、`providers.js`、`local-agents/index.js` | `assembleLlmStream` 组装 DSH LLM 流；`LocalAgentAdapter` 把检出的 CLI 路由及 Session 映射适配为模型 | 单独常驻的“任务 Agent 服务”。 |
| 记忆 | `memory.js`、`memory-entries.js`、`memory-search.js`、`memory-tidy.js` | 以 bot/group/team 等 scope 读取、写入、审阅和整理记忆 | DSH 原始会话历史的替代品。 |
| 外部能力 | `capabilities.js`、`connectors/`、`browser/`、`computer/`、`im/` | capability 保存与附着经 `rt.save`；各模块在授权范围内挂载 MCP、连接器、浏览器或电脑能力 | 绕过成员权限或 task 生命周期的直接通道。 |
| Office 与可选浏览器插件 | `src/office/`、仓库 `browser-plugins/` | 前者构建成 `office.js`；后者有独立 npm 包和测试 | `host/browser/` 的别名或主插件的同一构建物。 |

## 7. 以问题反查代码

| 现象 | 优先阅读路径 | 要区分的事实 |
| --- | --- | --- |
| 页面没有看到最新任务状态 | `client/index.js` 的 `pull` → `api.js` → `channel.js` 的 `state` → `projectCardSummary/detail` | revision、liveKey、活动回合是不同更新通道。 |
| 已派工却没有开工时间 | `project-progress.flushLifecycleOutbox` → `delivery` → `prepareLifecycleExecution` | `assignedAt`、delivery 的 `sentAt` 与 round 的 `startedAt` 不可互换。 |
| 执行中断或重启后卡住 | `project-execution.interruptProject/reconcileProjectRounds` → `project-recovery` → `task-checkpoints` | 回合中断、任务卡 issue、会话绑定关闭是不同层面的恢复证据。 |
| 提交后不能整体完成 | `project-plan.finishSubmittedPlan` → `project-lifecycle.advanceLifecycle` → `project-validation` / `project-integration` | 开发结果、测试收据、集成回执与用户验收是独立条件。 |
| 需要加一个新动作 | `channel.js` 找入口 → 追状态拥有者 → 用 `rt.save` 保存 → 从现有同类测试选用例 | 不要因 `channel.js` 是入口就把规则、存储和权限都写进去。 |

本页根据当前静态源码整理，未启动 DSH、未连接真实团队存储，也不替代运行时验收。修改主链时，应同步核对本页、[运行流程](runtime-flows.md)和相关功能设计，而不是仅修改某个入口的文字。
