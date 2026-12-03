---
id: dsbot-task-whole-flow-docs-report
type: verification-report
title: 全流程学习文档交付与核验
status: draft
parent: dsbot-task-whole-flow-docs
references: [dsbot-project-understanding, dsbot-node-state-interactions, dsbot-runtime-flows, dsbot-code-structure, dsbot-database-design, dsbot-docs-index]
---

# 全流程学习文档交付与核验

本次完成用户要求的主链路、节点状态与交互、资料重组、代码层级及重要类／方法解读。正文依据当前工作树；核对的是源码实现与图解，不是日用实例、第三方服务或用户验收。

## 交付入口

按[项目主链路](../../../specs/project-understanding.md) → [运行流程](../../../specs/runtime-flows.md) → [节点状态与交互](../../../specs/docs/node-state-interactions.md) → [数据库设计](../../../specs/database-design.md) → [代码结构与关键方法](../../../specs/code-structure.md)阅读。主线用“任务详情显示开始时间”这一需求连接原话 v1、分析 v2、计划、投递、开工、正式产物、复核、适用集成和用户终验。

[项目导航](../../../specs/README.md)、[阅读目录](../../../specs/index.md)、[docs](../../../docs/README.md)指向同一组正文。主链路指南和节点指南归既有 docs 分类，保留稳定 ID；架构、代码与存储继续沿真实模块父链。导航顺序配置优先显示主链路与节点指南，七类目录及 AGENTS.md 直属入口保持原身份。

## 过期内容处理

- 旧任务看板与群路由长文改为旧址导航，删除过期产品需求、旧表名／界面操作和一次性演示结论，避免与当前正文重复。
- 岗位指南保留职责，修正新卡手动派工、无有效助理时继续统筹、独立集成队列等旧说法；新卡由宿主自动派发，集成使用 `integrate` 和实际回执。
- 项目主线删除原来的整理过程、旧版本基线和未来方向建议，专注当前实现。历史任务、决策和原设计保留其原始身份，作为沿革按需查阅。
- 数据模型按当前 DDL 修正为 catalog v2、bots v1、room v11，29 表／355 字段；补任务会话绑定及其外键，分清 SQLite、JSONL 账本与 DSH 会话历史。

## 源码与图解语义核对

独立只读审查与作者复核已修正并确认以下主链事实：

- 新卡 `submit_requirements` 后由宿主推进并内部派发，历史卡沿原合同；需求保存、round／delivery 保存、外部投递分属不同步骤。
- round、delivery、plan node、task session、lifecycle stage、humanReview 的真实字段与派生状态分别解释。
- DSH 输入接收、round 的 `sentAt/executionSession`、lifecycle delivery 的 `sent` 是不同提交点；执行者开工与送达回执异步进行。
- 独立测试失败对外使用 `return_for_changes`，内部记录 block 和 `test_failure`；环境受阻使用 `block`。集成调用 `integrate`，由内部 finalize 写入正式结果，不能普通 `submit`。
- compact 保存可恢复摘要；switch 按 handoff、begin、create、prepare、commit、forward、finish 交接，明确失败与未清除的 transition。
- 未开工投递仅在 `inspect_recovery` 确认 `not_sent`、同一负责人显式恢复、原问题与回答采纳条件满足时置回 `pending`；已接收或仍无法确认时不得重投。
- `save({mutate})` 的撤销与成功后 revision 发布不泛化到无 mutate 的旧式直接修改路径。

## 文档与关系检查

[verify-docs.mjs](verify-docs.mjs) 检查本次文档的 YAML 必填字段、全工作树身份重复、关系目标、父级环、七类根节点、链接及标题锚点；也检查其他文档指向本次改写正文的入站链接和每个 Mermaid 图后的说明。结果见 [document-checks.json](evidence/document-checks.json)，无检查失败。受保护技能和用户已有无关修改保留原样。

## 渲染与图解自读

8 篇图源共 39 张 Mermaid 图，全部使用已安装的 mmdc 和缓存的 Chrome for Testing 渲染；主链路与代码解读另检查 6 张深色图。逐张查看 45 张成图，核对阅读方向、标签、交接条件、分组背景和文字可读性。渲染统计见 [diagram-rendering.json](evidence/diagram-rendering.json)，逐图自读见 [diagram-readback.json](evidence/diagram-readback.json)。

实际检查发现代码装配图过宽和局部标题遮挡，已拆成宿主装配、客户端构建／加载及调用时序。当前渲染器没有实际呈现 stateDiagram-v2 的状态色，因此将 11 张状态迁移图改用 Mermaid flowchart 语法；保留迁移语义、明确图示起止与检查节点不是持久状态，复验颜色与恢复箭头后通过。所有图下均有用途解释、状态归属或源码依据。

## 资源清理与验证边界

渲染结束后检查本任务脚本和 profile 所属进程，残留为零；所有独立 profile 与 scratch 已清理，任务自身编译缓存也已移除。未使用用户的系统 Chrome。渲染图作为本任务证据保留；后续仅重建报告使用 `--report-inventory`，不会启动浏览器或重复渲染。

本次为文档任务，未修改业务代码、启动 DSH、操作日用团队、请求真实模型、安装插件或发布。存储结构计数来自隔离内存 SQLite，不是正式数据迁移或运行验收。未操作 ThinkRail 面板，文档关系检查不等同于面板交互验证；文档保留 draft，阅读体验和是否满足学习目标由用户判断。
