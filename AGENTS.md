# AGENTS.md

DS Bot 是由 DeepSeek Harness（DSH）Desktop/Web 加载的插件。本页是关键边界与读取入口；按任务必读所链正文，其规则同效，不得只读摘要。

## 关键边界

- 只用 DSH（0.2.2-rc.5）公开插件 API；禁止修改宿主或依赖其安装内部文件，能力缺失先停止并说明。升级 DSH 时核对公开 API 的变化及可复用的新能力。
- 不泄露密钥、令牌、Cookie 或 DSH 私有数据。
- 不手改 `ds-bot/client.js`；改 `ds-bot/src/client/` 后构建并核对生成物。

## 按任务必读

| 情形 | 文档及约束 |
|---|---|
| Git 与 GitHub 操作 | [git.md](specs/git.md)。 |
| 模块、目录、文件及数据归属 | [architecture.md](specs/architecture.md)，先确定归属。 |
| 用户明确说明是想法（如「先记个想法」） | 按[想法记录规则](specs/ideas/README.md)写入 `specs/ideas/`；没有另行授权时只记录，不立项、不实施。 |
| 讨论需求、修缺陷、改行为 | 先读[系统架构、通信机制与设计索引](specs/goal-and-requirements.md)，再读命中的设计正文，并执行[上游检索规范](specs/upstream.md#需求讨论与代码修改前的上游检索)；更改已定设计须维护者认可。 |
| 使用 Thinkrail；读取或修改 specs；改变架构、契约或边界 | [Thinkrail 与规格维护规范](specs/thinkrail.md)：先定位相关规格，随改动同步正文和关系；实施者更新，架构责任人核对，审核者检查。 |
| 涉及界面 | 再读 [UI 设计规范](specs/design-ui.md)，包含主题、设置、组件、动效、文案及可访问性要求。 |
| 修改前判断 API 与存储影响；操作日用团队 | [数据库与 API 规范](specs/database.md)，再按 [ds-bot-doc](.agents/skills/ds-bot-doc/SKILL.md) 操作；沿用正式授权和写锁，简介与公告不用 Computer Use。 |
| 开发、验证与验收 | [开发、验证与验收规范](specs/development.md)，按影响选测试，原卡登记结果，清理自建资源。 |
| 打包、部署或日用安装 | [发布与本地交付规范](specs/release.md#本地二次开发与日用安装)，打包包含获准的日用安装和核对，不主动重启 DSH。 |
| 盘点或采用上游更新 | [上游检索与采用规范](specs/upstream.md)，再按 [sync-upstream](.agents/skills/sync-upstream/SKILL.md) 执行，记录真实状态，不部署半套功能。 |
