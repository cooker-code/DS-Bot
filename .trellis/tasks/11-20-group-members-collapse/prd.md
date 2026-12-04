---
id: "dsbot-source-trellis-tasks-11-20-group-members-collapse-prd"
type: "task-spec"
title: "群聊成员区域增加折叠箭头"
status: "draft"
parent: "dsbot-tasks-trellis"
---
# 群聊成员区域增加折叠箭头

- DS Bot task: 0e92a676-2990-4b3c-8966-ef96426b1bf4，计划 v1，节点 1，轮次 1。
- 原文：增加个箭头，可以折叠起来。
- 补充：> 我: 增加个箭头，可以折叠起来。\n继续
- 原附件：Snapzy_2026-11-20_21-53-57_559.png；sha256:6245ef1cbc8c4a9fc98a91b41d5142eb685f7f8f2cb2642d3a3205582e19740b。491×494，截图为群详情成员标题及成员列表。
- 基线：e0d0a43ba40721395efd50e644c38ffb76f59dd9（dev）；分支 feat/group-members-collapse。

## 范围与设计

真实入口为 details-drawer.js 的 GroupOverview。标题旁增加现有原创 chevron，原生 button 支持 Tab、Enter、Space，aria-expanded 与 aria-controls 对应列表。默认展开；当前视图内状态保留，重新挂载恢复展开。不保存服务端设置，不改 API、权限、存储或成员工作行为。仅隐藏成员列表，全部停止按钮始终保留。保持成员子组件挂载，避免折叠丢失审批等局部状态。

已核对 ds-bot-doc、vision、ui-standard、贡献约定、plans 索引和群聊设计的成员停止约定；上游记录未发现本成员区域折叠的暂缓项。不是侧栏分组或任务筛选箭头。

## 验收

1. 初始列表完整、箭头向下、aria-expanded=true。
2. 点击标题/箭头反复折叠展开，折叠向右，状态准确且列表不占布局/键盘焦点。
3. 原成员打开聊天、状态、审批和停止操作不改变；全部停止在折叠时仍可用。
4. 空成员、多个群的区域标识正确，不改变周边布局。
5. 针对性自动测试、客户端构建及产物一致性检查通过。
6. 独立测试由 DSH测试工程师在隔离 Web 同候选执行键盘、布局及真实交互。

## 交付边界

仅候选开发和本地提交；不推送、不合并、不操作日用实例。本机部署需后续独立测试通过、集成及授权。平台 submit 要求提交包含于 main/master 与本卡功能分支授权不一致时报告阻塞，不自行合并。
