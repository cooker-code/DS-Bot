---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-release-review-request"
type: "verification-report"
title: "最终独立复核输入（上下文重置后先读本文件）"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 最终独立复核输入（上下文重置后先读本文件）

- 只读审查，不改代码，不操作日用，不运行全仓（root正在跑）。
- 唯一工作树：`<repo>/.worktrees/codex%2Ftask-lifecycle-role-plan`。
- 原总基线：`40f1127e4a57c5ef7672e9473c7cb7669377c39e`。
- 上一次已完整审查并给出5条finding的候选：`2d73d098b6423fe670e5aa7269000632bf6fc769`。
- 本轮待收口固定候选：`4535fc2961272a1e5ef706b7eaa66e2e6479fc7d`。所有产品源码已提交，无未提交source。

本轮只需要核对 `2d73d098..4535fc29` 的修复闭环及回归。不要重新展开整个初始实现，不要读 generated client.js 或完整 logs，不要把整个base diff输出进上下文。先小范围diff，再按具体函数读取。每次输出限制约3000 tokens，结论精确到路径/触发/后果。若上下文重置，重新读本文件即可继续。

## 用户已批准的工作流

小圈保留用户原话v1，无最终验收；任命的不同任务助理按Skill（不连Neo4j）完善v2、验收、完整执行链和Git安排。开发、测试、Git合并、需求、整体分别完成；正式API交卷和事实回标TODO，普通消息/@不算派工/完成。问题归任务助理；缺助理只能保留v1并请求用户合法任命，不能由管理员代分析。测试可合法不适用；要求独立时不得由实际开发输入作者测试。Git严格用已存用户授权，未知结果先核实并由助理决定。

群内专业角色多对多。管理员仍唯一特殊身份，助理与其互斥；普通角色/Prompt不授管理员、Main、沙盒或Git授权。角色/Prompt历史/协议/成员关系/采用/事件使用catalog与原群SQLite独立表，复用保存事务。新派发轮次用最新默认Prompt，已派轮次冻结正文；保留个人说明/Skill。默认Prompt可配置，但实际完成必须API。仅DSH公开0.2.2-rc.5接口。

## 你上一轮的5条finding及本次修复

1. **递归独立性绕过**。新增 `project-producers.js` 按具体节点/round遍历，穿透中间testing/doc；`isInputProducer`判断该owner是否实际开发输入作者。接入 task-role-plugins、project-plan的reuse/dispatch/receipt、project-recovery、project-validation、project-lifecycle-reconcile。新增 project-independence.test.js，包含 A/B 分叉、重复owner、合法review、reuse、migration。
2. **新群隐式admin=assistant**。`project-assistant.js.requiresTaskAssistant`对显式memberRoles或含lifecycle卡群要求合法不同助理；runsProject/decidesGitWorkspace/角色目录不fallback；raw v1可以保存并登记assistant_missing；handoff、UI说明同步。contract真实API反例：新群roles.coordination为空、admin可存v1而A08被拒，不能任命自己，任命不同m后管理资格才出现。
3. **移除再加恢复角色/无同事务issue**。`roster.updateRoomMembership`在一个save mutate内保存所有成员及组合notice/name/workDir/permission/section配置、禁用关系/版本、审计before/after、Session引用和memberSettings清理及task issue，catch/undo恢复room、settings、switching、sections。folder有效性在变更前验证；archive/follow/retitle/preset仅提交后做。`permissions.refreshRoomPermission`只读最新已存选择应用Session，不重写旧配置。新 membership tests含真实createRuntime API→SQLite→restart/readd、真实SQLite锁回滚、组合request单次write及无半状态。
4. **Prompt变更无前后内容**。prompt_changed已有before/after完整对象，actor/entity/version列；contract直接断言SQL before_json/after_json与A31重启内容，旧轮次Prompt不变。
5. **Git unknown换expectedBase绕过**。稳定operationId不再含可变expectedBase，首次基线继续保存在operation并用于所有恢复核验。local/remote换base仍不得新建第二intent；原issue必须由助理resolve。新增2项回归，13项integration测试绿。

## 同期补齐的管理/执行边界

- `work-lifecycle.protocolExecutionSession(...,{separate})` + tools正式派工：admin/assistant兼职专业角色即使idle也用独立execution part；普通辅助委派保留原行为。
- `taskRolePrompt`经protocolRoomOf/protocolWorksView识别独立work part，按本card/round的冻结Prompt加载P03/P05，不把管理P02塞进执行；仅当前群管理Session加载管理角色。
- project_task start/submit/checkpoint/integrate校验实际formal work目标Session；管理Session不能代执行；P08回原formal execution part。
- 实际runtime测试覆盖idle管理会话、P03/P05正文、错误管理Session被拒、P08不进入manager。

## 已验证与正在验证

- 上一候选全仓3692/3692，不作为排除上述5条漏洞的理由。
- 本批针对：独立性28、联动90、成员/组合事务/roster/permission/contract102、执行上下文45、实际Role Prompt20，均有通过记录。
- lint/build/client一致、198操作接口唯一文档检查通过。
- 固定4535全仓 `final-release-suite.log` 正在由root运行；新rc5 bench lifecycle-release-final 3199/8899正准备重跑模型/浏览器。
- 设计/规格在Plan、相关API文档及本地specs goal/database正文，后者是主树规则副本，不用审其它未跟踪副本。

请给本固定候选“通过（范围）”或“必须修复（具体证据）”，不要以接收任务/下一步列表结束。没有新证据不要求额外生产部署、付费模型或远端真实PR。
