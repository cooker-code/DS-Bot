---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-lifecycle-detail-adjustment"
type: "guide"
title: "作业详情移除生命周期展示"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 作业详情移除生命周期展示

- 用户要求：作业生命周期不要在作业详情中体现。
- 原任务：`task-lifecycle-role-plugins`。
- 基线：`e6848adcde514393324df34cee238ce243d69ec6`（本地 0.3.10.38）。该功能尚未合入主目录 `dev`，本次从实际功能候选建立 `codex/hide-task-lifecycle` 独立工作树，保留其他工作树及未提交改动。

## 实现与核实结果

1. 作业详情不再挂载生命周期组件，删除对应组件、专用样式及失效的组件用例。五阶段、工作项、协调问题及下一动作均不渲染；需求、验收标准、结果、执行计划和作业交接沿用原界面。原设计 I7／TD-19 与 PRD 已同步。
2. 生命周期数据及后台推进保留，详情里的停止操作仍由原 `LifecycleStop` 提供。没有修改宿主服务、API 契约、持久化或权限，不需要改接口字段文档。
3. 隔离 DSH Web 的实际详情页面通过验证：生命周期相关节点及标题数量为 0；需求、验收标准和停止按钮可见。[局部界面证据](evidence/hide-lifecycle-detail.png)。截图已自读，交接记录与停止原因之间没有生命周期区块。
4. 原模拟模型流程仍可发布需求 v2、交付文档并完成整体阶段，测试和 Git 集成按该样本政策标为不适用。该结果证明后台链路仍工作，不代表真实模型的业务验收。

## 验证

在 `ds-bot/` 执行：

```sh
npm run build
node scripts/build-client.mjs --check
npm run lint
npm test -- test/project-stop.test.js test/task-status-editor.test.js test/styles.test.js test/style-debt.test.js
node dev/task-lifecycle-smoke.mjs hide-lifecycle 3299 na
node dev/task-lifecycle-ui-smoke.mjs hide-lifecycle 3299 dd615320-2b07-48e8-b612-ad5a066455f3 ../.trellis/tasks/11-30-task-lifecycle-role-plugins/evidence/hide-lifecycle-detail.png
```

- 构建、生成物一致性和 lint 退出码均为 0；lint 有未触及文件中的已有警告。
- 相关用例 26/26 通过，0 失败、取消或跳过。包含停止作业、旧状态编辑及样式约束。
- 模拟模型流程与实际 UI 验证均通过；UI 执行输出见[日志](evidence/hide-lifecycle-ui.log)。没有运行全量回归。
- 生成物较大范围差异来自移除模块后的打包符号重新编号；`client.js` 完全由构建生成。

## 上游检索

检索本地缓存 `upstream/dev@bc6f84ca4b7ed2b320269cfefc4fae4a8b2eb968` 的规划索引，以及客户端与设计中的 `Task lifecycle`／`作业生命周期`，没有同名展示命中；任务详情相关路径也无对应上游历史。已核对本地上游台账中协作生命周期与群任务面板记录，它们不能代替本地新增的五阶段详情组件。本次仅修改本地展示，没有刷新上游或采用暂缓项。

## 资源与交付边界

- UI 脚本进程退出；执行时观察到的 2 个子进程全部退出，新增临时 Chrome profile 目录剩余 0。上下文与浏览器使用嵌套 `finally` 依次关闭。[清理记录](evidence/hide-lifecycle-cleanup.json)。
- 本次模拟模型与 Web 进程组（63001／63005）已退出；3299、8999 均无监听。保留隔离测试数据和测试前已有浏览器资源。
- 本次只完成本地实现与验证；未合入其他分支、推送、打包、更新日用插件或重启 DSH。用户验收由用户判断。

## 独立复核

2026-11-30，独立审核代理对固定源码候选 `6910ccfeb793ee23a94b494a09f7b0bcae17b79b` 相对上述基线只读复核，结论为通过，未发现需要修改的问题。核实生命周期 DOM／CSS 和组件引用均已移除，停止、交接、需求、验收、结果等原组件保留；宿主端、共享规则、API 和存储相对基线没有变化。审核者自读界面证据及清理记录，并独立重跑生成物一致性检查，退出码 0。

本节仅登记该源码候选的审核回执，不改变产品代码；独立复核不等于日用安装或用户验收。
