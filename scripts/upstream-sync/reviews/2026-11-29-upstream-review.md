---
id: "dsbot-source-scripts-upstream-sync-reviews-2026-11-29-upstream-review"
type: "verification-report"
title: "2026-11-29 上游更新查看记录"
status: "draft"
parent: "dsbot-docs-tasks"
---
# 2026-11-29 上游更新查看记录

记录时区：Asia/Taipei。远端核对时间：2026-11-29 08:42:33 +08:00。

本轮范围是查看更新与重点方案对比，不是 121 项完整同步、代码采用或安装。以下重点表的状态均为**建议状态**；未实施项不记为“采用”。共享 SQLite 的当前 PR 状态与用户“不需要”选择保持原值。

## 来源、覆盖与版本

- 来源：[Fei-Craft/DS-Bot](https://github.com/Fei-Craft/DS-Bot) 的 dev，仓库 ID 1409013846；迁名前为 Fei2411/DS-Bot，下次仍使用 `https://github.com/Fei-Craft/DS-Bot.git`。
- 台账完整终点：`cc46d679af85eeba76855fc56c57785582ec1b1a`，提交时间 2026-11-26 15:10:44 +08:00。
- 本次固定远端终点：`09390612391c17e9aa82b68bee039c990a5c035e`，提交时间 2026-11-29 04:03:30 +08:00，[固定版本](https://github.com/Fei-Craft/DS-Bot/tree/09390612391c17e9aa82b68bee039c990a5c035e)。
- 第一父链新增 **121 个合并 PR、0 个直接提交**；总 Git 提交数 850 含侧分支内部提交，不是 PR 数。末端是 [#2533](https://github.com/Fei-Craft/DS-Bot/pull/2533)，PR 号不等于合并顺序。
- [0.4.0](https://github.com/Fei-Craft/DS-Bot/releases/tag/v0.4.0)、[0.4.1](https://github.com/Fei-Craft/DS-Bot/releases/tag/v0.4.1) 发布于 11 月 27 日，[0.4.2](https://github.com/Fei-Craft/DS-Bot/releases/tag/v0.4.2) 发布于 11 月 28 日。以本次远端 dev 为准的清单还包含发布后的修复，不能全部称为 0.4.2 已发布内容。
- 完整台账仍有 315 个 PR；本轮仅更新远端观察元数据，管理页应提示 121 项未完整同步。未推进完整终点，没有把本报告中的重点评估冒充所有新增项均已完成分析。

## 本地基线与保护范围

本次专用分支 `chore/upstream-review-1129`，工作树 `<repo>/.worktrees/chore%2Fupstream-review-1129`，基线 `39e3cdcb`。主工作区仍是 dev，存在其他任务的暂存/未暂存源码与规格变更；本轮不搬入、不暂存、不覆盖、不合并这些内容。功能差异判断同时参考当时主目录实际文件，但这些在途改动未成为本批候选代码。

已核对的重要本地事实：团队状态已经使用拆分 SQLite；chat-index/usage 存在打开完成后的防护但缺少此次前置 disposed 门禁；mailView 未返回 offFor；本地 CLI adapter 仍有 10 分钟空闲计时；本地缺少上游 coordination-db.js、dsh-adapter.js、inbox.js、web-fetch.js 和 code-mode 独立入口。模块不存在不等于本地完全没有同类能力，也不单独证明代码冲突。

## 上游相关方案：社区新增功能与设计方向

| 方向 | 用途与场景 | 上游实现阶段及限制 | 本地判断 |
| --- | --- | --- | --- |
| [统一协作内核 #2346](https://github.com/Fei-Craft/DS-Bot/pull/2346) | A 派活给 B，B 再询问/答复，重启后知道工作执行到哪里，避免重复工具副作用。 | 已合入本次 dev；明确替代 #2271。五表协调状态机，冷读恢复失败时可见暂停，不盲目重放。上游 PR 的自动测试声明不是本地验证证据。 | 价值最高，需整体适配本地卡片/轮次/并行会话，不能仅换数据库。 |
| [统一待处理收件箱 #2307](https://github.com/Fei-Craft/DS-Bot/pull/2307) | 把多个 Bot/群里等待审批、答复、修复的事集中处理。 | 已合入；从既有状态派生，不新建持久任务；#2369 后续补整理与闪动修复。 | 可与现有项目工作台共存，但要纳入项目验收与轮次归属，防重复待办。 |
| [每 Bot Agent 预设 #1055](https://github.com/Fei-Craft/DS-Bot/pull/1055) | 给代码 Bot 和普通助理不同的工具/提示组合。 | 已合入；用户专属设置，校验 Bot 身份不被覆盖，运行中修改等空闲换段。 | 适配时必须涵盖本地并行会话，保留项目权限。 |
| [同 CLI 多账号 #2189](https://github.com/Fei-Craft/DS-Bot/pull/2189) | 两个 Bot 分别使用两个 Claude/Codex 账号。 | 已合入；目前有明确目录隔离依据的是 Claude/Codex，配置隔离不代表所有 CLI 都已支持。 | 用户可感知价值高，需账号→路由→进程→模型缓存整链隔离。 |
| [可选 Code Mode #1818](https://github.com/Fei-Craft/DS-Bot/pull/1818) | 一段程序批量做文件/搜索/shell，只返回筛选后的摘要。 | 已合入；默认关闭，需公开 PTC 能力，hybrid 保留团队工具原生调用；未证明比标准模式普遍更省。 | 作为后续可选增强，不抢可靠性修复的优先级。 |
| [自动网页读取 #2421](https://github.com/Fei-Craft/DS-Bot/pull/2421) | 直接抓取失败或正文依赖 JS 时，用隔离浏览器尝试读取。 | 已合入；保留跳转 SSRF 防护，不带用户登录 Cookie，不解决验证码。 | 插件可评估非 App 路径，禁止接入独立 App 的隐藏 Electron IPC。 |
| [主题与外观 #2298](https://github.com/Fei-Craft/DS-Bot/pull/2298)、[头像动效 #2230](https://github.com/Fei-Craft/DS-Bot/pull/2230) | 主题可由两色或 VS Code 主题生成；头像表达思考、等待等状态。 | 已合入；自定义 CSS 做安全清理，头像动态模型按需创建。 | 主题安全路径有实际价值；新视觉表现需要遵守本地现有 UI，优先级低于执行可靠性。 |
| [流式/长会话性能 #2302](https://github.com/Fei-Craft/DS-Bot/pull/2302)、[#2481](https://github.com/Fei-Craft/DS-Bot/pull/2481)、[#2483](https://github.com/Fei-Craft/DS-Bot/pull/2483) | 长回答输出时减少重复解析，长群聊与图片减少缓存/监听器成本。 | 已合入；混合 App/插件内容，按各自实际渲染路径评估。 | 插件性能部分值得成组适配；不能整包引入 App。 |

## 重点 PR 建议，未实施

权重为 1–10 的本地采用优先级判断，没有自动公式；9–10 为关键可靠性/核心流程，7–8 为重要修复/增强，5–6 为常规体验，1–2 为低相关/排除范围。高分不表示可以直接套用。暂缓表示整条本地适用路径尚未完成或验证，不表示功能没价值，也不表示已经证实存在代码冲突。

本表阅读了 31 个重点 PR 的来源正文，并对关键本地路径做抽查；不是剩余 90 个 PR 的完整状态评审。按建议状态与权重排序。

| PR | 建议状态 | 权重 | 功能作用与例子 | 原因类型 | 实际差异与采用范围 | 解决方式与通过条件 |
| --- | --- | ---: | --- | --- | --- | --- |
| [#2346](https://github.com/Fei-Craft/DS-Bot/pull/2346) | 暂缓 | 10 | 协作内核 v2：把 Bot 委托、后台任务、群聊与 API 工作统一到可恢复的调度状态机；重启后辨认已投递、已执行与待核实，避免重复副作用。 | 设计差异、依赖缺失、验证缺口 | 上游新增 coordination-db.js / dsh-adapter.js，以 works/calls/inbox/waits/ready 五表记录协调关系。本地没有这两模块；团队状态已拆为 catalog.sqlite、bots.sqlite 与各群文件，并有项目卡、执行轮次和并行会话。两种 SQLite 用途不同，不能直接覆盖。 | 以 #2346 替代较早 #2271 的方案作为当前参考；保持本地会话与项目验收语义，建立工作与卡片/轮次的明确映射，整组验证委托→追问→答复→取消→重启恢复。禁止仅引入数据库。 |
| [#2351](https://github.com/Fei-Craft/DS-Bot/pull/2351) | 暂缓 | 9 | 电脑控制审批正确使用宿主提供的选项；持久授权绑定真实应用标识，解决点了允许仍被拒绝及名称识别不可靠。 | 设计差异、验证缺口 | 本地 computer/index.js 已记录 bundleId，但仍存在 name-only grant 学习身份的路径；仅有 bundleId 字段不能证明与上游等价。 | 核对 DSH 公开审批选项和 provider identity，验证仅一次、始终、撤销、无应用 ID 的会话授权，以及同名不同应用隔离；保留本地 Bot/群/项目权限归属。 |
| [#2411](https://github.com/Fei-Craft/DS-Bot/pull/2411) | 暂缓 | 9 | 卸载/退出时阻止聊天索引和用量数据库在异步打开后继续创建或访问，避免句柄泄漏和已关闭数据库错误。 | 验证缺口 | 本地 chat-index.js 和 usage.js 已有打开完成后的身份检查，但没有上游新增的 disposed 前置门禁和完整等待清理；不是本地完全没有防护。修复针对 chat-index.sqlite / usage.sqlite，不迁移团队业务库。 | 分别覆盖打开中卸载、读历史中卸载、重复关闭；确认关闭后不再 mkdir/open/read，正常检索和用量统计仍可用。虽然问题由 Windows 测试暴露，生命周期部分同样适用 macOS。 |
| [#2424](https://github.com/Fei-Craft/DS-Bot/pull/2424) | 暂缓 | 9 | Bot 连续工具报错、重复调用或反复换段时自动可见暂停，用户可继续；避免失控循环。 | 设计差异、验证缺口 | 上游有连续 8 次全错误、12 次相同调用、6 次交替循环等门槛，并限制连续自动换段；本地暂停/继续与项目执行轮次有关。 | 与本地暂停状态、错误重试和项目卡恢复一并适配；验证健康长任务不被误停，暂停后排队消息不偷偷唤醒，继续回到原任务。 |
| [#2536](https://github.com/Fei-Craft/DS-Bot/pull/2536) | 暂缓 | 9 | ACP 本地 Agent 跑长工具时不再被普通 10 分钟静默超时误杀；活动工具另有 60 分钟静默上限。 | 验证缺口 | 本地 adapter.js 仍有 IDLE_CLOSE_MS=10 分钟；尚无上游的活动工具生命周期处理。需要区分无输出与工具仍运行。 | 跟踪活动 tool ID 和结束状态，验证超过 10 分钟的构建、正常空闲、Stop、迟到事件和进程回收；不能只把所有请求的超时一律调大。 |
| [#1055](https://github.com/Fei-Craft/DS-Bot/pull/1055) | 暂缓 | 8 | 为不同 Bot 选择不同 DSH Agent 预设，给代码 Bot 与普通助理不同工具/提示组合。 | 设计差异、验证缺口 | 上游校验预设不会覆盖 Bot 身份，用户才可修改，空闲时换段。本地保留同 Bot 多个并行会话，必须逐会话应用而不删会话。 | 验证创建、复制、私聊/群/并行会话、运行中修改、预设移除、换段失败与重启恢复，保留本地权限和项目关联。 |
| [#2189](https://github.com/Fei-Craft/DS-Bot/pull/2189) | 暂缓 | 8 | 同一 CLI 配多个独立账号，Bot 可分别选择 local-<engine>@<profileId> 路由。 | 设计差异、验证缺口 | 上游已验证隔离的目录是 Claude 的 CLAUDE_CONFIG_DIR 与 Codex 的 CODEX_HOME；本地已有会话进程和模型路由定制。 | 连同登录探测、模型缓存、进程启动/重启与注销完整适配；两个账号并发验证配置和凭据互不串用，不用全局登录作为失败回退。 |
| [#2298](https://github.com/Fei-Craft/DS-Bot/pull/2298) | 暂缓 | 8 | 用户样式安全清理、两色生成主题、导入 VS Code JSONC 主题。 | 设计差异、验证缺口 | 混合安全与外观增强，涉及 theme-css.js / appearance.js；本地设置与主题已有定制，不能替换本地 UI。 | 保留现有入口，整体适配样式输入→清理→挂载→卸载和主题导入预览；阻止远程加载/导入，检查当前宿主是否支持公开 CSSOM 能力。 |
| [#2307](https://github.com/Fei-Craft/DS-Bot/pull/2307) | 暂缓 | 8 | 统一待处理入口：把多个 Bot/群里待审批、待答复、暂停和失败的事情汇总，点开可处理。 | 设计差异、依赖缺失、验证缺口 | 上游 inbox.js 从既有状态派生清单，不新建一套持久任务。本地缺少此模块，但已有项目待办与验收，不能创造第二套结案事实。 | 联同 #2369 整理/闪动修复评估；先补项目卡/轮次归属映射，再复用现有审批、回复和验收入口，防止同一事项重复计数或误结案。 |
| [#2336](https://github.com/Fei-Craft/DS-Bot/pull/2336) | 暂缓 | 8 | 模型返回畸形工具调用时重试提示真正生效，并避免 DSH 与 Bot 的重试预算叠加多发请求。 | 设计差异、验证缺口 | 与 #2327 的 Gemini MALFORMED_RESPONSE 识别配套。本地模型与重试逻辑也有改动，需按实际调用路径比较，不按相同函数名替换。 | 覆盖不同 stop reason、宿主先重试、Bot 后重试、重试预算 1，以及单轮提示只生效一次；保留项目错误回执和本地 CLI 禁止重放副作用的策略。 |
| [#2391](https://github.com/Fei-Craft/DS-Bot/pull/2391) | 暂缓 | 8 | 每个 Bot 的邮件开关关掉后不再反弹，也不覆盖其他 Bot 的关闭列表；实际邮件工具同步关闭/恢复。 | 验证缺口 | 本地 mailView 返回结构未包含 offFor 字段；上游还修复 Agent 作用域工具卸载和继承限制，不能只补一行返回值。 | 完整验证设置保存→刷新→Bot 工具可见性→执行拒绝/恢复，并检查两个 Bot 的开关互不覆盖。 |
| [#2403](https://github.com/Fei-Craft/DS-Bot/pull/2403) | 暂缓 | 8 | 兼容 DSH 服务注册方式，避免读取 uiSession.sessionStatus 抛错或插件注入等待卡死。 | 依赖差异、验证缺口 | 本地没有上游新 host-service.js；本项目固定 DSH 0.2.2-rc.5，不能照搬假设另一种服务注册方式的访问。 | 核对当前公开注入接口，将已有属性与 dotted service 的回退区分；用真实 DSH 插件启动、设置和状态读取验证，不修改宿主。 |
| [#2421](https://github.com/Fei-Craft/DS-Bot/pull/2421) | 暂缓 | 8 | 网页读取器先直接抓取，遇到挑战/空 JS 页面等再用隔离浏览器读取，提高网页正文获取成功率。 | 范围排除、依赖缺失、验证缺口 | 本地没有 web-fetch.js；上游 app 使用隐藏 Electron IPC，不能接入本地 DSH 插件。非 app 的 headless Chromium 路径需单独核对。 | 只依靠允许的公开能力，验证跳转的 SSRF 防护、编码、取消/并发及浏览器清理；不使用用户登录 Cookie，不承诺绕过验证码。 |
| [#2481](https://github.com/Fei-Craft/DS-Bot/pull/2481) | 暂缓 | 8 | 长回答流式输出时增量处理 Markdown 和数学公式，减少每个字符都重新解析整篇内容。 | 依赖缺失、验证缺口 | 是 #2302 后续性能路径；本地气泡、附件和项目消息布局有差异，app 实现不照搬。 | 以插件 Markdown 渲染链成组适配 #2302/#2481；覆盖未闭合代码块、公式、列表、标题、中文标点和输出完成后的最终渲染。 |
| [#2482](https://github.com/Fei-Craft/DS-Bot/pull/2482) | 暂缓 | 8 | 后台 fork/前台转后台保留提示缓存前缀与会话亲和性，隔离记忆缓存键并同步每轮用量。 | 依赖缺失、设计差异、验证缺口 | 依赖上游后台任务、fork、工具可见性和用量语义；本地并行会话与项目执行会改变 session/work 的归属。 | 放进协作内核整组评估，保持工具执行时的权限拒绝，不为命中缓存放开后台任务权限；验证真实缓存命中和正确用量，不能只检查字段存在。 |
| [#2483](https://github.com/Fei-Craft/DS-Bot/pull/2483) | 暂缓 | 8 | 长会话、图片缓存、群消息行和监听器的性能/资源回收改进。 | 范围排除、设计差异、验证缺口 | 混合 app、client、host；桌面独立 App 的滚动加载不能当成本地插件已可用，群聊与监听器部分仍相关。 | 按插件实际文件拆清适用范围，与本地群任务卡渲染核对；验证追加消息、图片 URL 回收、重复进出界面和监听器释放。 |
| [#2522](https://github.com/Fei-Craft/DS-Bot/pull/2522) | 暂缓 | 8 | 定时任务在自己的聊天中首次模型请求遇到瞬时网络/服务错误时重试，避免整次定时任务直接失败。 | 设计差异、验证缺口 | 上游只重试失败的模型请求，最多额外两次，不重跑整个定时 occurrence；还绑定 API run 的 turn。 | 与本地 schedule/API/项目轮次对应，验证网络失败可恢复、已执行工具不重复、用户取消不重试、其他轮次输出不串入本次结果。 |
| [#2531](https://github.com/Fei-Craft/DS-Bot/pull/2531) | 暂缓 | 8 | 电脑控制工具的 params 被模型生成为 JSON 字符串时，在验证前恢复为对象。 | 验证缺口 | 本地 computer/index.js 未见 normalizeCuaArguments；仅限 Bot 的 cua 工具，不能扩展为对所有工具宽松解析。 | 验证合法对象字符串、坏 JSON、数组/null/标量保持拒绝，以及转换后仍经过本地授权检查。 |
| [#2532](https://github.com/Fei-Craft/DS-Bot/pull/2532) | 暂缓 | 8 | Claude CLI 缺少最终 result 事件时仍能完成一轮，避免界面永远忙碌。 | 验证缺口 | 本地 claude.js 未见 include-partial/include-hook 与 turnFinished 相关实现；新旧 CLI 事件格式、hook、工具及压缩会影响结束判断。 | 覆盖正常 result、终态 assistant、工具未完成、max_tokens、stdout 排空、旧 CLI 参数回退与取消；结束通知只能发一次，仍保留 CLI 会话 ID。 |
| [#2540](https://github.com/Fei-Craft/DS-Bot/pull/2540) | 暂缓 | 8 | 隐私检查不再把 X-Api-Key 或 feat/api-foo 误当成受保护 API 文件，但继续阻止读取真实私有数据。 | 验证缺口 | 本地 privacy.js 没有上游 referencesApiFile 的边界识别函数；是否存在相同误拒绝仍需场景复现。 | 对比文件名、引号/转义/通配符拆接边界；既测试合法命令可执行，也测试受保护路径、密钥与协调库仍被拒绝。 |
| [#1074](https://github.com/Fei-Craft/DS-Bot/pull/1074) | 暂缓 | 7 | 群成员 present 的文件显示在该成员消息下，其他成员及汇总者也能知道交付文件。 | 设计差异、验证缺口 | 本地群消息按任务/轮次过滤；上游从群成员 Session 的 deliverables/presented 收集并随回复持久化。 | 适配到本地群卡与轮次，在换段、迟到回复、纯文件无文字和历史恢复时不丢文件、不串两个任务；保留路径权限检查。 |
| [#2091](https://github.com/Fei-Craft/DS-Bot/pull/2091) | 暂缓 | 7 | Bot 可用 create_group/update_group 设置群头像，并修复通过头像读取其他私有 Bot 图片的风险。 | 验证缺口 | 不是单纯新增 avatar 参数，还检查原始路径与 realpath 后的私有目录，防止符号链接绕过。 | 完整验证省略/空字符串/替换语义、私有图片与双向符号链接、create_bot/update_bot 共用 readAvatar 路径。 |
| [#2302](https://github.com/Fei-Craft/DS-Bot/pull/2302) | 暂缓 | 7 | 流式消息缓存不可变历史与已闭合 Markdown 块，缓解长对话越写越卡。 | 依赖缺失、设计差异、验证缺口 | 涉及插件 session-log.js/cells.js 与独立 App；后续 #2481 补全公式/尾段处理，不能孤立交付早期版本。 | 和 #2481 插件路径成组验证，保持语言切换、会话切换、历史修改正确刷新，不能只做缓存命中率测试。 |
| [#2326](https://github.com/Fei-Craft/DS-Bot/pull/2326) | 暂缓 | 7 | 修复插件快捷键注册和设置 ⌘K 弹窗焦点，避开 DSH 自带快捷键冲突。 | 依赖缺失、验证缺口 | 前置是 #2274 自定义快捷键；本地设置搜索与 #2028 适配已有历史，不能当成未做。 | 先查当前已注册命令，再对照 macOS Desktop/Web 的合法默认组合；验证搜索弹窗焦点、Esc、宿主快捷键和插件卸载。 |
| [#2516](https://github.com/Fei-Craft/DS-Bot/pull/2516) | 暂缓 | 7 | 联网搜索遇到 model_not_found/404/405 不再误认为 API 永久缺失，缩短不适用路由的冷却。 | 验证缺口 | 本地 web-search.js 未见 model_not_found 分类；上游将拒绝 30 分钟与真正端点缺失 24 小时分开。 | 分别模拟模型拒绝与真实端点 404，验证后续重试时机；该 PR 不包含完整的 profile searchApis 新功能。 |
| [#2533](https://github.com/Fei-Craft/DS-Bot/pull/2533) | 暂缓 | 7 | 普通 DSH 聊天选择本地 Agent 路由时也能处理 CLI 审批；丢失自定义预设按只读处理。 | 验证缺口 | 解决的是非 Bot 普通会话，Bot 仍走原有作用域工具，不能把这个 PR 当作所有 Bot 审批修复。 | 验证普通会话与 Bot 分流、只读 ACP 不支持时失败、缺失预设不回落默认高权限、审批顺序和取消。 |
| [#2539](https://github.com/Fei-Craft/DS-Bot/pull/2539) | 暂缓 | 7 | 清理已确认消费的派活结果文件，避免重启后保护标记残留导致文件一直不回收。 | 依赖缺失、设计差异、验证缺口 | 依赖协调提交/消费与文件引用的语义；本地派工/项目结果文件生命周期不同。 | 跟随协作恢复组适配；未提交结果必须保留，孤儿清扫不能删除刚被重试引用的文件，覆盖并发引用与重启。 |
| [#1818](https://github.com/Fei-Craft/DS-Bot/pull/1818) | 暂缓 | 6 | 可选 Code Mode 把文件、搜索和 shell 等调用编成一段程序，只回传摘要；默认关闭。 | 依赖缺失、设计差异、验证缺口 | 新 ds-bot/code-mode 通过公开 NativeToolExecutor/PtcExecutor；hybrid 中团队/项目工具仍应原生调用。本地无该入口。 | 不改 DSH 预设或私有文件；验证宿主 PTC 支持、工具权限/取消/日志、卸载恢复与本地项目工具隔离。上游基准并不证明它比标准模式普遍省 token。 |
| [#2399](https://github.com/Fei-Craft/DS-Bot/pull/2399) | 暂缓 | 6 | ChatGPT 订阅模型可选择推理强度，模型列表可明确表示不支持推理。 | 范围排除、验证缺口 | 登录模型来源在 app，插件 providers.js 的 reasoningEfforts 规范化仍相关；不能把 App 登录能力带入插件。 | 核对本地实际模型来源和 DSH 公开元数据；验证 omitted 保留、false 清除旧能力、不同模型强度选择。 |
| [#2342](https://github.com/Fei-Craft/DS-Bot/pull/2342) | 暂缓 | 5 | 升级后展示当前版本的离线更新说明，并能从关于页再次打开。 | 设计差异、验证缺口 | 上游版本说明包含独立 App 发布内容；本地版本和采用范围不同，不能直接展示上游版本号/全量功能。 | 以本地实际采用与安装版本生成内容，验证首次升级一次、重复打开、离线与当前语言；不把未采用功能写成可用。 |
| [#2408](https://github.com/Fei-Craft/DS-Bot/pull/2408) | 跳过 | 2 | 独立 App 的 ChatGPT 转发层保留缓存前缀、会话亲和请求头和加密推理内容。 | 范围排除 | 该 PR 的来源文件无 ds-bot/ 插件代码，主要是 app/src/chatgpt-relay.mjs。插件不拥有该转发层。 | 建议跳过本地 App 实现；只作为缓存设计参考。若插件实际遇到同类问题，先定位 DSH 公开模型路由边界，不修改宿主转发器。 |

## 下一批评估/适配建议

1. 先做生命周期、设置与本地 CLI 可靠性组：#2411、#2391、#2536、#2532。分别验证完整关闭、邮件开关和 CLI 轮次路径；不因文件少而跳过真实行为验证。
2. 再做权限与错误恢复组：#2351、#2531、#2533、#2336（配套 #2327）、#2522、#2540、#2516。先核对是否命中当前使用场景，保留本地项目/群/会话归属，不能合并不同权限语义。
3. 协作组单开完整候选：#2346 及 #2309/#2318/#2537/#2539 等恢复/结算改动需按终点代码去重对照；这里的关联表示应核对，不宣称它们全是硬前置。再考虑 #2482 缓存与 #2424 防失控的共同影响。保留本地并行会话、手动切换、项目卡和现有 UI。
4. 性能组按插件渲染链处理 #2302/#2481/#2483，之后评估 Inbox、预设、多账号、网页读取与 Code Mode。

独立 App、移动端、Docker 和仅服务 Windows/Linux 的项继续按既定排除范围评估。混合 PR 不能只按标题跳过，#2411 即是生命周期修复仍适用于 macOS 的例子。用户历史“不需要”选择不改变。

## 设计材料变化

本区间 docs/plans/ 共 22 个变更路径，4 个新增、18 个修改。设计文件名日期不是实际 PR 创建/合并时间。新增四篇分别说明 Bot 预设、可选代码模式、头像动效和统一收件箱；旧的协作、后台任务、群聊、API 文档更新为当前协调语义。下列是固定版本原文索引，非所有章节均已完成本地采用评审。

| 变更 | 固定版本设计原文 |
| --- | --- |
| 修改 | [docs/plans/2026-10-07-group-chat.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-07-group-chat.md) |
| 修改 | [docs/plans/2026-10-10-bot-runtime.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-10-bot-runtime.md) |
| 修改 | [docs/plans/2026-10-13-dsh-concessions.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-13-dsh-concessions.md) |
| 修改 | [docs/plans/2026-10-16-bot-handoffs.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-16-bot-handoffs.md) |
| 修改 | [docs/plans/2026-10-16-desktop-app.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-16-desktop-app.md) |
| 修改 | [docs/plans/2026-10-24-mobile-api.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-24-mobile-api.md) |
| 修改 | [docs/plans/2026-10-24-mobile-app.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-24-mobile-app.md) |
| 修改 | [docs/plans/2026-10-26-start-window.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-26-start-window.md) |
| 修改 | [docs/plans/2026-10-29-start-copy.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-10-29-start-copy.md) |
| 修改 | [docs/plans/2026-11-04-sidebar-sections.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-04-sidebar-sections.md) |
| 新增 | [docs/plans/2026-11-06-bot-presets.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-06-bot-presets.md) |
| 修改 | [docs/plans/2026-11-16-async-work.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-16-async-work.md) |
| 新增 | [docs/plans/2026-11-18-code-mode.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-18-code-mode.md) |
| 修改 | [docs/plans/2026-11-21-external-api.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-21-external-api.md) |
| 修改 | [docs/plans/2026-11-21-own-frontend.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-21-own-frontend.md) |
| 修改 | [docs/plans/2026-11-22-bot-plugins.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-22-bot-plugins.md) |
| 修改 | [docs/plans/2026-11-22-chatgpt-sign-in.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-22-chatgpt-sign-in.md) |
| 新增 | [docs/plans/2026-11-24-avatar-motion.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-24-avatar-motion.md) |
| 新增 | [docs/plans/2026-11-25-inbox.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-25-inbox.md) |
| 修改 | [docs/plans/2026-11-25-message-coordination.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-25-message-coordination.md) |
| 修改 | [docs/plans/2026-11-25-shortcuts.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/2026-11-25-shortcuts.md) |
| 修改 | [docs/plans/README.md](https://github.com/Fei-Craft/DS-Bot/blob/09390612391c17e9aa82b68bee039c990a5c035e/docs/plans/README.md) |

## 完整 121 项来源清单

此表仅保证固定区间的来源键、主线合并顺序与文件范围完整；没有把未深入阅读的条目填上猜测的作用、状态或权重。上面的 31 项是重点建议，另外 90 项尚待逐项评估。当前行序为第一父链合并顺序，不按 PR 编号或创建时间倒推。

| 序号 | PR | 来源标题 | 主线合并提交 | 文件数 |
| --- | --- | --- | --- | ---: |
| 1 | [#1055](https://github.com/Fei-Craft/DS-Bot/pull/1055) | feat: allow user-selected Agent presets per Bot | [82fdafbd](https://github.com/Fei-Craft/DS-Bot/commit/82fdafbd5beaba840f35077d410c594e78b8890d) | 34 |
| 2 | [#2302](https://github.com/Fei-Craft/DS-Bot/pull/2302) | perf(chat): memoize streaming history via WeakMap and split closed Markdown blocks | [a7a479f5](https://github.com/Fei-Craft/DS-Bot/commit/a7a479f583ae8db1d980f85228c8d9f6b26a6721) | 18 |
| 3 | [#2201](https://github.com/Fei-Craft/DS-Bot/pull/2201) | Pass authorized Bot secrets to Codex CLI | [a875a410](https://github.com/Fei-Craft/DS-Bot/commit/a875a410ca20d1250854b9e38f6cb67332095076) | 7 |
| 4 | [#2310](https://github.com/Fei-Craft/DS-Bot/pull/2310) | fix(telemetry): isolate consent toggles, fail-closed offline private sessions, and allowlist error fields | [a0aa7bf0](https://github.com/Fei-Craft/DS-Bot/commit/a0aa7bf0d2b0b9e42c42b65a777011bf4d5ad7cb) | 6 |
| 5 | [#2298](https://github.com/Fei-Craft/DS-Bot/pull/2298) | feat(appearance): sanitize user stylesheet via CSSOM, derive theme from 2 colors, import VS Code themes | [a34d550c](https://github.com/Fei-Craft/DS-Bot/commit/a34d550c5a78d9d47de83cc0701c5c2f6875c2cd) | 19 |
| 6 | [#2029](https://github.com/Fei-Craft/DS-Bot/pull/2029) | fix(sidebar): guard DM activity, surface handoffs, and scope section status | [cc945862](https://github.com/Fei-Craft/DS-Bot/commit/cc9458620691d13b2504ae31b52384efd2e14b4e) | 8 |
| 7 | [#2002](https://github.com/Fei-Craft/DS-Bot/pull/2002) | fix: apply a Bot's model again when its Session names a provider that is gone | [494d80fe](https://github.com/Fei-Craft/DS-Bot/commit/494d80fed9950e9fc24f19eb7ba0a1d1c35380a2) | 14 |
| 8 | [#2309](https://github.com/Fei-Craft/DS-Bot/pull/2309) | fix(bot-tasks): close remaining fg-handoff durability and IM flush gaps (#2180) | [c936651b](https://github.com/Fei-Craft/DS-Bot/commit/c936651b47ac5ece128810a5adda71c996e15ecf) | 7 |
| 9 | [#2118](https://github.com/Fei-Craft/DS-Bot/pull/2118) | fix(mobile,link,ds-bot): harden Android update/notifications lifecycle, fix races, cut unshipped FCM | [89001e8d](https://github.com/Fei-Craft/DS-Bot/commit/89001e8d4f4d7d02b7102c86dc7cee75c9c0ed1e) | 44 |
| 10 | [#2230](https://github.com/Fei-Craft/DS-Bot/pull/2230) | Rebuild Bot avatar motion on the characters' 3D models | [f11562b2](https://github.com/Fei-Craft/DS-Bot/commit/f11562b20a0c3bb13c329fff74c2719c34cc1129) | 35 |
| 11 | [#2189](https://github.com/Fei-Craft/DS-Bot/pull/2189) | feat(local-agents): add same-CLI account profiles and exact UTF-8 handoff budget | [6103f3ab](https://github.com/Fei-Craft/DS-Bot/commit/6103f3ab2cf7ddd75e5deca5e1658f2ad3ddf31e) | 21 |
| 12 | [#2214](https://github.com/Fei-Craft/DS-Bot/pull/2214) | feat(themes): add Celadon theme with bundled serif for Bot replies | [4f0794a2](https://github.com/Fei-Craft/DS-Bot/commit/4f0794a292499ae546a69b032297033ac9551d6a) | 26 |
| 13 | [#2326](https://github.com/Fei-Craft/DS-Bot/pull/2326) | fix(shortcuts): fix DSH plugin shortcut registration and Settings ⌘K modal focus | [a659b16b](https://github.com/Fei-Craft/DS-Bot/commit/a659b16bd72c436f72a62023d8dba5d7fc0c7cd8) | 8 |
| 14 | [#2318](https://github.com/Fei-Craft/DS-Bot/pull/2318) | fix(parts): flush existing in-memory handoff before clearing handoffPending | [ea30e0fd](https://github.com/Fei-Craft/DS-Bot/commit/ea30e0fd0f59636d64de4fcd1090f0d003dc63ef) | 2 |
| 15 | [#992](https://github.com/Fei-Craft/DS-Bot/pull/992) | Use DS Bot branding for the PWA | [7d1cbe73](https://github.com/Fei-Craft/DS-Bot/commit/7d1cbe73bf2cf14e8f77da1f7f242529d99fca84) | 12 |
| 16 | [#2327](https://github.com/Fei-Craft/DS-Bot/pull/2327) | fix(models): accept updated pi-ai Gemini MALFORMED_RESPONSE stop message | [47819588](https://github.com/Fei-Craft/DS-Bot/commit/47819588b168a627c97aa5a41d142546954954af) | 2 |
| 17 | [#2305](https://github.com/Fei-Craft/DS-Bot/pull/2305) | Avatar: show what a Bot is doing from motion alone | [6339ec93](https://github.com/Fei-Craft/DS-Bot/commit/6339ec93ee0a66e1afa99290d6586f00fa379383) | 17 |
| 18 | [#2003](https://github.com/Fei-Craft/DS-Bot/pull/2003) | fix(client): never bring back the text of a sent message as a draft | [9211b2f0](https://github.com/Fei-Craft/DS-Bot/commit/9211b2f076b077cb441200acdebd40e952341ec6) | 4 |
| 19 | [#2004](https://github.com/Fei-Craft/DS-Bot/pull/2004) | fix: give a Bot whose Session is gone a visible failure and a new session | [dcbb8328](https://github.com/Fei-Craft/DS-Bot/commit/dcbb83283428de8727149d20ce5e87843248053b) | 22 |
| 20 | [#1818](https://github.com/Fei-Craft/DS-Bot/pull/1818) | Add opt-in code-mode tool executor (hybrid run_code + compact SDK) | [57102b53](https://github.com/Fei-Craft/DS-Bot/commit/57102b5384b57ef8a541af521684786362f71c00) | 20 |
| 21 | [#2091](https://github.com/Fei-Craft/DS-Bot/pull/2091) | Let the group tools set a group photo | [275a8828](https://github.com/Fei-Craft/DS-Bot/commit/275a8828370266931d3c44940f68927576079e11) | 8 |
| 22 | [#2334](https://github.com/Fei-Craft/DS-Bot/pull/2334) | fix(mobile): one avatar badge at a time, so the Main Bot star no longer hides the "?" | [7fe10fc9](https://github.com/Fei-Craft/DS-Bot/commit/7fe10fc9a24e5fb36b4415449fbb3e196fec0f7a) | 6 |
| 23 | [#1927](https://github.com/Fei-Craft/DS-Bot/pull/1927) | fix(im): split a Slack section block at its 3000-character limit | [db4da19b](https://github.com/Fei-Craft/DS-Bot/commit/db4da19b32897092bfb692be7679cd27777c7d58) | 3 |
| 24 | [#2290](https://github.com/Fei-Craft/DS-Bot/pull/2290) | fix(im): do not cut an astral character when excerpting a chat line | [36fa958a](https://github.com/Fei-Craft/DS-Bot/commit/36fa958acbe9884946667d8f345ddab953d98cdc) | 2 |
| 25 | [#2331](https://github.com/Fei-Craft/DS-Bot/pull/2331) | Keep paired devices inside the team boundary | [3a6bc894](https://github.com/Fei-Craft/DS-Bot/commit/3a6bc8940951246bcf33b5fa4b4e9f9dd2151564) | 24 |
| 26 | [#2307](https://github.com/Fei-Craft/DS-Bot/pull/2307) | feat: unified Inbox for pending Bot and group items | [56d6285b](https://github.com/Fei-Craft/DS-Bot/commit/56d6285be50881772997f6d3ab1a980d5d9405bf) | 63 |
| 27 | [#1074](https://github.com/Fei-Craft/DS-Bot/pull/1074) | Show the files a member presents in a group under its message | [e68a64c3](https://github.com/Fei-Craft/DS-Bot/commit/e68a64c3aac5fa231063d512f4774f468b00dc58) | 23 |
| 28 | [#2281](https://github.com/Fei-Craft/DS-Bot/pull/2281) | Live Bot marks on the phone with the desktop's avatar motion | [8615b0ef](https://github.com/Fei-Craft/DS-Bot/commit/8615b0eff261b51273050faa9fddaf0237dc942d) | 29 |
| 29 | [#2340](https://github.com/Fei-Craft/DS-Bot/pull/2340) | fix(telemetry): sync telemetryPrompt live, block CI/smoke traffic, and allow real host error codes | [153975e2](https://github.com/Fei-Craft/DS-Bot/commit/153975e23acf7cf2955151f96417309f18848125) | 13 |
| 30 | [#2337](https://github.com/Fei-Craft/DS-Bot/pull/2337) | ci: speed up release builds, warm Android Gradle/ccache caches, and parallelize uploads | [d1f82c90](https://github.com/Fei-Craft/DS-Bot/commit/d1f82c900098bdba7ac689b8641a0fff5f1b148e) | 9 |
| 31 | [#2350](https://github.com/Fei-Craft/DS-Bot/pull/2350) | Fix sidebar group collapse/expand lag | [8d1071be](https://github.com/Fei-Craft/DS-Bot/commit/8d1071be1bda0ade590ab7a5f90a73017d9642b4) | 15 |
| 32 | [#2349](https://github.com/Fei-Craft/DS-Bot/pull/2349) | fix(groups): strip §N§ handle prefix when parsing group_relay results | [cceff643](https://github.com/Fei-Craft/DS-Bot/commit/cceff64399e15793b7838a1a8813d788f710c231) | 5 |
| 33 | [#2347](https://github.com/Fei-Craft/DS-Bot/pull/2347) | Unlink directory junctions before removing test fixtures on Windows | [ac70e193](https://github.com/Fei-Craft/DS-Bot/commit/ac70e193c836959de049327634d0617f5521830b) | 2 |
| 34 | [#2345](https://github.com/Fei-Craft/DS-Bot/pull/2345) | Fall back to default locations when locations.json is corrupt | [e18cea8b](https://github.com/Fei-Craft/DS-Bot/commit/e18cea8b84f6163301afdcc2daacbadcf905587e) | 6 |
| 35 | [#2342](https://github.com/Fei-Craft/DS-Bot/pull/2342) | Show in-app What's New dialog after upgrade and in About | [65e33b52](https://github.com/Fei-Craft/DS-Bot/commit/65e33b525010eb0f0f2fb0f48aca22c41e7a764c) | 49 |
| 36 | [#2329](https://github.com/Fei-Craft/DS-Bot/pull/2329) | Make dev CI reproducible and less flaky | [53148181](https://github.com/Fei-Craft/DS-Bot/commit/531481813e69fc72c68b1e6cd9dec22640e691da) | 34 |
| 37 | [#2360](https://github.com/Fei-Craft/DS-Bot/pull/2360) | ci: split heavy packaging from PR test gate and preserve approval on pure dev syncs | [cab8bf15](https://github.com/Fei-Craft/DS-Bot/commit/cab8bf15737c9acc542449a4a4f153188391c805) | 7 |
| 38 | [#2328](https://github.com/Fei-Craft/DS-Bot/pull/2328) | Resume terminal and session feeds after reconnects | [ae3be1f4](https://github.com/Fei-Craft/DS-Bot/commit/ae3be1f4db357fa8f81aaf74bc8cd51950b552de) | 23 |
| 39 | [#2330](https://github.com/Fei-Craft/DS-Bot/pull/2330) | feat(app): message rendering parity in own window (secrets, file refs, feedback, syntax & math) | [ffefe8d2](https://github.com/Fei-Craft/DS-Bot/commit/ffefe8d2c50aa1afe730c20cd34661c690b06886) | 45 |
| 40 | [#2332](https://github.com/Fei-Craft/DS-Bot/pull/2332) | feat(app): tool cards and approvals parity in the desktop window | [887d2ca2](https://github.com/Fei-Craft/DS-Bot/commit/887d2ca2862301835269e752cc5bb6ce939647c9) | 45 |
| 41 | [#2333](https://github.com/Fei-Craft/DS-Bot/pull/2333) | feat(app): composer and classic mode parity in the desktop window | [11008d6c](https://github.com/Fei-Craft/DS-Bot/commit/11008d6c71c01bb3c306b9575513fd6b48cdb9a2) | 37 |
| 42 | [#2368](https://github.com/Fei-Craft/DS-Bot/pull/2368) | fix(test,scan): remove IM runtime save delay races and redact extra-pattern matches | [7bb112c5](https://github.com/Fei-Craft/DS-Bot/commit/7bb112c52a67ba75aed544908d02eac573a23f34) | 4 |
| 43 | [#2369](https://github.com/Fei-Craft/DS-Bot/pull/2369) | fix(inbox): flatten batch triage cards, remove flicker motion, and use accent badge | [749ff4a1](https://github.com/Fei-Craft/DS-Bot/commit/749ff4a1a16196ae9b4b1d11cb2af46c9550522f) | 10 |
| 44 | [#2335](https://github.com/Fei-Craft/DS-Bot/pull/2335) | fix(app,client,host): narrow layout, Esc stack, plugin retry, file tree watch, Excel preview, and settings gaps (#2325) | [2ac83514](https://github.com/Fei-Craft/DS-Bot/commit/2ac835143c23f2ac00f7a6584705ad098df03224) | 60 |
| 45 | [#2371](https://github.com/Fei-Craft/DS-Bot/pull/2371) | feat(mobile): render show_view cards inline in chat with a jump reminder | [91fc639d](https://github.com/Fei-Craft/DS-Bot/commit/91fc639d3534286308d45dcdf0babbbf25d7ba41) | 18 |
| 46 | [#2370](https://github.com/Fei-Craft/DS-Bot/pull/2370) | fix(mobile): align avatar states, badges, activity types, and detail scroll pause | [a19cbdfe](https://github.com/Fei-Craft/DS-Bot/commit/a19cbdfeed51a4dc5af9a833e247cb6366e07a08) | 21 |
| 47 | [#2375](https://github.com/Fei-Craft/DS-Bot/pull/2375) | chore(themes): rename Celadon theme to Fei | [cdde5caa](https://github.com/Fei-Craft/DS-Bot/commit/cdde5caa7d6825ba5e5ed63d89e84b123461e227) | 18 |
| 48 | [#2378](https://github.com/Fei-Craft/DS-Bot/pull/2378) | chore: merge main into dev after v0.4.0 | [1d00e2cb](https://github.com/Fei-Craft/DS-Bot/commit/1d00e2cb2acca13a5effa6ead4ea6d7618b6319a) | 11 |
| 49 | [#2386](https://github.com/Fei-Craft/DS-Bot/pull/2386) | fix(app): hide non-Bot tool cards and compaction checkpoints in Bot DM mode | [f31e293a](https://github.com/Fei-Craft/DS-Bot/commit/f31e293ac14485520469164325f132927ffb9f44) | 4 |
| 50 | [#2388](https://github.com/Fei-Craft/DS-Bot/pull/2388) | fix(ds-bot): reveal move-to-background action on activity-row hover | [04418a44](https://github.com/Fei-Craft/DS-Bot/commit/04418a44622d53d48f6ad0f8ca45db69af9afb33) | 4 |
| 51 | [#2391](https://github.com/Fei-Craft/DS-Bot/pull/2391) | fix(connectors): return mail offFor in mailView and unmount off scoped tools | [24613840](https://github.com/Fei-Craft/DS-Bot/commit/24613840162d12bd902eb1c3cb4157d762c3f01a) | 6 |
| 52 | [#2393](https://github.com/Fei-Craft/DS-Bot/pull/2393) | fix(ds-bot): distinguish external browser plugins from sidebar browser control | [6655af8c](https://github.com/Fei-Craft/DS-Bot/commit/6655af8c316dc254307a626cacaaa3972c9a1508) | 21 |
| 53 | [#2396](https://github.com/Fei-Craft/DS-Bot/pull/2396) | chore: merge main (v0.4.1) back into dev | [14d4845a](https://github.com/Fei-Craft/DS-Bot/commit/14d4845acb6522b59a194f90417a9ecc9eb2a80b) | 10 |
| 54 | [#2392](https://github.com/Fei-Craft/DS-Bot/pull/2392) | feat(app): add macOS in-place self-updater for ad-hoc builds | [e03620e3](https://github.com/Fei-Craft/DS-Bot/commit/e03620e30e165f52fd8c7fee0476c18fda3cdcc2) | 10 |
| 55 | [#2398](https://github.com/Fei-Craft/DS-Bot/pull/2398) | chore(ds-bot): remove Ego Lite from built-in browser plugin catalog | [bead4f31](https://github.com/Fei-Craft/DS-Bot/commit/bead4f31e45d7e77fab5bc4a0372548075f4eeed) | 15 |
| 56 | [#2399](https://github.com/Fei-Craft/DS-Bot/pull/2399) | fix(chatgpt): expose selectable reasoning efforts for ChatGPT plan models | [47869928](https://github.com/Fei-Craft/DS-Bot/commit/478699281618ac2ebd0130ed2145c6e7cd401e3f) | 12 |
| 57 | [#2400](https://github.com/Fei-Craft/DS-Bot/pull/2400) | ci: move heavy cross-platform checks to dev Nightly and shard PR gate | [0e8358e4](https://github.com/Fei-Craft/DS-Bot/commit/0e8358e412d2957d9a9187d72eec590859a52a89) | 5 |
| 58 | [#2403](https://github.com/Fei-Craft/DS-Bot/pull/2403) | fix(client): fix uiSession.sessionStatus inject crash and add DSH plugin-host smoke test | [5b272b6b](https://github.com/Fei-Craft/DS-Bot/commit/5b272b6be5ffae781d4c8d51f99250eb79cdafe7) | 6 |
| 59 | [#2404](https://github.com/Fei-Craft/DS-Bot/pull/2404) | fix(test,host): eliminate Windows CI teardown, timer, and polling flakes | [0d62f2d7](https://github.com/Fei-Craft/DS-Bot/commit/0d62f2d79530acf5568597fba5ecc24d48df7fd7) | 11 |
| 60 | [#2408](https://github.com/Fei-Craft/DS-Bot/pull/2408) | fix(chatgpt): preserve prompt cache prefix, affinity headers, and encrypted reasoning | [500c785e](https://github.com/Fei-Craft/DS-Bot/commit/500c785e2028fe2ef100bb3a471337c86794cc8f) | 6 |
| 61 | [#2411](https://github.com/Fei-Craft/DS-Bot/pull/2411) | fix(host): prevent chat-index and usage SQLite reopen/leak during or after dispose | [7b308226](https://github.com/Fei-Craft/DS-Bot/commit/7b308226d286388a7b04d5db6aff49602be25124) | 4 |
| 62 | [#2401](https://github.com/Fei-Craft/DS-Bot/pull/2401) | chore(ci): shard Windows tests, add hotfix fast-lane, milestone gates, and release automation | [62dbee79](https://github.com/Fei-Craft/DS-Bot/commit/62dbee79ed6088b94a8beb4760dbd516d6fc2998) | 13 |
| 63 | [#2420](https://github.com/Fei-Craft/DS-Bot/pull/2420) | fix(client): stack narrow settings input and picker rows instead of squeezing labels | [d3b01b64](https://github.com/Fei-Craft/DS-Bot/commit/d3b01b641d7f1b2d5200270493cf6e5d15fc7ade) | 8 |
| 64 | [#2423](https://github.com/Fei-Craft/DS-Bot/pull/2423) | fix(app,ds-bot): keep top window drag strip active while modals are open | [22216faf](https://github.com/Fei-Craft/DS-Bot/commit/22216fafcdffbfa6c638d7fe36d6d16cb575dc37) | 7 |
| 65 | [#2426](https://github.com/Fei-Craft/DS-Bot/pull/2426) | fix(client,app): fix narrow switch-row clipping and missing border-box overflows | [a947a4f9](https://github.com/Fei-Craft/DS-Bot/commit/a947a4f97db9435d3808df1cef886c8c0e20bdbb) | 6 |
| 66 | [#2422](https://github.com/Fei-Craft/DS-Bot/pull/2422) | fix(app): stop focus stealing and composer input locks | [92b52fd1](https://github.com/Fei-Craft/DS-Bot/commit/92b52fd1fa8548fceed385d1cd49397120a949b2) | 10 |
| 67 | [#2421](https://github.com/Fei-Craft/DS-Bot/pull/2421) | feat(web-fetch): add auto fetch provider with isolated browser fallback | [4a06a41a](https://github.com/Fei-Craft/DS-Bot/commit/4a06a41ab335206ced0a9700739a5a414b20f817) | 13 |
| 68 | [#2424](https://github.com/Fei-Craft/DS-Bot/pull/2424) | fix(ds-bot): add visible pause guards for runaway loops and retries | [cc070ad4](https://github.com/Fei-Craft/DS-Bot/commit/cc070ad4fc6f76ae2caf87edc19e9973195628d4) | 21 |
| 69 | [#2431](https://github.com/Fei-Craft/DS-Bot/pull/2431) | fix(client): smooth critically-damped bot sidebar collapse and expand | [26c3e42e](https://github.com/Fei-Craft/DS-Bot/commit/26c3e42e08ee1dd628545a05c56b4fff3c2350ef) | 6 |
| 70 | [#2439](https://github.com/Fei-Craft/DS-Bot/pull/2439) | Fix desktop scheduled tasks entry and one-click enablement (#2418) | [05bde1a5](https://github.com/Fei-Craft/DS-Bot/commit/05bde1a5cc15e618514dc2a5246932f109637172) | 24 |
| 71 | [#2451](https://github.com/Fei-Craft/DS-Bot/pull/2451) | fix(shortcuts): unify desktop and plugin shortcut tables on Mod+Shift+B | [4a1f2acd](https://github.com/Fei-Craft/DS-Bot/commit/4a1f2acda4ab62c1f1dac8594e87fedb31ec8d0d) | 9 |
| 72 | [#2440](https://github.com/Fei-Craft/DS-Bot/pull/2440) | fix(app): keep macOS keychain off startup critical path and log step timings | [ccb727fd](https://github.com/Fei-Craft/DS-Bot/commit/ccb727fd2ccf53bbdae698cb886b8ef20a38c5fd) | 14 |
| 73 | [#2457](https://github.com/Fei-Craft/DS-Bot/pull/2457) | chore: merge main (v0.4.2) back into dev | [72d1820d](https://github.com/Fei-Craft/DS-Bot/commit/72d1820dca8f9ea899f49b1de34e69025315732d) | 10 |
| 74 | [#2443](https://github.com/Fei-Craft/DS-Bot/pull/2443) | fix(desktop): make live feed resumable and eliminate idle full re-reads | [ec5e2304](https://github.com/Fei-Craft/DS-Bot/commit/ec5e230424b4b316ffcfb58db0ef8ce35ab97635) | 23 |
| 75 | [#2446](https://github.com/Fei-Craft/DS-Bot/pull/2446) | Follow system language changes, sync window title, and persist main window bounds | [065310fd](https://github.com/Fei-Craft/DS-Bot/commit/065310fd32592c70ce5c58c29516f725bf75db1c) | 15 |
| 76 | [#2441](https://github.com/Fei-Craft/DS-Bot/pull/2441) | Clean up desktop engine settings, plugin blocklists, schema fallback, and ⌘K search | [617f0b68](https://github.com/Fei-Craft/DS-Bot/commit/617f0b68f5bb87295fd94ad217744aafc7fc7fd0) | 24 |
| 77 | [#2461](https://github.com/Fei-Craft/DS-Bot/pull/2461) | fix(ds-bot): fix top telemetry host errors in computer, capabilities, parts, and diagnostics | [d6992abe](https://github.com/Fei-Craft/DS-Bot/commit/d6992abe796d211ebfed672b30cc2c81d2d749f0) | 10 |
| 78 | [#2452](https://github.com/Fei-Craft/DS-Bot/pull/2452) | fix(client,app): remove DSH-private DOM/CSS dependencies from desktop UI (#2434) | [64d800a0](https://github.com/Fei-Craft/DS-Bot/commit/64d800a04a9e2db32e7828a486155b682bb818af) | 74 |
| 79 | [#2464](https://github.com/Fei-Craft/DS-Bot/pull/2464) | fix(client,app): hide DSH leading sidebar opener and narrow mobile menu when sidebar is open | [9e0390c9](https://github.com/Fei-Craft/DS-Bot/commit/9e0390c99d2dad93398a41f340eab7e89f6dace9) | 5 |
| 80 | [#2467](https://github.com/Fei-Craft/DS-Bot/pull/2467) | feat(app,ds-bot): surface custom/incompatible plugins and load local UI/theme plugins | [b6fc1e5c](https://github.com/Fei-Craft/DS-Bot/commit/b6fc1e5c9fdaf9def2e39cad6afe1eeed566a75d) | 27 |
| 81 | [#2470](https://github.com/Fei-Craft/DS-Bot/pull/2470) | fix(client): show animated Bot activity row for running DM background tasks | [e22131a9](https://github.com/Fei-Craft/DS-Bot/commit/e22131a95a8e9b1cd4bd9fec5f189366324a238e) | 11 |
| 82 | [#2448](https://github.com/Fei-Craft/DS-Bot/pull/2448) | fix(app): add view-contract test and complete desktop team face parity | [3999ec4b](https://github.com/Fei-Craft/DS-Bot/commit/3999ec4bad22ecf76f36970393b81ec8f9a85085) | 23 |
| 83 | [#2477](https://github.com/Fei-Craft/DS-Bot/pull/2477) | fix(app): serialize UI plugin sync queue and gate incompatible bundles | [edb37d0d](https://github.com/Fei-Craft/DS-Bot/commit/edb37d0dca325d1f527fc07fc898bd61cd492510) | 4 |
| 84 | [#2478](https://github.com/Fei-Craft/DS-Bot/pull/2478) | fix(app): decouple sent-confirm queue clearing from history dedup | [8c8ca9ac](https://github.com/Fei-Craft/DS-Bot/commit/8c8ca9acd269cb784fb71913d5399ab801c2b4c5) | 6 |
| 85 | [#2351](https://github.com/Fei-Craft/DS-Bot/pull/2351) | Fix computer-use grants saved under an empty key | [bade5d4b](https://github.com/Fei-Craft/DS-Bot/commit/bade5d4b821b856863f8620b7e2c80fc3fafbf75) | 4 |
| 86 | [#2482](https://github.com/Fei-Craft/DS-Bot/pull/2482) | fix(chatgpt): preserve forked KV cache prefix, isolate memory cache keys, and sync turn usage | [d4c3d52a](https://github.com/Fei-Craft/DS-Bot/commit/d4c3d52a74a3a9582b03f4f12d87be3c038ba7bf) | 26 |
| 87 | [#2346](https://github.com/Fei-Craft/DS-Bot/pull/2346) | feat(host): unify async coordination & messaging architecture (DS Bot v2) | [93efb016](https://github.com/Fei-Craft/DS-Bot/commit/93efb01630ff2f013f56d71c8ad8aea970bd4f97) | 66 |
| 88 | [#2447](https://github.com/Fei-Craft/DS-Bot/pull/2447) | perf(app): lazy-load non-English locales, terminal xterm, and Settings pages | [52bffecf](https://github.com/Fei-Craft/DS-Bot/commit/52bffecfcc8438935df5e8f893e6b481aafeb264) | 51 |
| 89 | [#2497](https://github.com/Fei-Craft/DS-Bot/pull/2497) | docs: credit substantive external issue authors as co-authors | [22062e91](https://github.com/Fei-Craft/DS-Bot/commit/22062e91f0c6ca5e430db137199adb9a6b6a5702) | 7 |
| 90 | [#2348](https://github.com/Fei-Craft/DS-Bot/pull/2348) | fix(host): drop inherited GIT_CONFIG_* group in workspace-panel terminals | [6d6de619](https://github.com/Fei-Craft/DS-Bot/commit/6d6de61985859e405f13f2b5ed42e39944255c78) | 5 |
| 91 | [#2460](https://github.com/Fei-Craft/DS-Bot/pull/2460) | fix(app): log Host termination signal and distinguish runtime engine stops | [42b15f88](https://github.com/Fei-Craft/DS-Bot/commit/42b15f8870babcab28638a0844f40e2c75a1bcd6) | 11 |
| 92 | [#2481](https://github.com/Fei-Craft/DS-Bot/pull/2481) | perf(markdown): linearize streaming Markdown, display math, and unclosed tails (W4 part 2) | [5708c037](https://github.com/Fei-Craft/DS-Bot/commit/5708c0373967ff0e8b8a13197b05e51a89915d95) | 7 |
| 93 | [#2336](https://github.com/Fei-Craft/DS-Bot/pull/2336) | fix(models): ask for one tool call on every malformed Bot retry, across DSH versions | [219e6613](https://github.com/Fei-Craft/DS-Bot/commit/219e6613015fd0592af75f6a779794eff81ed53c) | 2 |
| 94 | [#2475](https://github.com/Fei-Craft/DS-Bot/pull/2475) | perf(app): batch stream frames, split Chat subscriptions, and fix transcript cache keys (W4 part 1) | [3e663c5c](https://github.com/Fei-Craft/DS-Bot/commit/3e663c5c6f5ab397e793df288f3a8371240d33a6) | 8 |
| 95 | [#2500](https://github.com/Fei-Craft/DS-Bot/pull/2500) | fix(app): guard failed-send bar attachments before reloading window | [6670efa6](https://github.com/Fei-Craft/DS-Bot/commit/6670efa6b750097a10a8f24c1a65ae81a9b77e0b) | 5 |
| 96 | [#2458](https://github.com/Fei-Craft/DS-Bot/pull/2458) | fix(app,ds-bot): detect stale profile-local official DSH plugins and guard forwarded source.kind | [3600cf43](https://github.com/Fei-Craft/DS-Bot/commit/3600cf43eb96a03eb8fd64d06c50f81b743b715b) | 11 |
| 97 | [#2483](https://github.com/Fei-Craft/DS-Bot/pull/2483) | perf(app,client,host): optimize long sessions, image cache, group chat rows, and shell listeners (W4 part 3) | [c7eb7efa](https://github.com/Fei-Craft/DS-Bot/commit/c7eb7efad90910d0bed8dddd4a8e6ac3f70e6234) | 16 |
| 98 | [#2516](https://github.com/Fei-Craft/DS-Bot/pull/2516) | Don't cache a search-tool 404 model_not_found as absent | [3516d157](https://github.com/Fei-Craft/DS-Bot/commit/3516d15763ed0063b85b878540dc339179edaf86) | 2 |
| 99 | [#2519](https://github.com/Fei-Craft/DS-Bot/pull/2519) | fix(app): keep escaped currency out of inline math | [c07a6a67](https://github.com/Fei-Craft/DS-Bot/commit/c07a6a67f94cbed50554148a9b75554d717e59ea) | 2 |
| 100 | [#2520](https://github.com/Fei-Craft/DS-Bot/pull/2520) | fix(local-agents): detect Antigravity sign-in on Windows and Linux | [273973e0](https://github.com/Fei-Craft/DS-Bot/commit/273973e02dd4bdd04cb9cd2f66b2d8138c7b677b) | 2 |
| 101 | [#2523](https://github.com/Fei-Craft/DS-Bot/pull/2523) | Fix single-line composer alignment on macOS | [16601c77](https://github.com/Fei-Craft/DS-Bot/commit/16601c773914a5d9b9689cfefa1c318f681cc342) | 2 |
| 102 | [#2529](https://github.com/Fei-Craft/DS-Bot/pull/2529) | fix(client): decode background picture data URLs without fetch | [d6ae6057](https://github.com/Fei-Craft/DS-Bot/commit/d6ae6057f44a32e13d5fc6ea8bebdc671821c391) | 3 |
| 103 | [#2518](https://github.com/Fei-Craft/DS-Bot/pull/2518) | Skip empty Bot exchanges during legacy work migration | [d12a962b](https://github.com/Fei-Craft/DS-Bot/commit/d12a962baf8dedbbea347515f37d8671a87a468c) | 3 |
| 104 | [#2521](https://github.com/Fei-Craft/DS-Bot/pull/2521) | Render workspace images in desktop Bot replies | [7ef47f93](https://github.com/Fei-Craft/DS-Bot/commit/7ef47f9341e7cf115840952e339c3fb43bba5d01) | 6 |
| 105 | [#2534](https://github.com/Fei-Craft/DS-Bot/pull/2534) | fix(client): keep a clicked sidebar row in place before its first message time | [eb791270](https://github.com/Fei-Craft/DS-Bot/commit/eb791270bd7c6e10265c268411d70d43df47b6b9) | 4 |
| 106 | [#2530](https://github.com/Fei-Craft/DS-Bot/pull/2530) | Show Gmail Add progress and copyable diagnostics | [330a5440](https://github.com/Fei-Craft/DS-Bot/commit/330a5440327fabac01ffcdd3439c175b59d598bc) | 9 |
| 107 | [#2524](https://github.com/Fei-Craft/DS-Bot/pull/2524) | fix(app): give UI plugins DSH's ctx.slots and render sidebar slots | [e4d0f5ba](https://github.com/Fei-Craft/DS-Bot/commit/e4d0f5ba9d24d65fda0d8d06ba5d90c213679176) | 15 |
| 108 | [#2517](https://github.com/Fei-Craft/DS-Bot/pull/2517) | Diagnose Gmail Add verification failures | [0fa97136](https://github.com/Fei-Craft/DS-Bot/commit/0fa97136a8d06ad8c933bedb071d371c9d57e82a) | 4 |
| 109 | [#2531](https://github.com/Fei-Craft/DS-Bot/pull/2531) | fix(computer): normalize cua params sent as a JSON object string | [6539b358](https://github.com/Fei-Craft/DS-Bot/commit/6539b3582e63bc5b4a149edc40f9fe3612064716) | 3 |
| 110 | [#2539](https://github.com/Fei-Craft/DS-Bot/pull/2539) | Fix handoff result pruning during startup | [77377887](https://github.com/Fei-Craft/DS-Bot/commit/77377887a6f8b155a3efa33084213f8e7c96abf4) | 3 |
| 111 | [#2540](https://github.com/Fei-Craft/DS-Bot/pull/2540) | fix(privacy): stop blocking shell commands that merely contain "api-" | [8e3e1d76](https://github.com/Fei-Craft/DS-Bot/commit/8e3e1d767eb6715397f4ceb07b7e2beed3c5d490) | 2 |
| 112 | [#2537](https://github.com/Fei-Craft/DS-Bot/pull/2537) | fix(bot-tasks): archive settled foreground handoff sessions without waiting for pruning | [975ec262](https://github.com/Fei-Craft/DS-Bot/commit/975ec262f80c4c8a3c093c2a74643e854935a204) | 3 |
| 113 | [#2526](https://github.com/Fei-Craft/DS-Bot/pull/2526) | fix(im): log why unroutable replies are withheld | [dd5c7ce6](https://github.com/Fei-Craft/DS-Bot/commit/dd5c7ce6accd7b11d2fc630addc04c7bfd76b20b) | 2 |
| 114 | [#2525](https://github.com/Fei-Craft/DS-Bot/pull/2525) | Preserve program files before a Windows silent update | [97acadbe](https://github.com/Fei-Craft/DS-Bot/commit/97acadbe23a400197a4dd757cfa5e6902636bde0) | 3 |
| 115 | [#2536](https://github.com/Fei-Craft/DS-Bot/pull/2536) | Keep ACP turns with a running tool call past the idle timeout | [38e94785](https://github.com/Fei-Craft/DS-Bot/commit/38e94785e06ed5a4378275e518e165349619889f) | 3 |
| 116 | [#2532](https://github.com/Fei-Craft/DS-Bot/pull/2532) | fix(claude): complete turn when stream-json omits result event | [745b82e1](https://github.com/Fei-Craft/DS-Bot/commit/745b82e1853905c5b318f6ad5ac3bcc3ac7f7972) | 3 |
| 117 | [#2522](https://github.com/Fei-Craft/DS-Bot/pull/2522) | Retry scheduled own-chat turns after transport or server errors | [ae737abd](https://github.com/Fei-Craft/DS-Bot/commit/ae737abdc85cf8abf5a1058daeab4287825a3642) | 11 |
| 118 | [#2535](https://github.com/Fei-Craft/DS-Bot/pull/2535) | Allow home, extra-folder and Antigravity artifact images in mobile replies | [612e8bf5](https://github.com/Fei-Craft/DS-Bot/commit/612e8bf5507c46538af75c4e5402cdf2ef01e84f) | 7 |
| 119 | [#2538](https://github.com/Fei-Craft/DS-Bot/pull/2538) | fix(client): jump to the message a palette search result points at | [93aa1398](https://github.com/Fei-Craft/DS-Bot/commit/93aa13983f732ebe8f6edb50119526c889ff2061) | 18 |
| 120 | [#2548](https://github.com/Fei-Craft/DS-Bot/pull/2548) | fix(client): keep the model picker open while the chat behind it auto-scrolls | [07d0a114](https://github.com/Fei-Craft/DS-Bot/commit/07d0a1149eca625278807939e8c4ba1a72675a8f) | 3 |
| 121 | [#2533](https://github.com/Fei-Craft/DS-Bot/pull/2533) | Ask local-agent permission prompts in Sessions with no Bot | [09390612](https://github.com/Fei-Craft/DS-Bot/commit/09390612391c17e9aa82b68bee039c990a5c035e) | 11 |

## 已核实范围与未完成项

- 已完成：固定来源 SHA、祖先连续性、121 个 PR 与 0 个直接提交的主线对账；重点 31 个 PR 来源正文缓存；本地关键路径对比；22 个设计路径索引及主要社区方向说明。
- SQLite 只更新远端观察元数据。未执行 sync/annotate/export，未推进完整 checkpoint，未改变 PR 状态、权重及用户选择。
- 未实施、未构建、未安装、未合并、未推送；不运行无法验证本轮分析正确性的插件测试。上游 PR 正文中的测试结果只算上游声明，不等于本地测试通过。
- 还需对 90 个来源条目完成逐项功能/差异/建议，以及对 31 个重点项完成候选适配验证，才能把这一范围作为完整采用评审写入 SQLite 并推进完整终点。任何具体采用仍以用户授权及完整路径验证为准。

来源文件：`sources/2026-11-29-upstream-inventory.json` 保留全部 PR、SHA 与文件列表；`sources/2026-11-29-selected-prs.json` 保留 31 个重点 PR 的 GitHub 正文及时间。带令牌的附件地址已省略，查看附件应回原 PR。它们是本轮检索证据，不是另一套采用事实库。
