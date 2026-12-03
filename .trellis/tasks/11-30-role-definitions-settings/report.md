---
id: "dsbot-source-trellis-tasks-11-30-role-definitions-settings-report"
type: "verification-report"
title: "成员角色与角色定义：交付记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-role-definitions-settings-prd"
---
# 成员角色与角色定义：交付记录

- 日期：2026-11-30。
- 分支：`codex/role-definitions-settings`；基线为截图对应的 `e6848adc`，使用独立工作树，未带入主目录其他在制改动。
- 本轮修正：撤销此前“只维护五种内置角色”的范围收窄，按用户要求补齐角色新增、Markdown 简介、SQLite 及正式接口承接。先前阶段证据在本文末尾单独列示，不代表本轮已完成的全部能力。
- 交付边界：本地实现与验证，未提交、推送、合并或安装日用 DSH；用户验收由用户判断。

## 本轮用户可见结果

1. **SQLite 持久化。** 角色定义、默认 Prompt 历史与正式接口分别保存于 `role_definitions`、`role_prompt_versions`、`role_api_bindings`，群分配与派工采用记录分别保存于 `group_member_roles`、`task_role_snapshots`。可写宿主首次查询物化五个内置种子；创建和更新沿原写锁事务保存，失败回滚，HTTP 与模型 roles 读取等待提交或回滚。
2. **可新增角色。** “设置 → 通用”之后的“角色定义”增加“新增角色”。创建时填写名称、简介、默认 Prompt 并选择承接流程；角色获得稳定 ID，可在群成员统一角色菜单分配。实际计划节点使用该 roleId，派工和交卷使用它的 Prompt、工具及协议。新增和重命名均拒绝重名。
3. **复用 Markdown。** 简介与 Prompt 创建、编辑和展示均沿现有 MarkdownField／MarkdownSetting／MarkdownText 链路。真实页面已验证标题、粗体、列表、全文保存和刷新保留。见[新增表单](evidence/custom-role-create.png)、[角色定义](evidence/custom-role-definition.png)。
4. **工具与正式承接分别生效。** 工具范围单独保存；普通角色可选择 development、testing、git-integration 三种现有受信任流程。页面显示实际 project_task 正式动作与协议版本，执行检查冻结的接口清单及原有身份、阶段、独立性、Git 授权。派工保存首份快照，重试复用；未来配置不改写在途采用记录。旧测试合并的 record_merge 接口通过追加协议版本保留兼容，不放宽其他动作限制。
5. **统一成员菜单保持有效。** 管理员、任务助理、开发、Git 合并、测试及新增角色平铺多选；没有“无特殊任命”或“专业角色”分组。真实页面已选择新增“架构工程师”，API 回读绑定一致。见[成员菜单](evidence/custom-role-member.png)。

## 本轮自动检查、真实宿主与独立复核

| 检查范围 | 结果 | 证据 |
| --- | --- | --- |
| 项目、任务生命周期、角色与菜单回归 | 193/193 通过 | [最终回归](custom-role-project-final.log) |
| 角色、SQL 事务可见性、快照和内置／自定义 Git 完整流程 | 63/63 通过；包含于上行，不累计计数 | [专项回归](custom-role-reviewed-tests.log) |
| 原有测试后合并的真实 Git 流程 | 1/1 通过，含 record_merge 实际成功及重复回执 | [旧流程验证](custom-role-legacy-merge-tests.log) |
| 工具作用域、存储、角色菜单相关回归 | 59/59 通过；该部分随后未修改工具掩码实现 | [工具与存储回归](custom-role-storage-tools-tests.log) |
| 隔离 DSH 0.2.2-rc.5 生命周期 | 开发→独立测试→整体完成，通过 | [专项冒烟](custom-role-lifecycle-smoke.log) |
| 真实页面新增、Markdown、工具／流程、成员分配和刷新 | 五项通过；最新界面同时显示 testing 的 record_merge | [UI 记录](evidence/custom-role-ui.json)、[UI 日志](custom-role-ui.log) |
| 真实宿主重启，SQLite 解码与 API 全字段核对 | 新角色简介、工具、Prompt／协议历史、群分配一致 | [重启记录](evidence/custom-role-restart.json)、[验证脚本](evidence/custom-role-restart.mjs) |
| lint、客户端构建一致性、diff 检查 | 通过；lint 为仓库既有 warning，0 error | [lint](custom-role-final-lint.log) |
| API 文档覆盖 | 199 个动作均恰好记录一次 | `.agents/skills/ds-bot-doc/scripts/check_contract.py` |
| 独立只读复核 | 通过；独立运行 63/63 专项用例和 diff 检查 | [复核回执](evidence/review.md) |

复核中发现的目录版本竞争、未提交内存可见性、重命名冲突、正式动作未执行校验、重试覆盖快照及旧测试合并接口兼容问题均已修复，并用针对性回归验证。原需求补充、主 Plan 的 A30／API 清单和 runtime-api 文档已同步。Trellis 通用索引未提供本功能专属约定；没有为本轮复制通用规范，行为合同维护在原详细设计。

## 通用冒烟的已有基线失败

早前本任务与未修改 `e6848adc` 在相同 DSH 0.2.2-rc.5、模拟模型和参数下运行完整 `dev/smoke.mjs`，均有相同 9 项失败（大型视图立即回读、原地压缩、旧派工／图片交接和能力回读）。不能将该项记为全通过。见[任务日志](smoke.log)、[基线日志](baseline-smoke.log)、[对照](baseline-comparison.txt)。本轮对受影响的正式角色、项目执行和任务主线运行上述专项与整组检查；没有把已有问题扩为本轮修复范围。

## 资源清理

本轮浏览器验证在 finally 中依次关闭 context 与 browser，并核实本次浏览器进程和临时 profile 均无遗留，保留用户原有两份临时 profile。见[浏览器清理](evidence/custom-role-browser-cleanup.json)。隔离宿主与模拟模型的最终停止及数据清理结果见[服务清理](custom-role-cleanup.json)。

## 先前阶段证据

初版设置移动、角色工具约束、平铺菜单及异常任命兼容的检查记录保留于 [targeted-tests.log](targeted-tests.log)、[runtime-tests.log](runtime-tests.log)、[tool-mask-tests.log](tool-mask-tests.log)、[final-regression.log](final-regression.log)、[unified-menu-tests.log](unified-menu-tests.log)、[unified-menu-ui.log](unified-menu-ui.log)。这些是此前实现的证据；本轮最终行为和完成判断以上文结果为准。此前“仅五种内置角色”的限制已撤销。
