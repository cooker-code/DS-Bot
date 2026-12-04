---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-implement"
type: "guide"
title: "执行与验证"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 执行与验证

唯一清单见 [Plan 第 12 节](../../../docs/plans/2026-11-30-task-lifecycle-role-plugins.md)。主会话负责协调、模块接线和 TODO 回标；代理只在明确拥有的文件内实现，不重置其他改动。

1. I1 固定基线和合同，使用公开 rc.5 npm harness 验证基础接口。
2. I2 落地阶段、问题、投递事实和终止过滤，再并行实施无文件冲突的角色、知识与 Git 服务。
3. I4/I5 接通 v1 管理交接、分析提交、正式执行与有／无测试主线。
4. I6/I7 接真实集成、整体判断、查询与展示，更新已实现的工具说明和 Prompt。
5. I8 对隔离旧卡与端到端样本验证，独立复核，记录清理和未满足条件。

按影响复用 group-work、project-execution、work-protocol、work-complete、split-team-storage 和相关 task 用例；新增用例验证真实状态与持久恢复，不只镜像实现。每批保存命令、候选、通过／失败及修复证据。代码检查通过后运行隔离冒烟；结束核实本次服务和浏览器进程退出。

## 已批准的范围补充与复核修复

用户确认群内多角色与角色默认 Prompt 的持久管理，执行范围从原代码岗位目录扩展到明确 SQLite 表、普通专业角色多对多绑定、Prompt 历史和每轮采用记录。管理员与任务助理继续沿原唯一任命；本期保留二者互斥，不新增群级 Prompt 覆盖。owner/status 在 Plan 的原 TD 稳定编号回标，不另建同义 TODO。

role_storage 负责 catalog/room schema、编码恢复、升级和事务；role_runtime 负责正式角色/Prompt API、实际角色 Prompt 和采用；group_role_ui 接续已完成最小停止接线的 lifecycle_ui，负责群设置及停止 UI；Codex 主会话负责生命周期接线、完整依赖校验、用户 scopeChange 授权、文档、集成和检查；final_review 在新的固定候选上只读复核。任何问题由主会话协调。

源阶段回执不得改写；新需求的显式合法复用追加采用记录。同卡停止保存 terminal 与实际执行核验分开；用户范围缩小须引用真实已保存用户编辑/答复；代码测试递归绑定实际开发输入。完整主线与补充范围合并后重新固定候选，旧 cf1dbb0a 的 3662/3662 只证明旧范围。
