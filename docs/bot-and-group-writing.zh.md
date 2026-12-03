---
id: "dsbot-source-docs-bot-and-group-writing-zh"
type: "guide"
title: "Bot 简介与群公告写作规范"
status: "draft"
parent: "dsbot-docs-index"
references: [dsbot-runtime-flows, dsbot-code-structure]
---

# Bot 简介与群公告写作规范

本页只说明可长期复用的文案规则。任务生命周期、角色职责和当前代码入口分别由[运行流程](../specs/runtime-flows.md)、[节点状态与交互](../specs/docs/node-state-interactions.md)及[代码结构](../specs/code-structure.md)维护；群公告不复制这些规则。

| 对象 | 应说明什么 | 不应写成长期规则的内容 |
| --- | --- | --- |
| Bot 简介 | 负责的输入、输出、证据和交接边界 | 当前人员、临时任务进度、未核实的内部实现 |
| 群公告 | 收件、授权、复核和升级时谁负责 | 特定项目目录、一次性卡号、当前成员名单或历史环境限制 |

简介以一句职责定位开始，再用短段落说明接到什么输入、产出什么、何时交给谁。公告从实际操作条件开始，保留换人后仍成立的约定，例如“先读取当前卡和回执，再判断是否恢复”。

正文使用真实 Markdown 换行，段间空行、列表使用 `- `。如所在产品仍对简介或公告设置长度限制，保存后按该产品实际计数规则回读，不将本页的历史字数范围当成程序校验。岗位文本见[项目群 Bot 简介](bot-role-profiles.zh.md)，细化的操作建议见[岗位手册](bot-role-handbook.zh.md)。
