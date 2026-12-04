---
id: dsbot-report-bot-capability-description-20261201
type: verification-report
status: draft
title: Bot 能力说明实现与加载机制核查
parent: dsbot-task-bot-capability-description-20261201
references: [dsbot-ui-design, dsbot-task-roles, dsbot-tools]
---
# Bot 能力说明实现与加载机制核查

能力名称下新增共享库 description，长文单行省略，使用公开 DSH Tooltip 显示全文，并支持真实键盘导航。原有开关、连接状态和 Codex 下次消息生效提示保留；没有 description 不生成说明。实现位于 `ds-bot/src/client/capability-settings.js` 与 `styles.js`，已构建 `client.js`，UI 规范同步。

## 用户可见检查

1. O1：隔离 DSH Web 的 Bot 设置中，名称下显示说明，长说明省略；悬浮与 Shift+Tab 键盘聚焦分别核对完整原文。见 [悬浮全文截图](evidence/description-hover.png)。
2. O2：开关经界面操作后通过正式 API 回读绑定；用途说明与运行状态分别显示，空说明不生成内容，760px 视口中说明不遮挡开关。见 [窄布局截图](evidence/description-narrow.png)、[七项 UI 断言](evidence/ui-verification.json)。
3. O3：代码中的 `task-role-prompts.js` 是内置种子与缺省值。`activePrompt` 优先选取已存最新有效版本；`updateTaskRolePrompt` 新增用户版本，经团队存储落到 catalog.sqlite 的 role_prompt_versions.body。管理会话读当前定义，正式执行轮次优先取派工保存的快照。P02 是设计中“助理需求分析与执行规划”，P03 是“开发或其他实现者”；助理当前文本合并 P02/P06，development 使用 P03。这些是设计段落编号，与 SQLite prompt_id 和 version 字段不同。

## 技能与上游相关方案

当前 DS Bot 将技能通过公开 `ctx.skills.register` 注册，含正文的服务端对象不等于模型请求已包含正文。[DSH 官方技能说明](https://github.com/deepseek-ai/deepseek-harness/blob/master/packages/skill/tool-skill/README.md)区分目录的名称／说明与 `skill {name}` 返回的完整指引；用户显式调用技能也可以注入正文。只有当前任务明确匹配时才加载适用技能，不能从目录摘要推断具体操作，也不要求读取全部技能。Codex 本地适配器提供已选技能目录，不直接把所有正文拼到开发者指令中。这里是源码及官方契约核查，不是日用模型请求采样。

固定 upstream/dev `bc6f84ca4b7ed2b320269cfefc4fae4a8b2eb968` 与在线 PR 正文共同核对：[上游 #2019](https://github.com/Fei-Craft/DS-Bot/pull/2019)增加按会话 use_pack/drop_pack 及能力目录；[#2035](https://github.com/Fei-Craft/DS-Bot/pull/2035)增加常驻／清单／关闭的设置。二者上游已合入，本地台账仍是暂缓未实施，需要适配本地任务及权限机制。本次仅参考，不变更采用状态或移植运行时。

## 检查、复核与清理

- `npm run build`、`node scripts/build-client.mjs --check`、`git diff --check` 通过。
- styles/style-debt 两份测试共17项通过。`npm run lint` 退出0，无错误；原有其他文件警告仍在，本次相关代码未产生警告。
- 独立只读复核检查了组件、样式、生成物和 UI 规范，未发现本次范围内的问题。
- 真实 DSH 公开 CLI `0.2.2-rc.5`，独立 profile，模拟模型测试台；未运行真实业务模型回合。全部7项 UI 断言通过，pageErrors 为空。
- [清理记录](evidence/cleanup.json)：脚本、测试浏览器、宿主与模拟模型进程均已退出，54371/54372端口释放，隔离目录已移除；浏览器临时克隆前后均2个，新增残留0个，保留用户原资源。

用户随后授权打包并安装到日用 DSH，由用户本地重新加载；本次 0.3.10.44 的候选、安装和加载状态见[交付记录](delivery-44.md)。没有更改日用 SQLite、角色工作指引或技能绑定。未采集截图中那次助理的实际 skill/read 调用，因此不把机制核查和 UI 展示改动说成已经解决耗时根因；用户验收另行进行。
