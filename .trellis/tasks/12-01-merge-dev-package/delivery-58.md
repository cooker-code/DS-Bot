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

固定业务候选为 `7ec02bc72087cf0d3aeaddc00466942646b71a89`，后续仅追加本发布的证据、来源清单和本回执。正式远端候选为包含这些收尾记录的发布 PR head，实际检查及合并结果以 GitHub PR 的回执为准。本文件固化本地交付和发布准备结果，不把计划合并写成已经合并。

| 检查 | 实际结果与证据 |
| --- | --- |
| 完整 main 集成回归 | [test-all.log](evidence/release-58/test-all.log)：3986/3986 通过，0 失败、0 跳过、0 取消。首次 26 项失败未豁免；定向修正后使用声明的 rc.5 依赖完整重跑。 |
| 静态、生成物与接口合同 | [lint](evidence/release-58/lint.log) 退出 0，既有 warning 保留；build 与 build-client --check 退出 0；199 个操作者接口恰好记录一次。 |
| 扫描与文档结构 | [扫描边界测试](evidence/release-58/scan-tests.log) 3/3；[最终材料扫描摘要](evidence/release-58/scan-summary.json)；[文档身份／关系](evidence/release-58/document-validation.json)无缺失、重复、悬空目标或父级环。扫描摘要只记录计数，避免把完整扫描报告的原命中反复复制进后续扫描。 |
| 包与双 profile 安装 | [包清单](evidence/release-58/pack.json)、[安装与源码核对](evidence/release-58/installed.json)：desktop/web 均为 .58，各 209 个普通文件与 tarball 逐字节一致，tarball 全部文件也与固定业务提交一致。已安装；未主动重启日用 DSH，运行实例待用户从 Dock 完全退出后重开加载。 |
| 隔离真实宿主路径 | [宿主结果](evidence/release-58/host-smoke.json)：两卡 reception 与 coordination 分别独立、交接 delivered，催问未创建第三张卡；普通群连续两条用户消息均获回复，没有空 User 行或任务卡。使用真实 DSH 0.2.2-rc.5 与脚本模型，未调用真实供应商；未执行开发／测试模型轮次，也不证明真实模型自由分类全部正确。 |
| 实际界面 | [浏览器结果](evidence/release-58/browser-check.json)：两条交接状态、两条完整受理回复及催问答复存在；浅／深色与 390px 窄屏通过，无页面脚本错误。截图为[浅色](evidence/release-58/intake-light.png)、[深色](evidence/release-58/intake-dark.png)、[窄屏](evidence/release-58/intake-narrow.png)，来自本候选的真实页面与隔离模拟任务。 |
| 资源清理 | [清理结果](evidence/release-58/resource-cleanup.json)：本次 Web/mock 及浏览器进程退出，18658/18659 无监听，Chrome 临时 profile、隔离团队、临时 peer 链接与旧测试依赖备份清理；用户原有 DSH 和浏览器保留。 |

宿主脚本首轮因读取尚未初始化的 log 字段失败，第二轮因 create-room 不接收普通群开关而超时。均为新验证脚本的前置错误，已改为允许空日志初始化并通过 update-room 设置普通群；重置本次隔离环境后完整通过，未修改产品规则或降低场景断言。历史路径脱敏范围归[清单](evidence/release-58/path-redaction.json)，测试结果与包文件保持原值，旧可执行证据使用本机占位符后需替换路径才能重跑。

# 累计需求与文件来源

本次发布涵盖 main 尚未包含的累计 dev 历史，不只包含最近的受理修复。[完整文件对应表](evidence/release-58/files.tsv)逐文件列出状态、相关任务记录 ID、已存在的功能 PR 和所有原始来源提交；[来源注册表](evidence/release-58/sources.json)保存提交标题、父节点、任务标题和原文路径。同一文件可对应多项来源，未登记独立任务 ID 的提交明确保留该缺口，不编造 Issue 或功能 PR。任务记录关联依据提交原有标签和同批证据，不声称自然语言需求已经按代码行自动归属。

文件表包含本次证据本身，用“与本表同批提交”标明收尾记录以避免自引用 SHA；业务候选以上述固定提交为准，最终远端 SHA 由发布 PR 记录。合并方式为 merge commit，保留原始功能历史；已有功能 PR #8（执行计划与逐题补充）和 #9（本机受限访问）的原页面继续保留。讨论归档在后续 .42 已移除，历史材料保留不代表该功能重新启用；上游评估记录入库不等于采用其中暂缓项。

本轮不创建标签或 GitHub Release，不运行 npm publish；用户验收及日用运行时加载与自动检查分别判断。
