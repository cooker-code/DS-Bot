---
id: "dsbot-decision-thinkrail-hierarchy"
type: "decision"
title: "ThinkRail 文档采用六类层级并保留原始正文"
status: "draft"
parent: "dsbot-adr"
references: ["dsbot-module-engineering","dsbot-thinkrail","dsbot-specs-index","dsbot-task-thinkrail-document-hierarchy"]
---

# ThinkRail 文档采用六类层级并保留原始正文

## 背景与用户决定

当前文档混合了系统设计、工程规范、任务材料、导航和技能，同级类型难以用于浏览。2026-12-01，用户在当前 Codex 会话确认按架构、task、规范、决策、ideas、资料组织，并要求整理 DS Bot 文档；决策回答模块为何这样设计，ideas 保留尚未实现的用户想法。

2026-12-02，用户将 DS-Bot 的六类结构确定为 ThinkRail 项目文档抽取标准，并将显示顺序调整为架构、规范、决策、资料、ideas、task。分类入口以数值 order 固定顺序；根 AGENTS.md 与类型创建默认值承接后续文档的格式、保存位置及归属，原有正文位置和稳定身份继续保留。

## 采用方式与理由

使用现有 parent 关系建立项目入口、六个分类和模块层级，继续接受各正文原有的类型；type 表达文档职责，分类由父链决定。Trellis 原始任务、技能和上游专项材料保留原路径，索引链接原文，便于沿用工具路径并避免重复正文。

只在存在明确业务职责时使用模块类型。开发规范和导航使用自身类型；任务材料归任务，任务以 references 或 implements 关联模块。一份决策可以关联多个模块，模块的当前设计与决策理由分别维护。

## 影响与边界

新增或改动文档必须维护身份、父链和必要关联。分类调整不改变已有任务状态、审查历史或产品行为，也不把想法升级为已批准的需求。当前面板仍逐项显示原始 type；目录通过文档图实现，界面分组控件属于插件的后续能力。

本记录保留 draft，表示新增文档尚未完成用户正文审阅；上面的用户决定来自当前会话，不冒充对新正文的审查。
