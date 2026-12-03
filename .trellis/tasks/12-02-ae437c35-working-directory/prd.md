---
id: ae437c35-working-directory-prd
type: task
status: draft
title: 修复正式派工 workingDirectory 服务注入
---

# 修复正式派工 workingDirectory 服务注入

## 目标

1. 原任务卡 ae437c35 issue-1（revision29）授权独立修复工作树；基于日用 0.3.10-local.47 插件包建立单独基线 afdec4313b222222045bc3b24a36b6d50bb96f7c。仅修改入口服务声明、定向测试和本 Task 证据。不安装、不重启、不合并发布，不 start/submit 原功能 round1。

## 需求

### R1 修改

- **R1.1 服务声明**：DSH 加载插件时声明 workingDirectory 必需依赖，使正式派工工作目录服务可通过插件上下文访问；不增加旁路或回退工作目录。
- **R1.2 入口兼容**：保留入口延迟导入业务模块的行为；服务缺失时等待依赖，服务可用时激活。

## 用户可见结果

- [ ] **O1（R1.1）**正式派工不再因入口未声明 workingDirectory 而失去工作目录服务；本轮用真实 Cordis 上下文定向证明注入及 set/get 可达，日用运行待独立验证、后续获准安装和用户自行重启后核实。
- [ ] **O2（R1.2）**测试覆盖服务存在、服务缺失后出现、plugin.js 重导出一致性；检查语法、最小差异、测试退出及清理。

## 上游相关方案

本地 upstream/main 入口相关最近提交 7d9f8819f（Keep Settings and the classic view when the host fails to load）保留延迟导入边界。本修复沿用该模式，只补本地正式派工已使用的 workingDirectory 声明，不移植其他上游功能。
