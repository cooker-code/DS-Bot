---
id: "dsbot-docs-skills"
type: "navigation"
title: "skills"
status: "draft"
parent: "dsbot-specs-index"
order: 70
---

# skills

这里仅导航到项目实际技能，原文件保留在 .agents/skills、.dsh/skills 和插件源码的 skills 目录。技能只补缺失 id/type，并统一 status 为 active；不改写其标题、原父关系、工具字段或正文。Trellis 技能见 [trellis](trellis/README.md)，具体清单见下表。

- [analyze-task-progress](../../.agents/skills/analyze-task-progress/SKILL.md)：从项目已有的 task、节点、执行轮次和验收记录回答进度、积压、Bot 负荷与返工问题，列出原因和可追溯的证据。（dsbot-source-agents-skills-analyze-task-progress-skill）。

- [ds-bot-doc](../../.agents/skills/ds-bot-doc/SKILL.md)：配置 DS Bot 或修改其 API 前查找业务动作、请求与响应、服务函数和存储位置。通过已认证的宿主接口管理设置，用 SQLite 核实或离线维护，并同步更新接口文档。（dsbot-skill-programmatic-settings）。

- [ds-bot-task-slicing](../../.agents/skills/ds-bot-task-slicing/SKILL.md)：用途见原始技能正文（dsbot-source-agents-skills-ds-bot-task-slicing-skill）。

- [issue-triage](../../.agents/skills/issue-triage/SKILL.md)：给 DS Bot 仓库的 Issue 和 PR 分诊：打类型、优先级、领域标签，判断该关闭、追问、转讨论还是留着做，并把结论写回 GitHub。触发词：分诊、整理 Issue、打标签、打优先级、这个该不该关、追问报告人、needs-info 到期。（dsbot-source-agents-skills-issue-triage-skill）。

- [record-browser-gif](../../.agents/skills/record-browser-gif/SKILL.md)：把浏览器 / Web 界面操作录成优化过的 GIF：优先用当前可用的浏览器控制工作流（支持 recordVideo 时开 Playwright Videos 拿更高帧率），用随附编码器裁剪、变速、收尾定格并控制尺寸与体积；需要挂到 PR 时用 gh --attach，不可用时退回专用 assets 分支。触发词：录 GIF、录屏、界面演示、PR 演示证据、截图。改了用户可见界面行为的 PR 按模板需要截图证据，用本 skill 从该 PR 分支的真实服务与真实模型流程录 GIF 即满足。（dsbot-source-agents-skills-record-browser-gif-skill）。

- [sync-upstream](../../.agents/skills/sync-upstream/SKILL.md)：盘点 DS Bot upstream 的修复、功能和设计说明，核对本地分歧，按完整业务流程成组适配、验证，保存 SQLite 增量台账并打开 HTML 管理页，导出 upstream-changelog.md。用于上游更新、补记历史批次或重审暂缓项。（dsbot-source-agents-skills-sync-upstream-skill）。

- [verify-gitnexus-context](../../.agents/skills/verify-gitnexus-context/SKILL.md)：在多 Bot、多分支的工程项目中维护 GitNexus 索引，按候选版本核实调用链、存储和变更影响，给出可复查的架构结论。（dsbot-source-agents-skills-verify-gitnexus-context-skill）。

- [write-design-note](../../.agents/skills/write-design-note/SKILL.md)：按项目 specs/features 的归属和写法新建或修订中文设计文档。适用于把已经定下的功能、交互或行为变更整理成可核对的规则，或起草供讨论的设计。仅需排实施步骤、估工期时无需使用。（dsbot-skill-write-design-note）。

- [goal-grill](../../ds-bot/src/host/skills/goal-grill/SKILL.md)：Align with the user before writing a group goal — find the facts yourself, ask only the open decisions in one numbered round with a recommended answer each, then write the goal with checks and stages.（dsbot-source-ds-bot-src-host-skills-goal-grill-skill）。

- [report-ds-bot-issue](../../ds-bot/src/host/skills/report-ds-bot-issue/SKILL.md)：Offer to report a DS Bot bug when a user hits an error or asks to report one. Prepare a redacted draft and show it for approval before DS Bot can publish it on GitHub.（dsbot-source-ds-bot-src-host-skills-report-ds-bot-issue-skill）。

- [office](../../ds-bot/src/office/skills/office/SKILL.md)：Create, edit, inspect, or convert Office documents, spreadsheets, presentations, and PDFs. Also how to read a PDF, scanned or not, that the user sent, since the read tool opens text files only. Load before rendering, conversion, or recalculation to choose the relevant workflow and enable Office tools on the next step.（dsbot-source-ds-bot-src-office-skills-office-skill）。

- [office-tools](../../ds-bot/src/office/skills/office-tools/SKILL.md)：Inspect, check, and edit .docx/.pptx/.xlsx packages in place — block-level reading, comments, tracked changes, slide inventory and layout checks, slide reorder/duplicate/cleanup, workbook errors, package checks, contact sheets. Works offline; nothing to install.（dsbot-source-ds-bot-src-office-skills-office-tools-skill）。
