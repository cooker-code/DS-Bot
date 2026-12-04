---
id: "dsbot-source-scripts-upstream-sync-reviews-2026-11-26-project-questions-2014"
type: "verification-report"
title: "PR 2014：来源 IM 群问题卡与本地项目澄清适配"
status: "draft"
parent: "dsbot-docs-tasks"
---
# PR #2014：来源 IM 群问题卡与本地项目澄清适配

- 来源：[Fei-Craft/DS-Bot PR #2014](https://github.com/Fei-Craft/DS-Bot/pull/2014)，固定合入 SHA `4654410575232af9e9461e982a61063d732c9fb3`。
- 功能代码候选：`e516aa13`；独立适配中间提交：`aceae7d5`。本地比较基线：`ec64d5e07b3c13c8857a29b9242e71146384b9e2`。本次专用适配工作树为 `chore/upstream-2014-task-questions`；验证后的改动按用户同次授权纳入 `feat/task-plan-questions`。未合回 dev、未安装、未推送。
- 处理：暂缓 → 采用（已验证的功能候选，尚未部署）；保留既有历史与用户选择。此次只处理该 PR，不刷新完整上游盘点区间。来源地址继续为 https://github.com/Fei-Craft/DS-Bot.git。

## 功能与差异

上游解决从 IM 群开始工作后，Bot 的 ask_user 和简单 show_view 无法回到来源群的问题。卡片固定创建时的连接、聊天与绑定，按按钮或编号回答后继续发问 Bot；重启恢复来源，其他聊天和过期卡不能回答。该 PR 没有修改 docs/plans 正文或索引，具体产品约定在 PR 正文；本地设计在现有项目派工设计中更新。

本地已具备持久项目卡、任务助理、正式派工与独立验收，不能把普通卡答复直接当项目认可。本次保留这些规则和同一 Bot 的并行会话/手动切换。项目 clarify 的逐题记录位于原卡，输入框 Dock 显示；答案先保存，再通知当前管理员和任务助理，之后由正式节点开工。项目问题额外支持 /answer 正文，并限制为原提出人；来源不明的旧卡留在 Desktop/Web，不借用最近活跃 IM 群。普通 IM 群卡继续仅开放可用的简单选择，复杂输入表单保留拒绝。

## 验证

- PR 原有适用路径 157 项相关测试通过；加入项目问题来源/原提出人/自由文本组合后 IM 相关 158 项通过。
- 最终相关用例去重 404 项通过；独立最终项目问题/组件/IM 三文件回归 96/96 通过。
- 最终隔离模拟模型从原卡 v1 已认可来源成果改为 v2，保存两个问题，答复后 Coder 在原卡 v2 正式轮次开工；独立 Desktop/Web 逐题操作、刷新历史与窄屏通过。
- 接口覆盖 191 入口、构建、生成文件一致性和 lint 通过（既有 warnings 保留）。通用 smoke 的两项长上下文失败在未修改 dev 基线复现，均为 55 通过/2 失败。
- 没有发送真实外部 IM 消息；IM 使用模拟连接器验证整个插件收发链路。隔离服务、端口、脚本和 Chrome 临时资源均已清理。

完整编号回执与界面证据见本批功能 Task 的 acceptance.md。安装和运行加载不在本次授权范围。
