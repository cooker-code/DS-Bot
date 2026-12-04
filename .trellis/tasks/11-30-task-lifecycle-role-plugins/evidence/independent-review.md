---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-independent-review"
type: "verification-report"
title: "群任务生命周期与群内多角色体系：独立复核回执"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 群任务生命周期与群内多角色体系：独立复核回执

- 复核日期：2026-11-30。
- 复核性质：只读产品代码审查；本文件是复核回执，不修改产品源码、实施 TODO、日用团队、数据库或 Git 远端。
- 原实施基线：`40f1127e4a57c5ef7672e9473c7cb7669377c39e`。
- 上一轮已审候选：`2d73d098b6423fe670e5aa7269000632bf6fc769`。
- 前批固定候选：`5efad781385bc449345ade11394599fac6368d15`。
- 最终固定产品源码：`b326e05ea095a015f9ab61afa62f4a78f41326c9`。
- 本轮重点差异：`2d73d098b6423fe670e5aa7269000632bf6fc769..5efad781385bc449345ade11394599fac6368d15`。

## 最终结论

**独立审查者已通过本次实际覆盖的修复闭环及最终 `5efad781..b326e05e` 小增量，未发现残留可操作缺陷。** 本节由 Codex 主会话根据独立审查者的只读回执归档；下文保留各批当时的检查状态，出现“待提交／待全仓”均指当时历史状态。

最终产品源码固定 b326e05ea095a015f9ab61afa62f4a78f41326c9；其后没有产品代码差异。最终全仓由协调方运行并提供：3707/3707，0 fail／skip，退出码0；API 文档198项、lint、生成物一致检查通过。它们不是独立审查者重新执行的检查。主会话也核实自建服务、浏览器和临时资源已清理，见 checks.md 与 resource-cleanup.md。用户验收、远端合并和安装不在此结论内。

## 第一批复核结论（历史记录）

**通过上述固定候选与本轮重点差异的独立复核，未发现仍需阻止固定候选进入最终全仓验证的 must-fix 问题。**

本结论覆盖下述七项审查 finding 的修复闭环，以及同批发现的 `retry_handoff` 状态恢复回归。它不替代正在执行的最终全仓测试，不表示已合入 `dev`、已安装到日用 DSH、已发布或已经用户验收。

复核结束时执行：

```text
git rev-parse HEAD
5efad781385bc449345ade11394599fac6368d15
```

`git diff -- ds-bot/src` 无输出，说明本轮审查的产品源码收口已经进入固定提交；工作树仍有验证脚本、Plan、证据和本地 `specs/` 等非产品源码未提交内容，因此本回执只把上述 SHA 作为源码候选，不把整个工作树称为完全干净。

## 七项 finding 的闭环

### 1. 必需独立复核可经中间节点绕过真实开发者

- 原触发：测试节点依赖另一个测试、文档或汇总节点，而真正的开发产出位于更上游；只检查直接依赖或按 Bot ID 去重时，实际开发者仍可能被安排测试自己的候选。
- 原影响：违反“独立测试必须非候选作者”的完成合同，错误测试回执可能放行 Git 集成和整体完成。
- 修复位置：`ds-bot/src/host/project-producers.js`，以及 `project-plan.js`、`project-recovery.js`、`project-validation.js`、`project-lifecycle-reconcile.js`、`task-role-plugins.js` 的调用接线。
- 核对结果：现在按具体节点和正式 round 递归追溯开发输入，穿透中间测试／文档节点，并在派发、复用、恢复、迁移和回执认可路径复用同一生产者判断。分叉、重复 owner 和合法独立复核由 `project-independence.test.js` 覆盖。

### 2. 新群可能把管理员隐式投影为任务助理

- 原触发：新群存在显式专业角色关系或新生命周期卡，但没有 `projectAssistantId`；旧兼容 fallback 会让管理员取得协调资格。
- 原影响：管理员可绕过“管理员接收 v1、不同任务助理完善 v2”的已确认职责边界，也会让缺助理配置被静默掩盖。
- 修复位置：`ds-bot/src/host/project-assistant.js`、`project-handoffs.js`、`project-tasks.js`、`task-role-plugins.js` 和群设置界面。
- 核对结果：新群及含生命周期卡的群要求合法、不同于管理员的任务助理；缺助理时管理员只能保留原话 v1，卡片记录 `assistant_missing`，不能提交 v2。合法任命后沿原卡恢复，不新建 task。

### 3. 成员移除、角色撤销和任务问题不是同一原子变更

- 原触发：移除承担专业角色的成员后再加入，或 SQLite 保存失败；旧关系可能重新生效，成员、角色、审计和在途任务问题也可能出现半成功状态。
- 原影响：已离群 Bot 可能重新取得旧群专业资格；必需测试／集成缺人却没有稳定问题归助理；锁失败可能留下内存与 SQLite 不一致。
- 修复位置：`ds-bot/src/host/roster.js`、`permissions.js`、`task-role-issues.js` 及群角色存储接线。
- 核对结果：成员列表、角色禁用、配置版本、审计事件、任务问题、Session 引用和成员设置在同一个 required save mutation 中提交，失败统一回滚；提交后的归档、目录跟随、权限刷新和工具同步不再反写旧配置。重新加入成员不会自动恢复已撤销角色。

### 4. Prompt 配置审计缺少可验证的前后正文

- 原触发：更新角色默认 Prompt 后查询 `role_config_events` 或重启读取历史。
- 原影响：只能知道“Prompt 变过”，不能核对变更前后正文，无法审计在途轮次采用了哪个真实内容。
- 修复位置：`ds-bot/src/host/task-role-plugins.js` 与 `team-storage/project-roles.js`。
- 核对结果：`prompt_changed` 事件保存完整 `before`／`after` 对象及 actor、entity、version；SQLite 的 `before_json`／`after_json` 和重启后的 A31 历史均可回读。已派轮次仍保留原 Prompt 正文，新轮次采用新的默认版本。

### 5. Git 未知结果或已合并 PR 恢复可能脱离原候选／目标

- 原触发一：同一未决 Git 操作改传 `expectedTargetCommit`，旧 operation ID 如果包含该可变基线，会生成第二意图。
- 原触发二：保存过的远端 PR 后续返回 `MERGED`，但其 head 已不是固定候选，或 base 已不是授权目标分支。
- 原影响：同一 task 可能重复创建／合并，或把另一个候选、另一个目标分支上的 PR 冒充当前任务的 Git 完成事实。
- 修复位置：`ds-bot/src/host/project-integration.js`。
- 核对结果：稳定 operation ID 不再受调用方重传基线影响，恢复继续使用首次保存的目标基线；远端 `MERGED` 只有在存在 merge commit、`headRefOid` 等于固定 candidate、`baseRefName` 等于授权 targetRef 时才结算。任一不匹配保持 `unknown`，登记问题交任务助理，不创建第二意图。

### 6. 离群成员的旧群 Session 仍保留团队工具作用域

- 原触发：成员从一个群移除，但其旧群 Session 的 Agent 仍存活；同一 Bot 还可能同时属于另一群。
- 原影响：旧群 Session 在成员关系提交后仍能看到或调用 DS Bot 团队工具；粗粒度撤销又可能误伤同一 Bot 在其他群的有效 Session。
- 修复位置：`ds-bot/src/host/roster.js` 与既有 `tools.js`／`store.js` 作用域同步机制。
- 核对结果：保存成员移除后先按原 Session 精确执行 `dropGroupSession`，再调用 `syncScopedTools`；旧群 Session 被解除作用域，另一群 Session 保持有效。新增跨群同 Bot 反例已经通过。

### 7. 同一默认 Prompt 的历史版本没有稳定 Prompt ID

- 原触发：连续调用 `update-task-role-prompt`；旧实现每次用新的 UUID 作为 `prompt_id`，同时又递增 `version`。
- 原影响：SQLite、A31 历史和 task／round 采用快照会把 v1、v2、v3 表现成多个不同 Prompt，无法按需求要求的“稳定 ID＋版本”追踪同一默认 Prompt。
- 修复位置：`ds-bot/src/host/task-role-plugins.js`、`src/client/task-role-settings.js` 及对应测试。
- 核对结果：新版本沿用 `current.id`，只递增 version；SQLite 复合键继续以 version 区分各版本。UI 历史列表使用 `id:version` 作为 React key。API、物理 SQL、重启目录和 task snapshot 均断言同一稳定 ID。既有历史不被改写；新实例从内置 v1 起保持同一 ID。

## 同批回归闭环：合法任命后原卡的 `assistant_missing`

- 触发：缺助理时已保存 v1 和 `assistant_missing`，之后用户合法任命不同任务助理并在原管理员会话调用 `retry_handoff`。
- 风险：若问题始终 open，助理即使收到原卡也无法发布 v2；若无条件提前关闭，又可能在任命无效时错误解除阻塞。
- 核对结果：`project-tasks.js` 只在当前群存在合法助理时，通过独立 required save 和 undo 闭环关闭对应问题，随后沿原 task 执行耐久 handoff。缺助理的 Z-site 场景仍保持 blocked/open；任命后原卡恢复场景通过。

## 独立执行的检查

以下检查由本复核会话针对当前磁盘中的收口代码实际执行；重复覆盖不相加冒充用例总数：

1. `task-role-plugins.test.js`、`task-lifecycle-contract.test.js`、`project-integration.test.js`：44/44 通过。覆盖稳定 Prompt ID、API→SQLite→重启、历史采用、管理员边界以及本地／远端 Git 恢复。
2. `scoped-tools-creation.test.js`：31/31 通过。覆盖离群旧 Session 解除工具、同 Bot 另一群 Session 保留工具及既有作用域回归。
3. `group-work.test.js` 中 `Z site clarification` 与“任命助理后恢复原卡”两项针对用例：2/2 通过。
4. 对 `2d73d098..5efad781` 的文件差异、相关实现函数和回归测试逐项只读审查；确认 `HEAD` 为固定候选，且 `ds-bot/src` 无未提交差异。

项目协调方另保存了更大的针对性组合检查和 rc.5 模拟宿主证据；本回执不把未由本复核会话亲自执行的检查改称“独立执行”。

## 未覆盖范围与结论边界

- 最终固定 SHA 的全仓测试由主会话另行执行，本复核没有重复启动；因此全仓结果应以主会话随后保存的自然退出记录为准。
- 未执行真实 GitHub push／PR／merge；远端路径使用固定 provider，Git 内容使用隔离仓库。这里只证明身份、候选、目标、去重和状态恢复合同。
- 未安装到日用 DSH，未操作日用群配置、原任务卡、生产数据或远端分支。
- rc.5 模拟模型和自动化测试能证明工具、投递、事务、存储、上下文与 UI 接线，不能证明任意模型都能正确理解真实业务需求；业务分析仍须依赖实际 Skill、来源证据和用户验收。
- 本轮没有重新逐行审查 `40f1127e..2d73d098` 的全部初始实现；该范围沿用上一轮已有审查与自动验证。本轮独立重点是上一候选暴露的问题、`2d73d098..5efad781` 修复差异及其直接回归路径。

在这些边界内，没有残留 must-fix finding。

## 固定候选后的 SQLite 布尔三态收口复核

> 本节记录在 `5efad781385bc449345ade11394599fac6368d15` 固定后新增、尚待形成下一固定 SHA 的两文件小差异。它补充而不改写前述 SHA 的复核事实；下一候选固定时应以新的源码 SHA 更新最终候选标识。

### 触发与实际影响

`role_definitions.protected` 在运行时具有三种结构语义：显式 `false`、显式 `true` 和字段缺失。原编码使用 `value.protected ? 1 : null`，因此显式 `false` 被写成 SQL `NULL`；原解码又只在真值时恢复 `{ protected: true }`，导致 `false` 在一次 SQLite round-trip 后变成字段缺失。

普通的同库增量写不一定立即暴露该差异；当新增／删除群等拓扑变化触发整套 split storage 结构性重建时，`build()` 会回读候选并由 `equalTeam` 比较完整状态，显式 `false` 丢失会使保存报错：`Split team did not reproduce its complete source`。因此这是实际保存可用性问题，不是纯序列化风格差异。

### 修复核对

- `ds-bot/src/host/team-storage/project-roles.js` 编码现在明确映射：字段缺失（`undefined`）→ SQL `NULL`，`false` → `0`，`true` → `1`。
- 解码只在 SQL 值为 `NULL` 时省略字段；`0` 和 `1` 分别恢复为布尔 `false` 和 `true`。
- 映射与 STRICT schema 的 `protected INTEGER CHECK (protected IN (0, 1))` 相容，不改变角色是否受保护的业务判断，也不把缺失字段强制升级为 `false`。
- `project-roles-storage.test.js` 新增真实结构性 room 保存：初始导入同时包含 `false`、`true`、字段缺失，增加第三个 room 触发拓扑重建，再核对完整对象和三种语义均保持。

### 独立检查结果

本复核会话独立执行：

```text
node --test test/project-roles-storage.test.js
```

结果为 4/4 通过、0 失败、自然退出；其中新增结构性保存反例通过。代码与测试差异未发现新的 must-fix 问题。

当前边界：本节复核时产品源码的上述两文件仍未提交，所以本节不能把 `5efad781` 称为包含该修复的最终候选；也没有重复运行全仓或角色合同组合测试。后续应在这两文件进入新固定 SHA 后，用 `git diff -- ds-bot/src` 和新 SHA 确认源码边界。

## 最终 order 增量复核（协调方据独立只读回执记录）

- 固定差异：5efad781385bc449345ade11394599fac6368d15..b326e05ea095a015f9ab61afa62f4a78f41326c9。独立审查确认 product 相对最终 SHA 无差异；差异格式检查通过。
- 顺序身份与 SQL 主键一致：Prompt 为 role/id/version，协议为 role/version，事件为稳定 id，成员为 Bot/role，采用为 snapshot id。正文保留独立表，原 shape_json.roleCollections 只记录集合的稳定键顺序，恢复 append 顺序及显式空数组。旧库没有元数据时沿原主键读取，下一次合法保存记录当前顺序。
- protected 保持 true／false／缺省三态，真实结构性重建覆盖；项目卡和轮次采用顺序也覆盖。存储6/6及实际宿主连续更新五角色Prompt后 create-room／delete-room 成功证据与代码相符。
- Main Git fixture 只修复消息选择竞态：明确选取本轮新 intake、在转 legacy 前等待生命周期空闲；没有放宽生产的不同详情拒绝。并发200/200及最终全仓覆盖该改动。
- 曾提出数组含null的兼容疑虑，复核后撤销：旧完整导入也要求 equalTeam 无损复现，非法元素原本就不能通过；公开受控写路径不会生成该形态。没有为此增加机制或放宽完整性校验。
- 最终结论：上述实际覆盖范围通过，无残留 must-fix；全仓3707/3707由协调方提供，独立执行范围沿前文各批记录，不混写为审查者自跑。
