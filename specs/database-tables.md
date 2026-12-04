---
id: dsbot-database-tables
type: "api-contract"
title: 团队数据库表与字段字典
status: draft
parent: dsbot-database-design
references: [dsbot-database]
tags: [database, schema, fields]
---

# 团队数据库表与字段字典

本表由仓库 `split-schema.sql` 在独立内存数据库中执行后读取，覆盖当前新建库结构及群库升级 2～10 的最终结构；未连接日用数据。来源与关系解释见[数据库设计](database-design.md)。

字段列表为物理结构，业务对象的 camelCase 字段应继续对照 `fields.js`、`project-plans.js`、`project-roles.js`。`PK1/PK2` 表示复合主键次序；“列声明”中的 `NULL` 仅表示未显式声明 NOT NULL，主键语义还受 STRICT 和 SQLite 规则约束。默认值与外键均来自实际 DDL。

共同约定：时间字段以 Unix 毫秒保存；带 CHECK 的布尔列使用 0/1；`shape_json` 保存缺键／null／集合顺序等形态，`extra_json` 保留该层尚未映射的属性。具体 CHECK、STRICT、唯一索引及触发器以链接的 SQL 为准，不从字段类型推断业务枚举。

## catalog（当前新库版本 2）

| 表 | 用途 |
| --- | --- |
| [role_api_bindings](#catalog-role_api_bindings) | 角色的受信任动作与阶段协议版本。 |
| [role_config_events](#catalog-role_config_events) | 角色配置变更记录；catalog 和 room 各有一张同名表，作用域不同。 |
| [role_definitions](#catalog-role_definitions) | 团队专业角色定义、启用状态与版本。 |
| [role_prompt_versions](#catalog-role_prompt_versions) | 按角色、Prompt ID 和版本保存指引正文历史。 |
| [room_catalog](#catalog-room_catalog) | 按群业务 ID 定位群库 storage_key，并保存群排列。 |
| [team_state](#catalog-team_state) | 唯一团队根记录、修订号与共享配置；JSON 容器不是独立关系表。 |

### catalog role_api_bindings

角色的受信任动作与阶段协议版本。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `role_id` | TEXT | NOT NULL | PK1 | 无 | role_definitions.role_id（组 0） |
| `protocol_version` | INTEGER | NOT NULL | PK2 | 无 | — |
| `actions_json` | TEXT | NOT NULL | — | 无 | — |
| `stages_json` | TEXT | NOT NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### catalog role_config_events

角色配置变更记录；catalog 和 room 各有一张同名表，作用域不同。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `event_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `room_id` | TEXT | NULL | — | 无 | — |
| `entity_type` | TEXT | NULL | — | 无 | — |
| `entity_id` | TEXT | NULL | — | 无 | — |
| `version` | INTEGER | NULL | — | 无 | — |
| `actor` | TEXT | NULL | — | 无 | — |
| `at` | INTEGER | NULL | — | 无 | — |
| `before_json` | TEXT | NULL | — | 无 | — |
| `after_json` | TEXT | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### catalog role_definitions

团队专业角色定义、启用状态与版本。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `role_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `name` | TEXT | NULL | — | 无 | — |
| `description` | TEXT | NULL | — | 无 | — |
| `role_version` | INTEGER | NULL | — | 无 | — |
| `enabled` | INTEGER | NOT NULL | — | 无 | — |
| `source` | TEXT | NULL | — | 无 | — |
| `protected` | INTEGER | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### catalog role_prompt_versions

按角色、Prompt ID 和版本保存指引正文历史。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `role_id` | TEXT | NOT NULL | PK1 | 无 | role_definitions.role_id（组 0） |
| `prompt_id` | TEXT | NOT NULL | PK2 | 无 | — |
| `version` | INTEGER | NOT NULL | PK3 | 无 | — |
| `purpose` | TEXT | NULL | — | 无 | — |
| `body` | TEXT | NULL | — | 无 | — |
| `source` | TEXT | NULL | — | 无 | — |
| `created_by` | TEXT | NULL | — | 无 | — |
| `created_at` | INTEGER | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### catalog room_catalog

按群业务 ID 定位群库 storage_key，并保存群排列。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `team_id` | INTEGER | NOT NULL | — | 1 | team_state.singleton（组 0） |
| `position` | INTEGER | NOT NULL | — | 无 | — |
| `storage_key` | TEXT | NOT NULL | — | 无 | — |

### catalog team_state

唯一团队根记录、修订号与共享配置；JSON 容器不是独立关系表。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `singleton` | INTEGER | NULL | PK1 | 无 | — |
| `version` | INTEGER | NULL | — | 无 | — |
| `revision` | INTEGER | NULL | — | 无 | — |
| `workspace_id` | TEXT | NULL | — | 无 | — |
| `main_bot_ids_json` | TEXT | NULL | — | 无 | — |
| `private_archives_json` | TEXT | NULL | — | 无 | — |
| `agents_json` | TEXT | NULL | — | 无 | — |
| `sections_json` | TEXT | NULL | — | 无 | — |
| `capabilities_json` | TEXT | NULL | — | 无 | — |
| `exchanges_json` | TEXT | NULL | — | 无 | — |
| `exchange_turns_json` | TEXT | NULL | — | 无 | — |
| `works_json` | TEXT | NULL | — | 无 | — |
| `abandoned_works_json` | TEXT | NULL | — | 无 | — |
| `requests_json` | TEXT | NULL | — | 无 | — |
| `room_batches_json` | TEXT | NULL | — | 无 | — |
| `questions_json` | TEXT | NULL | — | 无 | — |
| `views_json` | TEXT | NULL | — | 无 | — |
| `closed_cards_json` | TEXT | NULL | — | 无 | — |
| `prefs_json` | TEXT | NULL | — | 无 | — |
| `switching_json` | TEXT | NULL | — | 无 | — |
| `computer_json` | TEXT | NULL | — | 无 | — |
| `connectors_json` | TEXT | NULL | — | 无 | — |
| `connector_requests_json` | TEXT | NULL | — | 无 | — |
| `mail_requests_json` | TEXT | NULL | — | 无 | — |
| `secret_requests_json` | TEXT | NULL | — | 无 | — |
| `im_json` | TEXT | NULL | — | 无 | — |
| `local_agents_json` | TEXT | NULL | — | 无 | — |
| `whale_stored` | INTEGER | NULL | — | 无 | — |
| `legacy_main_bot_id` | TEXT | NULL | — | 无 | — |
| `legacy_closed_views_json` | TEXT | NULL | — | 无 | — |
| `legacy_btw_cards_json` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

## bots（当前新库版本 1）

| 表 | 用途 |
| --- | --- |
| [bots](#bots-bots) | 跨群共享的 Bot 基础身份、默认模型／目录／权限和私聊会话关联。 |

### bots bots

跨群共享的 Bot 基础身份、默认模型／目录／权限和私聊会话关联。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `bot_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `position` | INTEGER | NOT NULL | — | 无 | — |
| `source_id` | TEXT | NULL | — | 无 | — |
| `name` | TEXT | NULL | — | 无 | — |
| `role` | TEXT | NULL | — | 无 | — |
| `instructions` | TEXT | NULL | — | 无 | — |
| `color` | TEXT | NULL | — | 无 | — |
| `avatar_json` | TEXT | NULL | — | 无 | — |
| `model` | TEXT | NULL | — | 无 | — |
| `effort` | TEXT | NULL | — | 无 | — |
| `applied_model` | TEXT | NULL | — | 无 | — |
| `applied_effort` | TEXT | NULL | — | 无 | — |
| `section_id` | TEXT | NULL | — | 无 | — |
| `work_dir` | TEXT | NULL | — | 无 | — |
| `created_by` | TEXT | NULL | — | 无 | — |
| `created_at` | INTEGER | NULL | — | 无 | — |
| `capabilities_json` | TEXT | NULL | — | 无 | — |
| `permission` | TEXT | NULL | — | 无 | — |
| `pinned` | INTEGER | NULL | — | 无 | — |
| `is_private` | INTEGER | NULL | — | 无 | — |
| `hidden` | INTEGER | NULL | — | 无 | — |
| `computer_json` | TEXT | NULL | — | 无 | — |
| `browser_grants_json` | TEXT | NULL | — | 无 | — |
| `session_id` | TEXT | NULL | — | 无 | — |
| `segments_json` | TEXT | NULL | — | 无 | — |
| `open_parts_json` | TEXT | NULL | — | 无 | — |
| `kickoff_json` | TEXT | NULL | — | 无 | — |
| `blocked_json` | TEXT | NULL | — | 无 | — |
| `failures_json` | TEXT | NULL | — | 无 | — |
| `legacy_lab_json` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

## room（当前新库版本 10）

| 表 | 用途 |
| --- | --- |
| [group_member_roles](#room-group_member_roles) | 群成员专业角色关系；管理员和任务助理不在这里重复任命。 |
| [project_branches](#room-project_branches) | 群内观察到的仓库分支、目标、工作树与最近观察时间。 |
| [project_inbox](#room-project_inbox) | 群收件记录、原消息序号、处理状态及分析时间；不直接存原文。 |
| [role_config_events](#room-role_config_events) | 角色配置变更记录；catalog 和 room 各有一张同名表，作用域不同。 |
| [room_member_settings](#room-room_member_settings) | 群内成员目录规则和模型覆盖，不要求仍是现成员。 |
| [room_members](#room-room_members) | 按原位置保存群成员；历史重复 Bot ID 允许存在。 |
| [room_todos](#room-room_todos) | 群共享待办及完成事实；与项目卡生命周期不同。 |
| [rooms](#room-rooms) | 单群根记录、管理员、成员会话与群配置；一份群库最多一行。 |
| [task_blocks](#room-task_blocks) | 成员任务当前系统阻塞；与项目节点阻塞表不同。 |
| [task_intakes](#room-task_intakes) | 项目任务关联的有序收件号，原话按群账本序号追溯。 |
| [task_node_blocks](#room-task_node_blocks) | 项目轮次的当前节点阻塞、原因、证据及解决时间。 |
| [task_notes](#room-task_notes) | 成员任务的有序备注。 |
| [task_plan_dependencies](#room-task_plan_dependencies) | 同卡同版显式依赖边；前驱号小于后继号。 |
| [task_plan_nodes](#room-task_plan_nodes) | 每版计划的节点、负责人、仓库、目录、交付与验收合同。 |
| [task_plans](#room-task_plans) | 项目卡的计划版本、制定者、原因及工作区政策。 |
| [task_recovery_decisions](#room-task_recovery_decisions) | 节点阻塞后的 wait/resume/takeover/replan 决定与后继轮次。 |
| [task_role_snapshots](#room-task_role_snapshots) | 任务分析或执行时采用的角色、Prompt 版本及正文快照。 |
| [task_round_inputs](#room-task_round_inputs) | 本轮消费的前驱节点与其确切历史轮次。 |
| [task_round_plans](#room-task_round_plans) | 实际轮次与计划节点的绑定、替代关系、检查点与认可产物。 |
| [task_session_bindings](#room-task_session_bindings) | 正式任务工作与当前、历史会话、摘要及待换段操作的归属。 |
| [task_rounds](#room-task_rounds) | 实际执行轮次、负责人、派工、送达、开工和提交时间。 |
| [tasks](#room-tasks) | 成员任务和项目任务共用的实体表，以 source_kind 区分。 |

### room group_member_roles

群成员专业角色关系；管理员和任务助理不在这里重复任命。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | rooms.room_id（组 0） |
| `bot_id` | TEXT | NOT NULL | PK2 | 无 | — |
| `role_id` | TEXT | NOT NULL | PK3 | 无 | — |
| `enabled` | INTEGER | NOT NULL | — | 无 | — |
| `assigned_by` | TEXT | NULL | — | 无 | — |
| `assigned_at` | INTEGER | NULL | — | 无 | — |
| `config_version` | INTEGER | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room project_branches

群内观察到的仓库分支、目标、工作树与最近观察时间。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `repository` | TEXT | NOT NULL | PK1 | 无 | — |
| `branch` | TEXT | NOT NULL | PK2 | 无 | — |
| `tip` | TEXT | NOT NULL | — | 无 | — |
| `commit_at` | INTEGER | NOT NULL | — | 无 | — |
| `ref_at` | INTEGER | NULL | — | 无 | — |
| `target` | TEXT | NOT NULL | — | 无 | — |
| `target_commit` | TEXT | NOT NULL | — | 无 | — |
| `relation` | TEXT | NOT NULL | — | 无 | — |
| `work_dir` | TEXT | NULL | — | 无 | — |
| `missing` | INTEGER | NULL | — | 无 | — |
| `removed` | INTEGER | NULL | — | 无 | — |
| `purpose` | TEXT | NULL | — | 无 | — |
| `prepared_at` | INTEGER | NULL | — | 无 | — |
| `observed_at` | INTEGER | NOT NULL | — | 无 | — |

### room project_inbox

群收件记录、原消息序号、处理状态及分析时间；不直接存原文。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `intake_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `through_seq` | INTEGER | NOT NULL | — | 无 | — |
| `title` | TEXT | NOT NULL | — | 无 | — |
| `received_at` | INTEGER | NOT NULL | — | 无 | — |
| `disposition` | TEXT | NOT NULL | — | 无 | — |
| `reason` | TEXT | NULL | — | 无 | — |
| `planning_at` | INTEGER | NULL | — | 无 | — |

### room role_config_events

角色配置变更记录；catalog 和 room 各有一张同名表，作用域不同。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `event_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `room_id` | TEXT | NOT NULL | — | 无 | rooms.room_id（组 0） |
| `entity_type` | TEXT | NULL | — | 无 | — |
| `entity_id` | TEXT | NULL | — | 无 | — |
| `version` | INTEGER | NULL | — | 无 | — |
| `actor` | TEXT | NULL | — | 无 | — |
| `at` | INTEGER | NULL | — | 无 | — |
| `before_json` | TEXT | NULL | — | 无 | — |
| `after_json` | TEXT | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room room_member_settings

群内成员目录规则和模型覆盖，不要求仍是现成员。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | rooms.room_id（组 0） |
| `bot_id` | TEXT | NOT NULL | PK2 | 无 | — |
| `work_dir_rule` | TEXT | NOT NULL | — | 'inherit' | — |
| `work_dir` | TEXT | NULL | — | 无 | — |
| `dir_position` | INTEGER | NULL | — | 无 | — |
| `model_override` | TEXT | NULL | — | 无 | — |

### room room_members

按原位置保存群成员；历史重复 Bot ID 允许存在。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | rooms.room_id（组 0） |
| `position` | INTEGER | NOT NULL | PK2 | 无 | — |
| `bot_id` | TEXT | NOT NULL | — | 无 | — |

### room room_todos

群共享待办及完成事实；与项目卡生命周期不同。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | rooms.room_id（组 0） |
| `position` | INTEGER | NOT NULL | PK2 | 无 | — |
| `todo_id` | TEXT | NULL | — | 无 | — |
| `text` | TEXT | NULL | — | 无 | — |
| `done` | INTEGER | NULL | — | 无 | — |
| `created_by` | TEXT | NULL | — | 无 | — |
| `created_at` | INTEGER | NULL | — | 无 | — |
| `done_by` | TEXT | NULL | — | 无 | — |
| `done_at` | INTEGER | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room rooms

单群根记录、管理员、成员会话与群配置；一份群库最多一行。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `room_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `singleton` | INTEGER | NOT NULL | — | 1 | — |
| `source_id` | TEXT | NULL | — | 无 | — |
| `name` | TEXT | NULL | — | 无 | — |
| `pinned` | INTEGER | NULL | — | 无 | — |
| `hidden` | INTEGER | NULL | — | 无 | — |
| `named` | INTEGER | NULL | — | 无 | — |
| `notice` | TEXT | NULL | — | 无 | — |
| `admin_bot_id` | TEXT | NULL | — | 无 | — |
| `mode` | TEXT | NULL | — | 无 | — |
| `section_id` | TEXT | NULL | — | 无 | — |
| `work_dir` | TEXT | NULL | — | 无 | — |
| `permission` | TEXT | NULL | — | 无 | — |
| `created_by` | TEXT | NULL | — | 无 | — |
| `created_at` | INTEGER | NULL | — | 无 | — |
| `session_id` | TEXT | NULL | — | 无 | — |
| `last_seq` | INTEGER | NULL | — | 无 | — |
| `goal_json` | TEXT | NULL | — | 无 | — |
| `past_goals_json` | TEXT | NULL | — | 无 | — |
| `parts_json` | TEXT | NULL | — | 无 | — |
| `sessions_json` | TEXT | NULL | — | 无 | — |
| `segments_json` | TEXT | NULL | — | 无 | — |
| `seen_json` | TEXT | NULL | — | 无 | — |
| `log_json` | TEXT | NULL | — | 无 | — |
| `task_queue_json` | TEXT | NULL | — | 无 | — |
| `paused_json` | TEXT | NULL | — | 无 | — |
| `idle_paused_json` | TEXT | NULL | — | 无 | — |
| `idle_relays` | INTEGER | NULL | — | 无 | — |
| `folder_notice` | TEXT | NULL | — | 无 | — |
| `legacy_bot_rounds_json` | TEXT | NULL | — | 无 | — |
| `legacy_late_rounds_json` | TEXT | NULL | — | 无 | — |
| `legacy_quiet_noticed_json` | TEXT | NULL | — | 无 | — |
| `legacy_quiet_shown_json` | TEXT | NULL | — | 无 | — |
| `legacy_relays_json` | TEXT | NULL | — | 无 | — |
| `legacy_relay_limit_json` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room task_blocks

成员任务当前系统阻塞；与项目节点阻塞表不同。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NULL | PK1 | 无 | tasks.task_pk（组 0） |
| `reported_by` | TEXT | NULL | — | 无 | — |
| `cause` | TEXT | NULL | — | 无 | — |
| `previous_status` | TEXT | NULL | — | 无 | — |
| `blocked_at` | INTEGER | NULL | — | 无 | — |
| `error_code` | TEXT | NULL | — | 无 | — |
| `error_status` | ANY | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room task_intakes

项目任务关联的有序收件号，原话按群账本序号追溯。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | tasks.task_pk（组 0） |
| `position` | INTEGER | NOT NULL | PK2 | 无 | — |
| `intake_id` | TEXT | NOT NULL | — | 无 | — |

### room task_node_blocks

项目轮次的当前节点阻塞、原因、证据及解决时间。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_round_plans.task_pk（组 0） |
| `round_no` | INTEGER | NOT NULL | PK2 | 无 | task_round_plans.round_no（组 0） |
| `blocked_at` | INTEGER | NOT NULL | — | 无 | — |
| `cause` | TEXT | NOT NULL | — | 无 | — |
| `reason` | TEXT | NOT NULL | — | 无 | — |
| `reported_by` | TEXT | NOT NULL | — | 无 | — |
| `waiting_for` | TEXT | NULL | — | 无 | — |
| `evidence` | TEXT | NULL | — | 无 | — |
| `resolved_at` | INTEGER | NULL | — | 无 | — |

### room task_notes

成员任务的有序备注。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | tasks.task_pk（组 0） |
| `position` | INTEGER | NOT NULL | PK2 | 无 | — |
| `noted_at` | INTEGER | NULL | — | 无 | — |
| `author_id` | TEXT | NULL | — | 无 | — |
| `text` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room task_plan_dependencies

同卡同版显式依赖边；前驱号小于后继号。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_plan_nodes.task_pk（组 0）；task_plan_nodes.task_pk（组 1） |
| `plan_version` | INTEGER | NOT NULL | PK2 | 无 | task_plan_nodes.plan_version（组 0）；task_plan_nodes.plan_version（组 1） |
| `predecessor_no` | INTEGER | NOT NULL | PK3 | 无 | task_plan_nodes.node_no（组 1） |
| `successor_no` | INTEGER | NOT NULL | PK4 | 无 | task_plan_nodes.node_no（组 0） |

### room task_plan_nodes

每版计划的节点、负责人、仓库、目录、交付与验收合同。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_plans.task_pk（组 0）；task_rounds.task_pk（组 1） |
| `plan_version` | INTEGER | NOT NULL | PK2 | 无 | task_plans.plan_version（组 0） |
| `node_no` | INTEGER | NOT NULL | PK3 | 无 | — |
| `title` | TEXT | NOT NULL | — | 无 | — |
| `owner_bot_id` | TEXT | NOT NULL | — | 无 | — |
| `instructions` | TEXT | NOT NULL | — | 无 | — |
| `deliverable` | TEXT | NOT NULL | — | 无 | — |
| `acceptance` | TEXT | NOT NULL | — | 无 | — |
| `repository` | TEXT | NULL | — | 无 | — |
| `base_ref` | TEXT | NULL | — | 无 | — |
| `work_ref` | TEXT | NULL | — | 无 | — |
| `work_dir` | TEXT | NULL | — | 无 | — |
| `environment` | TEXT | NULL | — | 无 | — |
| `context_gap` | TEXT | NULL | — | 无 | — |
| `reuse_round` | INTEGER | NULL | — | 无 | task_rounds.round_no（组 1） |
| `fixed_owner` | INTEGER | NULL | — | 无 | — |
| `independent_review` | INTEGER | NULL | — | 无 | — |
| `workspace_mode` | TEXT | NULL | — | 无 | — |
| `write_paths` | TEXT | NULL | — | 无 | — |
| `workspace_reason` | TEXT | NULL | — | 无 | — |
| `merge_to_dev` | INTEGER | NULL | — | 无 | — |
| `candidate_commit` | TEXT | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room task_plans

项目卡的计划版本、制定者、原因及工作区政策。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | tasks.task_pk（组 0） |
| `plan_version` | INTEGER | NOT NULL | PK2 | 无 | — |
| `planned_by` | TEXT | NOT NULL | — | 无 | — |
| `planned_at` | INTEGER | NOT NULL | — | 无 | — |
| `change_reason` | TEXT | NULL | — | 无 | — |
| `workspace_policy` | TEXT | NULL | — | 无 | — |

### room task_recovery_decisions

节点阻塞后的 wait/resume/takeover/replan 决定与后继轮次。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_round_plans.task_pk（组 0）；task_node_blocks.task_pk（组 1） |
| `round_no` | INTEGER | NOT NULL | PK2 | 无 | task_node_blocks.round_no（组 1） |
| `decision_no` | INTEGER | NOT NULL | PK3 | 无 | — |
| `action` | TEXT | NOT NULL | — | 无 | — |
| `decided_at` | INTEGER | NOT NULL | — | 无 | — |
| `decided_by` | TEXT | NOT NULL | — | 无 | — |
| `reason` | TEXT | NOT NULL | — | 无 | — |
| `next_round` | INTEGER | NULL | — | 无 | task_round_plans.round_no（组 0） |
| `owner_id` | TEXT | NULL | — | 无 | — |
| `artifact` | TEXT | NULL | — | 无 | — |
| `remaining_checks` | TEXT | NULL | — | 无 | — |
| `inspection` | TEXT | NULL | — | 无 | — |
| `eligibility` | TEXT | NULL | — | 无 | — |
| `worktree_review` | TEXT | NULL | — | 无 | — |
| `recovery_condition` | TEXT | NULL | — | 无 | — |
| `source_tree` | TEXT | NULL | — | 无 | — |
| `target_tree` | TEXT | NULL | — | 无 | — |

### room task_role_snapshots

任务分析或执行时采用的角色、Prompt 版本及正文快照。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `snapshot_id` | TEXT | NOT NULL | PK1 | 无 | — |
| `task_pk` | INTEGER | NOT NULL | — | 无 | tasks.task_pk（组 0） |
| `round_no` | INTEGER | NULL | — | 无 | — |
| `role_id` | TEXT | NULL | — | 无 | — |
| `role_version` | INTEGER | NULL | — | 无 | — |
| `prompt_id` | TEXT | NULL | — | 无 | — |
| `prompt_version` | INTEGER | NULL | — | 无 | — |
| `prompt_body` | TEXT | NULL | — | 无 | — |
| `bot_id` | TEXT | NULL | — | 无 | — |
| `stage` | TEXT | NULL | — | 无 | — |
| `item_id` | TEXT | NULL | — | 无 | — |
| `adopted_at` | INTEGER | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

`round_no` 的任务轮次关系由编解码核实；DDL 没有给它建立指向 task_rounds 的复合外键。角色与 Prompt 引用是跨库逻辑关联，快照保留正文。

### room task_round_inputs

本轮消费的前驱节点与其确切历史轮次。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_round_plans.task_pk（组 0）；task_round_plans.task_pk（组 1） |
| `round_no` | INTEGER | NOT NULL | PK2 | 无 | task_round_plans.round_no（组 1） |
| `predecessor_no` | INTEGER | NOT NULL | PK3 | 无 | — |
| `source_round` | INTEGER | NOT NULL | — | 无 | task_round_plans.round_no（组 0） |

### room task_round_plans

实际轮次与计划节点的绑定、替代关系、检查点与认可产物。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | task_plan_nodes.task_pk（组 0）；task_rounds.task_pk（组 1）；task_rounds.task_pk（组 2）；task_rounds.task_pk（组 3） |
| `round_no` | INTEGER | NOT NULL | PK2 | 无 | task_rounds.round_no（组 1） |
| `plan_version` | INTEGER | NOT NULL | — | 无 | task_plan_nodes.plan_version（组 0） |
| `node_no` | INTEGER | NOT NULL | — | 无 | task_plan_nodes.node_no（组 0） |
| `superseded_by` | INTEGER | NULL | — | 无 | task_rounds.round_no（组 2） |
| `writer_session` | TEXT | NULL | — | 无 | — |
| `writer_dir` | TEXT | NULL | — | 无 | — |
| `previous_round` | INTEGER | NULL | — | 无 | task_rounds.round_no（组 3） |
| `completed_checks` | TEXT | NULL | — | 无 | — |
| `remaining_checks` | TEXT | NULL | — | 无 | — |
| `checkpoint_artifact` | TEXT | NULL | — | 无 | — |
| `checkpoint_at` | INTEGER | NULL | — | 无 | — |
| `late_result` | TEXT | NULL | — | 无 | — |
| `late_at` | INTEGER | NULL | — | 无 | — |
| `accepted_at` | INTEGER | NULL | — | 无 | — |
| `accepted_by` | TEXT | NULL | — | 无 | — |
| `artifact_ref` | TEXT | NULL | — | 无 | — |
| `test_feedback` | TEXT | NULL | — | 无 | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

`current_node_round` 是部分唯一索引：同卡、同计划版、同节点只允许一个 `superseded_by IS NULL` 的当前轮次；不是禁止所有历史轮次。

### room task_session_bindings

群库 @room-upgrade 11 引入，v12 扩展 reception 用途。主键 binding_id，task_pk 外键连接本库 tasks。UNIQUE(task_pk,bot_id,purpose,work_id) 确保同次正式工作只占一份绑定；session_id 非空时本表唯一。跨群、历史 parts 和待目标的全局冲突由 store.indexSessions 核实，不是跨 SQLite 库外键。此表只保存工作与 Session 的绑定及可核实摘要，不复制 DSH Session 的完整事件；`phase` 也只表示绑定可否用于投递，不能作为项目卡完成状态。

| 字段 | 类型 | 用途与约束 |
| --- | --- | --- |
| binding_id | TEXT NOT NULL | 稳定绑定主键，重试保持 |
| task_pk | INTEGER NOT NULL | 本库 tasks 归属 |
| bot_id | TEXT NOT NULL | 实际 Bot，成员资格由业务核实 |
| purpose | TEXT NOT NULL | reception / coordination / execution |
| work_id | TEXT NOT NULL | 非空管理员／助理任命 ID 或原 dispatchId |
| session_id | TEXT NULL UNIQUE | 当前实际 Session；ready 必须非空 |
| phase | TEXT NOT NULL | allocating / ready / unknown / closed |
| parts_json | JSON array NOT NULL | 同一绑定的历史 Session、时间及交接事实 |
| context_refs_json | JSON array NOT NULL | 显式公共群原文来源 roomId/seq |
| checkpoint_json | JSON object NULL | task/Bot/work/binding、版本、compactionId、operationSeqs、surface 覆盖及正文 |
| transition_json | JSON object NULL | 原 operation、from/to、准备的 handoff/segment、版本和待输入身份 |
| created_at / closed_at | INTEGER | 预留时间非空，关闭时间可空；Unix 毫秒 |
| extra_json | JSON object NOT NULL | 未建模扩展，含 checkpointDraft / contextFailure / allocationStartedAt 等 |

current Session 是绑定真值，round.executionSession、planNode.session、handoff.sessionId 与 work 地址是同事务维护的引用。已领取待输入 payload 保存在团队 state.switching 的 task/binding marker 中，不能只存摘要或只有输入 ID。checkpoint 不记录未经证实的 consumedInputIds；下一步保留在正文，消费仍由原任务输入/回执与 DSH tail 证明。

编解码保存 task.shape_json 的 taskSessionKeys/taskSessionFields，以恢复空集合、省略字段、显式 null 和未知扩展的原形；这些 shape 标记不泄回业务 task。DDL 正文见 [同步 SQL](../docs/design/project-task-model.sql)。

### room task_rounds

实际执行轮次、负责人、派工、送达、开工和提交时间。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NOT NULL | PK1 | 无 | tasks.task_pk（组 0） |
| `round_no` | INTEGER | NOT NULL | PK2 | 无 | — |
| `owner_bot_id` | TEXT | NULL | — | 无 | — |
| `plan` | TEXT | NULL | — | 无 | — |
| `dispatch_id` | TEXT | NULL | — | 无 | — |
| `assigned_at` | INTEGER | NULL | — | 无 | — |
| `sent_at` | INTEGER | NULL | — | 无 | — |
| `started_at` | INTEGER | NULL | — | 无 | — |
| `submitted_at` | INTEGER | NULL | — | 无 | — |
| `result` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

### room tasks

成员任务和项目任务共用的实体表，以 source_kind 区分。

| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |
| --- | --- | --- | --- | --- | --- |
| `task_pk` | INTEGER | NULL | PK1 | 无 | — |
| `room_id` | TEXT | NOT NULL | — | 无 | rooms.room_id（组 0） |
| `source_kind` | TEXT | NOT NULL | — | 无 | — |
| `task_id` | TEXT | NOT NULL | — | 无 | — |
| `position` | INTEGER | NOT NULL | — | 无 | — |
| `source_id` | TEXT | NULL | — | 无 | — |
| `goal` | TEXT | NULL | — | 无 | — |
| `title` | TEXT | NULL | — | 无 | — |
| `bot_id` | TEXT | NULL | — | 无 | — |
| `status` | TEXT | NULL | — | 无 | — |
| `progress` | TEXT | NULL | — | 无 | — |
| `started_at` | INTEGER | NULL | — | 无 | — |
| `updated_at` | INTEGER | NULL | — | 无 | — |
| `result` | TEXT | NULL | — | 无 | — |
| `reason` | TEXT | NULL | — | 无 | — |
| `acceptance` | TEXT | NULL | — | 无 | — |
| `shape_json` | TEXT | NOT NULL | — | '{}' | — |
| `extra_json` | TEXT | NOT NULL | — | '{}' | — |

## 与团队库分开的数据库

`chat-index.sqlite` 的 `messages/lines/marks` 用于聊天索引，其中 `lines` 是 FTS5 虚表；`usage.sqlite` 的 `calls/marks/owners/kinds` 用于模型调用用量。它们各自有存储和迁移策略，不属于上面的团队拆库版本，也不与群库声明跨文件外键。

此外，`ledger/<book>.jsonl` 是 DS Bot 自己维护的追加账本：群消息和适用的 Bot 往来原文先按 book 写入，送达后另追加事件标记。DSH Session 事件则由宿主保存；`task_session_bindings.session_id` 只引用该会话，任务检查点需要通过 `eventsBackwards` 重新核实。三者的提交边界不同，不能仅因一项已写入就判断任务已执行或已完成。见 [chat-index.js](../ds-bot/src/host/chat-index.js)、[usage.js](../ds-bot/src/host/usage.js)、[ledger.js](../ds-bot/src/host/ledger.js)、[task-checkpoints.js](../ds-bot/src/host/task-checkpoints.js)。
