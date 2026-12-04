---
id: dsbot-database-design
type: "submodule-design"
title: 当前数据库设计、ER 关系与持久化边界
status: draft
parent: "dsbot-module-engineering"
references: [dsbot-database-tables, dsbot-runtime-flows, dsbot-task-roles]
tags: [database, er, persistence]
---

# 当前数据库设计、ER 关系与持久化边界

当前团队存储是 **目录库 + Bot 基础库 + 每群一份群库**，不是一份 `state.json`，也不是一张把所有聊天都存进去的表。数据库结构由仓库 DDL 和编解码共同定义。本文解释数据模型与关系；操作授权、业务写入、写锁和离线维护继续以[数据库规范](database.md)为准，逐字段结构见[表与字段字典](database-tables.md)。

本文按当前源码在隔离内存 SQLite 中执行新库建表路径后核对；未打开用户团队数据库。团队拆库共有 3 种库、29 张业务表、355 个字段：catalog 6 表／69 字段、Bot 基础库 1 表／32 字段、单群库 22 表／254 字段。catalog 新库版本为 2，Bot 库为 1，群库为 11。版本来自 `split.js` 的 DDL 分段与升级数量，表示新建或写入升级后的目标结构，不表示某个用户已安装实例已经升级。

## 1. 文件与业务对象归属

```text
<插件 home>/
├── state.lock
├── state/
│   ├── catalog.sqlite                  团队根、群目录、共享角色与 Prompt
│   ├── bots.sqlite                     Bot 基础资料
│   └── rooms/<storage_key>/room.sqlite 单群、成员覆盖、任务、计划、角色关系与快照
├── ledger/<编码后的 book>.jsonl        群消息与 Bot 交流的原文和追加事件
├── chat-index.sqlite                   可派生的聊天全文检索索引
├── usage.sqlite                        模型调用用量
├── memory/                             Bot、群、团队记忆及日志／快照
├── secrets.json                        密钥存储；不在团队明文列中保存密钥正文
└── task-explanations/                   任务解释派生缓存
```

`home` 来自 `createRuntime` 配置，默认在 DSH home 下的 `bot/`。目录键由 `storageKey(roomId)` 生成，并写入 `room_catalog`；改群名不改目录身份。实际数据核查先按目录表定位并核对 `rooms.room_id`，不按群名猜路径。

| 物理位置 | 原生表 | 主要作用 |
| --- | --- | --- |
| catalog | `team_state`、`room_catalog`、`role_definitions`、`role_prompt_versions`、`role_api_bindings`、`role_config_events` | 团队唯一根记录、群库索引、角色及指引历史。 |
| bots | `bots` | 共享的 Bot 基础资料、默认模型／目录／权限和私聊会话引用。 |
| room | 22 张表，见下面 ER 图及字段字典 | 单群业务状态、两类任务、计划与执行、收件／恢复、角色分配、快照及正式任务会话绑定。 |

`team_state` 的 `works_json/requests_json` 等容器、`rooms` 的 `sessions_json/goal_json`、实体的 `extra_json` 都仍是实际设计的一部分；不能因为有关系表就说全部状态已经规范化到独立表。

证据：[split.js](../ds-bot/src/host/team-storage/split.js)、[split-schema.sql](../ds-bot/src/host/team-storage/split-schema.sql)、[records.js](../ds-bot/src/host/team-storage/records.js)、[fields.js](../ds-bot/src/host/team-storage/fields.js)。

## 2. 团队、Bot 和群的逻辑关系

本图的虚线是**跨文件的业务引用或定位**，不是 SQLite 外键；实线文字注明实际本库外键。它回答“从团队怎样找到某群，再怎样找到成员资料”。

```mermaid
flowchart LR
    subgraph CAT["catalog.sqlite"]
      TEAM["team_state<br/>singleton = 1"]
      CATALOG["room_catalog<br/>room_id / storage_key"]
    end
    subgraph BOT["bots.sqlite"]
      BOTS["bots<br/>bot_id"]
    end
    subgraph ROOM["某群 room.sqlite"]
      R["rooms<br/>room_id，最多一行"]
      MEMBERS["room_members<br/>room_id + position"]
      SETTINGS["room_member_settings<br/>room_id + bot_id"]
    end
    TEAM -->|"本库 FK：team_id → singleton"| CATALOG
    CATALOG -.->|"storage_key 定位文件，room_id 核对身份"| R
    R -->|"本库 FK：room_id"| MEMBERS
    R -->|"本库 FK：room_id"| SETTINGS
    MEMBERS -.->|"bot_id，跨库逻辑引用"| BOTS
    SETTINGS -.->|"bot_id，跨库逻辑引用"| BOTS
    TEAM -.->|"main_bot_ids_json，逻辑引用"| BOTS
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class CATALOG,R,BOTS focus;
```

成员按 `(room_id,position)` 保存，允许历史重复 Bot ID；成员设置按 `(room_id,bot_id)` 保存，还可能保留退群或已删除成员的历史配置。所以不能把它们误写成一张由 Bot ID 唯一标识的成员表。群管理员在 `rooms.admin_bot_id`；任务助理 `projectAssistantId` 等尚未列化的群属性由 `rooms.extra_json` 保留。

## 3. 群任务与项目执行 ER 图

下面只画群库内真实声明的外键，并拆为两张，避免把 22 张表压成无法阅读的大图。`||` 表示关系一侧的一条记录，`o{` 表示零到多条；图中的字段用于识别连接，完整复合键见字段字典。

```mermaid
erDiagram
    rooms ||--o{ room_members : room_id
    rooms ||--o{ room_member_settings : room_id
    rooms ||--o{ room_todos : room_id
    rooms ||--o{ tasks : room_id
    tasks ||--o{ task_intakes : task_pk
    tasks ||--o{ task_rounds : task_pk
    tasks ||--o{ task_notes : task_pk
    tasks ||--o| task_blocks : task_pk
    tasks ||--o{ task_plans : task_pk
    tasks ||--o{ task_session_bindings : task_pk
    task_plans ||--o{ task_plan_nodes : task_and_version
    task_plan_nodes ||--o{ task_plan_dependencies : predecessor
    task_plan_nodes ||--o{ task_plan_dependencies : successor
    rooms {
      TEXT room_id PK
    }
    tasks {
      INTEGER task_pk PK
      TEXT room_id FK
      TEXT source_kind
      TEXT task_id
    }
    task_plans {
      INTEGER task_pk PK,FK
      INTEGER plan_version PK
    }
    task_plan_nodes {
      INTEGER task_pk PK,FK
      INTEGER plan_version PK,FK
      INTEGER node_no PK
      TEXT owner_bot_id
    }
    task_session_bindings {
      TEXT binding_id PK
      INTEGER task_pk FK
      TEXT bot_id
      TEXT purpose
      TEXT session_id
      TEXT phase
    }
```

`tasks.source_kind='member'` 对应 `room.tasks`，`'project'` 对应 `room.projectCards`；对外定位使用 `(room_id,source_kind,task_id)`，`task_pk` 只是群库内部连接键。`task_intakes.intake_id` 关联账本收件，**没有**指向 `project_inbox` 的外键；历史收件和当前收件处理列表不能被当成同一集合。

`task_session_bindings` 只保存正式项目工作与当前 DSH Session 的绑定、分段、检查点和换段准备。它的 `phase`（`allocating`、`ready`、`unknown`、`closed`）描述绑定是否可投递，不描述项目卡或计划节点是否完成；实际对话、工具调用和回执仍在 DSH Session 事件中。这个外键因此只能回答“这份工作属于哪张项目卡”，不能替代 DSH 历史或生命周期回执。

计划节点依赖仅来自 `task_plan_dependencies`，节点编号相邻不构成依赖。DDL 要求 `predecessor_no < successor_no`；节点也允许引用一个历史复用轮次，源码 `task_plan_nodes.reuse_round` 有指向 `task_rounds` 的外键，图为减少交叉线未画这条可选边。

```mermaid
erDiagram
    task_rounds ||--o| task_round_plans : task_and_round
    task_plan_nodes ||--o{ task_round_plans : task_version_node
    task_round_plans ||--o{ task_round_inputs : consuming_round
    task_round_plans ||--o{ task_round_inputs : source_round
    task_round_plans ||--o| task_node_blocks : task_and_round
    task_node_blocks ||--o{ task_recovery_decisions : task_and_round
    task_rounds {
      INTEGER task_pk PK,FK
      INTEGER round_no PK
      TEXT owner_bot_id
      TEXT dispatch_id
      INTEGER started_at
      INTEGER submitted_at
    }
    task_round_plans {
      INTEGER task_pk PK,FK
      INTEGER round_no PK,FK
      INTEGER plan_version FK
      INTEGER node_no FK
      INTEGER previous_round FK
      INTEGER superseded_by FK
      TEXT artifact_ref
    }
    task_round_inputs {
      INTEGER task_pk PK,FK
      INTEGER round_no PK,FK
      INTEGER predecessor_no PK
      INTEGER source_round FK
    }
```

一个节点可以有多次历史轮次；部分唯一索引 `current_node_round` 只限制 `superseded_by IS NULL` 的当前绑定。`task_round_plans.previous_round/superseded_by` 另有指向 `task_rounds` 的自历史引用，`task_recovery_decisions.next_round` 可指向恢复轮次，详见字段字典。`task_round_inputs.source_round < round_no` 保留本轮到底消费了哪个前驱产物，不用“最新轮次”覆盖历史输入。

`project_inbox` 是本群收件表，`project_branches` 是本群仓库观察表，它们没有声明通向 `rooms` 的 FK；其群作用域由所在文件和编解码确定。不能为了图完整画出不存在的物理 FK。

## 4. 角色、Prompt 历史与任务快照

角色定义和 Prompt 历史在 catalog，专业角色分配和任务快照在 room。下图仅实线表达实际本库外键；两个文件中的 `role_config_events` 是不同表。

```mermaid
erDiagram
    role_definitions ||--o{ role_prompt_versions : role_id
    role_definitions ||--o{ role_api_bindings : role_id
    rooms ||--o{ group_member_roles : room_id
    rooms ||--o{ role_config_events : room_id
    tasks ||--o{ task_role_snapshots : task_pk
    role_definitions {
      TEXT role_id PK
      INTEGER role_version
    }
    role_prompt_versions {
      TEXT role_id PK,FK
      TEXT prompt_id PK
      INTEGER version PK
      TEXT body
    }
    group_member_roles {
      TEXT room_id PK,FK
      TEXT bot_id PK
      TEXT role_id PK
    }
    task_role_snapshots {
      TEXT snapshot_id PK
      INTEGER task_pk FK
      INTEGER round_no
      TEXT role_id
      TEXT prompt_id
      INTEGER prompt_version
      TEXT prompt_body
    }
```

图中的 `role_config_events` 指群库的同名表；catalog 中的共享配置事件表未画入。`group_member_roles.role_id → catalog.role_definitions.role_id`、成员 `bot_id → bots.bot_id`、快照的 Prompt 版本均为跨库逻辑引用，由角色业务与编解码校验。`task_role_snapshots.round_no` 也没有复合外键，`decodeRoomRoles` 会核对目标轮次存在。

快照保存当时的 Prompt 正文，团队后来修改默认指引不会自动改写历史执行的依据。管理员与任务助理保留原唯一任命，不在普通专业角色表复制身份。角色定义、角色快照及用户 Git 授权分别有含义；角色不授予系统权限。

证据：[project-roles.js](../ds-bot/src/host/team-storage/project-roles.js)、[task-role-plugins.js](../ds-bot/src/host/task-role-plugins.js)、[task-role-prompts.js](../ds-bot/src/host/task-role-prompts.js)。

## 5. 生命周期事实不是新增的几张关系表

| 运行时对象 | 当前物理位置 | 解释 |
| --- | --- | --- |
| `card.lifecycle` | 项目 `tasks.extra_json.lifecycle` | 版本、阶段、政策、问题、receipt、deliveries、formalResults、notifications 等嵌套事实。没有独立的 lifecycle／issue／delivery SQL 表。 |
| `card.plans` | `task_plans`、`task_plan_nodes`、`task_plan_dependencies` | canonical plan 的唯一正式明细；lifecycle 中只保留计划引用。 |
| `round.planNode` | `task_round_plans` 及输入／阻塞／恢复明细 | 已有标准字段列化；stage、itemId、deliveryKind 等扩展通过对应 `extra_json` 保留。 |
| `card.roleSnapshots`、`round.roleSnapshots` | `task_role_snapshots` | 任务或轮次的版本化角色快照；不能仅依赖当前角色设置重建。 |
| `room.memberRoles` | `group_member_roles` | 当前专业关系。旧 taskRoleBindings.roles 只用于导入兼容；显式空数组不能退回旧的全员默认。 |
| `card.taskSessions` | `task_session_bindings`，并保留少量 `tasks.shape_json`／`extra_json` 形态信息 | 正式项目工作到 DSH 会话的绑定、历史分段、检查点和换段状态；会话事件不复制到此表。 |

这里最重要的判断是：**SQL 列表不是完整业务模型**。分析“为什么任务未完成”还需解码生命周期和对应正式回执；只看 `tasks.status` 或有没有 `submitted_at` 不够。映射见 [project-plans.js](../ds-bot/src/host/team-storage/project-plans.js)、[project-roles.js](../ds-bot/src/host/team-storage/project-roles.js) 和[生命周期核心](../ds-bot/src/host/project-lifecycle.js)。

## 6. 主线保存的三个边界

一次派工或一次任务更新不是一个覆盖所有数据源的数据库事务。下面的图说明各边界何时得到自己的确认；箭头上的动作均来自当前实现。

```mermaid
flowchart LR
    API["工具或 API 请求"] -->|"项目命令：save({ mutate })"| MUTATE["队列内 mutate<br/>取得 undo"]
    MUTATE -->|"write 成功后才发布 revision"| SQL["团队拆库 SQLite<br/>catalog / bots / room"]
    API -->|"旧式：先改 state，再 save()"| DIRECT["写当时 snapshot<br/>revision 先在内存加一"]
    DIRECT -->|"storage.write"| SQL
    DELIVERY["delivery.deliver"] -->|"先 append，再等待 written"| LEDGER["ledger/*.jsonl<br/>Bot 往来与群消息账本"]
    DELIVERY -->|"followup 或 steer"| DSH["DSH Session<br/>对话、工具与事件"]
    DSH -->|"sessions.flush 回执"| DELIVERY
    DELIVERY -->|"再追加 delivered 标记（尽力写入）"| LEDGER
    CHECKPOINT["task-checkpoints"] -->|"eventsBackwards 核实／恢复"| DSH
    CHECKPOINT -->|"save checkpoint 元数据"| SQL
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    classDef pending fill:#fef3c7,stroke:#d97706,color:#78350f;
    class SQL,LEDGER,DSH focus;
    class DELIVERY,CHECKPOINT,DIRECT pending;
```

带 `mutate` 的项目命令在保存队列内改动状态并返回 `undo`：若 `storage.write` 失败，`store.save` 会撤销该变更和会话绑定；`revision` 也只在写入成功后发布。旧式路径则是调用方先直接改内存再调用无 `mutate` 的 `save()`，该路径在写入前已将 `revision` 加一，保存失败没有同样的通用业务撤销。文档中的“可撤销保存”因此只指前者，不能推广为全部 `store.save` 调用。账本则按每个 book 的队列追加：`delivery.deliver` 对 Bot 间消息先写原文并等待落盘，`sessions.flush` 成功后再追加 `delivered` 标记；后一个标记的失败只会影响对话展示，不能倒推消息没有进入 Session。任务检查点保存的是经 DSH 事件核实后的摘要与范围，恢复时仍以 `eventsBackwards` 的原始事件为依据。故 SQLite 已保存、账本原文已写入、DSH 已接收以及工作已完成是四个不同的事实，流程图和排障都不能把它们合并为一个“已保存”。

`chat-index.sqlite` 与 `usage.sqlite` 从会话日志派生索引或计量，删除或重建它们不会成为项目任务或账本的真值变更；它们不应出现在上述派工提交链中。

证据：[store.js](../ds-bot/src/host/store.js) 的 `save`、[split.js](../ds-bot/src/host/team-storage/split.js) 的 `write`／`edit`／`publish`、[ledger.js](../ds-bot/src/host/ledger.js) 的 `append`／`written`、[delivery.js](../ds-bot/src/host/delivery.js) 的 `deliver`、[task-checkpoints.js](../ds-bot/src/host/task-checkpoints.js) 的 `recoverInput`／`capture`。

## 7. 读写、事务与模式演进

1. 业务入口经权限／版本／对象校验后，由 `store.save` 排队；团队写锁 `state.lock` 和保存时的 stamp／guard 防止其他宿主或旧快照覆盖。
2. 群集合不变、变更群不超过八个时，`split.js` 对 catalog、Bot 库及相关群库 `ATTACH`，要求 `journal_mode=DELETE`、`synchronous=FULL`，以 `BEGIN IMMEDIATE` 更新。不要把它改写成当前采用 WAL 的多库事务。
3. 群集合改变或超过八个群时，构建 `state.candidate`，完整往返核对并发布整套目录；`state.previous` 用于中断恢复。这些是存储实现拥有的恢复文件，不是可随意清除的缓存。
4. 新建 catalog 使用包含当前角色表的基础段；catalog v1 写入时应用 upgrade 2。群新库执行基础 DDL 和 upgrade 2～11，旧群库按 `user_version` 顺序升级；只读打开不会强行升级。第 11 次升级加入 `task_session_bindings`，所以保存后的正式任务会话绑定可与任务本库连接。
5. 旧 `team.sqlite` 或 `state.json` 是导入来源；冲突历史需要选定真值，不能把较新 JSON 的内容静默丢掉。降级导出会拒绝旧模型无法表达的计划或覆盖配置。
6. `shape_json` 区分缺键、显式 null、空集合和原顺序；`extra_json` 保留未知属性，触发器禁止已列化的普通映射键混入该层 extra。改字段需一起更新映射、编解码和升级。

`PRAGMA foreign_key_check` 只检查本库声明的 FK，不能证明跨库 Bot／角色／会话引用正确；空库完整性通过也不是业务数据迁移验收。团队数据库、JSONL、DSH 会话、网络投递和 Git 各有提交边界，跨边界通过持久义务与回执恢复。

测试入口：[split-team-storage.test.js](../ds-bot/test/split-team-storage.test.js)、[project-lifecycle-storage.test.js](../ds-bot/test/project-lifecycle-storage.test.js)、[project-roles-storage.test.js](../ds-bot/test/project-roles-storage.test.js)、[legacy-storage.test.js](../ds-bot/test/legacy-storage.test.js)。本轮只验证 DDL 最终结构，不把这些用例的存在写成本轮运行通过。

## 8. 当前设计与方案沿革

[原按群拆库方案](features/engineering/2026-11-19-team-sqlite-storage.md)解释最初拆分和导入取舍；[项目派工设计](features/tasks/2026-11-19-project-task-dispatch.md)解释计划与轮次；[生命周期与角色设计](features/tasks/2026-11-30-task-lifecycle-role-plugins.md)保留扩展阶段和接口设计。当前结构以本页、字段字典和对应源码为核验入口，历史方案中的版本表不能替代当前完整 DDL。

## 本子模块目标

[目标与范围](architecture/modules/storage-goals.md)补充使用者、范围与完成条件；接口和状态契约继续由本文维护。
