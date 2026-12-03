---
id: "dsbot-source-trellis-tasks-11-26-codex-local-access-implement"
type: "guide"
title: "实现与验证"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-26-codex-local-access-prd"
---
# 实现与验证

1. 独立工作树 `feat/codex-local-access`，基线 `dev@ec64d5e0`；保留主目录原有改动。
2. 宿主注册本机管理模块；Python 管理命令负责显式授权，已有请求脚本新增 `--local`。
3. 同步认证契约、安全模型和设计索引。
4. 验证操作/字段边界、默认关闭、撤销、安全文件权限、PID 核对、中文正文完整性和清理。
5. 针对性运行 `local-operator.test.js`、`client-channel.test.js`、静态检查、技能契约检查。宿主初始化有改动，运行隔离 mock 冒烟。
6. 固定候选后由独立测试者只读复核并将结论写入 `report.md`，核实测试进程和临时 socket 已退出/清理。候选保留功能分支，不自动合并、安装或发布。
