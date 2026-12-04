---
id: "dsbot-source-trellis-spec-backend-quality-guidelines"
type: "trellis-spec"
title: "质量指南"
status: "draft"
parent: "trellis-spec-backend"
---
# 质量指南

> Backend 开发的代码质量标准。

---

## 概览

<!--
在此记录项目的质量标准。

需要回答的问题：
- 禁止哪些模式？
- 强制执行哪些 lint rule？
- 测试要求是什么？
- 适用哪些 code review 标准？
-->

（由团队填写）

---

## 禁止模式

<!-- 绝不能使用的模式及其原因 -->

（由团队填写）

---

## 必需模式

<!-- 必须始终使用的模式 -->

（由团队填写）

---

## 测试要求

涉及 IM 回复时，让一条消息从业务入口经过真实平台适配器到本地模拟网关。网关按平台契约校验命令和收件人字段；分别断言匹配回执、拒收和无回执时的发送结果。记录调用的假适配器可验证聊天路由，真实账号可见性需用真实收件端单独验收。参见[企微漏测补录](../../tasks/11-23-wecom-dm-room/prd.md)。

<!-- 期望达到什么测试级别 -->

（由团队填写）

---

## Code Review Checklist

<!-- Reviewer 应检查什么 -->

（由团队填写）
