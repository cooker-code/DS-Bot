---
id: dsbot-group-intake-reliability-prototype-20261203
type: guide
title: 原消息受理状态的局部原型说明
status: draft
parent: dsbot-group-intake-reliability-20261203
references: [dsbot-ui-design, dsbot-group-intake-reliability-design-20261203]
---

# 原消息受理状态的局部原型说明

用户正在日常 DS-Bot 群中等待需求被接收，关心消息是否保存、是否已经开始处理及失败后消息是否保留。原型仅为现有原消息下方的一条系统状态行，无新增按钮、页面或设置；实现沿项目主题、字体和事件行。

静态原型入口为 [intake-status.svg](intake-status.svg)，同源预览为 [PNG](intake-status.png)。图上展示一条原需求及该位置在不同事实下的互斥状态，下面的状态对照用于审核文案，不是同时出现在产品中的多条消息。图中时间为说明用样例，不是预计耗时。

| 英文源文案 | 中文显示 | 真实依据 |
| --- | --- | --- |
| Received. Waiting for the admin. | 已收到，等待管理员受理 | 原收件已保存，尚未领取 |
| The admin is checking this request. | 管理员正在核对这条需求 | 原收件已被当前合法管理会话领取 |
| Accepted. Waiting for the admin to continue. | 已受理，等待管理员继续处理 | 卡和管理员 reception 绑定已保存，专用会话尚未实际领取 |
| Sent to the task assistant. Waiting for analysis. | 已交任务助理，等待需求分析 | 原交接已持久送达，未发布需求分析 |
| The admin connection failed. This message has not been read yet. | 管理员连接异常，当前消息尚未读取 | 原消息仍排队，错误属于目标会话，不能称此消息处理失败 |
| Processing status is unconfirmed. Your message is kept. | 处理状态待核实，原消息已保留 | 原消息已保存但领取/投递结果不明 |

状态不替代管理员真实答复，不自行新建 task，不显示内部 Session/绑定编号。成功或工作中颜色只有真实回执支持才采用；警告必须配文字，支持深浅主题、窄屏换行及 role=status 的非打断式状态更新。等待时长根据 receivedAt 计算，过时快照不当作精确排队量，不提供预计结束时间。

专用管理员会话实际领取后才可显示“管理员正在处理此任务”；仅创建绑定或投递成功不足以进入正在处理。总体完成后的最终报告按原通知回执判定，不借状态行伪造管理员发言。

此次为既有界面的有限反馈修订，沿 PRODUCT.md 与 specs/design-ui.md 的产品约定；不需要新的视觉方向或生成图片探针。SVG/PNG 为可审阅的局部示意，不代表宿主界面已经实现或通过浏览器验收。当前状态为 pending_user_approval。
