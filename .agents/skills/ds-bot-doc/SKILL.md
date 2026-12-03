---
name: ds-bot-doc
description: 配置 DS Bot 或修改其 API 前查找业务动作、请求与响应、服务函数和存储位置。通过已认证的宿主接口管理设置，用 SQLite 核实或离线维护，并同步更新接口文档。
id: dsbot-skill-programmatic-settings
type: skill
title: DS Bot 程序化设置入口
status: "active"
references: [dsbot-database, dsbot-database-design]
parent: "dsbot-docs-index"
---

# DS Bot 程序化设置

每次修改先确定是否影响一个设置的输入、结果、权限、存储或实际生效方式。操作已有团队时，先用目标宿主的 `state` 识别团队、Bot、群和可写状态。使用者从业务动作查下表。开发者从同一条记录追到 `channel.js` 的分派、实际服务和落库位置。

| 要做的事 | 读哪份契约 |
| --- | --- |
| 使用或扩展“后门”（Backdoor），让本机 Codex 查询团队、项目卡，修改简介、群公告和已有文本技能 | [后门设计与代码定位](../../../specs/features/engineering/2026-11-26-backdoor.md)、[本机受限访问](references/operator.md#本机受限访问codex) |
| 接入已登录的宿主，查名册，批量改简介、导入或启用技能 | [认证、命令与可执行示例](references/operator.md) |
| 配置 Bot、群成员、目录、分组、模型、全局偏好、共享能力和定时任务 | [团队设置接口](references/team-api.md) |
| 配置连接器、邮件、即时通信、密钥、浏览器、电脑权限及记忆 | [集成与权限接口](references/integration-api.md) |
| 配置角色定义、默认 Prompt、可用工具与群成员专业角色 | [项目工作与角色接口](references/runtime-api.md) |
| 查看 task 或处理执行轮次、会话、批准、诊断与版本更新 | [项目工作与运行接口](references/runtime-api.md) |
| 修改并完整核查 Bot 简介或群公告 | [正文写入、停机维护与重启回读](references/operator.md#设置操作与完整正文核查) |
| 找对库、核对锁、按 ID 查询或维护停机副本 | [SQLite 操作与一致性](../../../specs/database.md) |

## 怎样决定下一步

“后门”或 `backdoor` 指上述本机受限入口。后续说“给后门增加某项功能”时，先从设计的定位表找到宿主 `local-operator.js`、操作白名单及对应测试，核对是否需要扩展授权；不把它解释为共享 DSH 登录凭据或自动开放全部接口。

先遵循[数据库、API 与持久化规范](../../../specs/database.md#api-修改与设置生效)，再从上表选择业务契约。项目级的写入、权限、存储与实际生效要求在 specs 维护，本技能负责定位动作、参数和工具入口。

本机后门已获授权时，先按调用说明启用并检查实际操作白名单，范围内动作使用 `request.py --local --desktop`，无需 DSH 登录材料。已有文本技能用 `skill-text` 读取、`update-skill-text` 更新；原业务服务检查文本类型、团队写锁并保存。其他动作仍走已认证的宿主 API，不自动扩大本机授权。`bot/read-only` 表示该宿主没有写权；入口尚未加载时核对安装及运行版本，不向用户重复索取已由后门替代的登录材料。

从仓库根目录运行 `python3 .agents/skills/ds-bot-doc/scripts/check_contract.py`。DSH 导入文件夹后可用该副本的脚本加 `--repo <DS-Bot 仓库根目录>` 对照指定检出目录。参考文档中的源码相对路径对应仓库内的技能位置。该检查比对当前插件分派器和三份接口表的操作名，也覆盖 `computer-` 分派。参数、语义或存储位置变化仍需审查相关服务与测试。
