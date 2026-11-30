## 3. 插件如何加载

DSH 按 [`package.json`](../ds-bot/package.json) 的声明和 [`cordis.patch.yml`](../ds-bot/cordis.patch.yml) 装配插件，服务端与界面分别加载。

1. **服务端入口**：[`plugin.js`](../ds-bot/plugin.js) 导出插件名称和依赖服务，在 `apply()` 中动态导入 `index.js`，使加载失败归入插件激活错误。
2. **创建运行时**：[`index.js`](../ds-bot/index.js) 的 `createRuntime()` 创建 `rt` 对象，保存宿主上下文 `ctx`、配置、数据目录与 Bot 工具列表，再按 `MODULES` 顺序调用各模块的 `install(rt)`。
3. **模块协作**：模块向 `rt` 挂接业务方法，并注册宿主监听、工具和生命周期清理。安装顺序影响权限检查、工具注册和模型请求统计；不能随意调整。
4. **加载团队状态**：[`channel.js`](../ds-bot/src/host/channel.js) 安装 API，触发 `rt.load()`；存储层取得或识别团队写锁后加载状态，相关模块恢复会话与工作记录。
5. **加载界面**：DSH 根据包的 `./client` 导出加载 `client.js`。其源码入口是 [`src/client/index.js`](../ds-bot/src/client/index.js)，通过宿主提供的界面插槽、会话和布局服务安装团队界面。

这里的 `host/` 是运行在 DSH 服务端中的插件模块；目录中的每个 `.js` 文件并不各自启动服务进程。`cordis.patch.yml` 是插件装配配置，不应据此修改 DSH 内部实现。

## 4. 运行边界与通信

下图表达代码组件与调用关系。框内模块是否分属操作系统进程，由 DSH 宿主和所选本地智能体引擎决定。

```mermaid
flowchart TD
    UI["DSH 界面中的 DS Bot<br/>src/client → client.js"]
    API["DSH 提供的 HTTP 路由<br/>POST api/bot · channel.js"]
    TEAM["DS Bot 宿主端运行时 rt<br/>团队、群聊、项目、权限"]
    SESSION["DSH 会话、执行循环与工具服务"]
    MODEL["模型提供方"]
    CLI["可选本地智能体适配器<br/>local-agents/ → CLI 子进程"]
    DATA["插件数据<br/>团队 SQLite、消息 JSONL、记忆文件"]
    HISTORY["DSH 管理的会话历史与附件"]

    UI -->|"同源请求：查询与业务操作"| API
    API -->|"分派 endpoint，校验并调用"| TEAM
    TEAM -->|"创建会话、投递输入、调用工具"| SESSION
    SESSION -->|"经模型路由请求与流式返回"| MODEL
    SESSION -->|"选择本地智能体路由时调用"| CLI
    TEAM -->|"保存和读取"| DATA
    SESSION -->|"保存和读取"| HISTORY
    SESSION -->|"经宿主会话服务呈现执行历史"| UI
    API -->|"返回团队快照与活动状态"| UI

    classDef focus fill:#dbeafe,stroke:#2563eb,color:#172554
    class UI,API,TEAM focus
```

### 4.1 界面与宿主端

[`src/client/api.js`](../ds-bot/src/client/api.js) 的 `call(endpoint, payload)` 向文档相对地址 `api/bot` 发送 POST 请求，请求体包含 `endpoint` 与 `payload`，使用同源登录会话。服务端通过 `ctx.connection.fetch.register()` 接入 DSH 的 API 通道，再由 `channel.js` 分派业务操作。

团队界面的状态刷新主要使用**轮询**：`src/client/index.js` 的 `pull()` 请求 `state`，携带已有 `revision`、模型目录标识和 `liveKey`，分别更新名册、活动、协作工作及其他动态字段。连续无变化时延长轮询间隔，页面重新可见或用户操作后重新拉取。聊天会话本身还使用 DSH 的会话服务与订阅机制，不能把团队轮询描述成整个聊天系统唯一的数据通道。

界面只通过宿主服务和 API 读取业务数据，不直接打开 SQLite。浏览器的 `localStorage` 保存界面偏好、访问和缓存信息，团队配置以宿主端持久化结果为准。

### 4.2 模型与本地智能体

普通模型请求使用 DSH 的模型、工具和标准执行循环。选择本地智能体路由时，[`local-agents/index.js`](../ds-bot/src/host/local-agents/index.js) 安装适配器，由 [`adapter.js`](../ds-bot/src/host/local-agents/adapter.js) 将 DSH 请求转换为本地 CLI 的输入，并把输出转换回流式事件。

| 引擎实现 | 源码中的进程与通信方式 |
| --- | --- |
| [`codex.js`](../ds-bot/src/host/local-agents/codex.js) | 通过标准输入输出运行 Codex app-server，使用 JSON-RPC（结构化远程调用消息）复用多个 thread；一个 DSH Session 映射到一个 CLI thread。 |
| [`claude.js`](../ds-bot/src/host/local-agents/claude.js) | 按会话管理 Claude Code 子进程，通过标准输入输出交换 stream-json 消息。 |
| [`acp.js`](../ds-bot/src/host/local-agents/acp.js) | 通过标准输入输出使用 Agent Client Protocol（ACP，智能体客户端协议），支持建立和恢复 CLI 会话。 |

本地 CLI 调用 DS Bot 团队工具时，通过 [`mcp.js`](../ds-bot/src/host/local-agents/mcp.js) 提供的回环 MCP 服务转回适配器，再进入 DSH 工具执行路径。MCP 是 Model Context Protocol（模型上下文协议）；该服务绑定 `127.0.0.1` 随机端口，并按会话校验授权令牌。支持情况不同的引擎还可能使用标准输入输出桥接。

因此，Bot 身份、DSH Session、CLI thread 和 CLI 子进程不是一一对应的四个名字。进程数量与生命周期应按具体引擎实现判断。

## 5. 宿主端业务模块

宿主端以 `install(rt)` 组合模块。下表列出主要责任及阅读入口；辅助文件通常跟随对应业务放在同一目录。

| 范围 | 主要职责 | 源码入口 |
| --- | --- | --- |
| 状态与写入权 | 加载团队、迁移、排队保存、修订号、跨宿主写锁 | [store.js](../ds-bot/src/host/store.js)、[home-lock.js](../ds-bot/src/host/home-lock.js)、[team-storage/split.js](../ds-bot/src/host/team-storage/split.js) |
| Bot 与会话 | 名册、身份、工作目录、会话归属、并行会话和换段 | [roster.js](../ds-bot/src/host/roster.js)、[folders.js](../ds-bot/src/host/folders.js)、[threads.js](../ds-bot/src/host/threads.js)、[parts.js](../ds-bot/src/host/parts.js) |
| 模型与执行 | 模型目录与选择、供应商、快速模式、回合运行和恢复 | [models.js](../ds-bot/src/host/models.js)、[providers.js](../ds-bot/src/host/providers.js)、[model-fast.js](../ds-bot/src/host/model-fast.js)、[turns.js](../ds-bot/src/host/turns.js)、[resume.js](../ds-bot/src/host/resume.js) |
| 工具与权限 | Bot 工具注册、权限预设、隐私边界、审批、提示词和共享能力 | [tools.js](../ds-bot/src/host/tools.js)、[permissions.js](../ds-bot/src/host/permissions.js)、[privacy.js](../ds-bot/src/host/privacy.js)、[approvals.js](../ds-bot/src/host/approvals.js)、[capabilities.js](../ds-bot/src/host/capabilities.js) |
| Bot 协作 | 消息投递、委派关系、追问答复与工作回执 | [delivery.js](../ds-bot/src/host/delivery.js)、[handoffs.js](../ds-bot/src/host/handoffs.js)、[work-protocol.js](../ds-bot/src/host/work-protocol.js) |
| 群聊与账本 | 成员执行、@ 提及、轮流发言、历史账本、搜索和归档 | [groups.js](../ds-bot/src/host/groups.js)、[ledger.js](../ds-bot/src/host/ledger.js)、[group-search.js](../ds-bot/src/host/group-search.js)、[group-archive.js](../ds-bot/src/host/group-archive.js) |
| 项目任务 | 需求收件、项目卡、计划节点、派工、结果、验证、人工终验和重启恢复 | [project-tasks.js](../ds-bot/src/host/project-tasks.js)、[project-intake.js](../ds-bot/src/host/project-intake.js)、[project-plan.js](../ds-bot/src/host/project-plan.js)、[project-execution.js](../ds-bot/src/host/project-execution.js)、[project-validation.js](../ds-bot/src/host/project-validation.js)、[project-recovery.js](../ds-bot/src/host/project-recovery.js) |
| 工作区与 Git | 项目工作目录、分支规则、节点工作区及交付核对 | [project-branches.js](../ds-bot/src/host/project-branches.js)、[project-handoffs.js](../ds-bot/src/host/project-handoffs.js) |
| 其他群协作 | 群任务面板、共享待办、群 Goal 的分阶段推进 | [tasks.js](../ds-bot/src/host/tasks.js)、[goals.js](../ds-bot/src/host/goals.js) |
| 记忆与检索 | Bot、群和团队记忆，审阅、召回、历史检索索引 | [memory.js](../ds-bot/src/host/memory.js)、[memory-review.js](../ds-bot/src/host/memory-review.js)、[memory-search.js](../ds-bot/src/host/memory-search.js)、[chat-index.js](../ds-bot/src/host/chat-index.js) |
| 外部能力 | 浏览器、电脑、连接器、即时通信、密钥和定时执行 | [browser.js](../ds-bot/src/host/browser.js)、[computer/index.js](../ds-bot/src/host/computer/index.js)、[connectors/index.js](../ds-bot/src/host/connectors/index.js)、[im/index.js](../ds-bot/src/host/im/index.js)、[secrets.js](../ds-bot/src/host/secrets.js)、[schedules.js](../ds-bot/src/host/schedules.js) |
| API 与诊断 | 界面操作分派、状态视图、错误诊断和用量统计 | [channel.js](../ds-bot/src/host/channel.js)、[diagnostics.js](../ds-bot/src/host/diagnostics.js)、[usage.js](../ds-bot/src/host/usage.js) |

`tasks.js` 中的群任务面板与 `project-tasks.js` 中的项目卡属于不同业务。修改项目验收规则时，应沿项目卡链路核对，不能仅修改群任务面板的状态。

## 6. 一条群消息如何进入执行

下面以用户通过插件 API 发送群消息为例，表达消息受理、成员执行和回报的主线。图中的“状态保存”与“消息追加”是两种存储操作。

```mermaid
flowchart TD
    INPUT["用户发群消息"] -->|"POST api/bot · send"| SEND["channel.js<br/>识别目标与校验输入"]
    SEND -->|"交给群业务处理"| GROUP["groups.js<br/>记录消息并确定被调用成员"]
    GROUP -->|"追加消息记录"| BOOK["ledger/ 群消息账本"]
    GROUP -->|"保存群和任务状态"| STATE["store.js → 群 SQLite"]
    GROUP -->|"向成员的群 Session 投递输入"| RUN["DSH 执行成员回合<br/>模型或本地 CLI"]
    RUN -->|"成员发言、回报或报错"| REPORT["groups.js / turns.js<br/>更新群记录与运行状态"]
    REPORT -->|"追加发言及回报记录"| BOOK
    REPORT -->|"保存相关业务变化"| STATE
    REPORT -->|"宿主会话更新；界面拉取状态"| VIEW["群聊天与任务界面呈现结果"]

    classDef focus fill:#dbeafe,stroke:#2563eb,color:#172554
    class SEND,GROUP,RUN,REPORT focus
```

图中的箭头表示职责与数据去向，不表示账本、SQLite 与 DSH 历史处于同一个数据库事务；关键投递路径会显式等待相关持久化结果。

群调用根据 @ 提及、管理员模式和发言策略决定谁来执行。成员使用自己的群会话，忙碌状态、迟到回报和停止由群业务及执行层协调。例如，A、B 两个 Bot 同时被点名时可以各自执行；不能把它理解成共享同一个模型上下文。

消息涉及项目卡时，还会携带任务、派工和执行轮次归属，由项目模块判断是否属于当前有效节点。执行结束、提交结果、验证通过和人工终验是不同条件；一个普通回答或一条 work 完成回执不能直接代表项目卡已验收。

## 7. 数据保存在哪里

[`index.js`](../ds-bot/index.js) 默认将插件数据放在 DSH 数据根目录下的 `bot/`，也支持通过配置指定 `home`。以下是逻辑布局，不代表已经读取或核查用户日用实例。

```text
<团队 home>/
├── state.lock                         团队写锁与持有者信息
├── state/
│   ├── catalog.sqlite                 团队根状态和群目录
│   ├── bots.sqlite                    共享 Bot 基础资料和私聊会话关联
│   └── rooms/<storage_key>/room.sqlite 每个群的状态、成员配置、待办和任务
├── ledger/<book>.jsonl                 群聊及 Bot 交流的追加式消息账本
├── chat-index.sqlite                  聊天检索索引
├── usage.sqlite                       模型用量记录
├── memory/
│   ├── bots/<botId>/                  Bot 个人记忆
│   ├── groups/<roomId>/               群共享记忆
│   ├── team/                          团队共享记忆
│   └── journal.jsonl                  非隐私记忆的变更日志
└── browser-profiles/<botId>/           所选浏览器后端使用的 Bot 浏览器资料
```

| 数据 | 保存方式与职责边界 |
| --- | --- |
| 团队配置与项目状态 | SQLite 拆库。先通过目录库中的群 ID 与目录键定位群文件，再核对群 ID；群名变化不改变存储身份。 |
| 群消息与 Bot 交流 | `ledger.js` 管理 JSONL（每行一个 JSON 对象）账本。状态变更也以追加记录表示；群状态中的近期列表不能替代完整账本。 |
| DSH 会话事件、模型执行历史与附件 | 由 DSH 的公开会话和文件服务管理，插件保存关联并通过宿主接口读写。团队 SQLite 不包揽这些正文。 |
| 长期记忆 | Markdown 入口及主题文件，另有变更日志、快照、审阅进度和归档；记忆与原始聊天历史分别管理。 |
| 聊天检索 | `chat-index.sqlite` 用于检索，不替代会话历史与消息账本作为原始记录。 |
| 用量 | `usage.sqlite` 单独记录模型用量。 |

团队基础状态为“目录库 + Bot 库 + 每群一个库”。兼容导入逻辑仍能处理旧 `state.json` 或旧单库 `team.sqlite`，不能据此把它们写成当前默认存储。

[`home-lock.js`](../ds-bot/src/host/home-lock.js) 与 `store.js` 协调同一团队的写入权。正常取得写锁的宿主负责保存，其他宿主以只读方式跟随；存储层还检查文件变化与锁所有权，避免旧快照覆盖新数据。业务设置优先通过 API 更新，以执行校验、内存更新及运行时生效动作。存储契约详见 [SQLite 操作与一致性](../specs/database.md)。

## 8. 界面与构建产物

界面使用 JavaScript 模块与 React，由 DSH 提供 React、React DOM 及公开界面组件。主要入口在 `src/client/index.js`，组件按功能拆分：

| 界面范围 | 优先阅读 |
| --- | --- |
| 团队侧栏、页面布局和模式切换 | [sidebar.js](../ds-bot/src/client/sidebar.js)、[frame-layout.js](../ds-bot/src/client/frame-layout.js)、[surface.js](../ds-bot/src/client/surface.js) |
| 群聊、成员历史和搜索 | [member-history.js](../ds-bot/src/client/member-history.js)、[group-context.js](../ds-bot/src/client/group-context.js)、[group-search.js](../ds-bot/src/client/group-search.js) |
| 项目卡与任务详情 | [task-board.js](../ds-bot/src/client/task-board.js)、[project-task-detail.js](../ds-bot/src/client/project-task-detail.js)、[task-plans.js](../ds-bot/src/client/task-plans.js)、[task-results.js](../ds-bot/src/client/task-results.js) |
| 设置与模型配置 | [settings-shell.js](../ds-bot/src/client/settings-shell.js)、[bot-settings.js](../ds-bot/src/client/bot-settings.js)、[model-menu.js](../ds-bot/src/client/model-menu.js)、[local-agents-page.js](../ds-bot/src/client/local-agents-page.js) |
| 样式、原创图标和语言 | [styles.js](../ds-bot/src/client/styles.js)、[icons.js](../ds-bot/src/client/icons.js)、[i18n.js](../ds-bot/src/client/i18n.js)、[locales/](../ds-bot/src/client/locales) |

[`scripts/build-client.mjs`](../ds-bot/scripts/build-client.mjs) 使用 esbuild 生成两份产物：`src/client/index.js → client.js`，`src/office/cli.js → office.js`。修改源文件后应重新构建并检查产物一致性，生成文件不手工编辑。`npm pack` 的包内容由 `package.json` 的 `files` 字段约束，仓库文档、测试和上游同步工具不等于插件运行依赖。

## 9. 按需求阅读与维护

| 想了解或修改的内容 | 建议阅读路径 |
| --- | --- |
| 整体启动失败 | `package.json → plugin.js → src/host/entry.js → index.js → channel.js / diagnostics.js` |
| 一个设置保存后没有生效 | 客户端操作 → `api.js → channel.js` 分派 → 对应业务模块 → `store.js`，同时核对 [.agents/skills/ds-bot-doc/](../.agents/skills/ds-bot-doc/SKILL.md) 的接口契约 |
| 群消息发给了谁、结果为何晚到 | `channel.js → groups.js → delivery.js / turns.js → ledger.js` |
| 项目派工、阻塞或终验 | `project-task-detail.js → channel.js → project-tasks.js → project-plan.js / project-recovery.js / project-validation.js` |
| 本地 Codex 等 CLI 的启动与工具调用 | `local-agents/index.js → adapter.js → 具体引擎 → mcp.js` |
| 数据结构与历史迁移 | [拆库设计](plans/2026-11-19-team-sqlite-storage.md) → [split-schema.sql](../ds-bot/src/host/team-storage/split-schema.sql) → `split.js / records.js / project-plans.js` |
| 测试如何隔离与执行 | [AGENTS.md](../AGENTS.md) → `ds-bot/package.json` → `ds-bot/test/` 与 `ds-bot/dev/` |

维护本文时，先核对实际入口、配置与调用方，再更新目录和关系图。新增 API、改变任务生命周期或迁移数据时，应同步维护对应设计、接口契约及相关测试。只改说明文档时，核对内容、链接和命令即可；修改宿主代码或客户端代码时，按 [开发与验收规范](../specs/development.md#测试改动) 选择对应测试、构建和隔离冒烟验证。

## 10. 本地与上游的区别

本文描述本地插件，不把上游的新设计自动视为已实现。与当前导览直接有关的区别如下：

- **会话能力**：上游 [PR #2039](https://github.com/Fei-Craft/DS-Bot/pull/2039) 和 [PR #2042](https://github.com/Fei-Craft/DS-Bot/pull/2042) 已合并删除并行会话及手动新建、切换入口。本地明确跳过，继续保留；对照 `threads.js`、`parts.js` 和客户端会话操作阅读。
- **数据结构**：本地采用团队 SQLite 拆库与项目卡、节点、轮次模型。阅读上游 `store.js`、群聊或后台工作设计时，需要核对本地 `team-storage/` 和项目模块，不能照搬存储描述。
- **产品范围**：本地不维护上游独立桌面应用、移动客户端、手机配对与远程中继、Docker 部署。DSH Desktop 与 DSH Web 中的插件运行仍在维护范围。

本次上游对照使用本地可读的 `upstream/dev@cc46d679af85eeba76855fc56c57785582ec1b1a`，核对了规划目录、运行配置、会话设计及上述删除提交；未执行全量同步。后续采用状态与历史范围以 [上游同步记录](../scripts/upstream-sync/upstream-changelog.md) 为准。

本文完成的是源码与文档核对，未启动业务服务、未访问日用团队数据，也不证明某个运行中的实例已经加载该版本。
