---
id: dsbot-group-intake-duplicate-implementation-20261203
type: verification-report
title: 催问重复建卡修复：实施与定向验证
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-group-intake-duplicate-review-20261203, dsbot-group-intake-reliability-design-20261203, dsbot-development]
---

# 催问重复建卡修复：实施与定向验证

## 授权与范围

2026-12-03 用户在本会话要求方案区分 Prompt／代码职责后回复“开始执行吧”。本轮执行原任务 R3.1—R3.3 / O4，保留同一工作区中其他进行中的群调度、状态展示和 reception 会话改动；不将它们全部计为本轮成果，不标记总体任务完成。

本轮未安装、重启或修改日用团队，未取消或合并已有同名卡。实现处于 dev 工作区，存在其他在途修改；未提交或声称固定集成候选已验收。

## Prompt 修改与边界

- project-intake.js 的 forwardProjectIntake 明确区分 CURRENT USER MESSAGE 与 REFERENCE CONTEXT ONLY，提供已有卡的公开对应关系。
- 指引要求先分类当前输入；催问、范围补充、独立交付分别处理。原需求尚未受理时选择其原序号；已受理时读取原卡并回复，不通过新接单或 relate 再造一项工作。
- 同一工作区的 task-role-prompts.js 已包含当前消息分类与 newWorkSourceSeq 指引，本轮保留并核对其与工具参数一致。未改日用已保存的角色 Prompt、用户技能或历史角色快照。
- 代码级运行时用例检查实际投递正文包含上述分区，但工具动作由测试指定；这不是独立真实模型的意图理解验收。

## 代码修改与边界

1. project-tasks.js 新增 acceptanceSource，核对原始来源的同群账本、用户身份、消息序号、可用收件、删除和提醒状态。拒绝未来、成员、系统或缺失来源。
2. 新版受理投递带 receptionContractVersion=2，新建卡须显式选择 newWorkSourceSeq；未带标记的旧在途输入仍沿原收件受理，避免重写旧会话合同。delivery.js 保留该标记，既有持久输入沿原 source 结构保存，不新增 SQLite 列。
3. reply acceptWork、delegate 隐式受理和历史首版 plan 都使用统一来源校验。工具入口预查后，在原保存串行变更边界内再次核对来源归属，防止两个收件同时看见“尚未受理”后重复建卡。
4. 当前催问可选择尚未受理的原需求：保存与交接归原收件，原话和 requirementSources 保持原需求；回复仍针对当前催问。查询收件不被复制为功能需求。
5. 不同收件再次受理已接受来源时，返回 TASK_SOURCE_ALREADY_ACCEPTED、existingTaskId、phase=input 和 commitState=not_saved，错误正文也给出卡 ID。该错误纳入本地输入错误清单，不触发业务阻塞协调。原收件重试复用原卡。
6. 权限检查先于来源校验；已有专用管理员会话的任务继续保持原管理资格约束。原始来源去重不按标题或自然语言相似度合并，也不能阻止模型误将催问本身声明成新交付来源。

接口合同已同步到 ds-bot-doc 的 runtime-api.md；后端交接 Spec 链接同一契约，避免复制正文。

## 定向验证结果

测试在仓库 ds-bot 目录，使用 Node 隔离运行时及临时团队；不读取日用会话或使用真实密钥。

| 检查 | 结果与覆盖 |
| --- | --- |
| project-acceptance-source.test.js | 最终9/9通过：催问重复受理的三个入口、未受理原需求续接、delegate交接、同源并发、同名独立需求、事务内再次核对、保存回滚、快照重启、来源有效性、新旧输入兼容及历史首版计划 |
| project-handoffs.test.js + delivery-receipt.test.js | 25/25通过；与上述来源测试合跑的最终一次为34/34 |
| group-work.test.js 定向20项 | 首轮17/20；新增来源要求下补齐两项首版计划测试参数，并统一错误资格码后，失败3项定向复测3/3；其余已通过结果按范围复用 |
| 本次原话运行时样本 | R3 original provenance 用例通过：插件真实装配、群账本、forwardProjectIntake、delivery、工具和SQLite持久保存串联；一张卡、无父子关系、原始来源不变、重复受理明确拒绝、查询可回复 |
| npm run lint | 退出0；输出已有规则警告，本次来源代码和新增测试无新增 lint 错误 |
| ds-bot-doc/scripts/check_contract.py --repo 仓库路径 | 通过，199个操作者动作各记录一次；字段语义另按本次实现审查，动作覆盖检查不替代字段核对 |

复现与定向命令：

```sh
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 test/project-acceptance-source.test.js test/project-handoffs.test.js test/delivery-receipt.test.js
node --import ./test/harness-resolve.mjs --test --test-name-pattern='intake|accept|inquir|follow.up|relat|original.*request|^R3 original provenance' --test-timeout=120000 test/group-work.test.js
node --import ./test/harness-resolve.mjs --test --test-name-pattern='^a user-appointed assistant handles|^a picture intake releases|^an intake has one phase' --test-timeout=120000 test/group-work.test.js
npm run lint
```

首轮失败包括来源校验在权限判断前执行、旧计划测试缺新来源字段，以及同工作区状态／会话改动尚未更新的用例。依据失败分别修正，不把失败忽略为通过；未扩大到通用宿主冒烟或跨功能全量回归。

## 完成判断与未验证项

- 本次 R3 的 Prompt 输入和程序防重复受理已实现，代码自测与隔离运行时链路通过；不等于原任务 R1/R2/R4 全部完成。
- 验收表 V1—V8 的程序约束与工具选择合同已有样本覆盖；真实模型在 V1/V2/V5/V6/V8 上的自由工具选择仍未验证。本次未启动真实 DSH 服务或调用用户模型，不能据模拟工具动作声称 Prompt 的误判率已降低。
- 未安装到日用；实际加载的自定义技能／角色指引是否覆盖新默认 Prompt，须在获准交付时核对。
- 单元测试和 group-work 脚本均已退出，无本次创建的浏览器、端口或常驻服务。临时团队按测试夹具 teardown 清理；没有清理用户原有资源。
- 保留现有两张卡。若用户另行要求处置，须按最新执行事实沿正式停止与核验合同操作。
