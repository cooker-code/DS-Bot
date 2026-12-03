---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-design"
type: "guide"
title: "实施合同"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 实施合同

## 基线和边界

采用 `40f1127e`。当前缺口在已有 project-task 的管理交接、正式派工／回执和后继之间；保留现有计划、稳定 itemId、轮次、work 协议、群 SQLite 和 DSH 公开 Session API。

## 唯一事实与版本

- 新合同任务保存 `card.lifecycle.schemaVersion=1`。旧卡仍能读取，受控迁移后才纳入新合同；不是全局功能开关。
- 原话及需求历史沿既有 requirementHistory 保存；管理分析通过 A08，不能派自己完成管理节点。
- 节点增加 `stage=development|testing|integration` 与 `deliveryKind=code|document|investigation|other`；不凭 repository 一律要求 commit。
- `card.lifecycle` 的阶段、问题、待投递义务继续沿原 task 保存；TODO 由原 plan item/round 投影。当前新增的角色定义、默认 Prompt 正文与版本、群内多角色关系和采用／变更记录须有明确 SQLite 对象，不以代码常量或单个 extra_json 字段视为完成。
- 所有写操作复用 `rt.save({required:true,mutate})`，失败恢复原状态；投递不嵌入数据库事务，投递义务必须与对应状态同次保存。

## 模块责任与接口

| 模块 | 责任 |
| --- | --- |
| `project-lifecycle.js` | 五阶段、TODO 纯投影；需求发布、问题／决定、版本及终止校验；不自行执行外部命令 |
| `project-progress.js` | 根据持久事实可靠派发、准备执行和正常后继；一次漏提交补推，统一错误归助理 |
| `task-role-plugins.js`、`task-role-prompts.js` | 现有原型模块名暂保留；目标为群内多角色、管理员特殊身份、SQLite 角色／Prompt 版本与采用记录，不从名称推断任命或权限 |
| 现有能力挂载与 DSH `skill` | 本期按用户决定复用已启用技能分析，不新增 Neo4j 连接；保存真实来源，不伪造图谱命中 |
| `project-integration.js` | 已授权的真实 Git 集成、目标／基线核实、立即保存合并和检查结果；冲突交助理 |
| `project-tasks.js`、`project-plan.js`、`channel.js` | 复用上述服务，工具／HTTP 统一校验；入口装配与既有接口兼容 |

核心提供 `ensureLifecycle`、`publishRequirements`、`lifecycleView`、`advanceLifecycle`、`reportTaskIssue`、`resolveLifecycleIssue` 等导出；精确签名随代码与运行接口表同步，跨模块实现前先沟通。生命周期视图统一返回 `stages/todos/issues/lifecycleRevision/nextAction`。

## 权限与副作用

需求由管理会话提交；执行从当前绑定继承 task/round；过期、跨卡和被替换执行不能推进。助理兼任技术角色时必须有独立执行上下文，不能自委托等待。测试独立性按真实产物作者核实。

合并授权只能引用真实已保存的用户授权；Prompt、角色绑定和助理提交不能自行授予 push／PR／合并权限。远端目标遵循托管平台 PR 流程；本地包含关系不是远端证明。缺外部能力保留阻塞。

## 兼容与回标

阶段完成与现有 task.status 分开。新合同不能走旧“最后 submit 就整体完成”的捷径；旧卡保留历史回执。父子卡不批量置为完成，停止与删除不再被队列复活。实施清单由主会话按证据回标，运行时 TODO 由业务事实更新。

## 2026-11-30 群角色需求变更

用户已要求将[需求补充](../../../docs/plans/2026-11-30-group-roles-and-prompts-requirements.md)纳入本合同。一个 Bot 多角色、同一普通角色多人；管理员保留本群治理、需求接收与对外沟通，分析和问题协调归助理，开发／复核／集成归实际执行角色。管理员与任务助理是否可为同一 Bot 尚未确定，不能因多角色而自动放开。

角色库／Prompt 版本建议归 catalog.sqlite，Bot 身份复用 bots.sqlite，群内多角色关系及 task／轮次采用记录归原群 room.sqlite；管理员和默认助理任命只有一处权威来源，旧字段必须明确迁移／投影。API 与多角色界面读取同一来源，保留旧版本、个人说明、原卡和已有回执；不从角色编辑注册任意权限或执行代码。新增 A30/A31、V21–V26 与重开的 TD 项以原 Plan 为准；旧候选通过结果只证明原范围。
