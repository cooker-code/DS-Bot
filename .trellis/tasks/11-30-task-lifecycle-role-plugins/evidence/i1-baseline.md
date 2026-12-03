---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-i1-baseline"
type: "verification-report"
title: "I1 基线与复用核查"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# I1 基线与复用核查

- 实施工作树：`DS-Bot/.worktrees/codex%2Ftask-lifecycle-role-plan`。
- 分支：`codex/task-lifecycle-role-plan`，代码基线 `40f1127e4a57c5ef7672e9473c7cb7669377c39e`。
- `git merge --ff-only 40f1127e` 成功；原分支 `39e3cdcb` 是其祖先。主目录 dev 和其他工作树没有被切换或合并。
- 复用 `4ce9a4fe` 的 Bot／能力及文本后门、`e94c427b` 的原卡工作区／续跑入口、`40f1127e` 的会话目录恢复步骤。不重新实现这些已有入口。
- 主目录 staged 的五个 host 文件、两份测试和 runtime-api 未带入。精确差异主要删除正式 submit/block 通知、回传去重及协议关联，不能作为本任务基线。主目录包 index `.31`、工作区 `.32` 也未带入；基线为 `.37`。
- 两名只读核查代理：`/root/i1_baseline`、`/root/i1_contracts`；主会话核对分歧后决定以实际补丁方向为准。
- GitNexus 对旧恢复工作树返回 `not-indexed`；本轮架构结论来自目标提交源码、调用双方与针对性测试，不将索引未命中当作没有实现。
- 公开 npm 元数据确认 `@deepseek-ai/dsh@0.2.2-rc.5` 和同版本 testkit 存在；Node `24.21.0` 满足其要求。任务树建立独立 rc.5 npm harness，不使用旧且脏的 DSH 源码 checkout，不读宿主安装内部。
- ontology／Neo4j 检索没有发现现有配置、schema 或只读查询工具；TD-11 的真实数据源作为待协调依赖，已向用户异步询问。其余流程继续推进。

后续 rc.5 安装与基线测试结果在本目录追加，不将“包存在”当作测试通过。

- rc.5 安装已完成，两项已安装版本均回读为 `0.2.2-rc.5`。基线执行 `npm test -- test/task-plans.test.js test/project-handoffs.test.js test/project-execution.test.js` 退出 0；详情见 [baseline-tests.log](baseline-tests.log)。该结果仅覆盖改动前基线，不代替后续新功能验证。

- 协调决定：用户明确“先不连接，走skill就行”。TD-11 改为复用已启用 skill 和公开 `skill {name}`；原数据源连接依赖不再阻塞本期，必须验证技能可用和来源真实。
