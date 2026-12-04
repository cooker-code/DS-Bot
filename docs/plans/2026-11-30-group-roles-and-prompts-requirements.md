---
id: dsbot-design-pointer-group-roles-and-prompts-requirements
type: navigation
title: "群内多角色、管理员职责与 SQLite 持久化：需求补充（旧址导航）"
status: draft
references: [dsbot-group-roles-requirements]
parent: "dsbot-legacy-designs-index"
---

# 设计正文已归位

本页仅保留旧链接入口。正文已迁至 [群内多角色、管理员职责与 SQLite 持久化：需求补充](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md)，后续只维护新位置。当前实现与源码核验范围见 [功能导航](../../specs/features/README.md)。

## 原章节入口

- <a id="群内多角色管理员职责与-sqlite-持久化需求补充"></a>[群内多角色、管理员职责与 SQLite 持久化：需求补充](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#群内多角色管理员职责与-sqlite-持久化需求补充)
- <a id="1-要解决的问题"></a>[1. 要解决的问题](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#1-要解决的问题)
- <a id="2-已确认的要求"></a>[2. 已确认的要求](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#2-已确认的要求)
- <a id="3-管理员保留什么拆出什么"></a>[3. 管理员保留什么，拆出什么](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#3-管理员保留什么拆出什么)
- <a id="31-建议的职责边界"></a>[3.1 建议的职责边界](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#31-建议的职责边界)
- <a id="32-管理员为什么特殊"></a>[3.2 管理员为什么特殊](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#32-管理员为什么特殊)
- <a id="4-多角色与具体任务怎样结合"></a>[4. 多角色与具体任务怎样结合](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#4-多角色与具体任务怎样结合)
- <a id="5-promptapi-与宿主各负责什么"></a>[5. Prompt、API 与宿主各负责什么](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#5-promptapi-与宿主各负责什么)
- <a id="6-sqlite-持久化需求"></a>[6. SQLite 持久化需求](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#6-sqlite-持久化需求)
- <a id="61-明确的数据对象"></a>[6.1 明确的数据对象](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#61-明确的数据对象)
- <a id="62-必须满足的保存规则"></a>[6.2 必须满足的保存规则](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#62-必须满足的保存规则)
- <a id="7-api-与界面需求"></a>[7. API 与界面需求](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#7-api-与界面需求)
- <a id="71-api-要覆盖的业务动作"></a>[7.1 API 要覆盖的业务动作](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#71-api-要覆盖的业务动作)
- <a id="72-群设置与角色定义界面"></a>[7.2 群设置与角色定义界面](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#72-群设置与角色定义界面)
- <a id="73-角色工具范围"></a>[7.3 角色工具范围](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#73-角色工具范围)
- <a id="74-新增角色正式承接与首次保存"></a>[7.4 新增角色、正式承接与首次保存](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#74-新增角色正式承接与首次保存)
- <a id="8-实施前需单独收敛的选择"></a>[8. 实施前需单独收敛的选择](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#8-实施前需单独收敛的选择)
- <a id="9-验收要求"></a>[9. 验收要求](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#9-验收要求)
- <a id="10-上游相关方案与现有实现差异"></a>[10. 上游相关方案与现有实现差异](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#10-上游相关方案与现有实现差异)
- <a id="11-变更"></a>[11. 变更](../../specs/features/tasks/2026-11-30-group-roles-and-prompts-requirements.md#11-变更)
