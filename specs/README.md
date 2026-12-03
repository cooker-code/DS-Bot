---
id: dsbot-specs-index
type: module-design
status: draft
title: 项目规范导航
parent: dsbot-architecture
references: [dsbot-project, dsbot-tools, dsbot-task-roles, dsbot-thinkrail, dsbot-admin-task-cards]
tags: [specs, index]
---

# 项目规范

这里保存 DS Bot 的项目级现行规范正文。AGENTS.md 按任务引导读取；Thinkrail 根据 YAML 元数据组织规格关系。

| 主题 | 正文 |
| --- | --- |
| 系统定位、核心模块、通信与任务协作、详细设计索引 | [goal-and-requirements.md](goal-and-requirements.md) |
| 运行边界、目录与文件归属 | [architecture.md](architecture.md) |
| UI 主题、设置、布局、组件、动效、文案与可访问性 | [design-ui.md](design-ui.md) |
| 数据库、API 写入、持久化、锁与离线维护 | [database.md](database.md) |
| 工具完整来源、默认运行清单、条件工具与权限边界 | [tools.md](tools.md) |
| 角色简介和指引加载、任务工具推进、共享与群配置分工 | [task-roles.md](task-roles.md) |
| 开发环境、代码约定、测试选择与验收 | [development.md](development.md) |
| 发布检查、本地打包、日用安装与版本 | [release.md](release.md) |
| 上游检索、参考与采用边界 | [upstream.md](upstream.md) |
| Git、GitHub、分支与集成 | [git.md](git.md) |
| Thinkrail 格式、规格维护方式与更新责任 | [thinkrail.md](thinkrail.md) |
| 架构与工程决策记录 | [adr/](adr/) |
| 管理员任务卡取消与名称（草稿） | [admin-task-cards.md](features/admin-task-cards.md) |

具体功能设计的行为、原因与历史保留在 docs/plans，使用和讲解材料见 [docs 导航](../docs/README.md)。项目级规范不能只在本目录放一个指向目录外正文的空入口。

引起变化的实施者在同一任务更新正文、图关系及引用；架构责任人核对跨模块关系，审核者核对同一候选，助理跟踪遗漏。具体职责见 [Thinkrail 规范](thinkrail.md#架构变化时谁更新)。
