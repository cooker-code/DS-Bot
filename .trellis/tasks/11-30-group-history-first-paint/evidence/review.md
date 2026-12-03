---
id: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-evidence-review"
type: "verification-report"
title: "独立只读复核"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-prd"
---
# 独立只读复核

复核者：history_regression_review（deep_reviewer）。以下结论由主会话转存其只读回执。

结论：通过。未发现阻止打包交付的必修问题。固定产品候选 `c8d6218f66e2f2047e4b618754c8a5e069c8b053`，父提交 `e6848adcde514393324df34cee238ce243d69ec6`；独立审核者已确认固定提交与刚复核的最终源码一致，产品文件相对 HEAD 无差异。后续只增加证据与安装回执，不更改产品候选。

## 已检查范围

- 批量与单项同源读取，1–64项边界、safe integer、anchor长度、旧分段群ID定位、只读授权；未进入 Bot 工具合同。open/active/speaking、calledIds 与单项一致。
- 未带 scope 锚点由下一物理锚点闭合；单 scope 由后续包含相同 scope 的锚点闭合；多 scope 与空 scope 保留原开放规则。重复 anchor ID 取首条，缺失 anchor 按大于 from 的最小锚点闭合；scope 过滤未改。
- 客户端只共享在途请求，按群分组和64项切批；成功或失败都移除 pending，失败返回 null 由原 cell 重试；活动回复不缓存为闭合结果。
- EarlierParts 首次不请求，点击后沿 cursor 完整分页；失败保留游标，generation 屏蔽切群后的迟到响应。该组件在有前段的 handoff 开头出现，不给普通无前段聊天新增空查询。
- earlierPage 只读公开 sessionController.page，缺少 turn/start 时向前查找 seed；当前 chatPage 保留原 Agent/throughSeq 投影。
- seq 索引追加增量维护 max/ordered/revision；重复 seq 二分上下界保留全部，乱序旧记录保留文件顺序；写失败回滚并失效索引。只读文件增长、接管写权与 drop 换 book 对象，WeakMap 不复用旧书。锚点索引随 revision 重建。
- 旧群移除成员先物化原隐式开发/Git 集成角色，只禁用被删除者；SQLite 保存、失败回滚和重启回读有回归覆盖。
- 独立运行 build-client.mjs --check 退出0；git diff --check e6848adcd -- 无输出。

## 回读证据与边界

定向28/28，历史175/175，最终ledger/index14/14；全仓3715/3715，23 suites退出0；build/lint与199接口覆盖通过。任务7端口关闭，无自建Node进程，CUA测试页0。模拟模型和只读加载验证不等于业务模型验收。

同一180轮群聊，.37点击首屏360ms、.38为295ms、修复287ms，暖282–290ms；原50次读取变2批。日用插件账本100锚点计算由31–45ms降至3–11ms。小输入整页重载上界原758ms、修复909ms，不能声称整页加载显著降低。

没有受控复现日用窗口的多秒冷等待，不能宣称定位或消除了唯一根因。首启 lifecycle 恢复扫描只是一项未证实的竞争因素，本次不禁用任务恢复来换取性能。未读取 DSH 私有会话或凭据；打包、profile安装与用户重载由主会话另行记录。
