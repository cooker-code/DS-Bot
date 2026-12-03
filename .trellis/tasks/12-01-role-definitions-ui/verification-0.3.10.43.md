---
id: delivery-role-settings-0-3-10-43
type: "verification-report"
title: 共享角色精简与删除的验证和交付记录
status: draft
references: [task-role-definitions-ui-1201, dsbot-task-roles, dsbot-tools, dsbot-release]
parent: "task-role-definitions-ui-1201"
---

# 共享角色精简与删除的验证和交付记录

## 本次范围

在 dev 上完成角色定义页去除工具选择与任务操作、群角色共享定义、Bot 个人说明用途区分及普通角色确认删除。正式任务状态继续由 project_task 回执和宿主程序维护；旧 tools 限制、个人说明、Prompt 版本和历史任务快照保留。产品规则正文见 specs/task-roles.md，工具清单见 specs/tools.md。

删除时先校验版本、写权、受保护身份、群分配和未完成任务引用。成功在共享定义保留删除标记、审计及历史，从可选目录移除；种子初始化不恢复已删除内置角色，已删除 ID 不可分配或编辑。确认期间锁定切换和其他编辑；失败显示具体原因，可取消。

## 已核实结果

| 用户可见行为／检查 | 结果与证据 |
| --- | --- |
| 角色页保留简介、工作指引与历史，不再出现工具选择或任务操作清单 | 组件测试和隔离 rc.5 实际中文页面通过；普通角色删除位于内容底部，系统管理角色不出现删除入口。 |
| 删除需要确认，成功后退出该角色并从目录移除 | 实际页面确认并删除“可删除验证角色”，选择自动回到管理员；被两个群引用的角色删除被拒绝，页面显示先解除分配。 |
| 群直接共享角色定义，个人说明与职责分工明确 | 两个隔离群引用同一角色 ID，共享简介更新后仍只有一份定义；个人专长文字通过原 API 保存，界面说明职责来自已分配角色和任务。 |
| 正式任务与删除保护 | 8份相关测试共104项通过，覆盖角色上下文、群角色、语言、样式、漏交卷、SQLite重启、过期版本、只读拒绝、写入失败回滚、删除后历史保留和内置角色不复活。见 evidence-shared/tests.log。 |
| 构建、lint与接口登记 | npm run build 通过；lint退出0，保留既有warning；199个operator端点各登记一次，新增删除入口未加入模型工具及本机后门白名单。 |
| 原生 DSH 流程 | DSH 0.2.2-rc.5、隔离 profile、脚本模拟模型；无需独立测试主线已通过。需独立测试主线也通过；本次宿主与模拟模型PID 13013/13016已退出，入口进程已退出，53144/53145/53146均释放，隔离数据目录删除，两个IAB临时标签页关闭。未创建独立浏览器上下文或Chrome克隆。见 evidence-shared/native-test.json、native-na.json、cleanup.json。 |

![最终角色页](evidence-shared/role-definition.jpg)

![共享角色仍被群引用时拒绝删除](evidence-shared/delete-role-refused.jpg)

![个人说明用途](evidence-shared/personal-profile.jpg)

这些验证不等于用户验收，也不代表真实业务模型的内容质量。未执行全量通用冒烟，不将已有范围外问题记为通过。

## 固定候选、独立复核与安装

产品版本为 **0.3.10.43**，npm 包版本为 **0.3.10-local.43**。产品候选为 `dev@29565dc197b93984c9dca15bc0c517de785a106d`，后续提交只补交付回执。已完成独立只读复核，未发现阻塞问题；审核者额外复验4项高风险用例，以及删除内置 testing 后三种阶段选择。见[独立回执](evidence-shared/independent-review.md)。

安装包：[`ds-bot-0.3.10-local.43.tgz`](../../../ds-bot/ds-bot-0.3.10-local.43.tgz)，绝对路径 `/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/ds-bot-0.3.10-local.43.tgz`。从 dev 执行 npm pack，195个包内文件与候选源码逐字节一致，包大小1,816,653字节。见 evidence-shared/package.json。

经公开 DSH 0.2.2-rc.5 CLI 顺序安装，两个命令均退出0；每个profile将全部包文件与tarball逐字节比较，并检查多余文件：

| Profile | 已安装版本 | 文件数 | 缺失／不同／额外 |
| --- | --- | ---: | --- |
| desktop | 0.3.10-local.43 | 195 | 0／0／0 |
| web | 0.3.10-local.43 | 195 | 0／0／0 |

安装目录为 `/Users/blank/.dsh/profiles/{desktop,web}/node_modules/ds-bot`，见 evidence-shared/install-commands.json、installed-files.json。**已安装，待用户重启加载**；本次未主动退出或重启日用DSH，未将运行实例记为已加载，也未操作日用团队的角色配置。

ThinkRail结构检查通过，未伪造规范面板审查记录；新增及更新说明继续保持真实draft状态。用户可按日常习惯完全退出DSH后从Dock重新打开，用户验收由用户判断。
