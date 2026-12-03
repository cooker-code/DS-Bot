---
id: "dsbot-source-trellis-tasks-11-24-handoff-plain-language-implement"
type: "guide"
title: "实施与验证"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-24-handoff-plain-language-prd"
---
# 实施与验证

1. 在 codex/handoff-plain-language 独立工作树实施 API、派生缓存、客户端切换、中文文案和构建。
2. 验证原文保留、按需生成、并发去重、重启缓存、语言/原文变化、失败重试和权限边界。
3. 跑相关单测、接口覆盖、lint、构建一致性、隔离宿主冒烟和 UI 检查，清理自建资源。
4. 固定候选，由独立测试者只读核对编号结果并记录证据，再集成 dev 和按仓库规则打包。日用安装与远端发布另行安排。


## Prompt 配置补充

1. 在 codex/handoff-prompt-settings 工作树修改默认规则、共享 Prompt、set-prefs 和提示词设置页，并同步 API 与设计。
2. 针对保存/恢复/非法输入、Prompt 改动导致缓存失效、模型归属和页面编辑行为验证，复用未变化的原文保留证据。
3. 隔离宿主正常 API + 页面检查编辑和解释链路，重启验证保存结果，清理本次进程与浏览器。
4. 固定候选后独立只读复核，合 dev、发本地版本并按当前打包完成标准更新日用 desktop，用户重启加载。
