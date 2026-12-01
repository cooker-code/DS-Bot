---
id: dsbot-think-content-verification-20261201
type: verification
title: 思考全文与 Codex 内容接收的验证记录
status: draft
parent: dsbot-task-think-full-content-20261201
references: [dsbot-message-layout, dsbot-local-agents, dsbot-upstream]
---

# 思考全文与 Codex 内容接收的验证记录

## 交付结果与候选

- 用户要求的规划先于源码修改写入 ThinkRail；本会话 2026-12-01 13:48（Asia/Taipei）的保存与结构校验记录可核对该顺序。Git 中同时保存规划和实现，不将一次提交本身当作先后顺序证明。
- 本地基线：9bf6bac17b7d0c74142d8ded54cb686240185fb6。固定代码候选：4fa85bd9155df57cd10d2f582df709924d0be05e，分支 codex/fix-think-full-content。
- Markdown 渲染、紧凑/全文切换与 Codex 摘要/正文流式接收已实现。DSH 仅使用公开插件接口；数据库与业务 HTTP API 无变化。
- 本次完成源码修复和隔离验证。未合回 dev，未打包安装、推送或发布；本次未改变日用插件的安装状态。主目录既有 specs/development.md 与 .DS_Store 改动保留。

## 用户可见验收证据

| 编号 | 实际观察与结论 | 证据 |
| --- | --- | --- |
| 1 | 思考以 Markdown 显示；28段样本的加粗、列表和代码正确，无原始星号泄漏 | [浅色全文](evidence/thinking-full-light.png)、[深色全文](evidence/thinking-full-dark.png) |
| 2 | 「显示全文」取消140px限高和渐隐，THINK_START到THINK_END完整可达；可返回紧凑、键盘Enter切换 | [真实界面结果](evidence/ui-results.json)、[窄屏末尾](evidence/thinking-full-narrow-end.png) |
| 3 | 全文实时追加不强制跳尾；紧凑模式在末尾跟随，上滚后保留位置。窗口或侧栏变窄出现溢出时，ResizeObserver补出全文按钮 | thinking-row.test.js的5项实际React组件测试；真实DSH Web流式检查 |
| 4 | Codex summary-only、摘要分段、raw content、完成尾部与重复完成均正确处理；旧turn、其他thread及取消后内容不混入 | codex-reasoning.test.js 8项及fake-codex→LocalAgentAdapter集成测试 |
| 5 | 刷新后已保存思考首尾完整。群成员会话同样显示全文，入口与原截图“成员名 · 群名-段号”一致 | [群成员会话末尾](evidence/thinking-group-full-end.png)、ui-results.json |
| 6 | 430px窄屏能读到全文末尾，页面无横向溢出；全部界面步骤无pageerror | ui-results.json |

群聚合视图按既有设计汇总群消息；本次验证与修复对应私聊及群成员会话的 ThinkingRow，不新增聚合视图的思考展示。

## 自动检查与实际边界

- 受影响用例：237/237通过，0失败、0跳过。覆盖Codex接收、真实React思考组件、聊天行、思考汇总/计时、文字交互、客户端生成物、翻译及样式。
- npm run build及node scripts/build-client.mjs --check通过。源码和client.js一致；office.js无附带变化。
- lint：0错误，86警告；警告来自既有规则命中，另以同一oxlint对未改基线运行比较。
- 完整宿主冒烟未全绿：候选49通过、8失败；未修改基线在同一DSH 0.2.2-rc.5、同样上下文窗口与检查比例下也是49通过、同样8失败。[逐项对照](evidence/smoke-comparison.json)保留完整失败文本。它们涉及原地压缩/换段、图片项目卡/派工/引用、MCP和技能夹具；本次未扩修这些既有问题。对照运行期间，其他会话将主目录dev推进至e66416735并修改了其他界面；已核实本次对照依赖的host、mock、smoke和bench源码相对9bf6bac17仍完全一致。
- 全仓敏感资料扫描：候选与基线均有129个must fix命中，主要来自既有历史记录、旧命名及路径；按规则、文件和命中文本作多重集比较，本次新增命中0。[扫描对照](evidence/scan-comparison.json)。因此不能把全仓扫描写成通过。
- Codex校验基于公开协议样本、假CLI的真实JSON-RPC进程与适配器集成，不使用日用登录或付费模型。未声称运行了真实Codex模型验收。CLI/模型从未返回的内容及旧记录中已缺失的摘要不做重建。

## 独立只读复核

项目要求的独立审核者对固定候选4fa85bd91检查后给出通过结论，未发现需退回的正确性、安全、兼容或回归问题。独立运行Codex与思考组件13项测试全部通过；核对了Codex 0.166及当前官方schema、回合清理、完成快照、ResizeObserver退出释放及生成物一致性。独立审核不代替用户验收，也未伪造用户审查状态。

## 资源清理

[资源清理结果](evidence/resource-cleanup.json)：浏览器上下文和浏览器已关闭；本次浏览器PID无残留、临时浏览器目录无残留。验证脚本、两个宿主冒烟实例和界面实例均已退出，6个测试端口均无监听；3个自建隔离测试目录已删除。仅保留任务证据和开发依赖，不结束用户原有浏览器或已有4179上游管理服务。

## 上游采用范围与后续使用

参考上游PR #2542（已合入dev）的插件Markdown渲染及140px预览，增加本地全文切换。整项PR仍为“暂缓”：其他插件图片/剪贴板功能未纳入，app属于排除范围；共享SQLite原条目与审计导出已记录本次片段，保留用户选择及完整盘点终点。未启动全量上游同步。

使用路径：在已加载本候选的隔离宿主开启“显示思考过程”，打开思考折叠区，点“显示全文”；点“收起全文”恢复紧凑预览，点标题折叠。本次自动与界面验证已完成，用户验收尚未执行。
