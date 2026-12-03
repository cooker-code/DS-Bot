---
id: "dsbot-source-trellis-tasks-11-30-bot-handoff-profiles-report"
type: "verification-report"
title: "Bot 简介、派工技能与群公告更新记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-bot-handoff-profiles-prd"
---
# Bot 简介、派工技能与群公告更新记录

## 已保存的日用配置

- 通过已授权后门更新14份Bot简介，逐字回读与批准稿一致，273～321字；保存后团队修订4929。
- 通过同一入口更新3份群公告，794／840／916字，逐字回读一致；保存后团队修订4955。
- 未改名称、角色标签、成员或管理员；既有管理员与任务助理任命沿用。验收员职责改为独立验收，集成和部署由原卡明确获授权执行者，未直接改派在途卡。

## 后门与技能

原后门只含5项操作，新增skill-text和update-skill-text。更新固定调用原capability-save并以existingTextOnly:true限制已有文本技能；拒绝创建、MCP、能力包、导入文件夹及额外配置。业务保存在写队列内原子校验与变更，required:true及undo保证失败或丢锁时不遗留新正文。类型、原元数据、绑定和挂载服务保持原契约。

新版派工技能以project_task、正式轮次和本群message_bot交接，保留原卡、单渠道、管理会话统筹、错误恢复条件、非作者验收及原定交付范围；移除旧看板动作和改从私聊重新派工的指引。源文件与群公告、岗位手册同步。

## 验证

- 两份针对性测试覆盖37项：全套运行36项通过，1项锁接管用例最初误用本进程PID，被store正常回收；修正为存活父PID后单独复测通过。其余36项代码与环境未变，复用结果。
- 真实隔离实例后门集成：读写及回读正文、SQLite落库、元数据和Bot绑定保留、类型覆盖与创建拒绝均通过，见evidence/backdoor-integration.json。
- 独立只读复核发现技能保存失败回滚缺口，已改为required事务；复核确认P1闭合。
- lint退出0；86条诊断位于未改文件，本次4份代码与测试文件无诊断，见evidence/lint.json。构建与生成物检查通过，生成文件与基线相同。技能quick_validate通过，接口覆盖检查191项通过，正文长度、链接与旧指令清理检查通过。
- 通用API冒烟在180秒超时前33项通过，两项未通过：大视图分段重读缺卡、Writer压缩时增加历史分段。未把该运行称为完整通过，未修改这两条功能路径，见evidence/smoke-summary.json。
- 自建冒烟脚本及Web／模拟模型进程组已退出；未创建浏览器，见evidence/cleanup.json。

## 本地交付

- 新版0.3.10.36，npm 0.3.10-local.36；基线为已安装35版b8bba491，保留原群目录约束。
- 安装包：ds-bot/ds-bot-0.3.10-local.36.tgz。包内版本、两个改动宿主文件和生成物已逐字核对。
- desktop profile已安装0.3.10.36，安装文件与包一致；用户从Dock重开后，新后门7项操作已在运行实例加载。
- 共享技能已通过后门保存，运行时和SQLite正文均与源文件一致，旧流程已移除，创建元数据和全部Bot绑定保留；技能保存后团队修订4961。
- 重开后再次核对14份简介、3份公告和共享技能，全部逐字一致，见evidence/final-readback.json。
