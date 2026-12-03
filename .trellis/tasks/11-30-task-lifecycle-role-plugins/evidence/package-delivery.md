---
id: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-evidence-package-delivery"
type: "verification-report"
title: "0.3.10.38 本地打包与安装回执"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-task-lifecycle-role-plugins-prd"
---
# 0.3.10.38 本地打包与安装回执

日期：2026-11-30。用户授权：“打包。我在本地重新加载”。

- 四段显示版本：**0.3.10.38**；npm 包版本：`0.3.10-local.38`。
- 安装包：`<repo>/.worktrees/codex%2Ftask-lifecycle-role-plan/ds-bot/ds-bot-0.3.10-local.38.tgz`，1805066 字节；共194个文件。
- 基于已验证产品源码 `b326e05ea095a015f9ab61afa62f4a78f41326c9` 与交付归档 `da235fef4`，只增加本地版本与发布记录。固定源码全仓3707/3707、独立复核和宿主／界面证据继续有效，未重复运行无变化的全仓。
- 在本任务工作树运行 `npm run build`、`node scripts/build-client.mjs --check`、`npm pack --json`，均退出0。包内版本为 `.38`，194个包内文件与当前获准源码逐字节一致；生命周期、群角色、默认Prompt和SQLite schema等关键文件均在包中。
- 使用用户现有 Desktop 提供的公开 `dsh plugin --profile <desktop|web> --config.registry=https://registry.npmjs.org/ add <本地包>`，两个安装调用均退出0。只对本次安装使用官方npm源，没有修改全局源。
- 已更新 **desktop、web** profile；两个已安装目录均为 `0.3.10-local.38`，各194个插件文件与同一安装包逐字节一致，无缺少或多余插件文件。比较排除由包管理器维护的 node_modules 依赖树。见 package-install-check.json。
- 状态：**已安装，待用户本地重新加载**。Codex没有退出或重启日用DSH，没有中断运行会话，也没有把磁盘安装成功声称为运行实例已加载。
- 本次没有远端推送、PR、合并或对外发布，没有修改日用Bot简介、公告、角色设置或原task。用户加载后可按群任务Plan验证实际业务行为。
