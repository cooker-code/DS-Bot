---
id: "dsbot-source-docs-group-task-routing-zh"
type: "guide"
title: "DS Bot 群任务路由说明"
status: "draft"
parent: "dsbot-docs-index"
references: [dsbot-runtime-flows, dsbot-node-state-interactions]
---

# DS Bot 群任务路由说明

本页保留历史入口，当前路由以[运行流程与交互时序](../specs/runtime-flows.md)为准。它特别说明了群消息、项目卡、计划节点、投递和任务会话的边界；节点的状态转换和异常恢复见[节点状态与交互](../specs/docs/node-state-interactions.md)。

群消息、项目任务和 Bot 会话不是同一对象。群消息及附件可以成为需求来源；项目卡保存可追溯的任务事实；计划节点和执行轮次决定一次工作由谁、何时以及以什么上下文接收。实际投递由 `delivery` 和生命周期 outbox 处理，送达成功并不表示执行者已经开工。

```mermaid
flowchart LR
    M["群消息／附件"] -->|"作为来源"| C["项目卡"]
    C -->|"当前计划"| N["就绪节点"]
    N -->|"保存后投递"| R["执行轮次"]
    R -->|"上下文进入"| S["任务会话"]
    S -->|"提交结果"| C
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class M,C,N,R,S focus;
```

图只表达归属和交接，不承诺每条群消息都会建卡，也不把 UI 的某个操作或历史 `intake` 字段当成唯一入口。遇到错路由、重复投递或恢复时，应沿卡号、节点、轮次和稳定请求标识回读，而不是仅凭群消息顺序判断。

源码入口：[`project-tasks.js`](../ds-bot/src/host/project-tasks.js)、[`project-progress.js`](../ds-bot/src/host/project-progress.js)、[`delivery.js`](../ds-bot/src/host/delivery.js)、[`groups.js`](../ds-bot/src/host/groups.js)。
