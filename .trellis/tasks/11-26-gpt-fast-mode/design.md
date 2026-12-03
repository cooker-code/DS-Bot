---
id: "dsbot-source-trellis-tasks-11-26-gpt-fast-mode-design"
type: "guide"
title: "已确认设计"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-26-gpt-fast-mode-prd"
---
# 已确认设计

用户于本会话批准模型级 Fast 开关、本机转发和合入 dev。供应商模型设置通过公开 settings 服务改变 baseURL，保存原用户层地址、上游和启用模型到团队 state.modelFast（SQLite extra_json）。启动重新绑定回环端口并更新设置；停用恢复地址。模型请求与响应适配由 DSH 完成，插件仅转发 HTTP 并在选中模型的 JSON 正文写入 service_tier。关闭恢复供应商原请求行为，不承诺标准档位。转发使用不可猜测的独立路径，限制上游及 API 路径，禁止浏览器 Origin，拒绝重定向跟随；凭据仅随原请求传递。重启恢复信息先落库再修改宿主设置。修改排队，保存失败回滚。模型级路由不需要会话标记，适用于选中供应商的所有请求。

通过 store.onStoreSynced 订阅加载、adopt 和写锁交接，保持既有 secrets 回调；refresh 等待必要恢复完成，同状态通知在入队前跳过，避免阻塞无关轮询。转发使用自有 HTTP/HTTPS agent，退役停止新连接并等待已有回复结束，关闭时销毁自有空闲连接。
