---
id: dsbot-implementation-comparison
type: verification-report
title: 设计文档与当前代码逻辑对照
status: draft
parent: "dsbot-task-project-documentation-audit"
references: [dsbot-features, dsbot-runtime-flows, dsbot-code-structure, dsbot-database-design, dsbot-database-tables, dsbot-architecture, dsbot-design-group-goal, dsbot-project-task-dispatch, dsbot-design-task-lifecycle-role-plugins]
tags: [source-audit, implementation, documentation]
---

# 设计文档与当前代码逻辑对照

**不能把现有详细设计整体当作当前代码的准确说明。** 本次对照发现：一些正文保留了旧版本行为，一些描述的是未完整落地的方案；同样的 Bot @ 文字还因发送路径不同而采用两套路由，不能统一概括为会派工或不会派工。当前技术导览用于理解源码；详细设计需要结合本页的差异和适用范围阅读。

2026-12-01 核对工作树，HEAD 为 `fe5b74468a2459ec69fe09a6fa93fe4fcc27f02f`，包版本 `0.3.10-local.45`。本次审查没有改业务代码、读取日用团队或启动已安装的 DSH。历史设计里的测试数字、签字和安装记录保留原版本含义，不能转写为本次结果。

## 1. 本次检查覆盖什么

| 检查 | 实际覆盖 | 不能据此推出的结论 |
| --- | --- | --- |
| 41 份详细设计 | 每份选择会影响理解的主行为，对照工具／接口入口、执行分支、状态或持久化；第 4 节逐份列出证据和差异 | 没有逐条执行全部设计验收项，也没有证明全文每个分支均正确 |
| 6 份当前导览 | 项目主线、功能入口、运行流程、数据库设计、字段字典、代码结构，结合目录规范核对 | 建议方向不等于维护者决定；源码存在不等于真实业务已走通 |
| 针对性行为检查 | 群 Bot 展示文字不调用成员；已有缺 key 默认回退测试；三个隔离模块反例 | 不证明真实模型遵循指引、第三方连通、日用版本已生效 |
| 数据库结构 | 复用上轮当前 DDL 的 3 种库、28 表、341 列及 23 条图示物理外键对照 | 空库检查不能替代带数据升级、跨库逻辑关系或真实迁移验收 |

“主路径对应”表示本表明确列出的机制有代码依据，并非整篇通过。“存在差异”表示已经找到具体反例。“边界待补”表示实现范围需要在原设计中说明。下列优先级是本次审查建议，没有改动原需求的有效性或授权。

## 2. 优先处理的逻辑差异

### F01 · 高：Bot 正文 @ 是否调用成员，取决于发送路径

**原描述。** 旧[群聊](features/collaboration/2026-10-07-group-chat.md)、[群 Goal](features/collaboration/2026-11-01-group-goal.md)、[角色权限](features/team/2026-10-07-roles-and-permissions.md)、[Bot 运行](features/team/2026-10-10-bot-runtime.md)和[交接设计](features/collaboration/2026-10-16-bot-handoffs.md)包含“Bot 在正文中 @ 成员即可调用”的规则，有些把群帖子也与之等价。代码 [goals.js](../ds-bot/src/host/goals.js) 的 `DUTY_ACTIVE` 要求 `Hand each task ... with @Name`，由 `goalPrompt` 注入。不能仅凭这一句认定 Goal 已失效。

**当前两条分支。** [groups.js](../ds-bot/src/host/groups.js) 的 `memberTurn` 对当前轮次正常最终回复调用 `callFrom`，仍会解析成员 @，受成员身份、已调用集合和循环保护等检查约束。另一路是 `openingCall / callPost`：普通 Bot 帖子没有 `explicitDelegation / explicitDiscussion` 就不点名调用。[tools.js](../ds-bot/src/host/tools.js) 的 `post_to_group` 明确普通帖子包括 @ 仅展示，`report_back:true` 才按显式讨论处理；`message_bot / delegate_work` 走各自显式协议。用户自己点名仍保留。

**具体结果。** 管理员在当前群轮次的正常最终回复写“@开发甲 请实现筛选”，可能经 `callFrom` 调用开发甲；管理员通过普通 `post_to_group` 发出相同文字则仅展示。现有 Goal 用例已在隔离测试中确认前一个分支，群展示用例确认后一个分支。因此本次初查曾提出的“Goal 只写 @ 就不启动”被补充取证推翻，已修正为发送路径差异；没有把这一条作为已复现的 Goal 停滞缺陷。

```mermaid
flowchart TD
    A["Bot 写出 @开发甲"] -->|"选择发送方式"| B{"经过哪条路径？"}
    B -->|"当前群轮次的正常最终回复"| C["memberTurn → callFrom<br/>解析点名并检查循环等条件"]
    C -->|"满足调用条件"| D["成员进入当前群轮次"]
    B -->|"普通 post_to_group／迟到文字"| E["openingCall / callPost<br/>无显式标记：仅展示，不按 @ 调用"]
    F["显式委托／讨论工具"] -->|"保存来源与对应标记"| G["按该入口协议调用与回传"]
    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class B,C,E,F,G focus;
```

建议先在设计中分别写出这两种文字路径，再决定是否统一协议。若计划全面采用显式工具，必须同时处理 `callFrom` 和 Goal 指引；若保留当前轮次 @ 协作，则文档不能写成“所有 Bot 正文都不派工”。这项行为选择尚未替维护者决定。

### F02 · 中：上下文阈值、记忆容量和新会话入口描述落后于实现

[上下文与记忆](features/context/2026-10-09-context-and-memory.md)写“代码里没有固定的 token 数”，公式只有比例和硬阈值，并说“开全新会话还没有”。当前 [steward.js](../ds-bot/src/host/steward.js) 的 `linesFor` 计算：

`check = min(floor(usable × checkRatio), hard, checkTokens)`，其中默认 `checkTokens = 380000`，可配置覆盖。

隔离调用在窗口 1,000,000、输出预留 8,000、比例 0.8 时得到检查阈值 **380,000**，而文档公式会得到 793,600。[channel.js](../ds-bot/src/host/channel.js) 已有 `bot-new-part`，由 [parts.js](../ds-bot/src/host/parts.js) 的新段服务实现；[并行会话设计](features/team/2026-11-13-parallel-sessions.md)也记录了相应入口。

旧文中的每份 MEMORY 4,000 字已不能作为当前统一上限。[memory-entries.js](../ds-bot/src/host/memory-entries.js) 是单条 300、群 12,000、Bot 8,000、团队常驻 4,000、主题 16,000、主题数 40，并有窗口占比预算。应以[记忆分层设计](features/context/2026-11-09-memory-layers.md)和当前实现核对，保留旧取舍的历史身份。

### F03 · 高：旧项目派工说明与新任务合同有三处关键差异

[项目派工设计](features/tasks/2026-11-19-project-task-dispatch.md)不同段落同时保留了以下旧行为；新版[生命周期与角色设计](features/tasks/2026-11-30-task-lifecycle-role-plugins.md)和当前实现已经给出更严格边界。

| 旧描述 | 当前代码 | 用户可观察的影响 |
| --- | --- | --- |
| 没配助理，由管理员自己规划派工 | [project-assistant.js](../ds-bot/src/host/project-assistant.js) 的 `requiresTaskAssistant / runsProject`：已采用生命周期或结构化角色的群，缺助理不允许管理员代行；旧群有兼容分支 | 新群只配管理员可能停在保存原话与配置问题，需要另一成员担任助理 |
| 主卡完成，关联子卡同步完成 | [project-plan.js](../ds-bot/src/host/project-plan.js) 的 `completeRelatedCards` 当前直接返回 false，注释要求各卡分别满足完成合同 | 原卡关联可以复用工作；主卡 done 不自动使子卡 done。隔离模块调用已确认 |
| 独测后候选留在功能分支即可结单，集成另排 | [project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js) 的 `lifecycleView` 根据保存的 completionPolicy 判断；必需 integration 未满足时 overall 不完成 | 不能对要求集成的卡按“测试通过”提前报整体完成；合法不适用仍可按政策完成 |

文档还保留了“成员／管理员／任务助理”互斥单选界面；当前 [members-section.js](../ds-bot/src/client/members-section.js) 及[角色规范](task-roles.md)采用统一角色菜单，普通专业角色可多选，管理员与助理的管理身份仍互斥。应分开说明历史兼容与新卡，不把旧段落简单推广到所有任务。

### F04 · 高：异步 dev 集成方案未完整落为当前实现

[异步集成设计](features/engineering/2026-11-21-async-dev-integration.md)要求“功能先独立结单 + 持久待集成队列 + 原子领取 + 独立工作树试合并／验证 + 基线变化后重试”。当前 [project-integration.js](../ds-bot/src/host/project-integration.js) 的实现路径不同：

- 入口绑定原卡 integration 正式轮次与已保存授权；操作意图写 `card.lifecycle.integrationOperations`，完成后保存原生命周期回执并继续推进。
- 本地分支要求授权仓库当前检出目标分支且工作树干净；直接在该目标工作树执行 `git merge --no-ff --no-edit`。
- 目标基线变化时拒绝旧观察；没有在这个入口自动按新基线重新试合并。
- 本地合并后的内置检查是 `git diff --check`，不是自动运行功能回归。远端还另有 GitHub push／PR／merge 路径，范围也不止本地 dev。

在本次沿集成入口、阶段推进和持久化结构的检查中，不能将上述实现认定为旧方案要求的“独立结单后队列消费”。这不等于裁定原方案应取消；需要维护者明确它仍是后续目标，还是由当前五阶段合同取代。当前对外说明按实际阶段与回执表达，不能宣称那套队列已完成。

### F05 · 中：新 Bot 默认模型的底层回退存在缺 key 例外

[Bot 运行设计](features/team/2026-10-10-bot-runtime.md)要求自动选择可用模型。界面 [bot-draft.js](../ds-bot/src/client/bot-draft.js) 和工具 `create_bot` 有过滤；但 [models.js](../ds-bot/src/host/models.js) 的 `defaultBotModel` 对团队首选只检查“仍在目录且不是本地 CLI”，没有检查 `needsKey`；同文件的 `pickDefault` 则会过滤。

隔离假目录中，团队首选 `missing/model` 已缺 key、另有 `ready/model` 可用：`defaultBotModel()` 返回前者且 `isUsable` 为 false，`defaultModel()` 返回后者。[roster.js](../ds-bot/src/host/roster.js) 的 `buildBot` 省略 model 时使用前一个函数。这个反例只证明底层省略模型路径的缺口；不表示界面所有建 Bot 操作都会失败。保留现有 Bot 明确选择的模型，与自动创建时选择缺 key 模型是两件事。

## 3. 其他已经确认的文档差异与边界

| 编号 | 原文与当前证据 | 判断与处理范围 |
| --- | --- | --- |
| F06 · 存储沿革 | 长消息、侧边栏、并行、交接、成员任务等设计仍以 `state.json` 描述持久化；当前 [store.js](../ds-bot/src/host/store.js)、[split.js](../ds-bot/src/host/team-storage/split.js) 和[数据库设计](database-design.md)使用 catalog／bots／room 拆库；`state.*` 仍是内存业务形状 | 不能把每处 state 字样都机械替换。历史成因可以保留；现行物理路径、写盘和版本应引用当前数据库正文。旧存储设计的 v1～v3 说明是当时增量，当前 catalog v2、bots v1、room v10 |
| F07 · 群视图范围 | [widget 设计](features/interface/2026-10-20-widget-views.md)说群聊一律拒绝；[tools.js](../ds-bot/src/host/tools.js) 的 ask_user／show_view 已对可核验 IM 来源开放受限群卡，复杂输入或多选视图仍拒绝 | 现行边界是普通群拒绝、来源受控的 IM 群条件开放，不能概括为所有群都支持；正式 task 执行仍需 project_task 处理任务问题 |
| F08 · 连接器图标 | [连接器设计](features/capabilities/2026-11-04-connectors.md)写“除 GitHub 外用首字母、不引入厂商 logo”；[connector-marks.js](../ds-bot/src/client/connector-marks.js)当前有多个品牌标记，并标注来源及 NOTICE | 明确的 UI 描述过时，和认证／工具引擎是否可用分开判断；不是本轮第三方授权审计 |
| F09 · 隐私与 CLI | [隐私 Bot](features/team/2026-10-27-private-bots.md)主要说明 DSH 工具钩子；[本地 CLI 设计](features/capabilities/2026-11-04-local-agents.md)及 [bot-draft.js](../ds-bot/src/client/bot-draft.js)明确提示隐私规则不覆盖 CLI 自带工具 | 原隐私正文需要补此交叉边界，不能把 DSH 钩子的路径检查解释成对所有执行端的隔离；旧文已说明 shell 和操作系统边界，此处不是新增隔离承诺 |
| F10 · 让步记录 | [DSH 让步总账](features/engineering/2026-10-13-dsh-concessions.md) C12 仍写“未处理，超长群刷新可能丢回复”；当前 [groups.js](../ds-bot/src/host/groups.js) 的 group_relay 返回 from／anchor，[channel.js](../ds-bot/src/host/channel.js)按账本范围取行，不依赖把全部回复塞回工具结果；C1 的“整轮被 PTC 十分钟截断”也未体现后台 startRound 后立即返回锚点 | 宿主工具截断或 PTC 单次上限可能仍存在；不能据此宣称所有限制已解决。准确写出 DS Bot 已改变的承载路径，并重新界定剩余影响 |
| F11 · 小边界 | [记忆分层](features/context/2026-11-09-memory-layers.md)说每次最多改五分之一；[memory-tidy.js](../ds-bot/src/host/memory-tidy.js)非到期条目预算为 `max(1,floor(n/5))`，1～4 条时可改 1 条；[头像库](features/team/2026-10-23-avatar-library.md)概括转 WebP，[avatar-library.js](../ds-bot/src/client/avatar-library.js)允许 PNG 回退 | 这些不构成整体功能缺失，但绝对化描述应注明例外；本次仅静态核对，未运行图片或记忆整理界面 |
| F12 · IM 用语 | [IM 设计](features/capabilities/2026-11-04-im.md)“不经过 DSH 自己的会话”容易误解；[im/index.js](../ds-bot/src/host/im/index.js)把已绑定目标交 `rt.sendUser`，附件也绑定实际 Bot／群 Session | 可解释为“不额外建立一套独立 IM 会话”，不能理解成 Bot 绕过 DSH 运行。正文需要明确实际会话所有权；本次未连接真实 IM 平台 |

## 4. 41 份设计逐份对照

每行只对该行列出的主路径负责。没有发现明确差异的行仍需要相应运行场景验证；外部 API、DSH UI 能力和真实模型行为尤其不能仅凭静态代码标成验收通过。

### 4.1 成员与身份：6 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [角色权限](features/team/2026-10-07-roles-and-permissions.md) | [permissions.js](../ds-bot/src/host/permissions.js)、roster 的群变更检查；用户／Main／管理员分权 | 存在差异：权限主机制有依据，普通 Bot @ 派工条款见 F01 |
| [Bot 运行](features/team/2026-10-10-bot-runtime.md) | [models.js](../ds-bot/src/host/models.js)、roster、folders；创建模型、思考与目录配置 | 存在差异：F01、F05；预设与真实宿主生效未重测 |
| [头像库](features/team/2026-10-23-avatar-library.md) | [avatar-library.js](../ds-bot/src/host/avatar-library.js)与客户端同名模块；内容去重、500 上限、批次 20、列表最多 48 | 存在小差异：PNG 回退见 F11；导入交互未重测 |
| [隐私 Bot](features/team/2026-10-27-private-bots.md) | [privacy.js](../ds-bot/src/host/privacy.js)的路径／会话检查、禁止入群和保留归档保护 | 边界待补：CLI 自带工具见 F09，未作攻击面全审计 |
| [批量换模型](features/team/2026-11-13-bot-models.md) | [bot-model-batch.js](../ds-bot/src/client/bot-model-batch.js)；逐个更新，跳过 CLI／不可用项，单项失败继续 | 主路径对应；没有运行真实批量更换 |
| [并行会话](features/team/2026-11-13-parallel-sessions.md) | [threads.js](../ds-bot/src/host/threads.js)、parts、read-only-dock；独立链、切换与停止实际会话 | 存在沿革差异：物理存储见 F06；前台切换不等于停止后台 |

### 4.2 群聊与协作：7 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [群聊](features/collaboration/2026-10-07-group-chat.md) | [groups.js](../ds-bot/src/host/groups.js)的 openingCall、group_relay、成员本群会话 | 存在差异：F01；用户点名与 Bot 展示文字须分开 |
| [Bot 交接](features/collaboration/2026-10-16-bot-handoffs.md) | [requests.js](../ds-bot/src/host/requests.js)、work-protocol、task-routing；等待、回传和身份 | 存在差异：旧群 @／message_bot 等价说明见 F01，物理保存见 F06 |
| [群 Goal](features/collaboration/2026-11-01-group-goal.md) | [goals.js](../ds-bot/src/host/goals.js)与 groups.memberTurn／callFrom；阶段、空闲提醒与当前轮次点名 | 主路径对应；Goal 当前轮次 @ 调用用例通过，普通群帖子不等价，见 F01；真实模型全程未重测 |
| [共享待办](features/collaboration/2026-11-10-group-todos.md) | [tools.js](../ds-bot/src/host/tools.js) group_todo；100 条、200 字、ID 前缀及勾选 | 主路径对应；勾选不是项目终验 |
| [消息账本](features/collaboration/2026-11-10-message-ledger.md) | [ledger.js](../ds-bot/src/host/ledger.js)、delivery、groups；追加全文、范围／锚点、投递证据 | 主路径对应；热状态的物理保存见 F06，异常恢复未全量重放 |
| [群改动](features/collaboration/2026-11-12-group-changes.md) | [changes.js](../ds-bot/src/host/changes.js)；workspace/changes、当前轮次快照、变更入口 | 主路径对应；依赖宿主 workspaceChanges，未做真实改动面板验证 |
| [成员任务面板](features/collaboration/2026-11-12-group-task-board.md) | [tasks.js](../ds-bot/src/host/tasks.js)；成员显式登记、状态和删除列表 | 存在沿革差异：F06；删除列表不等于停止执行 |

### 4.3 项目任务与角色：3 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [项目派工](features/tasks/2026-11-19-project-task-dispatch.md) | [project-tasks.js](../ds-bot/src/host/project-tasks.js)、project-plan、project-assistant、project-lifecycle | 存在重要差异：F03；部分段落是旧卡协议，不能作为新卡合同 |
| [多角色需求](features/tasks/2026-11-30-group-roles-and-prompts-requirements.md) | [task-role-plugins.js](../ds-bot/src/host/task-role-plugins.js)、team-storage/project-roles、members-section、task-role-settings；定义／Prompt／分配／快照 | 主路径对应；读取旧配置、权限、工具 guard 和全部并发场景本次未重跑，历史实施记录不等于本次验收 |
| [生命周期与角色 Plan](features/tasks/2026-11-30-task-lifecycle-role-plugins.md) | [project-lifecycle.js](../ds-bot/src/host/project-lifecycle.js)、project-lifecycle-actions、project-progress、project-integration；五阶段、问题与正式回执 | 主路径对应；集成自动检查的实际范围见 F04，不据此推定完整业务回归或原 Plan 全部 V 场景通过 |

### 4.4 上下文与记忆：3 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [上下文与记忆](features/context/2026-10-09-context-and-memory.md) | [steward.js](../ds-bot/src/host/steward.js)、parts、memory-entries | 存在差异：阈值、容量、新段入口见 F02 |
| [记忆恢复](features/context/2026-11-01-memory-restore.md) | [memory.js](../ds-bot/src/host/memory.js)的 memoryHistory／memoryRestore；作用域、日志分页、逆操作和原文匹配 | 主路径对应；没有打开用户记忆或重放真实日志 |
| [记忆分层](features/context/2026-11-09-memory-layers.md) | [memory-entries.js](../ds-bot/src/host/memory-entries.js)、memory-tidy；分层容量、pin、到期和整理预算 | 存在小差异：少量条目的五分之一例外见 F11 |

### 4.5 执行能力：10 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [浏览器与密钥旧总览](features/capabilities/2026-10-08-browser-and-secrets.md) | [browser-plugins.js](../ds-bot/src/host/browser-plugins.js)、secrets、connectors/index；只读浏览与可配置后端、密钥保存 | 边界待补：是早期总览，已注明新后端接替；不能再从旧 GitHub 专用接口或 state.json 推出现状，见 F06 |
| [浏览器插件](features/capabilities/2026-10-21-browser-plugins.md) | [browser-plugins.js](../ds-bot/src/host/browser-plugins.js)、browser/mount；团队后端、每 Bot profile、操作授权和 handoff | 主路径对应；未启动浏览器或验证每种后端的真实下载／上传 |
| [Office](features/capabilities/2026-10-27-office-documents.md) | [office-skills.js](../ds-bot/src/host/office-skills.js)、[office/cli.js](../ds-bot/src/office/cli.js)；条件注入、路由与命令／退出码 | 主路径对应；不等于所有 Office 格式编辑或外部软件兼容通过 |
| [电脑操控](features/capabilities/2026-11-04-computer-use.md) | [computer/index.js](../ds-bot/src/host/computer/index.js)、catalog、leases；四级权限、保护应用、60 秒租约 | 主路径对应；未操作用户应用，真实 CUA 服务依赖另验 |
| [连接器](features/capabilities/2026-11-04-connectors.md) | [connectors/index.js](../ds-bot/src/host/connectors/index.js)、oauth、gateway；目录、OAuth、nonce 网关、401 刷新 | 存在 UI 差异：F08；认证安全全审计和远端连通不在已验证范围 |
| [IM](features/capabilities/2026-11-04-im.md) | [im/index.js](../ds-bot/src/host/im/index.js)、平台适配；配对、目标绑定、来源回传及 sendUser | 边界待补：会话表述见 F12；平台接入不等于平台已授权可用 |
| [本地 CLI](features/capabilities/2026-11-04-local-agents.md) | [local-agents/adapter.js](../ds-bot/src/host/local-agents/adapter.js)、codex／claude／acp、mcp；CLI 进程与 DSH 会话桥 | 主路径对应；发现会启动短时探测进程，不等于开启模型工作会话；未逐 CLI 实际运行 |
| [密钥加密](features/capabilities/2026-11-12-encrypted-secrets.md) | [secrets-crypto.js](../ds-bot/src/host/secrets-crypto.js)、secrets；scrypt、AES-256-GCM、口令和锁定模式 | 主路径对应；不是密码学审计或用户旧密钥迁移验收 |
| [搜索摘要](features/capabilities/2026-11-14-search-summaries.md) | [web-search.js](../ds-bot/web-search.js)；summary 字段、路由原点、HTTPS 与 Search API 计划 | 主路径对应；未发收费搜索请求，远端支持不能由本地定义推断 |
| [GPT 快速模式](features/capabilities/2026-11-26-gpt-fast-mode.md) | [model-fast.js](../ds-bot/src/host/model-fast.js)；OpenAI 协议、GPT 选择、loopback 与 service_tier 改写 | 主路径对应；未核对供应商计费或远端是否接受 fast |

### 4.6 界面与阅读：7 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [长消息](features/interface/2026-10-16-long-messages.md) | [constants.js](../ds-bot/src/host/constants.js)、client/fold、paste-card；2,000 热摘要、20,000 内联、200,000 展示、1,500 粘贴阈值 | 主行为有依据；物理 state.json 描述见 F06，附件与宿主实际渲染未重测 |
| [Widget 视图](features/interface/2026-10-20-widget-views.md) | [tools.js](../ds-bot/src/host/tools.js) show_view、client/widget-cell、deep-view 依赖；校验、待答与回注 | 存在差异：IM 群例外见 F07；deep-view 全组件／沙箱未做安全和交互全验 |
| [侧边对话](features/interface/2026-10-21-btw.md) | [side.js](../ds-bot/src/host/side.js)、btw、client/side-chat；新快照、完成问答对、不派工具、独立文件 | 主路径对应；真实路由缓存命中和成本本轮未测 |
| [消息布局与思考](features/interface/2026-10-22-message-layout.md) | [channel.js](../ds-bot/src/host/channel.js) prefs、client/settings／cells／styles；宽度、思考开关、140px／全文 | 主路径对应；本次没有重新验收视觉、滚动和所有设备布局 |
| [侧边栏分组](features/interface/2026-11-04-sidebar-sections.md) | [roster.js](../ds-bot/src/host/roster.js)、client/sidebar；sectionId、首 Main 例外、分组保存／删除 | 存在沿革差异：分组物理保存见 F06；拖动、动画和窄栏未逐项运行 |
| [斜杠菜单](features/interface/2026-11-13-bot-slash-commands.md) | [agent-commands.js](../ds-bot/src/host/agent-commands.js)、client/command-actions；作用域同名遮蔽与开关 | 主路径对应；菜单行仍存在，不能解释成按会话删除宿主命令 |
| [长回复阅读](features/interface/2026-11-13-long-reply-reading.md) | [client/reading.js](../ds-bot/src/client/reading.js)；h1～h4 过滤、96px 尾部、胶囊与滚动计算 | 主路径对应；未在真实聊天滚动区复测观察器与键盘交互 |

### 4.7 工程与持久化：5 份

| 设计 | 本次核对的代码与主行为 | 结果 |
| --- | --- | --- |
| [DSH 让步](features/engineering/2026-10-13-dsh-concessions.md) | [groups.js](../ds-bot/src/host/groups.js) relay 与账本范围、channel 取行 | 存在差异：C1／C12 影响描述见 F10；其他宿主限制没有逐项复测 |
| [AGENTS 更新建议](features/engineering/2026-10-27-agents-md-upkeep.md) | [learning.js](../ds-bot/src/host/learning.js)；1～3 处提议、用户同意后应用、原文／hash 检查 | 主路径对应；没有修改项目 AGENTS 或真实文件批准状态 |
| [按群拆库](features/engineering/2026-11-19-team-sqlite-storage.md) | [team-storage/split.js](../ds-bot/src/host/team-storage/split.js)、split-schema、member-settings；目录键、分库、配置继承与事务 | 主路径对应；历史版本与完整当前模型分开，见 F06；本次 DDL 不替代真实迁移演练 |
| [异步 dev 集成](features/engineering/2026-11-21-async-dev-integration.md) | [project-integration.js](../ds-bot/src/host/project-integration.js)与 project-lifecycle；操作意图、授权、合并与阶段回执 | 原方案未完整对应：F04 |
| [本机后门](features/engineering/2026-11-26-backdoor.md) | [local-operator.js](../ds-bot/src/host/local-operator.js)；Unix socket、严格字段、十个现行白名单入口和受限投影 | 主路径对应；原文首版五项后的新增记录有区分；未调用日用管理 socket |

## 5. 当前导览复核与阅读顺序

| 当前正文 | 本轮复核结果与边界 |
| --- | --- |
| [项目现状](project-understanding.md) | Bot／群／任务卡／Session 的区分、五阶段和新旧卡分界有源码依据。发展建议保留建议身份；新增本次差异入口 |
| [功能导航](features/README.md) | 主入口与状态归属对应；补上本对照及 Bot @ 的两条实际路径，原列表不冒充逐项验收 |
| [运行流程](runtime-flows.md) | 新卡先保存再投递、送达与开工分别记、正式回执派生完成的主链对应；补明本地集成内置检查仅 diff-check |
| [数据库设计](database-design.md) | 与当前 DDL、编解码分工、版本及拆库拓扑对应；复用同一代码基线下的结构检查 |
| [字段字典](database-tables.md) | 从当前 DDL 执行结果生成的 28 表／341 列，不手工重猜；JSON 扩展与跨库关系仍需业务层解释 |
| [代码结构](code-structure.md) | 依据实际装配和文件路径；大模块分工是阅读入口，不是承诺函数互不交叉 |

[目录规范](architecture.md)属于文件归属规则，不能通过运行测试“证明有效”；本轮检查的是其路径和事实说明与仓库相符。现有业务代码不因目录整理自动搬迁。

阅读时先看项目现状、功能导航和运行流程，再进入详细设计；遇到本页已列出的旧条款，按代码事实理解现状。对于 F01、F04、F05 等代码缺口或方向取舍，应后续单独实施和验证，不能靠把文档改成代码现状就宣称业务问题解决。

## 6. 实际执行证据与未验证项

- [针对性测试输出](../.trellis/tasks/12-01-project-documentation-audit/evidence/semantic-targeted-tests.tap)：14 个群展示／点名用例和 1 个已有缺 key 默认回退用例通过。Node 另计一项 steward 文件级成功，共报告 16 项、0 失败；没有把该文件级记录算作 steward 具体用例通过。测试桩有 workspaceRegistry／工具注册能力不足的 warn，未作为真实宿主能力验证。
- [三个模块反例结果](../.trellis/tasks/12-01-project-documentation-audit/evidence/semantic-probes.json)：直接调用实际模块，确认 380,000 上限、团队缺 key 首选的创建回退例外，以及主卡完成不自动完成子卡。脚本为 [semantic-probes.mjs](../.trellis/tasks/12-01-project-documentation-audit/semantic-probes.mjs)，只使用假目录与内存对象。
- [Goal 当前轮次点名测试](../.trellis/tasks/12-01-project-documentation-audit/evidence/goal-routing-test.tap)：`the goal tracks tasks as the admin calls and members answer` 1 项通过，证明该测试宿主中管理员正常最终回复的 @ 仍会调用成员；据此修正 F01 的初查概括。它使用模拟会话事件，不是日用真实模型验收。
- 数据库、原文迁移、链接与图解的既有检查详见[任务回执](../.trellis/tasks/12-01-project-documentation-audit/report.md)。本页新增图另行渲染、自读并记录；结构检查与语义对照分别判断。
- 本次没有运行全仓回归，没有启动 Desktop／Web，没有连接 IM／浏览器后端／MCP 外部账号，没有调用真实模型或执行 Git 集成。没有对用户日用任务、密钥、模型和安装做写入。
- 41 份设计的原始正文、元数据和历史记录继续保留；本轮把发现和核实边界写到同一份对照，不伪造旧记录的用户审查或当前验收结论。
