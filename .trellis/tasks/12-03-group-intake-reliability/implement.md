---
id: dsbot-group-intake-reliability-implementation-20261203
type: guide
title: 群受理稳定性实施与验证顺序
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-development, dsbot-release, dsbot-thinkrail]
---

# 群受理稳定性实施与验证顺序

## 实施入口记录

1. 已记录用户选择 A，按 PRD 和设计核对管理员正式受理后独立会话、七项画像及 v12 数据契约。
2. R2 状态原型随规划提供。用户于 2026-12-03 明确答复“将刚才的解释和图，补充prd中。批准执行。”后，已登记对应原型批准。
3. 已运行task.py start；本agent内联实施，不派发实现/检查子代理。
4. 读取当前候选、相关Spec及两张日用卡；旧证据仅解释历史，不用旧快照执行清理。

## 实现与验收顺序

| 顺序 | 工作 | 完成依据 |
| --- | --- | --- |
| I1 | 修groups真实选择入口、无匹配等待和状态变化接续 | O1；任务/无任务范围组合、等待再就绪、附件与合法系统触发 |
| I2 | 参考#2207接失败唤醒、保留消息身份和移动语义 | O2；错误/idle时序、并发下一轮、重启和flush失败 |
| I3 | 修追问与引用旧需求分类，核对来源关联和幂等 | O4；本次原话连续场景、同名独立需求、重放、未知结果 |
| I4 | 事实派生状态接入原群消息区 | O3；等待/领取/交接/精确失败/未知和真正首答完整性 |
| I5 | 实现已选 A 的管理员 reception 绑定、资格、路由和 v12 迁移，核对其他 Bot 绑定 | O5/O6；双卡、同 Bot 多角色、补充/恢复、迟到与取消、旧库及迁移失败隔离 |
| I6 | 同步原规格、接口表及证据 | 文档和代码同候选，结构通过不冒充业务验证 |

局部修复通过不代表任务整体完成；发现改变已选 A 含义、权限或迁移边界的新条件时回规划评审。

## 定向验证入口

以下在ds-bot目录执行，使用隔离harness，不指向日用profile；它们是计划，不是已运行记录。

本轮实现及最终验证结果、基线排除项、真实服务范围和清理证据见[实施验证记录](research/implementation-validation.md)。以下原计划保留用于追溯，不能把命令列出当作通过。

```sh
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 test/groups.test.js test/group-work.test.js
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 test/plugin-reload.test.js test/delivery-receipt.test.js
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 test/project-handoffs.test.js test/project-integration.test.js test/task-sessions.test.js
node --import ./test/harness-resolve.mjs --test --test-timeout=120000 test/split-team-storage.test.js test/project-roles-storage.test.js
npm run lint
node scripts/build-client.mjs
```

新行为优先在合适的现有fixture加入回归；先按样本运行，再检查直接影响文件集。相关状态未变且无失败或反证时复用结果，不扩大为全量回归。

数据库在隔离旧库验证 v11→v12：原绑定和未知扩展完整保留，reception 新值写读成功，非法 purpose/ready 无 Session/同身份重复仍被拒绝，迁移中断回滚。以真实来源和当前输入不同的样本验证 newWorkSourceSeq，已受理来源返回原卡且不产生第二张卡，独立同名需求不被误合并。

验证总体完成时原管理员绑定仍可沿唯一完成通知对外报告一次，报告后关闭，迟到结果不能重开；报告期只能读和报告，不能新增业务推进。卡已保存而专用会话尚未领取的间隙显示等待，不冒充管理员正在处理。

界面局部验证用隔离模型和真实服务路径检查原消息状态、领取变化、真正回复、浅深主题和窄屏。若生成Playwright，必须嵌套finally关闭context和browser，另核实脚本/浏览器进程退出及测试克隆清理；演示证据按record-browser-gif执行。

## 日用处置和交付

规划阶段不操作日用卡、队列或宿主。代码验证与安装/恢复分别报告；取得对应授权后再读取真实现状，精确处置仍存在的空调用或重复正式工作，保留原证据，不手改在线SQLite或inflight。

交付列出候选、O1—O6覆盖、未验证项、清理和安装/加载状态；没有真实派工就报告尚无执行会话，不把静态实现或创建会话当作开工与验收。
