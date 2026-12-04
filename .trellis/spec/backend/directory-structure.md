---
id: trellis-spec-backend-directory
type: "navigation"
status: draft
title: Backend 目录结构
parent: trellis-spec-backend
tags: [trellis, spec, backend]
---

# Backend 目录与代码入口

本页是 Trellis 发现入口，完整归属和调用关系只在 specs 维护。

- [项目目录与文件归属](../../../specs/architecture.md)：主插件、浏览器插件、任务记录、生成物和本地数据的位置。
- [代码装配与模块职责](../../../specs/code-structure.md)：`plugin.js → index.js → install(rt)`；宿主业务在 `ds-bot/src/host/`，分库在其 `team-storage/`，CLI 适配在 `local-agents/`。
- [功能边界与源码核验](../../../specs/features/README.md)：按业务找到状态拥有者、实际服务和测试，新增规则不全部堆入 `channel.js` 或 `tools.js`。
- [数据库设计与 ER 图](../../../specs/database-design.md)：当前目录库、Bot 库和群库，以及跨库引用边界。
- [数据库及 API 写入规范](../../../specs/database.md)：业务校验、写锁、保存、迁移和离线维护。
- [开发与验证](../../../specs/development.md)：按影响选择测试，宿主行为改动运行隔离冒烟并清理资源。

新增后端文件先确定拥有哪项状态或能力；优先沿用该模块，跨端确有复用才进入 `src/shared/`。单次任务脚本与证据留在原任务，不进入源码目录。
