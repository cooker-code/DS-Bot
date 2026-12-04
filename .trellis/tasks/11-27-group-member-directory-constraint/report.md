---
id: "dsbot-source-trellis-tasks-11-27-group-member-directory-constraint-report"
type: "verification-report"
title: "群设置目录约束错误：修复与验证"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-group-member-directory-constraint-prd"
---
# 群设置目录约束错误：修复与验证

实现候选 `967a807f6f0b8265006c4f0827af0174b9fa8517`，基线 `39e3cdcb38f3561a21a79f9b9ede04ab8bac7a84`，修复分支 `fix/group-member-directory-constraint`。源码修复及本次行为验证已完成，独立只读复核通过。2026-11-27 按用户“打包，重新部署”的授权，发布候选 `b2acfb2a0f2661193965b3c9977daef002cf509f` 已以 0.3.10.35 安装到 Desktop 和 Web profile；运行实例加载待用户重新加载后确认。未合入 dev，用户验收另行判断。

## 原因与修复

数据开发群反馈中的 CHECK 错误与隔离回归完全一致。原 `dropGroupSession` 删除 `memberDirs[botId]` 后，仍保留以 Symbol 挂在群对象上的成员覆盖，编码时生成 `work_dir_rule='override'` 且 `dir_position=NULL` 的非法记录。错误不仅会拒绝群设置保存，还可能阻断后续团队状态及消息保存。日用群库只读核查返回 `integrity_check=ok`、外键错误为零；没有修改日用数据。

退出清理现在同步删除该成员的目录和模型覆盖，且在检查群成员会话前执行。移出单群保留 Bot 默认资料、其他成员和其他群配置；重新加入从继承开始。删除 Bot 复用同一入口，逐群清理。数据库约束和旧数据导入规则保留。

## 验证结论

1. **原错误已复现并修复。** 新增四种组合：移除成员／删除 Bot × 已有／尚无群成员会话。旧代码四项均出现用户报告的 CHECK 错误，候选四项均通过。测试通过业务 API 写入并从实际 SQLite 回读，同时检查其他配置保留、重新加入和后续保存。证据见本地 `evidence/regression-before.log` 和 `evidence/tests.log`。
2. **相关回归通过。** `work-dir`、`roster`、`store`、`split-team-storage`、`team-storage` 共 182 项通过。接口契约检查覆盖 191 个操作。lint 退出码为 0，保留 86 项已有 warning，本次修改文件没有 warning；差异格式检查通过。未修改客户端源码，无需重新构建客户端。
3. **真实宿主定向验证通过。** DSH Web `0.2.2-rc.5` 使用隔离团队和模拟模型，通过公开 API 完成配置目录及模型、移出 A 群、保留其他成员和 B 群覆盖、重新加入从继承开始、再次配置覆盖、删除 Bot 跨群清理、两群继续保存设置。退出码为 0，证据见本地 `evidence/target-smoke.log`。
4. **完整通用冒烟未全绿。** 57 步中 55 步通过、2 步失败。“大视图回读”返回 `no view card in the part (1)`，已在未修改基线的相同前 8 步复现。“Writer condensed in place, not switched”观察到 earlier parts 从 4 变为 7，未另作完整基线复现，不能正式归为基线失败；其发生在群退出清理前，当前证据未显示与本次局部修复有关。保留失败，不将定向宿主验证替代为整套冒烟通过。见本地 `evidence/smoke.log`、`evidence/baseline-smoke.log`。
5. **资源清理完成。** 完整冒烟、基线复现和定向验证的 Web／mock 进程组均已退出，3198／8898、3199／8899、3200／8900 端口已释放，隔离团队和临时项目目录已移除。临时基线工作树、验证依赖链接也已移除。未启动浏览器、未重启日用 DSH，主目录原有改动保留。见本地 `evidence/verification-summary.json`。

## 独立复核

独立审核者只读核对固定候选及新增宿主证据，结论为本次修复通过，无需修改。已核对清理入口、无会话分支、移出与删除两条路径、其他配置保留、重新加入和存储一致性。完整冒烟两项失败限制全局通过声明，不构成本次群设置修复的反证。

## 0.3.10.35 打包与重新部署

- 四段显示版本为 `0.3.10.35`，npm 包版本为 `0.3.10-local.35`。发布准备分支为 `chore/group-directory-package`，相对已审核实现只更新本包版本、锁文件和本地发布记录，应用源码、测试和生成物均相同。发布候选另经独立只读复核通过，复用上述行为验证。
- 重新构建及生成物一致性检查通过，`client.js` 和 `office.js` 与已验证候选逐字节一致。完整候选材料扫描覆盖 1110 个文件，必须修复项为零。初次对 npm 包单独运行仓库扫描器时，其仓库根目录结构检查不适用，已改用完整候选执行扫描；包内文件另逐一核对源码。
- 安装包保存在项目主目录 `ds-bot/ds-bot-0.3.10-local.35.tgz`，大小 1,733,986 字节，包含 182 个文件；绝对路径及逐文件核对结果保存在本地 `evidence/install-verification.json`。
- 通过公开 `dsh plugin` 命令更新 Desktop `0.3.10-local.34 → 0.3.10-local.35`、Web `0.3.10-local.32 → 0.3.10-local.35`。两个 profile 的 182 个包文件均与同一安装包逐字节一致，无额外旧包文件；包管理器安装的嵌套依赖独立保留。
- 主目录 HEAD、暂存和未暂存改动及状态与执行前一致；没有将其他任务改动装入包，没有合并 dev、推送或对外发布。扫描临时目录已清理，打包和安装进程已正常结束。保留发布工作树的本地构建依赖。
- 未退出或重启日用 DSH，不能据磁盘安装结果宣称运行实例已加载。用户重新加载 DSH 后，再重新提交先前失败的群设置操作。
