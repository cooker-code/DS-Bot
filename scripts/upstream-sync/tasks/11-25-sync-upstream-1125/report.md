---
id: "dsbot-source-scripts-upstream-sync-tasks-11-25-sync-upstream-1125-report"
type: "verification-report"
title: "上游同步验收回执"
status: "draft"
parent: "dsbot-source-scripts-upstream-sync-tasks-11-25-sync-upstream-1125-prd"
---
# 上游同步验收回执

来源 fb0d3c03..bb1b1592，共 34 个 PR，10 项采用、16 项暂缓、8 项跳过。完整差异和设计说明在根目录 upstream-changelog.md。

1. 实现候选 b2635615 相对 44f81fe0 通过独立只读复核，可集成；已集成 dev，发布提交 55ba7e13。
2. 最终模块测试组 288/288、190/190、26/26 均通过，集合有重叠。183 个接口名与生成文件一致性通过；定向静态检查无错误，3 条风格警告。
3. 两次隔离冒烟各 56/57 通过。候选与基线都在原地压缩检查失败，错误为 Writer switched (3 -> 4 earlier parts)。该问题在基线已存在，当前仍未解决，不能表述为冒烟全通过。
4. 核实 Gemini 精确重试、Telegram 格式、连接器关闭、隐藏轮询、画布复用、录音失败清理、缓存和用量诊断、Codex 进程隔离及 Qoder CN 登录选择。真实外部服务未连接。
5. 两个冒烟环境与测试夹具进程结束，端口3973/8973/3974/8974释放，测试目录清理。
6. 已安装 0.3.10.26（npm 0.3.10-local.26），包路径 /tmp/ds-bot-0.3.10-local.26.tgz。Web 和 Desktop 各 171 个文件一致。运行实例加载未核实，Desktop API HTTP 401。从 Dock 重启后可加载。

用户验收由用户判断。证据日志为 /tmp/ds1125tests2、/tmp/ds1125agents、/tmp/ds1125perf、/tmp/ds1125lint、/tmp/ds1125smoke、/tmp/ds1125basesmoke。
