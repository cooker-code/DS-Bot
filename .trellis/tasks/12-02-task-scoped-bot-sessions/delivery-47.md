---
id: dsbot-task-scoped-bot-sessions-delivery-47
type: delivery-record
title: 任务独立会话 0.3.10.47 打包与本地交付
status: draft
parent: dsbot-task-scoped-bot-sessions-implementation-20261202
references: [dsbot-release, dsbot-task-sessions-verification-20261202, dsbot-task-sessions-code-review-20261202]
---

# 任务独立会话 0.3.10.47 打包与本地交付

用户于 2026-12-02 在功能实现与验证完成后要求“编译，打新包”。本次按本地交付规范完成构建、包验证和日用安装。任务保持 review，等待用户业务验收。

显示版本为 **0.3.10.47**，npm 包版本为 `0.3.10-local.47`。安装包绝对路径为 `/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/ds-bot-0.3.10-local.47.tgz`，大小为 1,845,178 字节。

SHA-256：`8532d1378bb0f7cc3016c86d39d7debdff8dca6db49e63005185ed43b260318e`。

## 构建与固定候选

- 在当前 dev 工作区分配本地版本，使用 `npm run build` 生成客户端与 Office 产物，随后 `node scripts/build-client.mjs --check` 通过。
- 沿用 [candidate-files.json](evidence/candidate-files.json) 中已验证的 43 个功能候选文件，打包前逐项 SHA-256 核对均未变化。功能回归、按图宿主与 CLI 验证、独立复核沿用[验证报告](evidence/verification.md)，本次未重复运行无代码变化的功能测试。
- `npm pack --json` 生成新包；包中 203 个文件与工作区源码逐字节一致，新增 Session、检查点和存储模块均已包含，见[包清单](evidence/package-47.json)和[包与源码核对](evidence/package-source-47.json)。
- 相对 0.3.10.46 新增三个宿主模块，无删除文件，详细差异见[包差异](evidence/package-delta-47.json)。既有工作区改动保留，本轮只维护发布版本、发布记录及交付证据。

## 隔离包加载检查

以独立临时 DSH_HOME，通过公开 `dsh plugin --profile web add` 安装这份 tgz。203 个实际安装文件与包清单一致，公开 DSH `0.2.2-rc.5` 启动后，登录和 `/api/bot` 的 `state` 接口均成功。

此检查核实实际安装包可以挂载插件，不调用模型；任务独立 Session、连续压缩及换段的业务路径沿用相同功能候选已有证据，不将本次启动检查称为业务回归。复现脚本见 [check-package-47.mjs](evidence/check-package-47.mjs)，结果见 [package-runtime-47.json](evidence/package-runtime-47.json)。

本次隔离宿主 PID 90704 已退出，端口 58186 已关闭，独立临时目录已删除。脚本完成退出，无浏览器或模型子进程。

## 日用安装与加载状态

通过公开 DSH CLI 顺序更新 `desktop`、`web`，安装命令均退出 0，两者使用同一份 tgz。各 profile 已安装版本为 `0.3.10-local.47`，各 203 个包文件与 tgz 一致，缺失、不同和额外文件均为 0。

安装证据见[命令结果](evidence/install-commands-47.json)、[desktop 文件核对](evidence/installed-desktop-47.json)和[web 文件核对](evidence/installed-web-47.json)。

**新版已安装，待用户下次启动或重启加载；未确认日用运行实例已加载新版。** 本轮保持用户运行中的 DSH 和会话现状。用户可按原习惯从 Dock 重启 Desktop；Web 实例在下次启动时加载新安装内容。

## 保留边界

实现阶段已知的三项旧通用冒烟夹具／角色合同不匹配仍按[验证报告](evidence/verification.md)单列，不声明通用冒烟全绿。本次包检查没有新增失败。未执行提交、推送、远端发布或用户业务验收。
