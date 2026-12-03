---
id: dsbot-task-mention-message-preview-prototype
type: verification
title: 长消息预览修复前后
status: draft
parent: dsbot-task-mention-message-preview
---

# 长消息预览修复前后

以下是隔离 DSH 0.2.2-rc.5 与模拟模型中的真实截图，使用成员点名、长任务引用格式和一句问题。未修改日用团队，用户尚未验收。

修复前，引用把折叠包装层撑到 3343.789px 宽并向左溢出，剩下背景渐变。

![修复前](before-rc5.jpg)

修复后，包装层及气泡限制在聊天区域中，文字可见，原有显示全部入口仍在。

![深色主题修复后](dark.jpg)

![浅色主题修复后](light.jpg)

原生引用继续使用宿主的紧凑预览。本任务修复布局和渐隐，不重设计引用查看方式。
