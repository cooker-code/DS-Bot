---
id: dsbot-tools
type: "submodule-design"
title: 工具目录、实际可用范围与核查方法
status: draft
parent: "dsbot-module-capabilities"
references: [dsbot-project, dsbot-database, dsbot-development, dsbot-task-roles]
tags: [tools, runtime, catalog]
---
# 工具目录、实际可用范围与核查方法

本文维护 DS Bot 工具来源、固定名称、条件注册及实际可用性的判断。角色加载与产品配置分工见[角色规范](task-roles.md)，存储和业务授权见[数据库规范](database.md)。

## 范围与核查基线

- 核查日期：2026-12-01，macOS；DS Bot `0.3.10-local.42`，源码 `a31262d0242fdcbb4e2e882a85395d8992bc57cb`；DSH 公开 CLI `0.2.2-rc.5`。
- 使用独立测试 profile 和脚本化模拟模型，经正式 API 走需要独立测试的任务流程，记录实际发送给模型的工具名；没有读取日用 DSH 私有会话材料。
- 该快照证明对应基线和默认预设；不能把它外推为所有预设、连接器、本地 CLI 和未来版本的固定全集。

| 核查对象 | 条目数 | 能证明什么 |
| --- | ---: | --- |
| 设置页 task-role-catalog.tools | 46 | 全局 schema、teamTools、localAgentTools 的合并目录 |
| 实际模型请求工具名并集 | 61 | 本次默认 Web 会话实际收到的工具 schema；16次采样使用同一工具集合 |
| 实际请求有、设置目录没有 | 20 | 会话预设提供的原生工具，旧清单遗漏的部分 |
| 设置目录有、实际请求没有 | 5 | 本地 CLI 审批桥和4个被 Bot 禁用的 Agent Teams 工具 |

出现于模型工具 schema 不代表任何参数或动作都获准；群中继、Main Bot、沙盒、连接器及角色执行 guard 仍分别检查。

## 工具来自哪里

1. DSH 的 Bot Agent 预设提供原生文件、命令、搜索、技能和定时任务工具；这些常在 Agent 自己的作用域注册。
2. DS Bot 在 `teamTools` 注册团队、群、任务、记忆等工具。Desktop 浏览器、邮箱和浏览器后端有各自的注册条件。
3. 本地 CLI 通过团队工具桥接参与；CLI 自带的终端、文件等工具由该 CLI 管理，不能用 DSH 工具目录替代。
4. MCP、连接器、自定义 Agent 预设和注入的浏览器后端可增加名称。电脑操控提供方按实际服务注册；当前 DS Bot 识别 `cua` 并按 Bot 级别和应用授权校验。
5. 既有角色工具配置只能缩小已有工具范围，不安装能力、不授予沙盒或 Git 权限。角色定义页已去掉工具选择，Bot 能力和权限由其原设置管理；后台 tools 字段、API 与执行 guard 保留，界面保存其他角色字段不会覆盖既有工具限制。

来源：[目录合并与角色限制](../ds-bot/src/host/task-role-plugins.js)、[会话工具注册与 guard](../ds-bot/src/host/tools.js)、[本地 CLI 桥](../ds-bot/src/host/local-agents/index.js)。

## 默认 Web 会话实际收到的61项

| 工具 | 作用 |
| --- | --- |
| `answer_work` | 答复原委托中的追问，恢复对应工作 |
| `ask_back` | 向原委托者追问并等待答复 |
| `ask_user` | 向用户显示问题卡 |
| `attach_capability` | 为自己绑定已有能力；管理他人须有相应身份 |
| `bash` | 执行 Bash 命令，受沙盒和审批约束 |
| `cancel_work` | 取消自己发出的委托并保留记录 |
| `create_bot` | Main Bot 创建新成员 |
| `create_group` | Main Bot 创建群聊 |
| `delegate_work` | 委托具体工作并保存等待、回传关系 |
| `delete_capability` | 删除共享能力并解除引用 |
| `delete_group` | 按用户要求删除群并归档历史 |
| `detach_capability` | 解除能力绑定 |
| `edit` | 按匹配内容编辑文件 |
| `forget` | 删除一条不再适用的记忆 |
| `glob` | 按路径模式查找文件 |
| `grep` | 搜索文件内容 |
| `group_goal` | 查看或管理群目标及阶段 |
| `group_relay` | 群中继内部转发与收集回复；出现于 schema 不授予成员中继身份 |
| `group_task` | 登记群成员正在做的工作及状态 |
| `group_todo` | 维护群共享待办 |
| `job_kill` | 停止本会话管理的后台作业 |
| `job_list` | 列出后台作业 |
| `job_output` | 读取后台作业输出 |
| `list_bot_models` | 列出可用模型与思考强度 |
| `list_bots` | 读取 Bot、职责、工作状态和可见群 |
| `list_capabilities` | 列出共享技能、MCP、能力包及绑定 |
| `list_connectors` | 读取连接器及连接、授权状态 |
| `list_secrets` | 读取密钥名称、用途及授权范围，不返回密钥值 |
| `message_bot` | 向合法接收 Bot 发送明确消息或请求 |
| `next_group_session` | 请求在当前轮次后换到同群接续会话 |
| `note_bot` | 留单向便条，不立即唤醒接收者 |
| `plugin_manager` | 查询和管理宿主插件；具体动作仍受宿主权限与批准约束 |
| `post_to_group` | 向群发布消息；正文提及不等于正式派工 |
| `prepare_ds_bot_issue` | 准备供用户检查的问题报告，不自动发布 |
| `present` | 声明已经完成的文件交付物，供宿主向用户呈现 |
| `project_task` | 保存和查询原项目任务的需求、计划、执行、复核、问题和集成事实 |
| `read` | 读取文本文件 |
| `read_group_chat` | 读取有权访问的群聊天记录 |
| `read_image` | 读取图像供模型查看 |
| `read_own_chat` | 读取或搜索自己的历史私聊 |
| `recall` | 检索或读取有权访问的长期记忆 |
| `remember` | 保存或更新长期记忆 |
| `request_connector` | 请求用户连接外部服务 |
| `request_secret` | 通过安全卡请求密钥或取得已授权变量引用 |
| `save_capability` | 创建或更新共享技能、MCP 或能力包 |
| `schedule_create` | 创建定时任务；Bot 目标受限为 this_session |
| `schedule_edit` | 编辑、启停或删除定时任务，遵守可编辑字段限制 |
| `schedule_list` | 列出定时任务 |
| `schedule_view` | 读取一个定时任务及其记录 |
| `send_im_document` | 按用户要求向原群绑定的企业微信发送已登记文档 |
| `show_view` | 展示图表、表格、问题或短表单 |
| `skill` | 发现、读取和使用当前已提供的技能 |
| `skip_group_turn` | 结束当前群轮次且不发言 |
| `stop_bot` | Main Bot 停止其他 Bot 的当前执行 |
| `todo_write` | 替换本会话的临时待办清单；不能代替项目任务和生命周期事实 |
| `update_bot` | 按身份修改 Bot 资料、模型、目录等 |
| `update_group` | 按身份修改群公告、成员、回复方式等 |
| `web_fetch` | 抓取指定网页内容 |
| `web_search` | 检索网页并返回来源 |
| `working_directory` | 读取或改变当前会话工作目录 |
| `write` | 写入文件 |

`todo_write` 是会话级工作清单，`group_todo` 是群共享待办，`group_task` 是成员工作看板，`project_task` 是正式项目卡；前三者的勾选或完成不能代替正式任务提交及验收。

## 设置目录额外出现的5项

| 工具 | 作用 | 当前范围 |
| --- | --- | --- |
| `approve_agent_action` | 向用户呈现本地智能体发起的动作批准请求 | 本地 CLI 路线使用，本次模型路线未提供 |
| `team_task_create` | 创建 DSH Agent Teams 任务 | Bot 明确禁用 |
| `team_task_get` | 读取 DSH Agent Teams 任务 | Bot 明确禁用 |
| `team_task_list` | 列出 DSH Agent Teams 任务 | Bot 明确禁用 |
| `team_task_update` | 更新 DSH Agent Teams 任务 | Bot 明确禁用 |

## 按配置注册的固定工具

| 工具 | 提供条件 | 作用 |
| --- | --- | --- |
| `read_browser` | Desktop 浏览器启用 | 读取 Bot 当前浏览器页；不点击、不输入 |
| `mail_search` | 至少配置一个邮箱 | 搜索邮件 |
| `mail_read` | 至少配置一个邮箱 | 读取邮件／线程，可将附件保存到工作目录 |
| `mail_draft` | 至少配置一个邮箱 | 保存草稿，不发送 |
| `mail_send` | 至少配置一个邮箱 | 请求发送邮件；遵守发送卡／已保存授权的原规则 |
| `mail_update` | 至少配置一个邮箱 | 改已读、标记、文件夹或移入垃圾箱 |
| `browser_open` | refs 后端 | 打开地址并取得页面快照 |
| `browser_snapshot` | refs 后端 | 读取当前页面结构 |
| `browser_click` | refs 后端 | 依据最新引用点击元素 |
| `browser_upload` | refs 后端 | 通过文件输入上传本地文件 |
| `browser_type` | refs 后端 | 填写文本，可选择提交 |
| `browser_select` | refs 后端 | 选择下拉选项 |
| `browser_press` | refs 后端 | 发送按键 |
| `browser_tabs` | refs 后端 | 查看、选择或关闭标签页 |
| `browser_back` | refs 后端 | 返回上一页 |
| `browser_screenshot` | refs 后端 | 读取页面截图 |
| `browser_handoff` | refs／script 后端 | 将登录、支付、验证码等步骤交给用户 |
| `browser_resume` | refs／script 后端 | 用户交回控制后恢复 |
| `browser_exec` | script 后端 | 通过受限 JavaScript 辅助函数操作浏览器 |
| `browser_task` | task 后端 | 执行一项完整浏览任务并返回步骤 |
| `cua` | 已连接电脑操控提供方且 Bot 级别允许 | 按 method 分派观察、后台或前台电脑操作 |
| `computer_handoff` | Bot 已启用电脑操控 | 将需要用户完成的电脑步骤交给用户 |

三个浏览器后端 refs／script／task 按团队所选后端提供，不能把三套名称相加当成一个 Bot 同时可用的工具。注入的 browserPluginApi 还可定义其他名称。
来源：[Desktop 只读浏览器](../ds-bot/src/host/browser.js)、[浏览器后端注册](../ds-bot/src/host/browser-plugins.js)、[refs](../ds-bot/src/host/browser/refs.js)、[script](../ds-bot/src/host/browser/script.js)、[task](../ds-bot/src/host/browser/task.js)、[邮箱](../ds-bot/src/host/connectors/mail/index.js)、[电脑工具分类](../ds-bot/src/host/computer/catalog.js)、[电脑交接工具](../ds-bot/src/host/computer/index.js)。

## 动态目录的边界

- 内置连接器通常以 `mcp__<连接器ID>__<工具名>` 注册；具体名称以提供方实际 schema 为准。第三方 MCP 可定义任意合法工具，不能预先穷举成有限固定表。
- 技能是工作知识和调用方法；装有某个 skill 不代表该 skill 提到的外部工具已经连接或获得授权。
- 其他 DSH 预设可更换文件编辑器、命令执行器或使用 `run_code` 等工具入口；应在该预设的实际模型请求／公开 schema 上核对。
- Codex、Claude Code 等 CLI 原生工具不等于 DSH 的同名工具；角色工具限制不单独约束 CLI 原生文件写入，仍须核对 CLI 的权限和沙盒。
- 本次没有把日用 Desktop 的实时 MCP、邮箱、电脑提供方目录称为已穷举。上一轮日用目录请求返回401，未提取 Cookie、令牌或绕过宿主鉴权。

## Bot 明确隐藏或拒绝的工具

| 类别 | 名称 | 替代入口或原因 |
| --- | --- | --- |
| 阻塞式提问 | `ask_user_question` | 使用 DS Bot 的 ask_user，避免占住整轮等待 |
| DSH 会话 Goal | `create_goal`、`update_goal`、`get_goal` | 使用已有群目标及项目任务体系 |
| 子智能体派发 | `subagent`、`subagent_fork`、`subagent_codex`、`subagent_claude_code`、`list_subagent_models` | Bot 之间通过正式任务或委托协作 |
| 子智能体控制 | `send_message`、`interrupt_agent`、`list_agents`、`wait_agent`、`spawn_teammate` | 沿 DS Bot 可观察、可停止的成员会话工作 |
| 独立 workflow 循环 | `workflow`、`ralph` | 不另开一套脱离团队任务记录的执行流程 |
| Agent Teams 看板 | `team_task_create`、`team_task_get`、`team_task_list`、`team_task_update` | 不以 DSH 看板代替 DS Bot 项目卡 |

上述20个名称来自 tools.js 的显式隐藏／拒绝名单，不表示它们在每个预设均已注册。

## 目录接口和实际执行约束

- `task-role-catalog` 返回 `{revision, roles, prompts, apiBindings, tools, protocols}`；`tools` 是候选目录，不是某个 Bot 经身份、能力和沙盒过滤后的有效权限清单。
- `role.tools = null` 表示不增加角色工具过滤；名称数组表示只保留所选名称及必需的 `project_task/message_bot/ask_user`；空数组仅保留这三个。配置保存及派工快照契约见[角色接口](../.agents/skills/ds-bot-doc/references/runtime-api.md)。
- 正式轮次使用其已采用的工具快照，管理会话使用当前管理角色配置；未处于群角色任务中的普通私聊沿用 Bot 原工具范围。
- `taskRoleToolAllowed` 和执行 guard 拒绝超范围调用；`project_task` 内部再核对该轮可用动作、任务、负责人、版本、候选及授权。

## 再次核查的方法与完成判断

1. 固定源码、DSH版本、profile、Bot运行方式、预设和已启用能力。
2. 分别读取设置目录和实际会话送给模型的工具 schema。不能只遍历 teamTools 或只调用全局 ctx.tools.schemas()。
3. 求两个集合的差异，逐项追到 Agent 预设、条件注册、隐藏名单或本地 CLI 桥；各条件工具按注册源码验证，动态提供方标明未启用或未核实。
4. 至少区分私聊、管理会话、正式执行会话；角色动作还须核对 task/round 采用记录，不能从工具名 project_task 推出全部 action 均允许。
5. 隔离测试使用 MOCK_LOG_TOOLS=1 记录工具名称，只保留必要名称和判定；不保存模型密钥、Cookie或日用原文。实际工具返回成功、业务结果正确和用户验收分别核对。
6. 结束后核实脚本及宿主进程退出、端口释放、隔离目录清理；保留用户已有服务。

本次需要独立测试的任务主线通过；两名自建宿主／模拟模型进程已退出，两个测试端口释放，隔离数据目录已删除。22项条件工具在源码层核对注册条件，未启动真实浏览器、邮箱或电脑提供方。

## 本轮修正

上一轮46／47项清单不能代表实际可用全集。本轮补齐20项已实测原生工具、邮箱5项、浏览器14个互斥后端名称，以及电脑提供方与交接工具；保留设置目录、模型schema、执行授权三者的差别。
## 本子模块目标

[目标与范围](architecture/modules/tool-scope-goals.md)补充使用者、范围与完成条件；接口和状态契约继续由本文维护。
