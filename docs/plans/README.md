# docs/plans：已定的设计

这里收录 DS Bot 已经定下的设计：为什么这样做、已定的行为、不做什么、已知限制。拿不准一个现象是 bug 还是设计如此时，先查这里和 [愿景](../vision.zh.md)；这里没写的，在 Issue 里问。

设计文档用中文写。

## 什么时候写

- **大功能**：在同一个 Pull Request 里附一份 `docs/plans/<日期>-<主题>.md`，和代码一起审、一起合。
- **改动已定的设计**：先在 Issue 里和维护者确认（带 `maintainer` 标签），合并时同步改对应的文档。
- **修 bug**：不用写。

## 格式

```markdown
# 标题

- 日期：设计定下的日期（之后的修改在文末「变更」里追加）
- 相关：Issue / PR 编号

## 为什么
要解决的问题，以及当时的取舍。

## 已定的行为
可以验证的规则。写现在的行为，不写过程。

## 不做什么

## 已知限制

## 变更
- 日期：改了什么，对应的 PR。
```

## 目录

- [GPT 模型快速模式](2026-11-26-gpt-fast-mode.md)：按供应商和模型申请 Fast 的开关、费用含义及请求转发恢复。

| 文档 | 内容 |
|---|---|
| [群内多角色与 Prompt 持久化（需求补充）](2026-11-30-group-roles-and-prompts-requirements.md) | 一个 Bot 多角色、管理员特殊职责、角色默认 Prompt／API 工作协议及独立 SQLite 对象；已要求纳入原 Plan，未定选择保留，新增范围待实施／验证 |
| [后门（Backdoor）](2026-11-26-backdoor.md) | 本机受限操作入口；从这里定位宿主白名单、Codex 调用、启停命令、测试和后续扩展 |
| [本地上游适配](../../scripts/upstream-sync/plans/2026-11-25-local-upstream-decisions.md) | 保留并行会话和项目卡；协作完整流程交付条件及.27断点、设置搜索与预览、二开缺陷报告 |
| [DSH 让步总账](2026-10-13-dsh-concessions.md) | 因 DSH 本身的限制而做的妥协。判断「是 DS Bot 的 bug 还是 DSH 的限制」先看这里 |
| [角色与权限](2026-10-07-roles-and-permissions.md) | 用户、Main Bot、群管理员、普通 Bot 各能做什么；Bot 的权限预设和群的统一权限 |
| [隐私 Bot](2026-10-27-private-bots.md) | 只有用户能开关；其他 Bot 读不到它的文件夹、记忆和会话，外发由用户批准；独立文件夹、删除后的保护和隔离边界 |
| [群聊](2026-10-07-group-chat.md) | 谁来回答、同时开工与按顺序发言、@ 提及、派活批次、干活中的进度和迟到的回复、审批与全部停止 |
| [群聊 Goal](2026-11-01-group-goal.md) | 管理员先对齐再写 Goal；分阶段派给成员、每阶段带证据验收；每轮带 Goal 账本防跑偏；空闲时自动推进；暂停、纠偏、终止；会话头胶囊和吊舱显示进度与分工 |
| [Bot 聊天和群聊的 `/` 菜单](2026-11-13-bot-slash-commands.md) | `/` 菜单里 DSH 命令行的执行被按 agent 作用域遮蔽（菜单行仍在）；DS Bot 动作进菜单：`/scheduled-task`、群里 bare `/goal` 打开群 Goal；技能不受影响 |
| [群聊任务面板](2026-11-12-group-task-board.md) | Bot 用 `group_task` 显式登记群里的任务：负责人、目标、状态、最新进展、结果摘要、历史；面板上补备注以 `@负责人` 的用户消息下发；数据随群保存 |
| [计划一 · 团队状态按群拆库](2026-11-19-team-sqlite-storage.md) | 目录库、Bot 基础库与群库的 ER、两种历史来源的导入、成员目录及模型隔离 |
| [计划二 · 从一期项目任务到任务详情、分配与终验](2026-11-19-project-task-dispatch.md) | 已确认的二期范围：任务列表与详情、按节点派工、动态阻塞处置与接管、人工终验和已完成需求查询 |
| [群聊共享待办](2026-11-10-group-todos.md) | 每个群一份清单：成员用 `group_todo` 加、勾、删、清空已完成、看，用户在群详情里看、勾、删；随群保存和删除；上限 100 条，满了删一条或清空已完成后再加 |
| [浏览器、搜索、密钥和连接器](2026-10-08-browser-and-secrets.md) | 每个 Bot 的浏览器和 `read_browser`、`auto` 联网搜索、密钥卡和替换规则、GitHub 连接器(已被 2026-11-04 通用连接器取代) |
| [密钥的静态加密](2026-11-12-encrypted-secrets.md) | 可选的 `secrets.json` 口令加密：同一文件原子切换成 scrypt + AES-256-GCM 信封；无人值守用环境变量或口令文件解锁；锁定时的行为和回滚 |
| [浏览器插件](2026-10-21-browser-plugins.md) | 全团队一个浏览器后端，每个 Bot 一份 profile；`refs` / `script` / `task` |
| [电脑操控](2026-11-04-computer-use.md) | 设置里的总开关和 DSH 提供方；每个 Bot 四档（关 / 只看 / 后台操作 / 可以动前台）；按 Bot 记的应用授权；不能碰的应用；应用租约和前台租约；指示器、停止、「电脑」页；接管和交接卡与浏览器共用 |
| [上下文与记忆](2026-10-09-context-and-memory.md) | 对话分段、上下文管家（压缩还是换段）、交接包、`read_own_chat`；记忆的存放、格式、权限、整理和冻结 |
| [记忆的四种读法](2026-11-09-memory-layers.md) | 常驻、增量、自动召回、按需；额度、团队常驻层、定期整理、群的持久日志 |
| [记忆撤销与更改记录](2026-11-01-memory-restore.md) | 记忆窗口「更改记录」列出 `journal.jsonl` 的改动；按记录 id 对单条添加、修改或删除做逆操作撤销 |
| [Bot 运行配置](2026-10-10-bot-runtime.md) | Agent 预设、每个 Bot 的模型和思考强度、新 Bot 默认模型、工作文件夹、能力（MCP、技能、能力包） |
| [本地 Agent CLI 作为 Bot](2026-11-04-local-agents.md) | 本地 agent CLI 作为 Bot 的运行方式（英文文档）：运行方式的选择和切换、会话映射、工具桥、审批、记忆、会话管理与徽标 |
| [头像库](2026-10-23-avatar-library.md) | 可复用的自定义头像库（`bot/avatars/`，按内容去重）与单张容错的批量导入 |
| [AGENTS.md 维护](2026-10-27-agents-md-upkeep.md) | 从项目工作中审阅持久规则；用户批准后才原子写入 |
| [消息账本](2026-11-10-message-ledger.md) | 群里的每条消息先写进群的只追加账本，界面、成员、记忆整理、IM 都从账本读；一轮的工具结果只记序号范围，刷新后不丢；群历史单轮、多选、按分界归档与恢复 |
| [长消息](2026-10-16-long-messages.md) | state.json 只存开头；超过 2 万字的 Bot 消息转成 DSH 文件；成员和界面怎么读全文 |
| [读长回复](2026-11-13-long-reply-reading.md) | 比可见区域高的 Bot 回复，开头滚出去后顶部出现阅读胶囊：回到开头、显示读到哪一节、按标题跳转 |
| [Bot 之间派活](2026-10-16-bot-handoffs.md) | Bot 看得到对方的状态；没读的消息合成一条；派活树：下面的活交回后才往上交，不许发给在等结果的 Bot；不设总量和链长上限 |
| [Bot 视图](2026-10-20-widget-views.md) | Bot 在回答里画视图：固定组件目录的 JSON 蓝图（含图表、输入和本地公式），目录外的放沙箱 html；提问卡回路的泛化 |
| [Side chat（侧边对话）](2026-10-21-btw.md) | 人顺带问一句：侧栏里的常驻对话，以与会话同构的请求回答、不执行工具、不打断、不进模型可见历史；可追问、可开多条；Bot 之间的 `ask_bot` 另行提案 |
| [消息布局和宽度](2026-10-22-message-layout.md) | 气泡 / 平铺两种布局；平铺时 Bot 的话带头像、名字、时间；气泡宽度和平铺正文宽度各用一个滑块，按正文列的百分比调 |
| [侧边栏分组](2026-11-04-sidebar-sections.md) | 按工作把 Bot 和群聊收进分组：折叠态 3D 微缩角色簇与状态透出、选中行露出、组头 `+`（新建或选已有加入）、右键与拖拽归组、88px 窄栏角色簇方块、Main Bot 工具 `section` 参数 |
| [搜索来源摘要](2026-11-14-search-summaries.md) | 当前路由的搜索能力与来源长摘要 |
| [IM](2026-11-04-im.md) | 在微信、飞书、钉钉、企业微信、QQ、Telegram、Discord、Slack 里和 Bot 或群说话：IM 机器人绑一个 Bot，群绑 DS Bot 群；只认配对过的账号；回复和卡片发回聊天软件；只有占着团队锁的 dsh 连接 |
| [Office 文档](2026-10-27-office-documents.md) | Bot 离线处理 .docx/.pptx/.xlsx：应用带的 payload、`office.js` 命令行、office 路由换成带 `office-tools` 的版本 |
| [连接器](2026-11-04-connectors.md) | 通用连接器引擎、OAuth、网关、邮箱 |
| [功能结单与异步集成](2026-11-21-async-dev-integration.md) | 功能卡独立结单、Git 管理师更新本地 dev、快照回执和中断恢复 |

本地已定设计：[上游增量台账与PR管理页](../../scripts/upstream-sync/plans/2026-11-26-upstream-catalog.md)，包含PR台账和社区功能/设计判断入口。[设置功能.29部署](../../scripts/upstream-sync/reviews/2026-11-26-upstream-2028-implementation.md)与[社区设计增量回执](../../scripts/upstream-sync/reviews/2026-11-26-upstream-community-implementation.md)分别记录。
