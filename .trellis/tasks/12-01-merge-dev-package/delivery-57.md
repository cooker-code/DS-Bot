---
id: dsbot-merge-dev-package-delivery-57
type: delivery-record
title: 0.3.10.57 初始发布候选与日用安装
status: draft
parent: dsbot-task-merge-dev-package-20261201
references: [dsbot-release, dsbot-git-workflow, dsbot-group-intake-reliability-20261203]
---

# 本次范围

2026-12-04 用户要求基于 dev 重新打包、推送 origin/dev，并提交合入 main 的 PR。沿用当前已集成的 dev，保留原始提交和 merge commit；与本次无关的 AGENTS.md 和 .DS_Store 改动不纳入发布。按项目打包规范更新 desktop/web 日用插件，不主动退出或重启 DSH，不直接修改团队数据。

业务基线为 6d7ce308737f5e505f278c197d2e99884e51abff，目标 main 为 de59261e4cb5c4eaef1dd856372e1643c5f50e57。main 的历史已包含在 dev 中；当前累计差异为 152 个提交，发布准备另行提交。显示版本 0.3.10.57，npm 包版本 0.3.10-local.57。相对 .56 的业务变化归群受理可靠性任务；发布 PR 还需列出 main 尚未包含的全部累计需求和文件来源。

# 验证与完成条件

本轮已进入合并 main 前的集成阶段。统一在固定业务候选及本次版本元数据上运行全量插件测试，核对构建生成物、静态检查、接口文档和公开材料扫描；仅功能阶段的定向通过不足以放行 main。发现失败先区分本次缺陷、旧用例、环境和既有问题，不能将失败记为通过或跳过实际 CI 门禁。

构建、打包、lint、生成物一致性与接口文档检查通过。desktop/web 均已安装 .57，各 209 个普通包文件与 tarball 逐字节一致；未主动退出或重启日用 DSH，安装成功不代表运行实例已加载。

首次全量测试为 3980 项、3954 通过、26 失败。失败包含旧契约夹具、缺失翻译、测试依赖混版和普通群真实收件箱续接缺陷，未将失败跳过后放行。材料扫描初轮为 132 文件、580 条 must fix；未命中密钥。维护者随后批准修正明确误报，实际本机路径仍脱敏。该初始候选未推送或创建 PR。

修正后改用下一包序号，最终候选、安装及远端发布以[.58 交付记录](delivery-58.md)为准。本记录的 draft 不表示用户已验收。公开记录使用仓库相对位置，避免暴露个人机器路径。
