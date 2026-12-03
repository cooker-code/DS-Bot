---
id: "dsbot-source-scripts-upstream-sync-tasks-11-25-upstream-local-decisions-prd"
type: "task-spec"
title: "上游协作、设置与二开缺陷报告适配"
status: "draft"
parent: "dsbot-docs-tasks"
---
# 上游协作、设置与二开缺陷报告适配

## 目标与边界

基于 dev-upsteam@3e69da3a 适配用户已批准的上游能力。只更新 dev-upsteam 和日用安装；本地 dev 及其未提交文件保留。固定上游 bb1b1592472084c32278c12287944ee40b8087c5，不拉新批次，不发真实测试 Issue。

## 需求与用户可见结果

1. **O1：保留多会话。** 同一 Bot 手动新建、切换及并行执行继续可用；PR2039/2042 删除方案标为跳过。
2. **O2：协作工具。** delegate_work 派活，ask_back 暂停待答，answer_work 回原工作，cancel_work 只关闭拥有权限的委托，note_bot 留便条而不唤醒。保留 message_bot 及 formal card_round 路径、原项目卡与验收状态。项目 taskId、dispatchId 和原线程需贯穿追问/答复/结果；取消后晚到结果不回传。
3. **O3：设置。** 在当前导航增加概览、Cmd/Ctrl K 搜索和外观实时预览；能搜索本地提示词页面，Escape 先关搜索，当前表单仍保留；窄屏可操作。外观沿用当前即时保存，无额外草稿提交语义。PR2006 完整重排仍需讨论。
4. **O4：报告。** 脱敏草稿明确发往 cooker-code/DS-Bot，用户确认前不发布，确认只能消费一次；取消、超时不发布，结果不明不自动重发。无可写连接器给人工链接。图片当前由用户在 GitHub 手动附加，不宣称自动上传。
5. **O5：交付。** 全部 PR 状态/理由/余项/解法在原来源行更新并去重；候选经独立只读验收后打新 upstream 包，更新 web/desktop，核对实际文件；运行加载不能用安装结果代替。

## 设计与实施

见 docs/plans/2026-11-25-local-upstream-decisions.md。五工具复用 works_json，已关闭回执也在同一 works 字段，不迁移日用 SQLite。协作只是原项目轮的执行辅助，不能替代 project_task 提交/复核/批准。PR2130 的完整后台任务和工作树 UI 继续列余项。

## 验证与证据

- 协作/报告真实插件运行时 + 模拟 DSH：原线程/并发重复/确定失败回滚/flush 不明/取消晚到/重启追问/项目双卡隔离。
- 设置纯函数与事件测试，隔离 mock DSH 上 Playwright 检查真实组件与窄屏；finally 关闭上下文和浏览器并核对临时目录与进程退出。
- 全量回归与已确认基线失败比较；新增改动重跑对应测试，不掩盖既有失败。
- 宿主隔离冒烟后停止自己的 mock/web 与端口；SQLite 仅使用之前获准的私有副本，新增 work/question/receipt 保存往返。
- 正式验收回执、版本、包路径、安装与加载证据追加下方。用户验收仍由用户判断。

## 执行记录

- 2026-11-25：实现与自动验证进行中，独立预审指出的投递失败、dispatch 来源和会话消失取消问题已修并补回归。

## 完成回执

1. O1 已保留：并行/手动入口不删除，PR2039/2042原行记跳过；对应既有线程回归通过。
2. O2 已适配：五工具、重试、原线程/dispatch、取消与跨卡边界通过；原 message_bot/项目卡提交及验收不变。完整后台/重放/UI是原PR余项。
3. O3 已验证：真实设置组件⌘K、Esc、未保存提示词、概览和实时预览在1280/800/390宽通过；PR2006仍需讨论。
4. O4 已验证模拟流程：固定二开目标、完整脱敏、一遍确认和fallback通过；无真实Issue，图片手动附加。
5. O5 已完成安装与清理：.27-upstream包已装web/desktop，各176文件一致，日用加载未核实；独立验收见acceptance.md。dev SHA和执行前diff保持原样。
