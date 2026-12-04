---
id: "dsbot-docs-standards"
type: "navigation"
title: "standards"
status: "draft"
parent: "dsbot-specs-index"
order: 20
references: ["dsbot-agent-entry","dsbot-ui-design","dsbot-database","dsbot-development","dsbot-release","dsbot-upstream","dsbot-git-workflow","dsbot-thinkrail","trellis-spec-backend","trellis-spec-frontend","trellis-spec-guides"]
---

# standards

这里回答开发和协作时应遵守什么。项目级正文保持原路径，Trellis 指南提供按层发现与上下文入口；同一规则只维护一份正文。

| 规范 | 正文 |
| --- | --- |
| 智能体关键边界与必读入口 | [AGENTS.md](../../AGENTS.md) |
| UI 与交互 | [UI 规范](../design-ui.md) |
| 数据库操作、API 与持久化 | [数据库规范](../database.md) |
| 开发、验证与验收 | [开发规范](../development.md) |
| 发布与本地交付 | [发布规范](../release.md) |
| Git 与 GitHub | [Git 规范](../git.md) |
| 上游检索与采用 | [上游规范](../upstream.md) |
| ThinkRail 文档类型、关系与维护 | [ThinkRail 规范](../thinkrail.md) |
| Trellis 分层开发与思考指南 | [后端](../../.trellis/spec/backend/index.md)、[前端](../../.trellis/spec/frontend/index.md)、[思考指南](../../.trellis/spec/guides/index.md) |

设计正文和接口契约归[架构](../architecture/README.md)，具体执行与验收归[task](../tasks/README.md)。规范状态描述文档生命周期，不表示对应功能已完成实现或用户验收。

## 项目与文档规范入口

[项目规范与组件版本](project.md)记录真实环境、直接依赖的声明与锁定情况；[文档类型与关系](document-types.md)解释本项目完整类型、七类导航、目标归属和技能保护。Trellis 分层约定保留原 .trellis/spec 路径，不能把未填写模板当作已确认规范。
