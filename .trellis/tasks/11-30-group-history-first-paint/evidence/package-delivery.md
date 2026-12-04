---
id: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-evidence-package-delivery"
type: "verification-report"
title: "本地包交付回执"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-prd"
---
# 本地包交付回执

- 日期：2026-11-30。
- 四段显示版本：0.3.10.39；npm：0.3.10-local.39。
- 产品候选：c8d6218f66e2f2047e4b618754c8a5e069c8b053。独立审核已核对同一提交。
- 包：ds-bot/ds-bot-0.3.10-local.39.tgz（相对此工作树；195个文件，1,806,641字节）。
- 两次正式 dsh plugin add 均退出0；按公开CLI指定既有desktop与web profile，复用本次同一tgz，没有修改宿主。
- desktop：0.3.10-local.39，195/195插件文件与包逐字节一致，缺失0、不同0、额外插件文件0。
- web：0.3.10-local.39，195/195插件文件与包逐字节一致，缺失0、不同0、额外插件文件0。
- 核对范围包含package.json、client.js、全部src/host和src/shared等本包文件；包管理器自建嵌套node_modules不算插件文件。聚合证据：install-verify.json；npm打包清单：pack.json。
- 运行中实例：未自动退出或重启DSH，未核实加载39；用户本地重新加载后验收。没有读取或改写日用群历史、任务卡或设置。
- 保留：完整历史与任务流程。日用多秒冷等待没有受控复现，首屏性能结论按report.md边界交付。
