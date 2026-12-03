---
id: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-prd"
type: "task-spec"
title: "群历史首屏回归与加载优化"
status: "draft"
parent: "dsbot-tasks-trellis"
---
# 群历史首屏回归与加载优化

用户要求：先测实际首屏加载耗时，解释为何0.3.10.38相对原包变慢，再做批量读取、旧历史按需加载和减少重复扫描，保留完整历史及现有任务流程；验证通过后本地打包安装，用户自行重新加载。

验收：同一DSH rc.5、同一隔离历史输入，记录点击群到最近消息可见的冷／暖首屏、接口请求数和服务计算时间；对比实际.37/.38包及修复。原消息、锚点范围、scope、归档、换段和任务来源不丢失；活动讨论仍更新，失败可重试，切群迟到结果不串。通过针对性／任务流程回归、独立复核、资源清理后打包安装到既有desktop/web，不重启日用宿主。

边界：只改DS Bot，通过公开DSH API；不改宿主、不读取其私有会话文件，不清理或迁移用户历史，不发送真实群消息，不改变任务推进与授权。

## TODO（协调／实施负责人：Codex主会话）

- [x] H1 已完成（负责人：Codex主会话；证据：evidence/browser-metrics.json、service38.json；实际.37/.38相同历史无显著退化，日用冷等待未受控，不能伪记已复现）：记录日用窗口只读观察与隔离冷／暖首屏，比较.37/.38实际包并归因。
- [x] H2 已完成（负责人：Codex主会话；证据：evidence/targeted.log，浏览器50次读取→2批）：增加受校验批量读取与前端同屏请求合并，保留单项入口和活动更新。
- [x] H3 已完成（负责人：Codex主会话；证据：evidence/history-regression.log中的旧段按需、重试、切群与完整翻页测试）：旧历史按需加载，查看存档不先恢复执行Agent；保持完整向前翻页。
- [x] H4 已完成（负责人：Codex主会话；证据：evidence/targeted.log、service-fixed.json；只读100范围计算约3–11ms）：为原消息账本建立可失效的内存范围／锚点索引，不另存正文或任务状态。
- [x] H5 已完成（负责人：Codex主会话；独立复核：history_regression_review；证据：全仓3715/3715、最终索引14/14、evidence/review.md、cleanup.json；日用冷等待未受控复现，保留用户验收）：真实首屏复测、历史语义与现有task回归、独立审查与自建资源清理。
- [x] H6 已完成（负责人：Codex主会话；39版desktop/web各195/195文件一致；证据：evidence/package-delivery.md、install-verify.json；运行实例由用户重新加载）：递增本地版本，构建打包、安装两个既有profile并逐文件核对；用户自行重新加载。
