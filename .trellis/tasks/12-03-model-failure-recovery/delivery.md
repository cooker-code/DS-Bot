---
id: dsbot-model-failure-recovery-delivery
type: delivery-record
title: 0.3.10.53 模型失败恢复与开发自测约束交付
status: draft
parent: dsbot-model-failure-recovery-prd
---

# 交付结果

已实现、验证并打包0.3.10.53（npm 0.3.10-local.53）。固定代码候选272598996ff58022de29855455bbfab13fb63a14，经独立只读终审通过。通过DSH公开CLI更新desktop/web，两端各208个包文件与交付包逐字节一致。当前后端PID81774仍为13:38:05启动的旧进程，新版加载未核实；未主动重启DSH。用户从Dock完全退出并重开后，才核实实际加载及原卡恢复，不能把安装当成已唤起。

安装包：`/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/ds-bot-0.3.10-local.53.tgz`，1,866,933字节。源码在codex/fix-ae437c35-status-recovery分支；主dev既有改动及原管理员功能树保留。本包不包含管理员取消/名称统一功能本身。

## 已完成的行为

1. 系统记录的模型failure可沿原轮、原执行Session续行；保留首次签收、开工和真实错误，不改成reported、不新建开发轮。同一checkpoint再次失败有独立身份，重复恢复同次失败不重复投递。
2. 过载、限流和临时网络错误每原轮最多3次自动续行，分别从上次失败等待1、2、5分钟；服务端要求更长Retry-After时遵守更长等待，卡片等待文案保持一致。次数、失败身份、dueAt和结构化错误沿原round.extra_json持久化，重启不清零。
3. 自动检查原writer空闲、无同轮队列/子任务、精确绑定和当前正式失败回执，在保存事务内处理原问题、delivery和次数，发送前再次校验。停止、换版、未知错误及认证/额度/权限不自动重试。三次耗尽或安全核查无法完成时保留原卡与代码并通知原助理。
4. 旧.52缺结构化事实的原卡，仅在受限模型错误前缀和唯一同轮/dispatch/system issue/失败正文/正式回执时间窗口匹配后允许恢复；不从空历史推导未发送或伪造成功。已有但不匹配blockAt的modelFailure拒绝自动恢复。
5. 开发角色自测限代码级检查：静态、单元、隔离fixture、必要构建，复用依赖和有效结果，不反复申请权限。真实宿主、浏览器、端到端和独立验收交测试角色，不以自测名义操作日用团队或安装发布。旧内置默认追加版本，用户Prompt及在途快照保留；开发上下文和续行输入带当前用户约束。现有开发工程师Bot的条件约束已通过update-bot保存并全文核实。

## 当前与新版的重试次数

原本地Codex路由的请求层maxRetries=0，任务层无定时自动恢复；CLI自身内部重试次数未由失败回执披露。普通API公开默认policy为5次，500ms起指数退避、上限10秒、10%抖动，实际随provider配置。本版保留本地CLI请求层0次，新增的是已确认旧执行停止后的正式任务续行，不能把二者相加解释成模型内部请求次数。

新版三次等待依次为1、2、5分钟，按各次失败开始计算；执行本身耗时另计。超过三次留待助理协调，手工恢复仍须检查原轮证据，不自动更名派工。

## 验证与清理

- [核心及直接影响检查](core-final.log)：103/103通过，包括同checkpoint多次失败、首次checkpoint前失败、旧.52唯一关联、原轮/签收/开工保留、过期检查、停止/换版、队列/子任务、三次预算、重启deadline和保存回滚。
- [真实事件与SQLite链路](flow-final.log)：35/35组合检查通过；关键用例运行session/event的turn/start→turn/end(error)，回读round.modelFailure及pending.dueAt，核实结构化180秒Retry-After与等待文案一致，并实际送达原轮续行后submit。各测试组有重叠，不按日志总数累加覆盖。
- [自动恢复分类检查](retry-final.log)通过；[lint](lint-final.log)通过，仅既有警告，无本次新增警告；生成物一致性检查通过，client.js/office.js无改动；199项接口覆盖检查通过。
- 额外探查的旧版存储夹具test/project-roles-storage.test.js:110把user_version改为9但保留v11的task_session_bindings，报already exists。相关存储实现及该夹具相对基线未改，已单独记入[验证记录](validation.json)，不扩大本任务修复范围；本需求的结构化错误及重试状态已用真实SQLite往返验证。
- [清理记录](cleanup.json)：本次测试脚本已退出，定时器dispose断言通过，隔离SQLite目录由测试结束清理；未启动浏览器、测试服务或日用验收。未代替用户验收，未运行合并main前全仓回归。

## 原卡的当前边界

安装后读取原卡ae437c35仍为revision92、issue-9等待；原第2轮dispatch=00b89d65-90ef-433e-b8ca-1d66aff04375及执行Session保留，没有新开发轮或正式提交。新运行加载后会检查这条原失败，满足条件才自动续行；若不满足则保留具体原因通知助理。管理员功能已有自测和代码保留，仍需原开发完成lint/产物收尾、固定提交并交原独立测试节点验收。

包与安装核对见[包内容](package-checked.json)、[双profile安装](installed.json)，审查与适用范围见[验证记录](validation.json)。
