---
id: "dsbot-project-policy"
type: "policy"
title: "项目规范与组件版本"
status: "draft"
parent: "dsbot-docs-standards"
references: ["dsbot-development","dsbot-database","dsbot-architecture"]
---

# 项目规范与组件版本

## 项目范围与开发约定

本地分支只维护 macOS 上由 DSH Desktop/Web 加载的 JavaScript 插件；公开 DSH API 基线为 0.2.2-rc.5，主包声明版本为 0.3.10-local.47。主插件在 ds-bot，三个浏览器入口在 browser-plugins；它们复用主插件 browser 实现。没有证据表明项目有独立 Python、Rust、Go、Java 或 PHP 业务服务，Trellis 的 Python 仅为开发工具。

客户端从 src/client 构建到 client.js，Office 从 src/office 构建到 office.js；不能手改生成文件。开发环境、测试选择与资源清理的唯一规则在[开发规范](../development.md)，UI、数据库、发布、Git 和上游约束分别沿[规范入口](README.md)读取，不在本页复制完整规则。

## 运行环境、前端、后端与数据库

| 类别 | 实际采用与证据 | 声明、锁定与运行的区别 |
| --- | --- | --- |
| 运行环境 | Node.js；[开发规范](../development.md)要求 22.19 或更新／24 及以上；DSH 提供会话与模型服务 | 插件 package.json 未声明 engines，不能仅从锁文件推断真实宿主 Node 版本；本次未启动或读取日用宿主内部文件 |
| 前端 | 主插件 src/client 与宿主 UI 扩展；esbuild 构建 | React/React DOM 出现在隔离 harness 的依赖中，不能据此称本项目单独部署 React Web 服务 |
| 后端 | 主插件 src/host 运行在 DSH 服务端环境，使用公开会话、工具、连接和模型服务 | 不是每个 Bot 各一个服务进程；本地 CLI 的进程和协议见[运行流程](../runtime-flows.md) |
| 数据库 | Node.js 内置 node:sqlite，团队拆库、账本与记忆见[数据库设计](../database-design.md) | SQLite 版本随实际 Node 运行环境，未独立部署数据库服务器；本次未查询日用库或验证 SQLite 运行版本 |
| 测试与构建 | 主插件单元测试、harness、oxlint、浏览器后端基准；Trellis Python 为工作流脚本 | 只记录已声明配置；本次文档抽取未安装依赖或运行应用测试 |
| 部署与镜像 | DSH 插件包；本分支已移除独立桌面／手机端及 Docker 交付，见[目录规范](../architecture.md#8-支持范围与已移除模块) | 无当前维护的容器镜像标签；未核实目标宿主加载的插件版本 |

## 直接依赖与锁定情况

以下按 package.json 与 package-lock.json 分别记录；没有锁文件的 harness 精确声明也不冒充锁定或运行证据。Playwright 在两个环境的版本不同，保留各自范围，不因抽取统一或升级。

| 类别／环境 | 组件与用途 | 声明范围 | 锁定版本 | 证据 |
| --- | --- | --- | --- | --- |
| 主插件 · dependencies | @modelcontextprotocol/client：MCP 客户端 | 2.4.0 | 2.4.0 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | deep-view：结构化视图 | 0.1.2 | 0.1.2 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | imapflow：IMAP 邮箱连接 | 2.9.1 | 2.9.1 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | mailparser：邮件解析 | 3.12.4 | 3.12.4 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | nodemailer：邮件发送 | 10.2.1 | 10.2.1 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | playwright-core：主插件浏览器控制 | 1.64.1 | 1.64.1 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | semver：版本范围判断 | ^7.8.6 | 7.8.6 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | undici：HTTP 客户端 | 8.11.2 | 8.11.2 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | ws：WebSocket | 8.18.3 | 8.18.3 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · dependencies | yaml：YAML 配置解析 | ^2.9.1 | 2.9.1 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · devDependencies | @xmldom/xmldom：XML／文档处理 | 0.9.12 | 0.9.12 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · devDependencies | esbuild：客户端与 Office 构建 | 0.28.2 | 0.28.2 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · devDependencies | qrcode-generator：二维码生成 | 2.0.4 | 2.0.4 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · peerDependencies | @deepseek-ai/cordis：DSH 公开宿主服务接口 | * | 未锁定／本清单未提供锁文件 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · peerDependencies | @deepseek-ai/dsh-llm：DSH 公开宿主服务接口 | * | 未锁定／本清单未提供锁文件 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · peerDependencies | @deepseek-ai/dsh-scope：DSH 公开宿主服务接口 | * | 未锁定／本清单未提供锁文件 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · peerDependencies | @deepseek-ai/dsh-tools：DSH 公开宿主服务接口 | * | 未锁定／本清单未提供锁文件 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 主插件 · peerDependencies | @deepseek-ai/dsh-web：DSH 公开宿主服务接口 | * | 未锁定／本清单未提供锁文件 | [ds-bot/package.json](../../ds-bot/package.json)、[锁文件](../../ds-bot/package-lock.json) |
| 浏览器后端开发／基准 · dependencies | playwright：可选浏览器插件测试与基准 | 1.61.1 | 1.61.1 | [browser-plugins/package.json](../../browser-plugins/package.json)、[锁文件](../../browser-plugins/package-lock.json) |
| 隔离测试宿主 · dependencies | @deepseek-ai/dsh：测试宿主 | 0.2.2-rc.5 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |
| 隔离测试宿主 · dependencies | jsdom：DOM 测试 | 29.1.1 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |
| 隔离测试宿主 · dependencies | oxlint：代码静态检查 | 1.76.0 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |
| 隔离测试宿主 · dependencies | @deepseek-ai/dsh-agent-loop-testkit：模型循环测试夹具 | 0.2.2-rc.5 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |
| 隔离测试宿主 · dependencies | react：测试宿主的 React 依赖 | 19.2.3 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |
| 隔离测试宿主 · dependencies | react-dom：测试宿主的 DOM 渲染依赖 | 19.2.3 | 未锁定／本清单未提供锁文件 | [ds-bot/dev/harness/package.json](../../ds-bot/dev/harness/package.json) |

## 包与外部平台

browser-plugins/refs、script、task 的独立包均声明 0.1.0、入口 index.js，未各自声明依赖清单或单独锁文件；实际源码导入主插件共享 browser 及 DSH 工具 API，不能按空 dependencies 推断无需宿主。各清单见[浏览器子模块](../architecture/modules/browser-backends.md)。

模型供应商、本地 CLI、连接器与 IM 是可选外部平台，认证、模型可用性和服务端版本未在本次抽取验证。DSH 测试依赖固定 rc.5，而原始 README 徽章和安装示例仍写 rc.1；保留原文，兼容与目标环境版本需要单独取证。

## 变更时读取

修改组件选型、依赖版本、数据库或构建约定前读取本文，变更时同步本清单及受影响的架构说明。声明范围、锁定解析、镜像标签和实际运行版本分别记录；不从安装包或历史验证推断当前生效状态。
