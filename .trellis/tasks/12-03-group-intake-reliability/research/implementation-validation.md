---
id: dsbot-group-intake-reliability-validation-20261203
type: verification-report
title: 群需求接收可靠性实施与验证记录
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-group-intake-reliability-design-20261203, dsbot-development, trellis-spec-project-handoffs]
---

# 群需求接收可靠性实施与验证记录

2026-12-03，dev 工作区候选。用户原话“将刚才的解释和图，补充prd中。批准执行。”已记录在 PRD，A 方案及原型批准状态有效。本记录是本 agent 的实现和功能验证，不代表用户验收或独立第三方验收。

## 实施结果

- 调度器必须选中真实输入才能启动，未匹配输入只保存等待；移除空批次补空消息的行为。普通空群首次显式 relay 保留为欢迎控制事件，不伪造 User 消息，也不允许后台空重试生成控制事件。另一张卡等待后恢复时只消费原结果一次。
- 参考上游 #2207，失败驱动 idle 时唤醒原排队输入一次，保留 ID、顺序与未消费记录；inbox move 不当作取消，写入失败还原原队列。
- 新收件明确提供 newWorkSourceSeq，保存事务内再次核对原始公开来源；催问引用已受理来源返回原 taskId 和 not_saved，独立同名需求仍可分别受理。Prompt 区分当前输入与仅供参考的前文，不承诺理解所有自然语言意图。
- 新卡保存时预留 reception 绑定和管理员交接义务，事务外创建空白 Session 并持久投递；同卡续用，双卡隔离，unknown 不重新创建或回退共享会话。换任后旧资格失效，迟到创建结果不能占有旧任期。
- 原消息旁派生接收／领取／交接／失败／待确认状态。仅实际领取显示处理中，其他工作的失败不冒充当前需求失败；原始首条消息由 ledger 索引定位，状态不写账本、不占首答位置。关闭历史区有可变状态时仍随 revision 刷新。
- 群库 v12 扩展 reception CHECK，事务迁移保留原协调／执行绑定、未知字段及检查点。完成后的 reception 仅允许读和报告原完成通知，报告持久送到群后关闭；取消立即收口。助理在完成后离群仍允许合法管理员报告；新版收件不能从历史首版 plan 绕过 reception，恢复保留原版本。默认 Prompt 仅升级精确匹配的 builtin 旧版，保留自定义和历史版本。

## O1—O6 覆盖与实际边界

| 结果 | 已验证依据 | 适用范围 |
| --- | --- | --- |
| O1 | group-work 的 unscoped busy manager、原卡等待／恢复、图片与合法系统触发 | 隔离实际插件装配与宿主接口夹具，无空 User 账本记录 |
| O2 | plugin-reload 失败唤醒 nextTurn/nextStep、重复 idle、写入失败还原、持久 unread；原有重载恢复样本 | 保留原输入身份和队列；不主动重试已失败业务 |
| O3 | project-intake-status、tool-cells、丢交接回执与未知创建运行时样本；真实 UI 读取 | 等待／领取／精确错误／unknown／助理接收分开，实际正式答复完整且一次 |
| O4 | 10 个 acceptance-source 用例、R3 原话连续场景、真实服务脚本模型的催问 | 原来源约束、同源幂等、同名独立卡；真实模型自由分类与误判率未验收 |
| O5 | task-sessions 双卡同 Bot 专业执行、管理与执行分离、同工重试与损坏绑定；group-work 原派工链 | 代码级绑定合同；宿主样本只交接，rounds=0，未宣称开发／测试已创建或开工 |
| O6 | reception 双卡、补充、重启、换任、换任期间创建、unknown、完成报告／取消；真实服务双卡 | 双卡管理员和助理均不同 Session；历史卡沿旧路由，不搬迁日用 |

## 自动检查

在 ds-bot 目录运行，使用现有依赖与隔离 fixture。

| 检查 | 结果 |
| --- | --- |
| group-work.test.js | 185 项整组通过；随后新增的重启合同 1 例，以及最后空转／队列／恢复 3 例复测通过；仅用 test-skip-pattern 单列下述原版本也失败的主任务清理样本 |
| 来源、状态、会话、角色、组件、群库、交接、投递和历史索引 10 个文件 | 160 通过；随后新增的双卡专业执行及 reception 重启两例，在 task-sessions 最终 30/30 中通过 |
| groups/plugin-reload/project-integration/project-roles-storage/group-history-loading/client-channel | 初轮 63 通过、1 个旧库夹具失败；夹具还原真实 v9（去掉 v11 表）并更新预期版本后，受影响角色／存储 22/22 复测通过；其余有效结果复用 |
| v11→v12 隔离数据库 | 旧绑定、parts/context/checkpoint/transition/未知扩展原样往返；中断保持 v11；新 reception 写读成功；purpose、ready、唯一性及外键约束有效 |
| 来源与恢复的最后定向检查 | acceptance-source 10/10；plugin-reload 与来源合跑 22/22；follow-through 36/36；groups 8/8；reception 重启保留合同，禁止降级绕过新受理 |
| npm run lint | 退出 0；原仓库既有 warning 保留，无本次新增 warning |
| node scripts/build-client.mjs | 退出 0；由 src/client 生成 client.js，未手改生成物 |
| Trellis task validate / planning-status | Context、四组需求、O1—O6、交互图、数据库设计和已批准原型结构通过；不代替正文与功能验收 |

最后的群流程命令：

```sh
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 --test-skip-pattern='loading a completed primary task' test/group-work.test.js
```

恢复路径补查中曾出现 6 项回归。修改前副本全部通过，确认是本次守卫误拦普通空群的显式首次启动，已改成不写 User 消息的欢迎控制事件，并增加账本断言。完整 follow-through 36 项重新通过，没有将这 6 项归为基线或忽略。两个只读基线导出目录均已删除。

基线排除项：`loading a completed primary task closes existing descendants and preserves completion after deleting it` 在本次开始时的 HEAD 独立导出副本也失败，actual 为原 parentTaskId、expected 为 undefined。本次未修改该功能，没有把此失败计为通过或扩大成当前修复。导出副本已删除。

## 真实服务与界面

用本工作树构建产物启动隔离 DSH 0.2.2-rc.5 Web，正常业务 API 送入两条独立需求及催问，模型为 dev/mock-llm 的固定脚本，不访问真实供应商。流程和安全结果见 [host-smoke.json](host-smoke.json)，可重跑入口为 [host-smoke.mjs](host-smoke.mjs)。

实际保存两张同名卡，两卡 reception 不同、coordination 也不同，均交接 delivered；催问只回复，卡数仍为 2。两卡 rounds 均为 0，本次未执行开发／测试模型回合。脚本只验证传输、存储、角色路由和给定工具选择的结果，不是对真实模型自然语言分类的验收。

用全新无头 Chrome 与隔离认证上下文打开真实页面，确认两条“已交给任务助理”状态、两条完整受理回复和一条催问答复。默认主题随系统浅／深色变化，状态文字颜色分别为 rgba(20,20,20,0.6) 和 rgba(242,242,242,0.6)；390px 窄屏中两行均在视口内，没有页面脚本错误。没有合成 DOM 或注入群消息。见 [browser-check.json](browser-check.json) 和 [验证脚本](browser-check.mjs)。没有制作 GIF、PR 演示或调用真实模型。

## 清理与交付边界

浏览器脚本用嵌套 finally 等待 context 和 browser 关闭；随后按实际 PID 及本次临时 profile 目录核对，remainingPids 和 remainingProfiles 均为空，用户原有 Chrome 保留。脚本进程、隔离 Web／mock 进程、端口及临时团队清理结果归 [resource-cleanup.json](resource-cleanup.json)。

正文的唯一 ID、元数据、关系目标、父链和本地文件链接检查通过，结果归 [document-validation.json](document-validation.json)。结构检查不代替本文逐项正文和代码核对。

源码和隔离功能验证完成。尚未安装到日用 DSH，未清理两张现存日用卡／队列，也未重启用户宿主；真实模型的自由分类及用户日用验收未完成。与本任务无关的 AGENTS.md 改动和 .DS_Store 不纳入提交。

## 2026-12-04 main 集成验证补充

本任务在 .57 打包后进入 main 集成回归，发现普通群前一轮结束、roomInbox 为空但 Session 收件箱仍有真实用户文本时，移除空轮次会使该文本无法开始新轮。已在 relay 入口复用 waitingLines 消费原排队文本，断言同一用户文本只写入一次、队列已消费，仍保留附件／会话引用由宿主接管的边界。此项由代码保证，不调整 Prompt。

此前单列的主任务清理样本已按现行逻辑取消合同修正：取消保留主子卡关系与历史，未恢复物理删除。修正旧会话、角色和问题身份夹具并干净安装声明的 DSH 0.2.2-rc.5 后，最终全量 3986/3986 通过，未跳过该样本。最终包、隔离宿主验证、界面证据、日用安装及远端 PR 归[.58 发布回执](../../12-01-merge-dev-package/delivery-58.md)。原日期的“尚未安装”是当时状态，本轮交付以该回执为准，仍不代替用户验收。
