---
id: "dsbot-source-trellis-tasks-11-30-resume-blocked-tasks-report"
type: "verification-report"
title: "六张原卡恢复记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-resume-blocked-tasks-prd"
---
# 六张原卡恢复记录

## 接口与验证

后门新增 `project-task-workspace`、`select-task-workspace`、`continue-project-task`，固定转发到已有业务接口。保留工作区比较、当前真实候选、活动轮、原卡身份、请求去重和写锁。不得直接改状态、伪装 Bot 或透传任意接口。

- 后门定向测试10/10；原业务续跑并发去重及工作区绑定测试2/2。
- 接口契约检查191项，构建及生成物一致性通过，lint为0错误、86项既有警告。
- 独立只读复核通过，无可操作问题。
- 隔离真实宿主已加载10项操作；无效目标在原业务服务拒绝，不生成替代任务。
- 完整冒烟及资源清理、日用安装与加载在下文登记。

## 上游相关方案

沿用本功能已有上游取证：统一API/MCP/CLI的PR2016和旧MCP入口1919仍属独立授权/架构选择，本次不移植网关。只将现有原卡业务动作接入当前账户已授权的后门，不改变采用状态或任务状态机。

## 工作区和保留成果

工程记忆 dev 提交为 bbd0b396472e842d1be2356a4e62dae93cf667f1，包含权限候选 fe82ecbc5a9cc7943301897b6e35bfa9f97f10c7。共享dev出现其他工作未提交改动，全部保留；创建 `codex/resume-architecture-1130` 和 `codex/verify-permissions-1130` 两个独立工作树，分别继承现有图谱和已集成提交。未重新合并权限候选。

数据项目保留既有 `feature/s8-listen-sentence-score@e5a2caa667e7cb0f139be1acea733a536e0aab38` 和 `feature/s1-wecom-chat-detail@dde7498e394d77d01c46742adff9499781f26096`，S1未跟踪半成品不清理、不改写。主卡已有用户seq167完成确认，收口需避免级联掩盖score子卡未验收。

## 范围变化

初次缓存包含UID卡73e5517d-8c04-46b0-9f73-e658022cfc91；本轮实施前该卡已从数据开发群任务列表消失，按原ID详情返回bot/not-found。随后通过只读群库核查，deletedTaskIntakes 中存在原收件 intake-87c4d519-9d1e-437a-aba4-d991647339ad，确认已有删除标记；不恢复已删除任务，不重建替代卡、不称查询已完成。旧sql_analysis/20261125-UID982320225百科当前履约卡型细分/evidence保留，其查询分区为2026-11-24，不能当2026-11-30当前结果。其余五张原卡恢复输入见 recovery-inputs.json。

## 0.3.10.37 日用交付

npm包0.3.10-local.37已安装到desktop profile。安装路径源码和client.js与交付包一致，用户从Dock重开后/status已返回10项操作，确认运行实例加载。包位于本工作树 ds-bot/ds-bot-0.3.10-local.37.tgz。

完整冒烟55通过、2失败，失败仍为已记录的大视图回读和Writer压缩切段断言；本次未改对应模块，不称完整冒烟通过。冒烟进程及隔离web/mock均退出，3197/8897已关闭，无遗留pid和连接发现文件，专属隔离目录已清理。

三张原卡工作区选择已保存；权限卡因历史V4 round6未结束回执保护而拒绝选择，未绕过。已沿原卡要求任务助理核实旧执行停止，按原计划机制更新未完成节点的工作区。四张卡续跑均已受理，实际开工/提交另行核查。S8主卡结单输入暂未发送，等待score子卡独立复验。

## 实际恢复核查

发现旧工作树报错的关键条件：选择卡片工作区只约束后续派工，执行者DSH会话cwd仍需用宿主working_directory切换，shell cd不能改变会话header。已在共享ds-bot-task-slicing中补充该要求并按名称全文回读一致，仓库技能同步；原目录权限检查、原轮身份和start校验保留。已向架构及score原卡分别发送一次带稳定ID的具体技术补充，不重复派发。

原卡状态、轮次和检查点持续核查；管理员和助理的收件/发言只算交接，未据此认定任务开工或完成。
