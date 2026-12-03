---
id: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-report"
type: "verification-report"
title: "规划实现核验与日用群实测记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-prd"
---
# 规划实现核验与日用群实测记录

日期：2026-11-30。观察负责人：Codex主会话。源版本：已安装39版对应产品候选c8d6218f6，证据提交fbf8eb6f9。目标群：DS-Bot群。规划：[完整Plan](../../../docs/plans/2026-11-30-task-lifecycle-role-plugins.md)。本次原始需求及截图见[PRD](prd.md)。

## 当前结论

**不能确认“全部实现并在日用流程通过”。** 代码中已注册规划对应入口，原功能的自动化证据覆盖V01–V26；但日用已启用技能仍有旧流程指引，TD-20存在实际配置交付偏差。用户已发送原话和图片，小圈已建原卡c097c3d2-5d1a-4946-9eab-85f331ecdddb，v1原文保留、验收为空，管理交接已送达任务助理。当前需求分析进行中，开发到复核结单尚未实测通过。没有用脚本mock或观察者直接改代码冒充DS Bot完成。

已安装profile版本39与运行中实际加载版本分开：后者在用户发送需求后通过恢复的公开界面核实为0.3.10.39。正常HTTP登录401，本机受限socket读查询可用、团队readOnly=null，但授权白名单不含send/新建需求。该访问阻塞不等于生命周期代码缺失。

## 本次真实运行前发现的问题

### OBS-01：原始需求投递入口曾阻塞，现已解除

受限socket已启用，允许state、project-task-list/detail及续原卡等固定动作。没有新卡发送动作；不能对两张已完成且无关的旧卡调用continue-project-task来伪造新需求。正常HTTP读取返回login_http_401后停止该认证路径；CUA按应用名连接30/60秒超时，按库存发现的Bundle ID再次连接仍30秒超时。官方dsh与headless帮助也已核对：只提供启动独立profile和接续持久Session，没有向现有Desktop群发送消息的命令；没有另起会写同一团队的宿主。观察者当时没有发送成功。随后用户在21:40:38发送原话/截图；21:42小圈完成建卡，现已可沿同一原卡通过受限continue-project-task补充和只读detail跟踪。

来源：[本机受限接口](../../../.agents/skills/ds-bot-doc/references/operator.md)、[代码local-operator.js](../../../ds-bot/src/host/local-operator.js)。未扩权、未从应用私有数据提取Cookie、未直接写库或重启DSH。

### OBS-02：日用技能与新生命周期冲突

通过正式skill-text读取实际启用的ds-bot-task-slicing，助理、小圈均绑定它。实际旧指引包括：

- 无助理时管理员统筹；受理时保存需求和验收。
- plan保存安排，再dispatch后以message_bot投递。
- 管理者认可中间结果并派出后继。

规划要求：接收只保存原话v1；合法不同助理分析v2/验收；submit_requirements原子发布；宿主自动派出就绪项。新生命周期不再另发message_bot，不能回退到管理员代分析。**旧卡兼容路径仍需要保留，但技能目前没有按card.lifecycle分流。**

代码中的project_task工具说明和P00/P02已经写出新规，并明确旧卡保留旧路径，因此这里是相互矛盾的日用输入；不能据此断言模型一定失败，也不能用代码Prompt正确掩盖已启用Skill未同步。需要在原助理协调下修正为“新卡走生命周期；无lifecycle旧卡走兼容”，保留变更证据。本次观察者尚未修改技能或日用简介/公告，基线见evidence/baseline.json。

### OBS-03：群内测试成员与实际测试角色必须区分

目标群已任命任务助理、启用任务管理，成员中有DSH测试工程师和Git管理师；但旧群尚未保存memberRoles/taskRoleBindings，群库user_version=8，角色独立表尚未出现在该群。按39版兼容代码，旧群默认开发/Git可用，testing为空；这是静态推断，随后公开群设置已实际核对：六名成员的testing复选框均未勾选。角色定义“测试启用”与成员获得testing是不同事实，成员名称不证明测试角色已启用。

catalog的四张角色/Prompt表存在且当前行数均为0。此状态本身不证明持久化实现缺失：代码ensureTaskRoleCatalog在A08/派工的同一事务物化默认目录。需要真实A08及其重启/采用记录验证。新需求需测试时应由助理发现并协调角色配置，不能为了走完链路自动改成免测。

## 代码与自动验证核验

A01–A31：工具动作、HTTP动作和内部推进函数已按当前源码核对；A06公开skill、A24已有协作协议为复用能力，未把它们误登记成新增HTTP入口。机械清单见evidence/api-inventory.json，注册存在不等于业务实测通过。

全局接口文档检查本次实际执行：199 operator endpoints documented exactly once。生命周期、Prompt、角色及其SQLite源码与已独立核验的b326e05ea相比无差异；39版历史优化另含旧群角色移除修复。复用此前全仓3715/3715、角色/任务专项及最终独立复核，不为相同源码重复全仓测试。

以下是V01–V26的既有自动/隔离证据，**本次真实群任务目前仅V01的接收/原图/v1和管理交接已有实测证据，其余继续跟踪，尚未完成实测**。模拟路线不是自主模型运行证明。

| 场景 | 既有证据（已链接原验证目录） |
| --- | --- |
| V01 v1 无验收受理 | `task-lifecycle-flow.test.js` 首项及 `task-lifecycle-contract.test.js` 缺助理用例；rc.5 从真实群消息起步，见 [有测试路线](../11-30-task-lifecycle-role-plugins/evidence/release-test-smoke.json)。 |
| V02 Skill 与 v2 原子提交 | `task-role-plugins.test.js` enabled skill 目录／Prompt 合同；`task-lifecycle-flow.test.js` v2、验收、来源与政策同次发布。没有连接 Neo4j，没有将模拟来源标成真实业务分析。 |
| V03 开发→独立测试→Git→整体 | `task-lifecycle-git-flow.test.js`：真实临时 Git 仓库及 SQLite、公开 runtime API，分别断言五阶段；[记录](../11-30-task-lifecycle-role-plugins/evidence/checks.md)。rc.5 模型有测试路线的 Git 为明确不适用，不能将两份证据混称远端合并。 |
| V04 无测试路线 | `task-lifecycle-flow.test.js` 对 Git 节点放行但整体未完成断言；[rc.5 无测试路线](../11-30-task-lifecycle-role-plugins/evidence/release-na-smoke.json) 显示 testing=not_applicable，未冒充测试通过。 |
| V05 必需独立测试缺能力 | `task-role-plugins.test.js` 和 `task-lifecycle-contract.test.js` 拒绝缺角色／不独立／未覆盖开发输入的执行合同。 |
| V06 在途卸载角色 | `project-role-membership.test.js`、`task-lifecycle-contract.test.js`：同事务问题归助理、保留 required testing、重启和重加不恢复旧角色。 |
| V07 API 失败归助理 | `task-lifecycle-flow.test.js` 保存失败上下文并真实投递；`project-lifecycle.test.js` 问题去重／决定不等于解决。 |
| V08 只发文字 | `project-progress.test.js` 一次 P08 后单个助理问题，正式回执抑制提醒；正式轮次未 submit 不算完成。 |
| V09 测试退回／新候选 | `task-lifecycle-flow.test.js` 退回恢复、`project-lifecycle-receipts.test.js` 不可变回执及显式采用；[返工记录](../11-30-task-lifecycle-role-plugins/evidence/checks.md)。 |
| V10 Git 冲突与分阶段保留 | `project-integration.test.js` 目标和候选错误不改 Git、不产生完成回执；Git 问题不取消已验证开发／测试。 |
| V11 本地不冒充远端 | `project-integration.test.js` remote authorization 不降级本地，固定 provider 的 push／PR／merge／inspect 检查。未向真实 GitHub 写入。 |
| V12 退出与结果恢复 | `project-progress.test.js`、`task-lifecycle-flow.test.js`、`work-protocol.test.js` 原投递／原结果身份重启恢复；`project-integration.test.js` unknown 及回执保存失败恢复。 |
| V13 同 Bot 跨群／卡／换段 | `task-lifecycle-contract.test.js` 跨群隔离、`task-role-plugins.test.js` 同计划版本不同卡 Prompt、`group-work.test.js` 原工作会话绑定。 |
| V14 工作区失效／写入者仍活动 | 既有 `project-recovery`／`project-execution`／`task-plans` 相关用例与 V03 工作区绑定，复用原目录修复和安全校验。 |
| V15 文档／只读交付 | `task-lifecycle-flow.test.js`、两条 rc.5 document 模拟路线；区分非代码产物和 Git 不适用。 |
| V16 终止／父子／迟到 | `project-stop.test.js` 6 项：实际取消、精确 Session、停后迟到／删除拒绝和 SQLite 锁回滚；`project-lifecycle.test.js` 不复活旧轮。 |
| V17 用户决定与终验 | `task-lifecycle-flow.test.js` A21 同意／退回；`task-lifecycle-contract.test.js` 用户范围变更来源、不得自行降低要求、终验退回后再分析。 |
| V18 旧成果复用 | `project-lifecycle-reconcile.test.js` 真实 Git 证明、部分迁移不算全完成、旧测试／合并分别采用；源回执不可变。 |
| V19 管理者兼职执行 | `task-lifecycle-flow.test.js` 管理会话 idle 仍独立执行，实际 P03／P05 加载，管理会话代执行拒绝；`project-independence.test.js` 穿透中间节点识别真正开发者。 |
| V20 TODO 回标 | `project-lifecycle.test.js`、`task-lifecycle-contract.test.js` 双开发两个 TODO 及双正式结果；rc.5 输出 ownerId／status／round。 |
| V21 群内多角色与多人 | `task-lifecycle-contract.test.js` API→SQLite→restart；实际群设置多选与 API 同源读回，浏览器记录另附。 |
| V22 管理员特殊身份 | `task-lifecycle-contract.test.js` 唯一任命／移交、缺助理、Prompt 不授权；离群工具撤销及保留其他群见 `scoped-tools-creation.test.js`。 |
| V23 SQLite 独立对象 | `project-roles-storage.test.js` 和 `task-lifecycle-contract.test.js` 查真实物理列、迁移／锁／回滚，Prompt before/after 审计重启仍在；[普通角色三态与结构性重建](../11-30-task-lifecycle-role-plugins/evidence/checks.md)覆盖 protected=false／true／缺省，避免后续新群保存失败。 |
| V24 Prompt 更新与冻结 | `task-lifecycle-contract.test.js` 实际新默认／旧轮正文／新轮采用及历史查询；个人说明保留。 |
| V25 UI 与 API 同源 | 最终浏览器验证记录包括五阶段、TODO、专业多选、特殊任命、五类 Prompt 正文／协议／版本和缺助理提示。已通过，见下方实际截图。 |
| V26 原配置与历史 | `project-roles-storage.test.js` catalog v1→v2／room v9→v10、旧关系迁移；`task-lifecycle-contract.test.js` 重启及 legacy adoption。 |

原完整证据：[功能验证](../11-30-task-lifecycle-role-plugins/evidence/verification.md)、[39版验证](../11-30-group-history-first-paint/evidence/verification.json)。本次在日用观察到的OBS-02应使TD-20重新核对；其余已勾TODO只能沿原证据范围理解，不能当作本次真实需求已成功。

## 本次流程逐步对照

| 步骤 | 规划中的API、Prompt和宿主责任 | 实际观察 | 状态 |
| --- | --- | --- | --- |
| 用户原话/截图 | 正常群消息send；不预填v2 | 用户21:40:38已发，群seq231和原图保留；send调用依据持久收件/调用链推定，未采网络原始调用 | 已接收 |
| 小圈接收/v1 | P01；reply acceptWork保存来源，delegate交合法助理 | 原taskId c097c3d2，requirementVersion=1，acceptance为空；handoff=delivered,attempts=1,任务助理 | 已完成，R4回标 |
| 助理需求分析 | P02；roles、skill、源码；prepare_worktree；submit_requirements保存v2/验收/链路/Git政策 | 已把Skill/公告冲突、真实测试角色、39版基线通过原卡补充送达；助理当前在查源码/规划，v2尚未发布 | 进行中 |
| 开发派工/开工 | 宿主advanceTask/dispatch持久投递，实际会话start；TODO回标负责人 | 无本次dispatchId或startedAt | 未执行 |
| 开发完成 | P03；checkpoint/submit固定commit与自测，只完成开发阶段 | 无候选与正式提交 | 未执行 |
| 测试完成 | P04；同候选独立测试，submit或return_for_changes；问题回助理 | 测试角色配置尚待原助理核实 | 未执行 |
| Git合并完成 | P05；需既存授权，integrate/record_merge核对真实目标；否则有据不适用 | 未新增Git授权，不代填已合并 | 未执行 |
| 问题处理 | P06；block/自动issue → resolve_issue → 受控恢复原项 | 暂时只有观察记录，无法向不存在的新task登记issue | 未执行 |
| 整体完成/汇报 | 适用用户终验；宿主核对各阶段，P09/report事实汇报 | 没有整体完成记录 | 未执行 |

## 上游相关检索

只读检查固定upstream/dev bc6f84ca4、归档相关提交/文件名及本地PR目录；命中PR2203为清理后台任务会话归档，与截图讨论菜单不同。未把会话回收当作本次删除范围，未采用上游变更；当前检索不足以断言上游不存在相关设计。截图入口在本地cells.js的DiscussionMenu，可观察到三项操作及当前/旧分段两个挂载点。

## 恢复后继续

用户或恢复的正式入口发送原话和截图后，先从project-task-list取得确切taskId，再读detail保存时间线。若助理受旧Skill/角色配置影响，沿原问题交它协调，保留旧卡兼容并记录修复前后。开发必须使用包含39版功能的独立基线，保留主dev无关改动；观察者只跟踪证据，不能为让流程好看而代做节点。

本次正在使用真实日用Bot/已配置模型。观察者经continue-project-task补充了原卡核查事实（requestId固定，返回true），没有创建第二张卡、直接改完成状态或代替开发。未启动自建宿主或测试进程，原始历史数据保留。

## 当前时间线与调用证据口径

- 21:40:38 用户原话和原图进入群seq231，intake-ceae84d9-3682-4d0a-aecd-6cfdaee737bc。
- 21:42 小圈保存新卡“移除群聊记录省略号功能”；正式detail确认需求v1原文、原图、空验收和round=0。
- 21:42:32 小圈向任务助理的管理handoff delivered、attempts=1；观察者没有代为规划或派开发。
- 21:44:15 观察者continue-project-task提交同卡协议/环境事实，稳定requestId=live-archive-protocol-observations-20261130-01，成功true。小圈已在群明确按原卡补充交助理、不新建、不免测。
- UI已核实运行0.3.10.39及真实testing成员缺失，Skill之外群公告也存在旧双投递协议。

Bot动作若只有正式记录证明，标为“依据持久事实和唯一服务调用链推定”，不冒充已采集原始tool/call参数；观察者自己的project-task-list/detail、continue-project-task是实际执行调用。后续若可从公开会话回放取得工具明细，补充原调用证据。快照和timeline持续保存；送达不记成开工。

### 管理阶段展示差异（已观察）

管理handoff已经delivered给任务助理，公开成员会话也显示助理运行中；但群任务卡仍显示“未指派/规划中”，正式todos为空（v2尚未发布），没有可见的分析检查点。此处不是开发已开工，也不是助理无人接收；属于管理阶段负责人/进度的展示不足，不能用运行中图标代替需求完成。暂不扩大本次删除菜单的开发范围。

## 卡住排查与实际恢复

用户澄清“现在不执行了”是卡住反馈，不是取消任务，要求继续排查。只读源码确认：管理交接默认deliver(steer=false)，最终使用agent.followup排到下一回合。界面delivered只证明入队，不保证当前分析已经读到补充。普通群@助手也会受到同task scope校验，不能把不同/缺失scope的消息强行steer到当前任务。

原卡约半小时仍v1、0轮次、无问题/TODO。恢复前读取插件自身数据核实：本群助理没有其他开放协议work；当前群会话和managementHandoff.sessionId均为session-1b477158-43e8-47fe-bbbf-1eab6d76e6ce。通过公开群成员“停止·任务助理”调用stop-member-work，只中断本群当前分析回合，没有点击Stop task或停止全群。原卡保留。

停止事件在群里可见，旧31分钟计时消失，新回合约32秒即由同一助理反馈：当前阻塞为testing专业角色未启用/未绑定，需定点核对菜单源码并保存原卡需求或精确澄清。这是实际恢复干预，不是自然自动推进。助理提到的list aborted发生在本次中断之后，不能归咎为原始目录访问失败。等待其正式问题/澄清记录。
