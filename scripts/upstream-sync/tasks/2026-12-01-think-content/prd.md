---
id: dsbot-task-think-full-content-20261201
type: task-spec
title: 思考全文展开、Markdown 与 Codex 摘要流式修复
status: done
parent: "dsbot-task-think-content-index"
references: ["dsbot-ui-design","dsbot-development","dsbot-database","dsbot-upstream","dsbot-module-capabilities","dsbot-module-interface"]
tags: [task, thinking, codex, upstream]
---

# 思考全文展开、Markdown 与 Codex 摘要流式修复

## 目标与授权

用户于 2026-12-01 明确要求按已讨论的三点修复，并在操作前写入 ThinkRail：参考上游 Markdown 优化；思考能完整展开查看；补齐 Codex 摘要及流式内容并验证。第一轮完成本地实现与隔离验证，其授权不包含合回 dev、日用安装、推送或发布；后续集成及安装由另一项交付记录负责。用户反馈实际群成员会话仍只显示标题后，本任务曾重新标为 draft。继续核对真实记录后，用户明确选择“保留当前通道，记录上游限制”；本轮按该范围完成定位和登记并标为 done，不表示恢复了供应商未提供的正文，也不代写用户验收记录。

## 基线与上游相关方案

- 本地候选起点：dev@9bf6bac17b7d0c74142d8ded54cb686240185fb6。专用分支 codex/fix-think-full-content，工作树位于项目 .worktrees/codex%2Ffix-think-full-content。主目录 specs/development.md 和 .DS_Store 既有改动不纳入。
- 上游核查终点：upstream/dev@bb09d8729db0aa6e5cda26beb9c20750dff6303b。
- [PR #2542](https://github.com/Fei-Craft/DS-Bot/pull/2542)，合入提交 ab1de0bee359d685658aab87840cb591ce571268，已合入 dev。参考其 DSH 插件 ThinkingRow 的 Markdown 渲染和 140px 紧凑预览；其 app/、图片、剪贴板等改动不属于本次范围，整项 PR 不能据此记为完整采用。
- [PR #2395](https://github.com/Fei-Craft/DS-Bot/pull/2395) 已合入，[PR #2062](https://github.com/Fei-Craft/DS-Bot/pull/2062) 尚开放：它们整理工具活动与顺序，本次不移植这些独立功能。
- 上游当前仍不处理 Codex reasoning.summary 和 reasoning 增量通知，须在本地适配器修复。

## 第一轮缺口与结果合同

1. ThinkingRow 当前把思考当纯文本，限高 90px，打开跳到末尾并渐隐。改用宿主公开 MarkdownText，保持项目主题、字号和原有“显示思考过程”开关。
2. 思考默认折叠。展开后提供明确的“显示全文”与“收起全文”操作：紧凑模式最多 140px，可内部滚动；全文模式取消高度限制和渐隐，从开头阅读，最后一段可达。全文模式接收新内容不强制跳到末尾；紧凑实时模式仅在用户位于末尾时继续跟随，用户上滚后不抢位置。按回合保存展开状态，私聊与群成员会话共用同一组件；群聚合视图沿用既有展示规则。复用既有折叠控件、按钮和翻译机制，支持键盘及窄屏。
3. CodexEngine 负责公开协议到内部 thought 事件的唯一转换。支持 item/reasoning/summaryTextDelta、summaryPartAdded、textDelta，以及 item/started、item/completed 的 summary/content。按 thread、turn、item、分段索引记录已收到内容；分段顺序、换行保留。摘要与正文不混成重复两份，完成快照不重复追加已流出的文本。完成快照缺少的尾部须补出。空内容不产生空行；旧回合迟到通知不能污染当前回合；完成、失败、取消及会话关闭清理本次状态。
4. 数据流保持 Codex 通知 → thought 事件 → LocalAgentAdapter reasoning-delta → DSH 会话记录 → 已加载步骤汇总 → ThinkingRow。存储结构、HTTP API 和团队设置不新增字段，不修改 DSH。

## 第一轮实现边界与顺序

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

第一轮代码候选为 4fa85bd9155df57cd10d2f582df709924d0be05e。237 项受影响测试通过；真实 DSH Web 的 Markdown、实时全文、键盘、刷新、窄屏与群成员会话检查通过，但模型内容来自受控夹具。独立审核通过，另独立运行 13 项协议/组件测试。完整冒烟候选与未修改基线均为 49 通过、8 项相同失败；全仓扫描两者均有 129 项既有命中，无新增命中，均未冒称全绿。测试脚本、浏览器与宿主进程、临时目录已清理，详见 [验证记录](verification.md)。后续已合入并安装 0.3.10.45，范围和加载状态见[交付记录](../../../../.trellis/tasks/12-01-merge-dev-package/delivery-45.md)。实际供应商返回正文的完整性未由这些检查证明。

## 2026-12-01 只显示标题的反馈与纠正计划

### 已核实事实与判断边界

- 新截图为任务助理的群成员会话，显示三个加粗标题，没有段落正文。当前 Bot 配置为 `openai-codex/gpt-6.1-sol`、effort 为 high，群成员无模型覆盖，本地 CLI 状态也没有该会话映射。因此第一轮 `local-codex-cli` 通知测试未覆盖实际配置的供应商通道。
- 公开 npm 测试依赖 DSH 0.2.2-rc.5 的 pi-ai 适配器使用 `streamSimple`，底层 `@earendil-works/pi-ai@1.7.0` 的 Codex Responses 请求默认传 `reasoning.summary: auto`；`reasoning_summary_text.delta` 和最终 reasoning item 的 summary 会转为公开 reasoning 块。DS Bot 的汇总不只提取 Markdown 标题。
- [OpenAI #34873](https://github.com/openai/codex/issues/34873) 仍开放，报告详细摘要只有标题；[#58548](https://github.com/openai/codex/issues/58548) 为重复关闭，报告包含 gpt-6.1-sol 和直接 Codex 服务请求的同形问题。这是独立报告，不是本机该条响应的原始证据。
- [OpenAI 公开说明](https://developers.openai.com/api/docs/guides/reasoning#reasoning-summaries) 指明 `auto` 选择模型可用的最详细摘要；摘要不等于原始推理。不能宣称简单改为 detailed 就能恢复正文，也不能将不透明的 encrypted_content 当成可解密的正文。
- 日用 HTTP 操作入口返回 `login_http_401`；本机已授权的受限 socket 不提供会话历史。不得扩大 socket 权限或借私有安装文件、凭证、调试端口绕过。尚未取得截图对应的公开历史 reasoning 块，未判定本机该条缺失发生的精确环节。

以上是继续取证前的状态；下方“本轮结果与用户选择”记录已补齐的真实回合证据。

### 后续顺序与完成条件

1. 本节先写入 ThinkRail 原任务，再继续核验，不先修改产品代码。
2. 用当前公开依赖做受控 Responses 事件回放，分别提供“标题＋正文”和“只有标题”；断言 pi-ai → DSH reasoning 块 → DS Bot 汇总是否逐字保留，并检查完成快照的影响。该检查只能证明受控链路，不能证明日用服务返回了什么。
3. 通过已登录的实际界面或有效的公开 API 核对问题会话。若需要新的登录入口，报告最少所需输入，不扩大现有授权。服务若只返回标题，明确供应商限制；若公开历史或流中有正文而 DS Bot 丢失，定位并修复对应插件路径。
4. 只在存在可复现的插件缺陷时实施修复，按实际 provider 增加针对性验证，并更新本记录。若缺少 DSH 公开能力或供应商未提供正文，保持任务未完成，明确阻塞，不以增加按钮、重复长文本夹具测试或切换模型代替问题解决。

### 本轮继续执行

用户已明确要求继续修复。受控 provider 回放已完成四项，结果见 [provider-replay-results.json](evidence/provider-replay-results.json)，无需在依赖未变时重复执行。本轮先通过日用界面的公开上下文查看入口核对当前群成员会话，尝试取得截图回合的 reasoning 块；已有 HTTP 登录失效时不反复重试。随后对照流式块、完成块与展示内容决定修复位置。若正文未被供应商提供，交付可核对的实际证据与公开能力边界，不能声称已恢复正文。保持无关工作区改动及其他任务运行状态。

### 本轮结果与用户选择

通过 DSH 公开“会话数据诊断”界面定位到截图的第 16 回合，开始于 2026-12-01 14:43:57.905（Asia/Taipei）。来源字段确认为 `openai-codex/gpt-6.1-sol`，不是本地 CLI。第 7 步（assistant/message seq 1823）的供应商 summary 是前两个加粗标题，第 8 步（seq 1828）是第三个标题；保存的 reasoning-chunks 只含对应标题及空行，block-end 与最终保存文本一致。供应商公开摘要、流式、完成记录和截图内容逐项对上，未发现 DS Bot 丢弃摘要段落。具体字段与取证边界见[脱敏记录](evidence/daily-reasoning-summary.json)。未导出 encrypted_content 或无关会话内容，也未将不透明推理当成可显示正文。

用户在得知“当前通道只提供标题，更换通道可能影响效果和费用”后，明确选择 **保留当前通道，记录上游限制**。本轮保持模型与团队配置，仅保存诊断材料；不通过修改 DSH、增加重复展开按钮或生成替代文本补造正文。OpenAI #34873 及 #58548 为相关服务行为报告，不能将重复关闭视为修复。本轮未恢复段落正文；后续若供应商恢复可读摘要或公开数据出现正文，按真实返回内容核对展示完整性。

受控回放验证的是公开 provider 解析、DSH 块转换和插件汇总，不是会话落库；结果字段使用 aggregatedCharacters。日用界面的真实保存记录提供了本次落库内容的独立证据。诊断时创建的标签页已关闭，原先的“报告工程师”会话及详情面板已恢复，未启动测试浏览器、宿主或模型进程。本轮补充结果见[验证记录](verification.md#实际供应商通道的补充核验)。
