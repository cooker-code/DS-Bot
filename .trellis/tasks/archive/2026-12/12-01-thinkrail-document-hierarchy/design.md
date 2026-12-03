---
id: dsbot-design-thinkrail-document-hierarchy
type: guide
title: ThinkRail 文档层级整理方案
status: draft
parent: "dsbot-task-thinkrail-hierarchy-index"
references: [dsbot-thinkrail]
---

# ThinkRail 文档层级整理方案

采用 ThinkRail 已有 parent 单父级树：specs/README.md 为项目入口，架构、task、规范、决策、ideas、资料为六个直接子节点。分类入口是 navigation，不伪装为模块或已生效规范。

架构、task、规范分别新增 specs/architecture/、specs/tasks/、specs/standards/README.md；决策和 ideas 使用既有 specs/adr/、specs/ideas/，资料复用 docs/README.md。七组功能在各自 specs/features/ 子目录增加模块入口，原详细设计按所在功能组挂接。

文件继续由既有目录拥有。parent 只表达唯一浏览归属；references 保留跨分类阅读关系；任务实现关系仅在正文有依据时写入 implements。已有任务层级和状态不由文档分类推断。

通过 YAML 语法节点范围只替换目标元数据，保留其他字段、注释和正文。写入前比对读取内容，发现并发变化即停止该写入，不覆盖。项目 .thinkrail/types.json 仅使用现有 label、directory、path、headings 字段，不引入尚不支持的分类配置。

上游依据为本地 vendored JetBrains/thinkrail 7d1a1aece1a165ce0cffe119a46ef2fdb5f6e5c0 的图格式；参考组合方案来自 cooker-plugin/specs/trellis-thinkrail-integration.md。当前能力足以通过文档关系组织目录，无须新增插件行为。
