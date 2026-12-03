---
id: "dsbot-source-docs-bot-task-workflow-zh"
type: "guide"
title: "DS Bot 项目群的任务看板"
status: "draft"
parent: "dsbot-docs-index"
references: [dsbot-runtime-flows, dsbot-node-state-interactions, dsbot-code-structure]
---

# DS Bot 项目群的任务看板

本页保留旧链接入口。任务看板的当前实现、持久化对象和状态含义统一见[运行流程与交互时序](../specs/runtime-flows.md)；需要逐节点理解时先读[节点状态与交互](../specs/docs/node-state-interactions.md)。旧稿中“收件后必然建卡”、特定界面控件、历史表名、模拟模型冒烟结论和产品愿望均不再作为当前行为说明。

当前主链是：管理员或任务助理在同一项目卡上维护需求、计划和可派发节点；系统为就绪节点保存投递义务，执行者在其任务会话中开工并提交产物；独立测试、集成和人工验收是否需要，由该卡保存的完成策略决定。一个列表状态只是这些事实的派生视图，不能代替轮次送达、开工、提交或阶段回执。

```mermaid
flowchart LR
    R["需求版本"] --> P["计划节点"] --> D["持久化投递义务"] --> E["执行轮次与任务会话"] --> S["提交产物／阶段回执"] --> A["完成或等待人工验收"]
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class R,P,D,E,S,A focus;
```

图中每个方框是不同对象：需求变化会创建新版本，计划变化会改变后续可调度节点，轮次记录一次具体派工。不要把它们合并成“任务正在执行”的一个状态。

源码入口：[`project-tasks.js`](../ds-bot/src/host/project-tasks.js)、[`project-plan.js`](../ds-bot/src/host/project-plan.js)、[`project-progress.js`](../ds-bot/src/host/project-progress.js)、[`project-lifecycle.js`](../ds-bot/src/host/project-lifecycle.js)。
