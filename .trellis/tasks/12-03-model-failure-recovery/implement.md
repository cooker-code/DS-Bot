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

## 开发本地提交补充

仅修改 task-role-prompts.js、task-role-plugins.js 及对应测试和规范，复用默认指引版本升级与旧轮事件上下文。两版已知旧内置开发指引按全文匹配追加新版本，自定义指引和在途快照保留。本次不修改本地 CLI 桥、宿主或群权限，不重新派发已提交的原功能。

核对本地 upstream/main=5e9b7da8882da3b68d8a0624342708c2150a9156 及上游台账 G11：模型代审 #1302/#1934/#1935 仍需整体适配，本次未采用。当前开发 Bot 使用 DSH openai-codex 路由，不是 DS Bot local-codex-cli；群 workspace-write 覆盖 Bot danger-full-access。不能仅凭配置断言本次提问由某一次沙盒拒绝造成，也不能把本地 CLI 的实验结果当作该 Bot 的生效证明。

定向检查：开发角色默认升级、旧轮补充、其他角色不获得开发提交约定；通过后在固定候选独立只读审查，并按用户要求本地提交。当前开发 Bot 的约定通过已授权 update-bot 保存，保留已有自测全文并核对实际正文。代码与日用配置的生效范围分别报告。

本次代码检查已完成：task-role-plugins、project-model-retry 与 project-started-continuation 定向测试34/34通过；两份角色源码及对应测试定向oxlint退出0；git diff --check及四份修改文档的元数据、正文占位符、新增锚点检查通过。当前开发Bot指令通过业务API保存并全文回读一致，已有自测原文保留（git-policy-config.json）。当前进展为原功能92fc173c7已提交，第3轮独立测试在途；本次未重新派工。角色源码修改尚未制作新安装包，日用仅本Bot配置已保存，下一次实际组装上下文时提供；不声称已验证模型后续行为或消除宿主工具审批。

独立审查发现旧轮事件上下文会向任意自定义开发快照追加默认提交约定，已收紧为全文匹配已知旧默认指引或缺失快照的旧轮；自定义历史指引不注入，并补负例。当前Bot的显式用户新约束仍沿已保存instructions提供。P00同时明确尊重只读、不提交及已保存的角色专门限制。
