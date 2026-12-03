---
id: dsbot-database
type: "policy"
status: draft
title: 数据库、API 与持久化规范
parent: "dsbot-docs-standards"
references: [dsbot-database-design, dsbot-database-tables]
tags: [database, storage, api]
---

# 数据库、API 与持久化规范

本文维护团队持久化、数据库变更、业务 API 写入与离线维护的项目级规范。当前模型、ER 图、跨库逻辑关系和迁移边界见[数据库设计](database-design.md)，完整物理结构见[表与字段字典](database-tables.md)。接口参数和逐动作字段表由 [ds-bot-doc](../.agents/skills/ds-bot-doc/SKILL.md) 维护；原始存储取舍见[按群拆库设计](features/engineering/2026-11-19-team-sqlite-storage.md)。

## 存储实现与变更边界

- 团队状态使用 Node.js 内置的 `node:sqlite` 同步接口，不经过 ORM。当前入口是 [store.js](../ds-bot/src/host/store.js)，分库存储实现是 [split.js](../ds-bot/src/host/team-storage/split.js)；历史 `state.json` 和单库格式由存储层导入，不能把历史文件当成当前主库。
- 业务修改先走 API 校验、权限检查与运行时保存，再由存储适配器提交；不能新增一条在线 SQL 写入路径绕过宿主内存、修订号或实际生效动作。已有 API 缺少能力时，在所属业务服务和公开插件接口内补齐。
- 当前物理字段、表和群库升级脚本以 [split-schema.sql](../ds-bot/src/host/team-storage/split-schema.sql) 为准。修改持久化契约时，同步 [fields.js](../ds-bot/src/host/team-storage/fields.js)、编码还原及相关接口记录，保留稳定业务 ID、成员次序、目录键和未知扩展字段；`shape_json`、`extra_json` 各自保留原形态与未建模键。
- SQL 中的业务值使用绑定参数；外部输入不得拼成表名、字段名或条件。存储实现中由固定表清单生成 SQL 的路径不能扩展为接受调用方任意标识符。
- 模式演进由存储适配器检查 `PRAGMA user_version`，群库按声明的升级顺序演进；未知版本不能强行按旧结构打开或只修改版本号。变更按影响验证导入、读写往返、失败回滚、跨库一致性与只读宿主行为。
- 相关用例位于 [team-storage.test.js](../ds-bot/test/team-storage.test.js)、[split-team-storage.test.js](../ds-bot/test/split-team-storage.test.js)、[legacy-storage.test.js](../ds-bot/test/legacy-storage.test.js) 和 [store.test.js](../ds-bot/test/store.test.js)。测试选择及执行结果按[开发验收规范](development.md#测试改动)记录，不把本文链接视为已经运行。

## API 修改与设置生效

1. 用业务 API 修改设置。已启用本机受限访问时，[本机受限访问](../.agents/skills/ds-bot-doc/references/operator.md#本机受限访问codex)允许的管理操作使用 `request.py --local --desktop`，无需 DSH 登录材料；其他动作仍走已认证的宿主 API，不自动扩大本机授权。原服务运行校验、更新宿主内存并触发实际生效动作。使用目标项目自己的授权。HTTP `401` 表示会话缺失或不匹配，`403` 要检查目标地址与授权，`bot/read-only` 表示该宿主没有写权。接口名或对象不存在要分别核实。
2. 确认当前版本缺少一项业务操作时，先找谁拥有它。属于插件的设置，在对应 `src/host/` 服务实现或复用校验、持久化和生效逻辑，再接入 `channel.js`。DSH 自身的设置接其公开服务。需要宿主新增能力时记录具体缺口、输入和可验证结果。SQLite 只读核查与离线修复见本文“找到数据归属”和“锁与一致性”。
3. 在同一变更中维护对应接口行。写明业务目的、请求字段的类型与含义、成功值和失败条件、服务函数、数据位置、运行时副作用、回读方法。接口改名或移除时同步更新现有调用方与例子。新增设置页时更新 ds-bot-doc 技能索引。按变更选隔离测试，涉及数据层再核对对应行和重启回读。

## 找到数据归属

先从已认证的 `state` 取得工作区 ID、Bot ID、群 ID 和 `readOnly`。库的位置以目标宿主实际的插件团队目录为准。下面路径相对该目录。测试使用独立的 `.dsh-test-<name>/bot/`。只需回答谁负责、是否启用技能或改动是否落库时，只选必要字段。

| 数据 | 所在位置与关联 |
| --- | --- |
| 团队与共享设置 | `state/catalog.sqlite` 的 `team_state` 单行保存 `revision,workspace_id,main_bot_ids_json,prefs_json,sections_json,capabilities_json`，也保存连接器、IM 与本地智能体配置。`room_catalog(room_id,storage_key,position)` 给出群库目录。 |
| Bot 基础资料 | `state/bots.sqlite` 的 `bots` 按 `bot_id` 定位。`name,role,instructions,model,work_dir,permission,capabilities_json` 分别是名称、标签、持久说明、默认模型、目录、权限及能力名列表。 |
| 群、成员与项目 task | 通过目录中的 storage_key 打开 `state/rooms/<storage_key>/room.sqlite`，按 `rooms.room_id` 再核对。`room_members` 存成员次序；`room_member_settings` 存群内模型与目录覆盖。`tasks,task_rounds` 及计划、收件和恢复明细保存执行证据。群改名后使用原目录键。 |
| SQLite 之外的内容 | 导入的技能和头像有实际文件；密钥由密钥存储管理；供应商模型配置、会话和定时任务分别使用 DSH 服务。群消息正文、附件、记忆正文、检索索引与统计有各自存储。数据库配置标记只证明已记录，操作者授权或实际运行要从相应服务核对。 |

[字段映射](../ds-bot/src/host/team-storage/fields.js) · [建表及群库升级](../ds-bot/src/host/team-storage/split-schema.sql) · [按群拆库设计](features/engineering/2026-11-19-team-sqlite-storage.md)

### 只读查询

下例中的 `team_dir` 指向获准核查的插件团队目录。先查目录键，再选具体群；同名群用 ID 区分。`-readonly` 会让文件不存在时直接失败。对运行中的团队应保持查询短小；以 API 返回的一次状态回答跨库的同一时点问题。

```sh
sqlite3 -readonly "$team_dir/state/catalog.sqlite" \
  'SELECT room_id,storage_key FROM room_catalog ORDER BY position;'
sqlite3 -readonly "$team_dir/state/bots.sqlite" \
  'SELECT bot_id,name,role,length(instructions) AS intro_length FROM bots ORDER BY position;'
sqlite3 -readonly "$team_dir/state/bots.sqlite" \
  'SELECT b.bot_id,b.name,j.value AS skill FROM bots b JOIN json_each(b.capabilities_json) j ORDER BY b.position,j.key;'
sqlite3 -readonly "$team_dir/state/catalog.sqlite" \
  "SELECT j.key AS name,json_extract(j.value,'$.kind') AS kind FROM team_state t JOIN json_each(t.capabilities_json,'$.items') j ORDER BY j.key;"
```

```sql
SELECT room_id, name, admin_bot_id, mode FROM rooms;
SELECT bot_id, work_dir_rule, work_dir, model_override FROM room_member_settings;
SELECT task_pk, round_no, owner_bot_id, assigned_at, started_at, submitted_at
FROM task_rounds ORDER BY task_pk, round_no;
```

## 锁与一致性

- **宿主写锁**为 `bot/state.lock`。持有者在内存中维护团队，服务会保存整体快照。宿主负责通过身份、进程和心跳确认所有权及接管。在线配置由写锁宿主的 API 提交。`state.readOnly` 有原因时切到持锁宿主。不要删除或伪造锁，也不要读取或输出锁里的随机值。[home-lock.js](../ds-bot/src/host/home-lock.js) · [store.js](../ds-bot/src/host/store.js)
- **SQLite 事务锁**由数据库引擎管理。当前分库增量写使用 `ATTACH`、`journal_mode=DELETE`、`synchronous=FULL` 与 `BEGIN IMMEDIATE`，可在同一事务修改目录库、Bot 库及若干群库。群集合改变或一次变更超过八个群时，存储层会发布一整套新库。在线读遇到 `SQLITE_BUSY/LOCKED` 结束长事务，短暂等待后重试只读请求，或回到宿主 API。`busy_timeout` 只影响等待时间，不能授予宿主写权。[split.js](../ds-bot/src/host/team-storage/split.js)
- **备份和副本**应包含同一时间点的整套 `state/`。离线维护先经授权停止所有会写该团队的宿主，确认所有权已正常释放，保留原目录并复制一致副本。单独复制正在写入的某个 SQLite 文件，或删除 `-journal/-wal/-shm`，可能丢失数据。历史单库或其他索引的日志模式可能不同。只读核查使用引擎打开，保留它需要的日志。
- **离线修复**先检查 `PRAGMA user_version` 与目标表结构，在维护副本上用参数化条件锁定唯一业务 ID，预先读取旧值，变更使用事务并核对命中行数。跨库变化通过项目存储适配器保留 `shape_json/extra_json`、目录键、修订号、关联和完整提交。修改失败时回滚，保留原备份。操作完对相关库分别运行 `PRAGMA integrity_check`（应返回 ok）、`PRAGMA foreign_key_check`（应为空），再在隔离宿主启动副本，按同一 ID 回读业务结果。正式替换需对应维护授权及可用回退点。用户的日用团队与隔离测试严格分开。

离线备份可在可写副本的目录内进行事务演练。以下例子仅适用于**已停机的一致副本**，它检查唯一匹配并回滚，不发布任何更改。正式岗位变更使用 `update-bot`。

```python
import sqlite3
from pathlib import Path

def rehearse_intro(copy_root, bot_id, proposed_intro):
    db_path = (Path(copy_root) / "state" / "bots.sqlite").resolve()
    db = sqlite3.connect(db_path.as_uri() + "?mode=rw", uri=True, timeout=2)
    try:
        db.execute("BEGIN IMMEDIATE")
        rows = db.execute("UPDATE bots SET instructions=? WHERE bot_id=?",
                          (proposed_intro, bot_id)).rowcount
        if rows != 1:
            raise ValueError("expected one existing Bot")
        actual, = db.execute("SELECT instructions FROM bots WHERE bot_id=?", (bot_id,)).fetchone()
        if actual != proposed_intro:
            raise ValueError("unexpected readback")
    finally:
        try:
            db.rollback()
        finally:
            db.close()
```


## 生命周期状态索引升级兼容

`tasks.status`的生命周期值是任务事实的派生索引，`shape_json.status`区分其投影版本。新写入的schemaVersion=1生命周期卡使用lifecyclePhase；其他项目卡保留reviewPhase及历史phase/derived的校验。读取不得把status列注入为生命周期完成事实。

.53及之前的reviewPhase索引可能没有考虑已在已解决issue.decisions采用的答复。仅当旧列为active、当前有效事实派生done，且去掉已解决问题决定中questionIds的旧投影仍为active时，允许加载这一已知旧索引。采用事实、回执和人工验收要求保留不变；新lifecyclePhase索引及其他不一致仍拒绝。只读加载不改库，涉及该群事实变化的正常宿主required save才更新当前派生索引与标记；启动推进会更新完成阶段与修订号，无变化的空写不强制刷新所有群。跨版验证必须包含旧索引状态和真实只读快照读取，不能仅用新编码器生成夹具再往返。

## 任务解释的派生缓存

插件 home 下 `task-explanations/<群与卡的 SHA-256>/<消息 key 与语言的 SHA-256>.json` 保存 `{messageKey,sourceHash,language,text,generatedAt}`。sourceHash 包含原文、说话人上下文、语言与规则版本；生成成功才原子替换，失败不保存。不参与任务状态、模型输入输出或 SQLite 修订。只读宿主可读有效缓存，生成受团队写锁约束。宿主停止后可仅删除此派生目录，下次点击重新生成，原消息不受影响。


## 生命周期事实与投递恢复

新卡在原 `tasks.extra_json.lifecycle` 保存版本、五阶段事实、角色／政策快照、问题及决定、阶段 receipt、派工 deliveries、正式结果 formalResults 和面向小圈的 notifications。阶段和 TODO 视图由原 plan／round 与有效 receipt 推导，不建另一套可任意勾选的 TODO 表。普通专业角色绑定保存到群库 `group_member_roles`，目录、Prompt正文/历史和协议版本分别保存到 catalog 的 `role_definitions/role_prompt_versions/role_api_bindings`；`task_role_snapshots` 保存每次分析与执行采用的角色、Prompt版本和正文。`role_config_events` 按共享或群归属保存变更。原 `taskRoleBindings` 只保留 testingRequired 和用户Git授权等政策，旧 roles 导入后不再作为新真值；授权带稳定ID、具体仓库／目标／操作和用户来源，模型参数不能创建授权。

群库升级 `@room-upgrade 9` 为 `task_plan_nodes` 和 `task_round_plans` 增加 `extra_json`，编码还原保留 stage、deliveryKind、生命周期 binding 和未知扩展键。规范列优先，不让 extra_json 覆盖列中的身份及依赖。升级复用现有写锁和保存事务。 用户明确取消全部技术阶段时，允许保留无节点计划；SQLite 解码须将其节点还原为空数组，重启、回滚回读及任务详情仍可查询。

发布分析、轮次与 delivery、交卷与 formalResults 都分别在同次保存中提交。投递和 Git 在事务外执行；成功后保存回执，重启恢复原义务并去重。存储失败必须恢复完整内存草稿，不能遗留已开工、已提交或已通知的假状态。历史卡只有 `reconcile_stage` 核实原 accepted round 与只读 Git 证明后才迁移，读取、父卡完成或旧 status=done 都不自动补齐阶段。

角色目录库升级为 v2，群库升级为 v10，沿原事务升级。管理员仍以 rooms.admin_bot_id、任务助理仍以 projectAssistantId 为唯一任命；专业表不复制这两种身份。新群 memberRoles=[] 与未迁移的旧群须区分，显式空关系重启后不得回退全员专业权限。角色配置、问题和通知义务同次提交，Prompt 的 id/content 映射物理 prompt_id/body，协议 version 映射 protocol_version；跨库引用由业务层验证。旧阶段 receipt 不可改写，跨版本合法复用追加 adoption receipt；新需求不得自动 carry 旧轮次。

## 正式任务会话的持久归属

群库 v11 引入 task_session_bindings，v12 将 purpose 的 CHECK 扩为 reception / coordination / execution，分别对应管理员接待、助理协调与专业执行。迁移在原 SQLite 事务内重建该表并完整复制原列，失败回滚原版本和原绑定；未知扩展不丢失。它保存 task/Bot/purpose/work 与当前 Session、历史分段、来源、可信 checkpoint 和 transition。绑定预留、current 指针与相关 round/work 引用在原 required save/SQLite 事务下更新，网络创建与投递在事务外执行。新卡受理同次保存 tasks.extra_json.managementReception 交接义务，创建结果不明保留 unknown 和可见问题，不以再次派工代替核实；旧在途工作按原持久路由继续。

任务换段 marker 的 taskId/bindingId/operationId 与已领取输入 payload 在团队 state.switching 持久保存；清结前必须完成目标 flush。checkpoint 的公开覆盖按 surface-position 解释，operationSeqs 关联正式压缩事件；覆盖不代表消费。完整字段、唯一性及原形往返见 [task_session_bindings](database-tables.md#room-task_session_bindings)。当前没有安装或改写日用数据库。
