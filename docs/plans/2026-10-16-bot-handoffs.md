---
id: dsbot-design-pointer-bot-handoffs
type: navigation
title: "Bot 之间派活：状态、合并和派活树（旧址导航）"
status: draft
references: [dsbot-design-bot-handoffs]
parent: "dsbot-legacy-designs-index"
---

# 设计正文已归位

本页仅保留旧链接入口。正文已迁至 [Bot 之间派活：状态、合并和派活树](../../specs/features/collaboration/2026-10-16-bot-handoffs.md)，后续只维护新位置。当前实现与源码核验范围见 [功能导航](../../specs/features/README.md)。

## 原章节入口

- <a id="bot-之间派活状态合并和派活树"></a>[Bot 之间派活：状态、合并和派活树](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#bot-之间派活状态合并和派活树)
- <a id="为什么"></a>[为什么](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#为什么)
- <a id="已定的行为"></a>[已定的行为](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#已定的行为)
- <a id="状态"></a>[状态](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#状态)
- <a id="没读的消息合成一条"></a>[没读的消息合成一条](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#没读的消息合成一条)
- <a id="请求身份request_id"></a>[请求身份（request_id）](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#请求身份request_id)
- <a id="派活树"></a>[派活树](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#派活树)
- <a id="放弃一条等待"></a>[放弃一条等待](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#放弃一条等待)
- <a id="不许发给在等结果的-bot"></a>[不许发给在等结果的 Bot](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#不许发给在等结果的-bot)
- <a id="去掉的上限"></a>[去掉的上限](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#去掉的上限)
- <a id="规则文字"></a>[规则文字](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#规则文字)
- <a id="不做什么"></a>[不做什么](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#不做什么)
- <a id="已知限制"></a>[已知限制](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#已知限制)
- <a id="变更"></a>[变更](../../specs/features/collaboration/2026-10-16-bot-handoffs.md#变更)
