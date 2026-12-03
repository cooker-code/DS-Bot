---
id: "dsbot-browser-backends"
type: "submodule-design"
title: "浏览器后端插件入口"
status: "draft"
parent: "dsbot-module-capabilities"
references: ["dsbot-module-capabilities","dsbot-design-browser-plugins"]
---

# 浏览器后端插件入口

[目标与范围](browser-backends-goals.md)定义本子模块的使用者与完成条件。

## 职责与源码边界

browser-plugins/refs、script、task 是三个有独立 package.json 和 apply(ctx,config) 的 DSH 插件入口，分别提供编号操作、脚本执行与目标执行；均复用 ds-bot/src/host/browser 的 mount 与工具定义，不是三套独立服务。主插件的 browser-plugins.js 选择并挂载对应实现。

## 接口、数据与依赖

各入口暴露插件名、apply、工具定义及提示词；依赖 DSH 工具 API 和共享 browser 实现。主插件按 Bot 身份管理 profile，独立入口也支持按 Session 选择目录键，默认临时目录不能等同日用 Bot profile。浏览器进程、模型调用和宿主组件分别判断。

## 约束

按用户配置选择一个后端；登录、付款、验证码等交接沿原 browser_handoff/resume 合同处理。当前只维护 macOS 分支；未在本次抽取启动浏览器或验证外部站点。

来源：[原始插件说明](../../../browser-plugins/README.md)、[refs 入口](../../../browser-plugins/refs/index.js)、[task 入口](../../../browser-plugins/task/index.js)、[主插件挂载](../../../ds-bot/src/host/browser-plugins.js)。
