---
id: dsbot-merge-dev-package-delivery-58
type: delivery-record
title: 0.3.10.58 dev 发布、日用安装与 main 合并
status: draft
parent: dsbot-task-merge-dev-package-20261201
references: [dsbot-release, dsbot-git-workflow, dsbot-group-intake-reliability-20261203]
---

# 发布范围

2026-12-04 用户要求“基于dev 重新打包。并将dev分支推送到origin，提交pr合并到main分支”。以 dev 已集成的 `6d7ce308737f5e505f278c197d2e99884e51abff` 为业务基线，目标 main 为 `de59261e4cb5c4eaef1dd856372e1643c5f50e57`，保留原始提交和 merge commit。原有 AGENTS.md 与 .DS_Store 未提交改动不纳入发布。npm 包版本 `0.3.10-local.58`，显示版本 0.3.10.58；初始 .57 候选的失败及安装见[原始回执](delivery-57.md)。本记录为实施回执，不代表用户验收。

# 发布前修正

| 发现 | 处理与保证 | 解决归属 |
| --- | --- | --- |
| 普通群没有 roomInbox post、但 Session 收件箱有用户消息时不启动 | 复用真实消息筛选与移除逻辑，在群空闲时按原序启动；不补空 User 行，带附件或会话引用的消息仍由宿主正常接管 | 代码；回归断言原消息仅出现一次、原队列已消费 |
| 五种语言各缺少 52 项近期文案 | 在原语言文件补译，保留占位符；构建客户端生成物 | 代码；i18n 完整性测试 |
| 旧测试模拟共享或重复会话、删除旧语义、遗漏问题身份和宿主服务 | 使用分配的实际会话、唯一 Session、逻辑取消合同、稳定 questionRequestId 及 workingDirectory 服务；执行协议兼容测试明确保留 v1 原始输入合同 | 测试代码；不放宽生产身份或权限 |
| 测试依赖混有 rc.1、缺少 React | 按 dev/harness 清单干净安装 DSH 0.2.2-rc.5；未修改日用 DSH | 测试环境 |
| 发布材料扫描误报及实际本机路径 | 用户明确批准“允许修正明确误报（推荐）”。历史证据中的旧名称、已注明公开来源的上游 PR 正文作者邮箱、存在的 Trellis research 链接降为 can stay；真实本机路径脱敏，密钥、私有路径、私有文件和自定义私有标记仍拦截 | 扫描代码＋材料整理；扫描不保证理解任意自然语言或发现全部私密内容 |

上述发布修正不调整 Prompt。群需求的意图判定仍由原任务已批准的 Prompt＋代码合同负责，不因发布回归变成关键词判定。

# 验证与交付状态

定向检查已覆盖首次全量失败的 12 个测试文件，最后执行协议文件 11/11 通过；扫描新增边界检查 3/3 通过。修正后的工作树材料扫描 must fix 为 0；正式发布以最终入库候选扫描、生成物检查、lint、接口文档检查和 GitHub Test result 为准。

最终全量测试、包文件和安装核对、需求文件来源清单、远端 dev SHA、PR 与合并回执将在实际完成后补入。本阶段未创建标签或 GitHub Release，未运行 npm publish；日用安装按规范执行且不主动重启 DSH。
