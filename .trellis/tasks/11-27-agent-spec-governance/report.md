---
id: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-report"
type: "verification-report"
title: "项目规范正文归位与引用检查"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-agent-spec-governance-prd"
---
# 项目规范正文归位与引用检查

本报告记录规范正文归位阶段；后续系统架构总览重组与四条批注处理见 [architecture-review.md](architecture-review.md)。

- 日期：2026-11-27（Asia/Taipei）。
- 范围：原任务 R1—R5 及用户补充的 R6；最终规范直接落实到当前项目主目录。
- 工作分支：docs/agent-spec-governance，基线 39e3cdcb38f3561a21a79f9b9ede04ab8bac7a84。
- 状态：文件修改、正文迁移和针对性自检完成；未提交、推送或执行 Git 合并。用户验收另行判断，本轮没有独立审核。

## 最终规范位置

| 主题 | 正文与阅读范围 |
| --- | --- |
| 项目目标、通信机制、工程团队协作及设计索引 | [goal-and-requirements.md](../../../specs/goal-and-requirements.md)，原设计索引 40 个目标保留。 |
| UI 设计规范 | [design-ui.md](../../../specs/design-ui.md)，完整迁入原 567 行 UI 标准，保留主题、颜色、字体、尺寸、圆角、阴影、图标、Bot 形象、动效、组件、设置文案、可访问性、原版本偏差与决定记录；现为 579 行，包含元数据与版本边界说明。 |
| 数据库、API 与持久化 | [database.md](../../../specs/database.md)，原空入口已替换为真实存储实现、业务 API、锁、事务、升级、数据归属、离线维护和相关测试入口。 |
| 开发、验证与验收 | [development.md](../../../specs/development.md)，保存原中文贡献指南的规范正文；中英文 CONTRIBUTING 保留贡献导航。 |
| 发布与本地交付 | [release.md](../../../specs/release.md)，完整保留原发布检查表、本地版本、日用安装和完成标准。 |
| 上游检索与采用 | [upstream.md](../../../specs/upstream.md)，保存项目级检索规范与采用边界；工具、台账与专项记录仍归 scripts/upstream-sync。 |
| 目录与文档职责 | [architecture.md](../../../specs/architecture.md)、[规范导航](../../../specs/README.md)、[文档导航](../../../docs/README.md)。 |
| Thinkrail 与维护责任 | [thinkrail.md](../../../specs/thinkrail.md)，明确规范正文在 specs；实施者随改动更新，架构责任人核对，审核者检查，助理跟踪遗漏，维护者决定架构及已定设计变更。 |

原 docs/plans 详细设计正文保留。旧 UI、发布检查和 SQLite 参考路径只留阅读导航；现行规则不再在两处并行维护。相关主动入口、设计技能、程序化设置技能、Git 文档、产品上下文、手册与 Trellis 导航统一指向新正文。

## 正文完整性检查

- UI 标准：原文 431 个非空行均能在新正文中找到，链接仅按目录变化调整，遗漏 0。
- 发布检查：原文 132 个非空行完整保留，遗漏 0。
- SQLite 维护正文：原文标题之外的 56 个非空行完整保留，遗漏 0；新增存储边界依据 store.js、team-storage/split.js、split-schema.sql 和相关测试文件核对。
- 上游检索：原 6 条规则完整保留，遗漏 0；沿用上一轮同一来源版本的上游检索证据，本轮不执行上游移植。
- 开发规范：原有规则、命令与验收正文保留；变化限于标题、语言导航、开场说明和相对链接。另检查 26 条规则与执行入口，遗漏 0。
- 原设计索引 40 个目标保留。通信机制章节保留并更新规范引用。
- specs 内未发现本轮涉及的“具体内容后续补充”“暂作为待整理”“不复制详细条目”或“由团队填写”等空入口表述。

## 链接与实际文件检查

对本轮 30 份规范及引用文件，检查代码围栏外的 433 个本地链接和标题锚点，错误 0；空白检查错误 0。旧规范路径均保留导航，主动规则入口指向 specs。

在应用到主目录前逐文件核对基线未被其他工作改变；git apply --check 成功后应用本轮文档补丁。随后逐文件核对主目录与候选内容一致，30 份均匹配。最终补丁还在原始基线副本执行 git apply --check 成功。补丁只涉及 Markdown，没有暂存、提交或改写既有代码和运行配置。

[本轮补丁](evidence/specs-canonicalization.patch)以用户本次补充前的主目录内容为基线。[检查数据](evidence/specs-completion-checks.json)记录实际文件、链接及要求覆盖结果；之前的 task-only.patch 属上一轮修改，不代表本轮完整范围。

## Thinkrail 结构检查

当前没有 spec_* 工具，使用 Thinkrail 源码 c10f8808cee693e4abffeeb1844a132ed0a91cc5 的校验核心。先在任务工作树用 SpecIndex 检查候选，再在实际项目的 specs/ 与 .trellis/spec/ 构建规格图，排除其他工作树副本。

实际项目范围识别 14 个节点，必填字段、类型和状态检查无误；悬空 ID 0、重复 ID 0、父级环 0。此结果只证明声明范围的结构有效，不证明 Thinkrail 界面运行状态，也不代替正文与源码核对或用户验收。draft 状态保持原样。

## 验证范围与资源

本轮是文档归位和引用维护，按开发规范未运行应用构建、单元测试或真机 UI 测试；原有可执行示例按文本原样迁移，没有执行 SQL、安装命令、日用设置或模型请求。未启动浏览器、业务服务或 Thinkrail；本轮命令已结束。临时基线副本在生成补丁并完成应用核对后删除，任务工作树和证据保留供审阅。
