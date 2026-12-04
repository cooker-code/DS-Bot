---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-checks"
type: "verification-report"
title: "最终检查摘要"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 最终检查摘要

日期：2026-11-30。固定产品源码：`b326e05ea095a015f9ab61afa62f4a78f41326c9`。协调与集成：Codex 主会话。所有检查在本任务隔离工作树进行，DSH 使用公开 `0.2.2-rc.5` npm 包。

## 全仓与静态检查

工作目录 `ds-bot/`：

| 检查 | 命令／入口 | 实际结果 |
| --- | --- | --- |
| 全仓回归 | `npm run test:all` | 3707 tests，23 suites；3707 pass，0 fail／cancelled／skipped／todo；200927.697583 ms；进程退出码 0。 |
| 静态检查 | `npm run lint` | 退出码 0；保留仓库既有 warnings，没有错误。 |
| 生成物一致 | `node scripts/build-client.mjs --check` | 退出码 0；client.js 与源码一致。客户端修改已经过 `npm run build` 生成，没有手改生成物。 |
| 操作者 API 文档 | 仓库根目录 `python3 .agents/skills/ds-bot-doc/scripts/check_contract.py` | `198 operator endpoints documented exactly once`。 |
| 差异格式 | `git diff --check` | 通过。 |

全仓使用仓库已有运行脚本。以下针对检查和宿主验证分别补充实际执行、自然退出与资源清理证据，不以测试汇总代替资源核实。

## 针对性检查与审查闭环

| 目的 | 命令／文件范围 | 实际结果与适用范围 |
| --- | --- | --- |
| 消除 Main Git 测试消息竞态 | `node --import ./test/harness-resolve.mjs --test --test-concurrency=2 --test-timeout=120000 test/group-work.test.js test/work-protocol.test.js` | 200/200，自然退出。fixture 精确选择本轮 intake，转 legacy 前等待 lifecycle 空闲；未放宽生产校验。后续全仓包含同一修复并通过。 |
| 角色、Prompt、成员事务、Git 恢复、离群工具 | `npm test -- test/task-role-plugins.test.js test/task-lifecycle-contract.test.js test/project-role-membership.test.js test/project-integration.test.js test/scoped-tools-creation.test.js` | 收口组合 80/80，自然退出；之后的 codec 修复另做结构性检查，最终全仓全部覆盖。 |
| 角色存储完整重建 | `npm test -- test/project-roles-storage.test.js` | 6/6，自然退出：真实独立表、protected 三态、跨角色历史／随机 ID 事件／成员与采用顺序、显式空集合、旧库升级与原配置迁移。 |
| 角色存储与生命周期合同联动 | `npm test -- test/project-roles-storage.test.js test/task-lifecycle-contract.test.js test/project-role-membership.test.js` | 编码修复时 30/30，自然退出；随后补充的两项结构性反例也单独通过，并纳入最终 3707 项全仓。 |
| 独立审查 | `2d73d098..5efad781` 与 `5efad781..b326e05e` 源码差异及必要针对检查 | 七项 finding、原卡助理恢复、三态与顺序缺口已闭环；见 [独立复核](independent-review.md)。审查者实际复跑与协调方检查分别注明。 |

## 真实 DSH 公开 API 与界面

| 场景 | 实际入口 | 结果 |
| --- | --- | --- |
| 有测试的非代码任务 | `node dev/task-lifecycle-smoke.mjs lifecycle-release-smoke 3197 test` | 从真实群用户消息开始，模型按脚本调用公开工具，需求／开发／测试／整体 completed，Git 明确 not_applicable；2 个 TODO 均正式完成，见 [输出](release-test-smoke.json)。 |
| 无测试的非代码任务 | `node dev/task-lifecycle-smoke.mjs lifecycle-release-smoke 3197 na` | 测试 not_applicable，开发和整体 completed；Git 不适用理由明确；1 个 TODO 正式完成，见 [输出](release-na-smoke.json)。 |
| 实际 Git 整链 | `task-lifecycle-git-flow.test.js` | 真实隔离 Git 仓库和 SQLite：v1→v2→开发→非作者测试→已授权本地合并→整体；公开 runtime 服务与独立执行上下文均有断言。 |
| 结构性保存复验 | 隔离 rc.5 宿主中依次更新五种角色 Prompt，再调用 `create-room`、`delete-room` | 两项 API 均成功，临时群删除。该路径曾实际触发顺序丢失，修复后重跑成功；没有放宽完整源比对。 |
| 真实群设置与任务详情 | `verify-role-ui.mjs`，额外 `capture-missing-assistant-ui.mjs` | b326e05e：五阶段／TODO／证据、双开发、单 Bot 多专业角色、特殊任命、五张 Prompt 卡正文／API 协议／版本／历史及保存新版本、缺助理提示均通过；截图见验证记录。 |

## 失败记录与证据边界

- 4535 的第一轮全仓为 3699/3703；5efad 补充轮为 3703/3704。原失败分别推动离群权限、助理恢复和测试消息竞态修复，最终用固定 b326e05e 全仓 3707/3707 收口。原始日志留在本机，不把旧失败或旧通过冒充最终候选结果。
- UI 首轮实际触发角色 protected=false 丢失及数组顺序重排；已分别修复并通过完整重建、实际宿主和最终 UI 复验。验证日志保留这些失败与后续通过，便于追溯。
- 模型为不收费脚本模拟；远端 Git 使用固定 provider／隔离 Git，不创建真实平台 PR。Skill 目录和正式来源合同已核实，没有新增 Neo4j 连接，也没有宣称执行了真实业务知识图谱分析。
- 退出、监听端口、临时目录和浏览器 clone 的核实见 [资源清理](resource-cleanup.md)。用户业务验收、日用安装、远端合并与发布另按实际授权处理。
