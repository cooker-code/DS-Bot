---
id: dsbot-task-mention-message-preview-implementation
type: guide
title: 任务引用长消息预览实施与验证
status: draft
parent: dsbot-task-mention-message-preview
---

# 实施与验证

1. 保存本轮需求、七项画像、授权和前轮诊断事实；读取前端规范与上游相关实现。
2. 在独立测试宿主复现 O1，记录文字节点、布局及样式证据；定位前不改产品代码。
3. 在 user-message.js 或其样式拥有者实施最小修复，保存能重现故障的浏览器场景和几何断言，复用原有消息与附件单元测试。
4. 验证 O1 深浅主题、O2 展开收起与全文复制、O3 短消息点名及附件；使用真实宿主公开接口与隔离数据。
5. 运行相关单元测试、lint、客户端构建及生成物一致性检查，不扩大到全量回归。
6. 停止本次启动的 mock 和 Web 服务、关闭本次浏览器标签，核对进程与端口释放；记录未验证项。

## 规划状态与授权

本轮用户明确要求“使用 trellis 规划后进行修改”，据此按规划后实施的顺序执行。默认技能的再次实施批准步骤不重复请求；用户没有审查任何新原型，不伪造原型批准或验收。若工具的原型批准门禁阻止 task.py start，保留真实状态并记录授权，内联执行本轮明确授权的修复，不修改门禁。

## 验证入口

- npm test -- test/fold.test.js test/user-message.test.js test/styles.test.js
- npm run lint
- npm run build
- node scripts/build-client.mjs --check

前轮 27 项 fold/user-message 测试通过，但模拟工厂不能证明真实页面可见性。本轮以真实浏览器中的 O1 为修复验收重点。
