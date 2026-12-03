---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-verification"
type: "verification-report"
title: "群任务执行与群内多角色体系：验证记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 群任务执行与群内多角色体系：验证记录

日期：2026-11-30。协调与集成：Codex 主会话。实施目录：`.worktrees/codex%2Ftask-lifecycle-role-plan`，分支 `codex/task-lifecycle-role-plan`，基线 `40f1127e4a57c5ef7672e9473c7cb7669377c39e`。

结论：本次授权范围的 I1–I8 实现、自动验证和资源清理已完成。固定产品源码 `b326e05ea095a015f9ab61afa62f4a78f41326c9`；全仓 **3707/3707**，API 文档 198 项覆盖、lint 和生成物一致检查通过。独立复核已闭环本轮 finding，用户业务验收由用户判断。完整命令与结果见[检查摘要](checks.md)，复核见[独立回执](independent-review.md)，清理见[资源记录](resource-cleanup.md)。

## 已实现的业务合同

1. 小圈仅接收原话、判断新建／合并已有 task、保存需求 v1 并交接。不预填验收。合法任命的不同助理按已启用 Skill 分析，原子提交需求 v2、验收、稳定工作项／依赖、负责人、测试／Git／终验政策和工作区。缺助理可保留 v1，不能由管理员默认为分析者。
2. 正式派工先保存轮次与持久投递义务，再由宿主发送；收件会话完成目录绑定及身份校验才开工。开发、测试、Git 集成分别交卷；普通消息和最终文字不算完成。所有 task 问题归原助理，决定和实际解决分别记录。
3. 需求、开发、测试、Git 合并、整体各自计算状态。测试或 Git 有据不适用时明确记录理由；已要求测试而角色缺失时保留阻塞。整体还受用户终验、未解决问题和有效证据约束。
4. 群内专业角色多对多，管理员和助理仍由原合法任命字段控制。角色、Prompt 历史、API 协议、成员关系、实际采用和变更历史使用 SQLite 独立表，沿原写锁／保存事务。个人说明与 Skill 保留；新轮次采用最新默认 Prompt，已派轮次冻结正文。
5. 实施 TODO 的勾选由主会话按证据维护；产品内 TODO 直接投影原任务工作项、正式轮次、问题和回执，不另存第二套完成状态。

## 验收场景与可追溯证据

下表的测试文件均位于 `ds-bot/test/`。最终全仓结果覆盖这些自动化断言，独立审查补充异常路径；模拟模型证据仅证明实际宿主工具链能按脚本推进。

| 场景 | 已执行验证与对应证据 |
| --- | --- |
| V01 v1 无验收受理 | `task-lifecycle-flow.test.js` 首项及 `task-lifecycle-contract.test.js` 缺助理用例；rc.5 从真实群消息起步，见 [有测试路线](release-test-smoke.json)。 |
| V02 Skill 与 v2 原子提交 | `task-role-plugins.test.js` enabled skill 目录／Prompt 合同；`task-lifecycle-flow.test.js` v2、验收、来源与政策同次发布。没有连接 Neo4j，没有将模拟来源标成真实业务分析。 |
| V03 开发→独立测试→Git→整体 | `task-lifecycle-git-flow.test.js`：真实临时 Git 仓库及 SQLite、公开 runtime API，分别断言五阶段；[记录](checks.md)。rc.5 模型有测试路线的 Git 为明确不适用，不能将两份证据混称远端合并。 |
| V04 无测试路线 | `task-lifecycle-flow.test.js` 对 Git 节点放行但整体未完成断言；[rc.5 无测试路线](release-na-smoke.json) 显示 testing=not_applicable，未冒充测试通过。 |
| V05 必需独立测试缺能力 | `task-role-plugins.test.js` 和 `task-lifecycle-contract.test.js` 拒绝缺角色／不独立／未覆盖开发输入的执行合同。 |
| V06 在途卸载角色 | `project-role-membership.test.js`、`task-lifecycle-contract.test.js`：同事务问题归助理、保留 required testing、重启和重加不恢复旧角色。 |
| V07 API 失败归助理 | `task-lifecycle-flow.test.js` 保存失败上下文并真实投递；`project-lifecycle.test.js` 问题去重／决定不等于解决。 |
| V08 只发文字 | `project-progress.test.js` 一次 P08 后单个助理问题，正式回执抑制提醒；正式轮次未 submit 不算完成。 |
| V09 测试退回／新候选 | `task-lifecycle-flow.test.js` 退回恢复、`project-lifecycle-receipts.test.js` 不可变回执及显式采用；[返工记录](checks.md)。 |
| V10 Git 冲突与分阶段保留 | `project-integration.test.js` 目标和候选错误不改 Git、不产生完成回执；Git 问题不取消已验证开发／测试。 |
| V11 本地不冒充远端 | `project-integration.test.js` remote authorization 不降级本地，固定 provider 的 push／PR／merge／inspect 检查。未向真实 GitHub 写入。 |
| V12 退出与结果恢复 | `project-progress.test.js`、`task-lifecycle-flow.test.js`、`work-protocol.test.js` 原投递／原结果身份重启恢复；`project-integration.test.js` unknown 及回执保存失败恢复。 |
| V13 同 Bot 跨群／卡／换段 | `task-lifecycle-contract.test.js` 跨群隔离、`task-role-plugins.test.js` 同计划版本不同卡 Prompt、`group-work.test.js` 原工作会话绑定。 |
| V14 工作区失效／写入者仍活动 | 既有 `project-recovery`／`project-execution`／`task-plans` 相关用例与 V03 工作区绑定，复用原目录修复和安全校验。 |
| V15 文档／只读交付 | `task-lifecycle-flow.test.js`、两条 rc.5 document 模拟路线；区分非代码产物和 Git 不适用。 |
| V16 终止／父子／迟到 | `project-stop.test.js` 6 项：实际取消、精确 Session、停后迟到／删除拒绝和 SQLite 锁回滚；`project-lifecycle.test.js` 不复活旧轮。 |
| V17 用户决定与终验 | `task-lifecycle-flow.test.js` A21 同意／退回；`task-lifecycle-contract.test.js` 用户范围变更来源、不得自行降低要求、终验退回后再分析。 |
| V18 旧成果复用 | `project-lifecycle-reconcile.test.js` 真实 Git 证明、部分迁移不算全完成、旧测试／合并分别采用；源回执不可变。 |
| V19 管理者兼职执行 | `task-lifecycle-flow.test.js` 管理会话 idle 仍独立执行，实际 P03／P05 加载，管理会话代执行拒绝；`project-independence.test.js` 穿透中间节点识别真正开发者。 |
| V20 TODO 回标 | `project-lifecycle.test.js`、`task-lifecycle-contract.test.js` 双开发两个 TODO 及双正式结果；rc.5 输出 ownerId／status／round。 |
| V21 群内多角色与多人 | `task-lifecycle-contract.test.js` API→SQLite→restart；实际群设置多选与 API 同源读回，浏览器记录另附。 |
| V22 管理员特殊身份 | `task-lifecycle-contract.test.js` 唯一任命／移交、缺助理、Prompt 不授权；离群工具撤销及保留其他群见 `scoped-tools-creation.test.js`。 |
| V23 SQLite 独立对象 | `project-roles-storage.test.js` 和 `task-lifecycle-contract.test.js` 查真实物理列、迁移／锁／回滚，Prompt before/after 审计重启仍在；[普通角色三态与结构性重建](checks.md)覆盖 protected=false／true／缺省，避免后续新群保存失败。 |
| V24 Prompt 更新与冻结 | `task-lifecycle-contract.test.js` 实际新默认／旧轮正文／新轮采用及历史查询；个人说明保留。 |
| V25 UI 与 API 同源 | 最终浏览器验证记录包括五阶段、TODO、专业多选、特殊任命、五类 Prompt 正文／协议／版本和缺助理提示。已通过，见下方实际截图。 |
| V26 原配置与历史 | `project-roles-storage.test.js` catalog v1→v2／room v9→v10、旧关系迁移；`task-lifecycle-contract.test.js` 重启及 legacy adoption。 |

## 最终界面证据

- [任务详情的五阶段／TODO／负责人和证据](release-role-ui-lifecycle.png)。
- [群内双开发与同 Bot 多角色、五张 Prompt 卡概览](release-role-ui-bindings.png)。
- [任务助理 Prompt、API 协议和版本历史](release-role-ui-prompt-coordination.png)，[需求接收 Prompt](release-role-ui-prompt-reception.png)。
- [开发 Prompt](release-role-ui-prompt-development.png)、[测试 Prompt](release-role-ui-prompt-testing.png)、[Git 集成 Prompt](release-role-ui-prompt-git-integration.png)。
- [新群缺助理提示](release-role-ui-missing-assistant.png)。对应临时群已通过 API 删除；最终截图经主会话自读，提示和阶段标签可见。

## 检查结果与边界

- 最终固定源码全仓 3707/3707、0 fail/skip；历史失败及修复原因保留在[检查摘要](checks.md)，不以旧候选证据代替本次结果。
- 本地 Git 验证实际创建和合并隔离仓库；远端路径使用固定 GitHub provider，模拟 API 响应并执行隔离真实 Git 动作，没有真实平台 PR 或合并。
- DSH 使用公开 `0.2.2-rc.5` 包；模型为不收费脚本模拟，证明工具、投递、存储、上下文及 UI 衔接，不证明任意模型的自主需求理解或长期完成率。用户同意本期走 Skill；未新增 ontology／Neo4j 连接，也未验证真实业务图谱查询。
- 未修改日用团队、简介、群公告或原卡；未合入 dev/main，未安装、发布或启动付费模型。用户业务验收由用户判断。

## 独立复核与资源清理

固定候选已通过独立复核；递归独立性、新群隐式助理、成员恢复旧权、Prompt 审计、Git unknown／MERGED 恢复、离群作用域、稳定 Prompt ID 以及 SQLite 三态／数组顺序均已闭环，详情见[独立回执](independent-review.md)。

本次测试服务、浏览器与自有临时目录已经清理；八个自有测试端口无监听者，保留测试前已有浏览器 profile 及本工作树的离线隔离测试数据。详见[资源记录](resource-cleanup.md)。交付为本地功能分支及文档，没有远端、安装或日用写操作。

## 后续本地打包交付

用户后续授权打包，0.3.10.38已生成并安装到desktop/web；包内及安装目录194个插件文件一致，当前运行实例待用户自行重新加载。前文“未安装”描述实施验证结束时的范围；当前交付以[打包回执](package-delivery.md)为准。
