---
id: task-ae437c35-admin-task-cards-research
type: task
title: 管理员取消任务卡实现取证
status: draft
references: [dsbot-runtime-api]
---

## 范围与实现

原卡 ae437c35-46e3-455b-8e88-7d197b60e6f8，需求 v2、计划 v1、节点 1:1、开发 round2。沿原隔离分支实现，不合并、不安装、不发布、不重启。

- project-lifecycle-actions/task-role-plugins：仅本群管理员当前管理会话新增 stop；原合法协调者保持。旧绑定采用派生投影，不覆盖历史或扩大规划、恢复、测试、Git 权限。
- project-stop：生命周期与历史卡共用停止服务，后者保存 cancellation 而不自动迁移。先持久保存，再取消精确工作和可证明归属的执行；未知状态为 unconfirmed。保留历史、证据及关联，退休管理交接记录以阻止在途交接继续投递。
- project-tasks：正式入口与保存变更事务拒绝已取消卡后续派工、恢复、交接及迟到结果；取消事实不依赖客户端显示。
- tasks/channel：task-delete 保留内部标识，改为批量逻辑取消；成员卡仅中断 live source 证明属于本卡的执行。批量先全量预校验；完成卡不可选。
- task-board/task-mentions/i18n：同对象名称为任务卡，取消确认明确保留证据，区分停止核验与未确认。定时任务、后台任务名称不改。

## 上游证据

固定对照 upstream/dev=248016ffa118f68b3fd79dffe1495bbcbe33f13d，不代表当前远端最新。已核对 73d0f149c81faeb241546a87bdbdcfb440fe7828、2c7aa1e1eb1dc2d2f197c169b4a6f7d34df8e0e5、3ce31670873ad4aaa7643769fc30bdcca64a6840。上游旧看板仅成员历史取消，无本地生命周期方案，不直接移植。台账 #2130 部分采用，#1887 后台机制暂缓，#1734 仅未用常量删除采用，#2039/#2042 保留本地并行方案、不采用删除。

## 验证方法与限制

宿主测试使用公开开发依赖 DSH_HARNESS=/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/dev/harness，隔离 fixture 与 SQLite，不操作日用团队。测试覆盖管理员会话及权限拒绝、旧绑定保留、生命周期/历史取消、停止保存回滚、未知执行、其他卡仍可派工、成员 live 归属及批量预校验。

隔离 UI 脚本运行真实 TaskBoard/i18n，采用内存 mock action，不连接日用 GUI。480px 下验证中文取消、完成项禁选、payload、历史打开、取消筛选往返、无水平溢出及无 pageerror。截图仅为隔离组件证据，不代表日用宿主完整样式验收。浏览器关闭、临时 profile 与测试浏览器进程清理均由脚本核对。

客户端通过既有 build 脚本生成，不手改生成物。主仓已有依赖临时链接供构建/检查使用，不安装依赖；交付前移除链接。正式结果以原 round2 submit 的固定候选及独立测试回执为准。
