---
id: dsbot-task-flow-reliability-verification
type: test-report
title: 任务流程稳定性实施与验证报告
status: draft
parent: dsbot-task-flow-reliability-implementation
references: [dsbot-design-task-flow-reliability, dsbot-task-flow-reliability-implementation-plan]
---

# 任务流程稳定性实施与验证报告

日期：2026-12-01（UTC+8）。执行者为当前 Codex。本文记录实现阶段的固定候选与验证事实；随后获准的 0.3.10.46 打包、隔离运行及日用安装另见 [交付记录](delivery-46.md)。设计保持 draft，不代表用户验收或对外发布。

## 1. 固定候选与交付范围

- 代码基线：`dev@7e38a850d0329bad4c3dcdcce4887afde3d6a83d`。固定候选为 `working-task-flow-reliability-4`；[candidate-4.json](evidence/candidate-4.json) 记录 42 个产品、生成物、测试和验证脚本的 SHA256。不是已提交或已发布版本。
- 相关规范与 API 文档同步在工作区；保留原有无关文档改动。未推送远端，未修改生产任务或业务权限。
- 只使用公开 DSH `0.2.2-rc.5` API 和独立测试资料。原生工具链、真实页面及 SQLite 保存均实际运行；模型由脚本夹具提供，不代替真实外部模型行为或真实 ETL 查询。
- 用户原任务的业务 403、外部联系人和约 84 秒消费等待未在本轮取得新证据。没有重跑原调查、改写历史或声称该等待已消除。

## 2. 已实现的行为

| 目标 | 具体结果 |
| --- | --- |
| 资料足够直接执行 | read/context 返回当前 revision、原问题、合同、issue 及真实轮次的工具用法；同次发布合同后宿主直接派工，不加口头确认。 |
| 缺必要资料先问用户 | 当前助理可在需求阶段保存原卡问题；任务内 ask_user 接入同一服务。未答、已答未采用时，待执行节点不进入派工；回答在原合同或原 issue 决定中关联采用。 |
| 参数错误留在当前执行处理 | 普通进度和独立验收的说明、示例、字段组合与校验一致。已知输入错误返回类型、phase 和 commitState，明确未保存的错误按角色协议纠正一次；正常等待不新增 api_validation。权限校验继续执行。 |
| 一份阻塞事实一次必要协调 | block 同次保存 issue 与正式结果，关联后不再独立发送同一 issue 通知。执行补充进入原执行会话，不新建第二份工作或收尾义务。普通委托仍回原调用者。 |
| 可靠恢复与助理承接 | 保存成功但通知失败只恢复原投递；原队列持久化并按实际协议身份去重。更换助理承接未解决事实；issue 已解决但原阻塞轮尚未恢复时仍可承接剩余恢复工作。已被处理、替代或真正完成的事实不盲目重播。 |
| 多题和附件 | 默认追加，明确修订／撤回单题；稳定请求身份保护重试，旧题迟到回答被拒绝。block 可附 Markdown／截图，沿用原路径边界；快照失败不写入阻塞或 issue。 |
| 交接可解释 | 11 类类型及帮助说明，结果状态、恢复标记另列；只有有协议证据的历史消息才分类。区分输入、送达、首次开工；缺少消费时间时不推算。 |

“纠正一次”是返回合同和角色执行协议，不是服务端猜测参数后重放。原生工具在插件 execute 之前拒绝的 INVALID_ARGS 仍属于 DSH 合同；插件不能把一次未执行的调用伪装成已执行。已保存或结果未知的操作禁止自动重复。

## 3. 代码与权威文档

| 文件 | 责任和关键边界 |
| --- | --- |
| [task-action-contracts.js](../../../ds-bot/src/host/task-action-contracts.js)、[project-tasks.js](../../../ds-bot/src/host/project-tasks.js) | 共用平面参数、真实轮次上下文、错误分流、提交状态；read/context 与 execute 使用同一模式。管理上下文展示逐轮合同，不以最后一轮代替并行执行。 |
| [project-question-state.js](../../../ds-bot/src/host/project-question-state.js)、[project-questions.js](../../../ds-bot/src/host/project-questions.js)、[tools.js](../../../ds-bot/src/host/tools.js) | 问题操作、采用和纯就绪判断；稳定 callId 或显式 questionRequestId；原卡 ask_user、当前合法助理与实际送达。 |
| [project-lifecycle.js](../../../ds-bot/src/host/project-lifecycle.js)、[project-lifecycle-actions.js](../../../ds-bot/src/host/project-lifecycle-actions.js)、[project-plan.js](../../../ds-bot/src/host/project-plan.js)、[project-recovery.js](../../../ds-bot/src/host/project-recovery.js) | 发布、自动／手动派工、恢复共用就绪事实；采用和合同同事务；替代合同与旧 issue 的解决可同次提交，避免中间窗口派发旧计划。 |
| [project-result-state.js](../../../ds-bot/src/host/project-result-state.js)、[project-progress.js](../../../ds-bot/src/host/project-progress.js)、[work-lifecycle.js](../../../ds-bot/src/host/work-lifecycle.js) | 正式结果结算和协调送达分别取证，复用既有 workOutbox。新结果用 coordinationVersion=1 标识新协调路径；无该字段的旧在途结果保留原回传协议，不补造义务。 |
| [delivery.js](../../../ds-bot/src/host/delivery.js)、[project-handoffs.js](../../../ds-bot/src/host/project-handoffs.js)、[roster.js](../../../ds-bot/src/host/roster.js) | 补充绑定原工作，投递前重核最新轮次与接收者；任命和成员变化触发原扫描，等待扫描不启动无事实的模型回合。 |
| [project-result-files.js](../../../ds-bot/src/host/project-result-files.js)、[project-branches.js](../../../ds-bot/src/host/project-branches.js)、[project-validation.js](../../../ds-bot/src/host/project-validation.js) | 附件、非仓库调查和验收模式边界；独立代码验收在首次正式派工前建立真实模式，保留合法的验收 checkpoint 清理证据字段。 |
| [task-handoffs.js（共用）](../../../ds-bot/src/shared/task-handoffs.js)、[task-interactions.js](../../../ds-bot/src/host/task-interactions.js) | 11 类类型的协议来源与投影，未知历史保持未知。 |
| [project-questions.js（界面）](../../../ds-bot/src/client/project-questions.js)、[task-handoffs.js（界面）](../../../ds-bot/src/client/task-handoffs.js)、[task-execution-status.js](../../../ds-bot/src/client/task-execution-status.js) | 草稿、答复采用／等待状态、类型帮助、首次开工。图标、翻译与样式沿用既有入口；client.js 由构建产生。 |

work-protocol.js 的普通 destination/send 与数据库物理结构无需修改。现有扩展编码保存新增事实，保留未知字段；未增加 SQL 列、DDL 或另一套任务状态。

当前规则已同步至[生命周期设计](../../../specs/features/tasks/2026-11-30-task-lifecycle-role-plugins.md)、[派工设计](../../../specs/features/tasks/2026-11-19-project-task-dispatch.md)、[角色规范](../../../specs/task-roles.md)、[交接设计](../../../specs/features/collaboration/2026-10-16-bot-handoffs.md)、[API 参考](../../../.agents/skills/ds-bot-doc/references/runtime-api.md)和 Trellis 交接约束。原设计继续保存本次决定与 T/V 进度，不长期复制接口正文。

## 4. 自动与跨层验证

| 证据 | 结果及能证明的范围 |
| --- | --- |
| [final-regression.log](evidence/final-regression.log) | 24 个相关测试文件，568/568 通过；覆盖问题与采用、revision 竞争、模式与 CLI 转换、权限、阻塞合并、回执中断、重启、换助理、正式恢复、旧协议、Git 及界面结构。日志中的模拟故障是故障注入预期，不等于真实环境故障。 |
| [lint-final.log](evidence/lint-final.log) | lint 通过；保留原有 warnings，不声称 warning 为零。客户端 build 及 build-client --check 通过，未手改生成物。 |
| [legacy-completion.log](evidence/legacy-completion.log)、[real-legacy-read.json](evidence/real-legacy-read.json) | 旧完成任务的已答历史在新规则下仍为 done；真实原 HEAD 隔离库的直接、问答及阻塞三种卡可读取。未补造 questionIds，未重新派工；缺少权威完成事实、晚答、新题或合同／计划变更均不享受该完成投影兼容。新发布、派工、恢复仍须正式采用。 |
| [smoke-comparison.json](evidence/smoke-comparison.json) | 同环境通用冒烟，原 HEAD 和候选均为 49 通过、8 失败，失败集合完全相同。未把整套通用冒烟写成通过，也未修复范围外问题。 |

通用冒烟的 8 项原有失败为：Writer 换段断言、旧图片项目卡派工链、图片需求的助理交付链、依赖该链的标记任务引用，以及附加／移除 MCP 和 skill 的 4 项模型报告断言。对照使用原 HEAD 产品代码；专项三路径对照另使用同一版脚本模型，保证输入策略一致。

## 5. 真实页面与最终工具定义

[ui-result.json](evidence/ui/ui-result.json)、[ui-visual-result.json](evidence/ui/ui-visual-result.json) 与 [ui-cleanup.json](evidence/ui/ui-cleanup.json) 记录真实 DSH 页面验证：需求阶段已出现自由文本问题卡，收起重开草稿保留；回答采用后原卡只产生 1 个正式轮次、0 个 issue；桌面焦点／Enter／Escape、390px 触屏问号、深浅主题和类型历史通过。原生 provider 最终收到的平面定义保存于 [native-task-schema.json](evidence/ui/native-task-schema.json)，CLI 的实际 tools/list 转换由同一回归中的 loopback MCP 服务验证。

界面图已按交付形态自读：问题可填写，类型帮助可读，手机帮助在视口内并可滚动，深色类型和结果状态可分辨。用实际移动导航「会话详情 → 任务 → 问号」，没有用强制点击绕过宿主响应式布局。

- [问题卡](evidence/ui/01-question.png)
- [桌面交接帮助](evidence/ui/02-handoff-help.png)
- [手机交接帮助](evidence/ui/03-mobile-help.png)
- [深色任务详情](evidence/ui/04-dark.png)

补充界面检查的结果见 [ui-extra-result.json](evidence/ui/ui-extra-result.json)：在 390px 宽度实际验证收起后新题提示、原题草稿、受控保存拒绝反馈及键盘提交。保存拒绝是浏览器拦截本次测试请求，不修改业务数据。

## 6. 三路径耗时与无效协调

同一公开宿主版本、模型路由、脚本模型及 600ms 请求延迟，分别运行原 HEAD 产品与候选。每条路径单样本；耗时是输入到宿主记录首次开工，澄清路径由程序立即回答，不含真实用户思考时间。不得外推为线上速度承诺。

| 路径 | 改前输入到开工 | 候选输入到开工 | 合同发布／正式轮次 | 候选问题 |
| --- | --- | --- | --- | --- |
| 资料足够直接派工 | 2650ms | 2497ms | 两者均 1／1 | 0 |
| 先问再派工 | 4336ms | 4437ms | 两者均 1／1，回答前轮次为 0 | 0 |
| 执行中阻塞 | 3151ms | 3082ms | 两者均 1／1 | 1 个真实业务阻塞 |

证据：[baseline-paths.json](evidence/baseline-paths.json)、[candidate-paths.json](evidence/candidate-paths.json)。管理 read/roles/context 工具次数均为 2／4／2；三条路径均断言只发布一次，当前正式结果各有一份真实协调送达回执。专项回归进一步验证同一 block 不独立重复通知、无新事实的重复扫描不唤醒、补充不增加工作或收尾义务。

raw modelRequests 改前为 14／19／14，候选为 15／18／13。这个总数还包括异步 Bot 初始化问候、换段与记忆处理；直接路径多出的 1 条已定位为测试 Bot 初始化，不能当成业务协调回合。问答和阻塞样本少 1 条请求，但当前单样本只能支持去除已知重复义务，不能证明普遍加速。曾与 UI 并行运行的一次计数被污染，保留为 paths-overlapping-invalid.json，不作为通过证据。

原任务首次开工仍按 4 分 34 秒解释，不能以最后一条补充消息时间当首次开工。历史约 84 秒消息等待的发送、排队与消费分解仍未知。

## 7. 独立复核与资源清理

独立只读代码复核（deep_reviewer）对 candidate-4 给出「通过，无剩余产品代码阻断」：独立核实 42/42 SHA256、568/568 回归证据、旧库兼容、正式结果承接、真实 UI 及进程／端口／目录退出。该结论仅针对本候选与已验证范围，不是用户验收或规范审批。UI 浏览器退出和临时目录清理已分别记录，不以 close() 调用或页面通过代替实际退出核查。

[cleanup.json](evidence/cleanup.json) 核实两套隔离 bench 的完整进程组退出，50790／50791／60862／60863 四个端口关闭；主 UI、补充 UI 和样式复验的浏览器 PID 全部退出，验证脚本和测试进程无残留。无新增 Playwright profile，保留测试前已有的 2 个目录；本次 candidate bench 目录及原 HEAD 对照临时根目录已删除。未停止用户日用 DSH 或用户浏览器。

[candidate-check.json](evidence/candidate-check.json) 核实 42/42 文件指纹一致、源码空白检查及生成物一致；[document-check.json](evidence/document-check.json) 核实 12 份所涉文档身份、关系、父级环路和本地链接无错误。

## 8. 后续事项

- [ ] UAT01：用户在日用环境验收原业务场景与中文交接说明；本轮不伪造用户验收记录。
- [ ] ENV01：单独处理通用冒烟的 8 个基线失败；保持本次前后对照，不将旧夹具失败归咎于本功能。
- [ ] EVID01：取得原任务约 84 秒区间的实际消费／在途工具证据后再定位，不靠超时重投推断。
- [x] DELIVERY01：后续用户已授权打包验证；`0.3.10.46` 已完成 tgz 校验、隔离包运行与日用 desktop／web 安装核对，见 [delivery-46.md](delivery-46.md)。
- [ ] DELIVERY02：日用运行实例下次启动／重启后的加载、用户业务验收及对外发布另行按实际授权核实；本轮未重启用户宿主。
