---
id: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-implement"
type: "guide"
title: "观察步骤"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-task-archive-removal-prd"
---
# 观察步骤

1. 先读取已安装39版对应的Plan、实现和历史验证，保存目标日用群配置基线。
2. 从正式用户入口发给小圈，记录实际taskId；没有合规入口时不扩展本机socket白名单，不提取DSH私有认证。
3. 通过project-task-list/detail持续观察真实变化；按真实事件更新timeline和TODO，不把送达记为开工。
4. 对具体问题向原助理提供事实和必要来源；不代替它发布v2、改状态、派工或验收。
5. 开发结束读取固定候选与差异，按实际合同核对验证、目标和五阶段。报告每一步API、Prompt与宿主责任是否符合Plan。
