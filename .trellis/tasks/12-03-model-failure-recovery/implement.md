---
id: dsbot-model-failure-recovery-implementation
type: task-spec
title: 系统失败续行实施与验证
status: draft
parent: dsbot-model-failure-recovery-prd
---

# 实施边界

基线88645754e1b5f19d75446a0ff086773686979979（0.3.10.52）。在原恢复补丁树修改中断归属、续行检查和身份，新增原轮模型错误重试服务；沿用正式结果、delivery和保存事务，不创建第二套agent运行时。不修改DSH、CLI请求重放策略或原管理员功能树。

## 验证

代码级fixture覆盖系统失败、历史唯一关联、没有新checkpoint的多次失败、首次checkpoint前失败、忙会话/队列/子任务拒绝、停止换版、过期inspection、三次预算、重启时间及保存失败回滚。复用现有测试依赖，不做浏览器或日用团队功能验收。独立审核固定候选，测试角色负责原管理员功能验收。

## 已核对的当前措施与上游

本地Codex路由LocalAgentAdapter公开providerRetryPolicy明确maxRetries=0；普通API路由公开默认策略为5次、500毫秒指数退避上限10秒并带10%抖动，实际以provider策略为准。Codex CLI自身内部重试次数不是DS Bot配置，失败回执未报告。

固定upstream/dev=248016ffa118f68b3fd79dffe1495bbcbe33f13d的overload.js及#2555相关实现已核对：优先排除认证/余额错误，再识别503/529和明确过载文本。本地正式轮次和上游协调状态不同，不移植整套流程；本次沿本地轮次实现已获准的1/2/5分钟恢复。
