---
id: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-design"
type: "guide"
title: "变更边界"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-30-group-history-first-paint-prd"
---
# 变更边界

当前不足：群讨论回复以单轮请求读取，范围解析多次扫描全账本；EarlierParts挂载立即拉取前一段，partPage先resolveAgent再分页。不能仅凭这些旧路径解释新包现象，先做受控首屏测量和包内容比较。

数据流：DSH当前聊天窗口＋DS Bot已加载的讨论组件 → 同屏读取队列 → 受校验group rows批量API → 账本内存索引 → 逐锚点原格式结果 → 界面分别更新。旧段只在用户请求／向前滚动时按原游标读取。

预计文件：host/ledger.js、host/groups.js负责索引与原范围语义；host/channel.js负责批量输入校验及旧入口同源；client/team-actions.js及新小型读取队列负责同屏批量；client/cells.js负责旧段触发与缓存／活动讨论；host/parts.js避免只读旧页唤醒执行Agent；接口与消息账本设计文档同步。若实际回归位于其他路径，先给证据再扩大最小修复。

验收保留：同seq锚点、task scope筛选、旧格式、归档、活动／静默状态、只读宿主跟随追加、末行中断和持久写失败回滚。索引只派生原账本，不改持久事实，不按条数丢历史。新接口不进入Bot工具清单，不扩大权限。
