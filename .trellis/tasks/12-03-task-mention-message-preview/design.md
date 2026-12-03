---
id: dsbot-task-mention-message-preview-design
type: guide
title: 任务引用长消息预览修复设计
status: draft
parent: dsbot-task-mention-message-preview
---

# 设计

## 边界

消息内容由任务引用序列化后进入 DSH；DS Bot 的 UserMessageCell 生成折叠预览，HostContent 通过公开 conversation.chat.user.content 工厂渲染。只修正该显示边界，不改变消息内容、路由、任务身份或存储。

## 定位与方案

在隔离的 DSH Web 中，用成员点名、长任务引用与一句问题复现。比较原文、shown 参数、页面文字节点与最终布局，逐项排除预览截取、内容工厂、宽度与遮罩。根据观察结果选择拥有该行为的位置做最小修复，不以关闭所有折叠或改写原文消除症状。

## 已核实根因与最终修复

真实宿主页面的 `.bt-fold-body` 为 3343.789px 宽、左坐标 -2085.039px，而 `.bt-uhost` 只有 768px 宽。引用节点采用百分比最大宽度，在右对齐的 shrink-to-fit 包装层中无法按聊天区域收敛。可见区域留下气泡背景；36px 高的预览再被原来固定 40px 的渐隐覆盖。

最终只修改 `user-message.js` 的 `USER_MESSAGE_CSS`：包装层 `align-self:stretch;min-width:0`；宿主公开 `data-message-bubble` 元素使用 `border-box`；本路径渐隐上限为 `min(40px,25%)`。不覆盖宿主引用节点自身的紧凑预览行为。

修复后同页包装层与气泡均为 768px，左坐标 490.75px，文字实际可见；720px 视窗的文档宽度为 720px。调试样式已随页面刷新移除，验证使用重新构建的正式源码。

## 兼容与取舍

保留旧版 projectUserText 和新版内容工厂两种既有分支。渐隐只作为辅助提示，不能掩盖可读内容。宿主能力以公开契约为边界；不得导入安装内部实现。需要改变交互或扩大业务范围时返回需求讨论。

## 回滚

回退本任务的显示修复和对应测试，重新构建 client.js。保留工作树内其他任务已存在的修改；不执行日用安装或重启宿主。
