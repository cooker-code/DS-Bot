---
id: dsbot-completion-answer-evidence-prd
type: trellis-prd
title: 已采用答复不应阻止原任务自动结单
status: draft
parent: dsbot-tasks-trellis
references: [dsbot-design-task-lifecycle-role-plugins, dsbot-task-roles]
---

# 用户问题与当前事实

用户指出停止自动测试、接手验收后流程仍未结束，一个环节卡住就使整个需求无法收尾。原卡 ae437c35-46e3-455b-8e88-7d197b60e6f8 在修订98已保存开发提交、三项独立测试及资源清理回执，开发和测试均completed，无未解决问题，集成不适用，未要求人工终验；整体却pending，下一步为旧授权答复的ANSWER_NOT_APPLIED。同次详情中该题handling=applied、readiness=true。

根因：整体派生与节点问答检查为了忽略issue阻塞而清空lifecycle.issues，误删了答复采用所依赖的issue.decisions证据。修复应保留证据，只选择是否检查未解决issue的阻塞。

## 实施与验收边界

1. 已采用答复保留原问题、版本与决定证据，公开问答、节点问答阻塞与整体状态结论一致。
2. 有效开发和测试回执已齐、无其他阻塞且合同不要求人工终验时自动完成；不再唤起模型核算、不重复派工、不开新开发或测试轮。
3. 未答、未采用、旧版本决定、真实未解决问题、停止和必要人工终验继续按原合同处理，不增加绕过校验入口。
4. 不手改日用SQLite，不把停止测试或接管验收伪装成用户已验收通过，不改原功能候选92fc173c7429450154485974f6a4ed49b9e4b45e。
5. 复用现有原卡功能验收。独立检查者执行本修复的定向代码验证及SQLite往返，在固定候选只读复核；沿既有授权打包并安装Desktop/Web，不主动重启DSH。

## 上游检索与归属

已核对缓存upstream/main=5e9b7da8882da3b68d8a0624342708c2150a9156及原生命周期设计中的上游协调方案；本次判定在本地project-question-state/project-lifecycle/project-questions内，没有在该来源检出ANSWER_NOT_APPLIED同名实现。不进行上游移植或新增协调系统。
