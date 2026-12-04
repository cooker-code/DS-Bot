---
id: dsbot-task-sessions-verification-20261202
type: verification-report
title: 任务独立会话按图验证与交付边界
status: draft
parent: dsbot-task-scoped-bot-sessions-20261202
references: [dsbot-task-scoped-bot-sessions-implementation-20261202, dsbot-task-sessions-code-review-20261202, dsbot-development]
---

# 按图验证与交付边界

## 当前结论

产品逻辑、故障边界与对应回归已实现。最终候选和本任务开始前的差异由 candidate-files.json 记录；保留工作区其他既有修改。测试、结构检查与用户验收分别记录，PRD 的 O 项不由 agent 代替用户打勾。后续用户授权打包，0.3.10.47 已安装到日用 desktop／web，待用户重启加载；包检查及安装状态另见[交付记录](../delivery-47.md)。本任务未 commit/push，运行中的日用会话保持现状。

## 测试方式及证据含义

- task-session-host.json / requests.json：真实 DSH 0.2.2-rc.5 隔离 Web，API 模型是脚本化 mock。A/B 两卡分别读取独立文件中的随机 F1；测试模型窗口120000、配置输出预算8000、checkRatio=.5，主动加入两批约18万字符填充，制造连续两次压缩。验证摘要请求及后续普通请求、同任务换段和 B 不变。这不是日常需求自然消耗两次窗口的证据。最后补充原图和显式公共前文来源验证，使用声明支持 image 的 flash 测试路由，避免 text-only 路由的图片转述与原图 wire 输入混淆。
- 同一宿主再让 NativeAssistant 接 C/D 两张新卡，使用真实签入 Codex CLI。根据宿主持久 localAgents 记录核对不同实际 DSH Session → 不同实际 CLI thread 及真实 context。
- real-cli.json：真实 LocalAgentAdapter/CodexEngine 路径验证 native compact 后 F1/read-1/下一步、同任务 successor 新 thread，以及真实管家 unfinished→compact、已具体作答→switch。它与 Web task 分配测试组合给证据，各自边界明确，不冒充所有 CLI/模型都已逐一试验。
- final-regression.log：20 个受影响文件577项通过；后续收紧历史归属与无效摘要记忆过滤后，final-scope-checks.log 5文件268项通过（与前者有重叠，不能相加）。pressure-checks.log 另有16项数字边界与失败策略检查。fault/barrier 使用受控状态与保存拒绝注入，冷恢复入口和 SQLite 往返分别验证，不声称做过日用强杀。
- lifecycle-run/lifecycle-host.json：隔离真实宿主的 na/clarify/block 三条原始生命周期主线通过；不因新 Session 多派一轮、重复发布或丢正式结果。
- final-lint.log 与接口检查：lint 通过；check_contract.py 的199个 operator endpoint 覆盖检查通过。文档 YAML/身份/关系/父链/链接/锚点检查独立记于 document-validation.json。

## G01–G16 分支对应

| 按图路径 | 核查条件及结果 | 证据 |
| --- | --- | --- |
| G01 | A/B 首次工作独立空白 Session，低占用也不复用；明确来源/原图进入指定任务；实际 DSH/native CLI thread 分离 | task-sessions；task-session-host 的初始请求和 native sessions |
| G02 / A0 | 精确 ready 续接、allocating/unknown 等待、closed/替换拒绝；终态原结果留卡+结清不 wake，新业务不执行；未完成/受阻协调一次 | task-sessions；group-work；task-lifecycle-flow |
| G03 | 创建应答不明/保存拒绝沿原绑定，不再创建；已知未用资源归档，返回已认领 ID 不认领、不误归档 | task-sessions unknown、barrier 与 bad acknowledgement |
| G04 | C=450，T449不检查、450检查；baseline+不足C/4不再压缩、达到允许增长才检查；只读不主动处理 | pressure-checks |
| G05 | H=855，T854不插入步前处理、855插入；从H以下跨H即使不足C/4也允许 | pressure-checks |
| G06 | compact/switch/管家失败/无可用引擎、summary policy 分别进入对应分支；summary不虚构管家 action | pressure-checks；task-session-host 的 steward/handoff；真实 CLI 管家样本 |
| G07 | 连续两次正式 CP 与可信覆盖后，实际普通请求仍有 A 的 F1、来源和下一步，无 B | task-session-host / requests；checkpoint tests |
| G08 | 空/无归属/失败 CP 不覆盖有效事实；原日志读结果恢复，tail不重复；完整tail可直接继续，无进展不重复尝试 | checkpoint tests；pressure failed-compaction |
| G09 | 压后等于C不算已腾空间，进入B6；事实无法恢复即明确缺口，不能只剩原需求 | pressure exact-C；checkpoint raw recovery |
| G10 | A换段后task/work/binding保留，实际下一请求有A事实，B会话不变；claimed和queued输入各一次 | task-session-host；switch-focused |
| G11 | marker-only/prepared/committed、finish保存拒绝和未知创建恢复或明确阻塞；无法证明更小输入不创建盲目后继 | switch-focused；task-sessions；pressure strategies |
| G12 | 显式窗口拒绝进入恢复；连接与429配额错误不冒充窗口不足 | pressure provider-window/quota/connection；local-agent-context |
| G13 | 新实际 DSH Session 对应独立实际 Codex thread；native compact、真实used/size、successor事实接续另验证 | task-session-host native sessions；real-cli |
| G14 | 压缩中到达补充在实际下一请求保留一次；版本/closed/段变更/新摘要不允许旧结果覆盖；finish中迟到输入只进当前段 | actual CP2 late-input；checkpoint fences；late barrier |
| G15 | 旧在途 work 保持原路由，新工作按binding；缺失或错绑定不回daily；current/history/pending冲突拒绝 | lifecycle/group-work legacy；task-sessions missing binding；store conflict |
| G16 | 本任务主场景与真实管家语义均有上述证据；公共 main smoke 的既有失败及修复后结果单独记录如下，不伪装全套通过 | task-session-host、real-cli、lifecycle-host；main smoke 对照 |

表中不同层次的证据按其实际范围解释；不把结构检查、mock action 或单元函数调用当成真实模型语义，也不承诺模型语义绝不重复阅读。

## 公共 main smoke 的独立基线对照

旧参数100000/.45首轮8项失败。独立 reviewer 把 host/index 换成本任务实施前备份，在相同夹具和 DSH 版本下8/8同文案复现，见 baseline-main-comparison.json。压缩仍超C时 switch 合法；旧 mock 解析 roster 文案崩溃引发7项级联。

修正 roster 正则及空值保护，并仅把这次 main 测试台窗口设140000后，压缩/能力挂载检查恢复，仍剩3项旧图片派工/任务引用夹具失败。main-rerun/main-smoke.log 明确显示：旧场景要求未任命助理时管理员直接 plan，当前既有角色合同拒绝 TASK_ROLE_REQUIRED；另一个旧 mock 仍寻找已被替换的助理交接文案，未按现行 v1→v2 生命周期执行。任务引用随后无卡可读而级联。没有为迁就这些夹具放宽产品权限或恢复手工重复派工。

这些公共旧夹具不作为本任务已通过的证据；本任务原图/相关前文用独立当前合同场景验证，生命周期主线由 na/clarify/block 证明。后续若维护公共旧 main，需按当前管理员受理→助理发布→自动投递合同改夹具，并重新核对原图与回传断言；不改 host 行为掩盖失败。

## 图解自读与必要限制

作者按图独立复述过首次空白会话、同任务compact、同任务switch与终态A0路径；每个决定都能在菱形、动作与结果标签中定位。F-A 的“工作”指 task/Bot/purpose/work 绑定，F-B只管该任务压力。颜色为改动/判断/阻塞，不表示用户已验收。做了结构和图文语义检查，未把它写成浏览器渲染或用户视觉验收。

未知物理创建没有已核实的跨SQLite幂等API，保留原身份和问题等待公共证据；不能核实则明确阻塞，不自动重建。只读宿主不主动压缩/换段。外部工具已发生副作用不因恢复标记就获得无条件 exactly-once。

## 最新规范对齐

按最新 AGENTS.md 的测试阶段与范围，功能交付复用本需求及直接影响路径的有效证据，不再追加通用冒烟或跨功能回归。上文公共 main 的既有夹具失败单独保留，合并 main 前再在固定集成候选上按适用门禁处理，不扩成本需求修复清单。受保护技能保留源格式，不增加 title/parent；本次先前补入的 title 已撤回，status 恢复 active，正文只保留此前已授权的任务流程更新。
