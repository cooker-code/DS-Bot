---
id: dsbot-delivery-bot-capability-description-44
type: verification-report
status: draft
title: 能力说明 0.3.10.44 本地交付
parent: dsbot-task-bot-capability-description-20261201
references: [dsbot-release, dsbot-local-changelog]
---
# 能力说明 0.3.10.44 本地交付

用户授权：“打包安装到日用 DSH，我在本地重新加载。”

显示版本 **0.3.10.44**，npm 包版本 **0.3.10-local.44**。从 dev 固定候选 `abfc055a329c82c05c4042e5f5ad9f9b97ff3bd8` 打包，沿用已完成的17项样式测试、7项隔离 DSH Web 检查与独立只读复核，见[核查记录](report.md)。本次不变更技能运行时、日用角色指引或团队配置。

安装包绝对路径：`/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/ds-bot-0.3.10-local.44.tgz`。大小1,816,838字节，195个包文件与候选源码一致。构建和生成物一致性检查通过，见[包内容核对](evidence/package-source-44.json)。

已通过公开 DSH CLI 顺序安装两个日用 profile，两次命令均退出0。安装后的包自身文件与同一 tarball 逐字节比较：

| Profile | 已安装版本 | 核对文件数 | 缺失／不同／额外包文件 |
| --- | --- | ---: | --- |
| desktop | 0.3.10-local.44 | 195 | 0／0／0 |
| web | 0.3.10-local.44 | 195 | 0／0／0 |

安装目录为 `/Users/blank/.dsh/profiles/desktop/node_modules/ds-bot` 和 `/Users/blank/.dsh/profiles/web/node_modules/ds-bot`。核对包自身内容时不把 pnpm 管理的嵌套依赖目录算为额外包文件，依赖保留原安装结果。见[desktop 核对](evidence/installed-desktop-44.json)、[web 核对](evidence/installed-web-44.json)与[安装命令结果](evidence/install-commands-44.json)。

**状态：已安装，待用户本地重新加载。** 本次未主动退出或重启日用 DSH，运行实例是否已加载新版未核实；不将磁盘安装成功记为运行实例已加载。未推送或对外发布，用户验收由用户判断。
