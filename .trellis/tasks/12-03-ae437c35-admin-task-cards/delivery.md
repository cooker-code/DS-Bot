---
id: task-ae437c35-admin-task-cards-delivery
type: task
title: 管理员任务卡取消开发交付
status: draft
references: [task-ae437c35-admin-task-cards-research, dsbot-admin-task-cards]
---

# 开发交付

原卡开发 round2、计划 v1 节点1，原功能分支 feat/ae437c35-admin-task-cards。本次仅本地固定候选，不合并、不安装、不发布。

## 三项结果

1. 管理员当前本群管理会话可 stop，未授权、私聊、其他卡上下文拒绝；原协调、规划、恢复、测试和 Git 边界不扩大，旧绑定历史保留。
2. 看板取消复用真实停止服务，历史卡不迁移，卡、关联及证据保留。事务拒绝后续派工/恢复/交接及迟到写入；共享执行只按 live source 精确停止，未知状态显示未确认。隔离测试证明另一卡仍可正式 plan→dispatch。
3. 看板及同类入口统一任务卡文案，完成项禁选，取消状态可筛选查询；内部标识、定时任务及后台任务不变。

## 自测

- 六文件定向回归：67/67，通过。记录 final-tests.log；涉及 project-stop、tasks、task-role-plugins、task-plans、task-lifecycle-flow、task-mentions。
- 补充交接记录身份退休断言后，project-stop/tasks 再次通过，记录 stop-tests.log。
- npm run lint：退出0；86项既有警告，没有错误。不扩大修改无关文件。
- npm run build 成功；随后 bundleClient 与 client.js 逐字比较一致。构建附带 office.js 的无关生成变化已撤回。
- 已完成的隔离组件 UI 脚本通过，记录 ui.log 与 task-board.png；只证明 mock action 下的交互与中文，不是实际宿主端到端验收。收到开发自测范围收敛决定后不再运行浏览器；真实宿主及独立验收交原测试节点。

## 复验入口

使用已有依赖，不安装：可临时将 ds-bot/node_modules 链接到主仓已有 ds-bot/node_modules，并指定 DSH_HARNESS=/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/dev/harness，运行 npm test -- test/project-stop.test.js test/tasks.test.js test/task-role-plugins.test.js test/task-plans.test.js test/task-lifecycle-flow.test.js test/task-mentions.test.js。运行 npm run lint。构建仅需核验 bundleClient，不应提交 office 生成差异。缺裸包时可用 dev/admin-task-cards-dependencies.mjs 与 DS_BOT_DEPENDENCIES 指向已有 package.json。

## 清理及限制

测试使用 fixture/临时 SQLite，不操作日用团队。已完成 UI 脚本的 finally 关闭 context/browser，并核实本次临时 profile 和浏览器进程均为0。脚本命令已退出；未启动服务。临时 node_modules 链接已移除，未安装依赖。当前开发自测不替代原非作者测试节点的同候选独立验收；未验证真实宿主、真实模型及日用界面，不宣称整体完成。
