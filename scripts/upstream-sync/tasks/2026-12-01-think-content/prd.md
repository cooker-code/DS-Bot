---
id: dsbot-task-think-full-content-20261201
type: task-spec
title: 思考全文展开、Markdown 与 Codex 摘要流式修复
status: done
parent: dsbot-project
references: [dsbot-ui-design, dsbot-development, dsbot-database, dsbot-upstream]
tags: [task, thinking, codex, upstream]
---

# 思考全文展开、Markdown 与 Codex 摘要流式修复

## 目标与授权

用户于 2026-12-01 明确要求按已讨论的三点修复，并在操作前写入 ThinkRail：参考上游 Markdown 优化；思考能完整展开查看；补齐 Codex 摘要及流式内容并验证。本次完成本地实现与隔离验证；不包含合回 dev、日用安装、推送或发布。规划新建时为 draft；实施完成后任务标为 done，均不表示用户审查或验收，不代写审查记录。

## 基线与上游相关方案

- 本地候选起点：dev@9bf6bac17b7d0c74142d8ded54cb686240185fb6。专用分支 codex/fix-think-full-content，工作树位于项目 .worktrees/codex%2Ffix-think-full-content。主目录 specs/development.md 和 .DS_Store 既有改动不纳入。
- 上游核查终点：upstream/dev@bb09d8729db0aa6e5cda26beb9c20750dff6303b。
- [PR #2542](https://github.com/Fei-Craft/DS-Bot/pull/2542)，合入提交 ab1de0bee359d685658aab87840cb591ce571268，已合入 dev。参考其 DSH 插件 ThinkingRow 的 Markdown 渲染和 140px 紧凑预览；其 app/、图片、剪贴板等改动不属于本次范围，整项 PR 不能据此记为完整采用。
- [PR #2395](https://github.com/Fei-Craft/DS-Bot/pull/2395) 已合入，[PR #2062](https://github.com/Fei-Craft/DS-Bot/pull/2062) 尚开放：它们整理工具活动与顺序，本次不移植这些独立功能。
- 上游当前仍不处理 Codex reasoning.summary 和 reasoning 增量通知，须在本地适配器修复。

## 当前缺口与结果合同

1. ThinkingRow 当前把思考当纯文本，限高 90px，打开跳到末尾并渐隐。改用宿主公开 MarkdownText，保持项目主题、字号和原有“显示思考过程”开关。
2. 思考默认折叠。展开后提供明确的“显示全文”与“收起全文”操作：紧凑模式最多 140px，可内部滚动；全文模式取消高度限制和渐隐，从开头阅读，最后一段可达。全文模式接收新内容不强制跳到末尾；紧凑实时模式仅在用户位于末尾时继续跟随，用户上滚后不抢位置。按回合保存展开状态，私聊与群成员会话共用同一组件；群聚合视图沿用既有展示规则。复用既有折叠控件、按钮和翻译机制，支持键盘及窄屏。
3. CodexEngine 负责公开协议到内部 thought 事件的唯一转换。支持 item/reasoning/summaryTextDelta、summaryPartAdded、textDelta，以及 item/started、item/completed 的 summary/content。按 thread、turn、item、分段索引记录已收到内容；分段顺序、换行保留。摘要与正文不混成重复两份，完成快照不重复追加已流出的文本。完成快照缺少的尾部须补出。空内容不产生空行；旧回合迟到通知不能污染当前回合；完成、失败、取消及会话关闭清理本次状态。
4. 数据流保持 Codex 通知 → thought 事件 → LocalAgentAdapter reasoning-delta → DSH 会话记录 → 已加载步骤汇总 → ThinkingRow。存储结构、HTTP API 和团队设置不新增字段，不修改 DSH。

## 实现边界与顺序

先完成并校验本规划，再进行以下操作。

1. 在 CodexEngine 通知入口实现内容接收、分段和去重；沿用适配器已有 reasoning-delta 与会话保存路径。必要辅助逻辑仅放本地智能体模块。
2. 修改 src/client/cells.js、styles.js 和必要翻译，复用 MarkdownText；补组件及协议回归用例。更新 fake-codex 夹具以验证真正的适配器流，而非只测字符串拼接。
3. 更新对应消息布局与本地 CLI 设计正文，保留 ThinkRail 元数据；记录上游片段采用范围，维护本地 CHANGELOG 和本次任务证据。
4. 构建 client.js，执行针对性测试、生成物一致性和 lint；启动隔离 DSH Web 冒烟并检查真实界面。
5. 固定候选，安排独立只读复核，处理本次回归；回填验证结果与资源清理，保留未通过及未核实事项。

## 验收与验证

| 编号 | 必须证明的结果 | 验证方法 |
| --- | --- | --- |
| 1 | **标题**、段落、列表、代码在思考区正确渲染，无原始格式符号泄漏 | 组件测试及真实 DSH Web 中深浅主题、窄屏检查 |
| 2 | 超过预览高度的思考能显示全文，首尾完整可达；可恢复紧凑和折叠 | 带首尾标记的长思考样本，浏览器操作并检查真实高度、遮罩与文本 |
| 3 | 实时追加时，紧凑末尾跟随、上滚后不抢位置；全文模式不强制滚动 | 组件行为测试和真实流式界面检查 |
| 4 | 仅 summary 的 Codex 项、分段摘要、正文增量、完成快照均可见且不重复 | Codex 通知回归测试与 fake-codex → LocalAgentAdapter 流断言 |
| 5 | 多条 item、多回合/线程、迟到事件、失败/取消清理不串内容 | 有标识的协议样本与生命周期测试 |
| 6 | 刷新后的已保存思考仍完整；既有聚合、思考计时和工具活动不回归 | SessionLog/思考汇总相关测试与隔离宿主刷新检查 |
| 7 | 构建生成物一致、静态检查通过、宿主冒烟可用 | build、build --check、lint、受影响测试与项目 smoke |
| 8 | 本次启动的脚本、测试宿主、模型服务和浏览器退出，临时资源清理 | try/finally 清理，按本次 PID/目录核查；保留用户已有进程 |

## 执行状态

本地实现和验证已完成，固定代码候选为 4fa85bd9155df57cd10d2f582df709924d0be05e。237 项受影响测试通过；真实 DSH Web 的 Markdown、实时全文、键盘、刷新、窄屏与群成员会话检查通过。独立审核通过，另独立运行 13 项协议/组件测试。完整冒烟候选与未修改基线均为 49 通过、8 项相同失败；全仓扫描两者均有 129 项既有命中，无新增命中，均未冒称全绿。测试脚本、浏览器与宿主进程、临时目录已清理，详见 [验证记录](verification.md)。未合回 dev 或安装；用户验收尚未执行。
