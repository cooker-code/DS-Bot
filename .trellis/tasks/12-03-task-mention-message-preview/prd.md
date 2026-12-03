---
id: dsbot-task-mention-message-preview
type: trellis-prd
title: 修复任务引用长消息折叠预览灰条
status: draft
parent: dsbot-tasks-trellis
references: [dsbot-design-long-messages, dsbot-ui-design]
---

# 修复任务引用长消息折叠预览灰条

## 目标

1. 用户发送成员点名和任务引用后，可以直接阅读消息预览，并展开查看全文。
2. 保留原始消息、任务关联和既有点名行为。

## 需求

### R1 修复消息显示

- **R1.1** 达到现有折叠阈值的用户消息显示可读的文字预览，不能变成无文字的渐变长条。
- **R1.2** 显示全部和收起继续沿用现有行为；展开和复制保留完整原文。
- **R1.3** 深浅主题下文字与背景清晰，普通短消息、成员点名和附件展示不受影响。

### R2 保持业务边界

- **R2.1** 使用 DSH 公开插件 API，不修改宿主、消息路由、任务状态或持久化数据。

## 用户可见结果

- [x] **O1（R1.1、R1.3）** 成员点名、任务引用和一句问题组成的长消息，在深浅主题下都显示可读预览。
- [x] **O2（R1.2）** 展开恢复完整消息内容并显示提问，引用沿用宿主紧凑预览；收起恢复预览，复制结果与原文一致。
- [x] **O3（R1.3、R2.1）** 普通短消息、点名和附件正常；消息发送与任务关联契约不变。

<!-- ui-prototype:START -->
- [ ] **O-PROTOTYPE** 当前原型：[主入口](prototype/README.md)；
  预览：![原型预览](prototype/dark.jpg)；
  `prototype status: pending_user_approval`；`digest: pending`。
<!-- ui-prototype:END -->

用户本轮明确授权“使用 trellis 规划后进行修改”；按此顺序内联实施，不另行请求相同范围的实施批准。原型和用户验收只记录真实状态，不伪造批准。
