---
id: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-delivery-42"
type: "guide"
title: "0.3.10.42 本地交付"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-prd"
---
# 0.3.10.42 本地交付

日期：2026-12-01。用户授权“合并到 dev，删除分支，并打包”；按 specs/release.md 的本地交付标准包含日用 profile 安装，不含远端推送或主动重启宿主。

## 集成与分支

产品实现 `0188ec6bd` 和验证记录 `cf9d5fb79` 已直接位于本地 dev。本地只保留 dev、main，没有本次功能分支待合并或删除。原始功能提交完整保留；上游管理服务使用的 detached 工作树不属于本次清理对象。

## 版本与验证

- 显示版本：0.3.10.42；npm 包版本：0.3.10-local.42。
- 复用同一产品源码的 145 项相关测试、独立只读复核、接口契约、lint、规格结构、rc.5 隔离界面与资源清理结果。详见[实施记录](implementation-2026-12-01.md)。
- rc.5 全流程冒烟为 49 项通过、8 项已存在的基线失败，不宣称全量通过。
- 这次仅递增版本并构建交付包，不修改功能实现；工作区原有的 specs/development.md 与 .DS_Store 不纳入交付提交。

## 包与安装

- 固定打包提交：`d4cd4b3238f1589d6c4822501cc60a0c9f2ecfa6`（dev）。
- 包：`ds-bot/ds-bot-0.3.10-local.42.tgz`，1,814,581 字节，195 个文件。包内全部文件与固定提交逐字节一致，源码构建及生成物一致性检查通过。[包核对记录](evidence/package-42.json)。
- 已用 DSH `0.2.2-rc.5` 的公开 `dsh plugin --profile <name> add <本地包>` 命令，顺序更新日用 desktop、web。安装时显式使用 npm 官方源，不修改全局源配置。
- 两个 profile 均回读到 `0.3.10-local.42`，各 195 个文件与同一 tarball 逐字节一致，无缺失、不同或额外文件；已删除模块 `src/host/group-archive.js` 在包与两个实际安装中都不存在。[安装核对记录](evidence/installation-42.json)。
- 运行状态：**已安装，待用户重启加载**。没有主动退出或重启 Desktop／Web，不据磁盘文件版本宣称运行实例已经加载新版。用户可沿用 Dock 启动习惯，择时重启 DSH。

本轮没有功能分支可删，也没有为了形式另造合并提交；未执行远端推送。开始时已有的 specs/development.md 和 .DS_Store 保持原状。
