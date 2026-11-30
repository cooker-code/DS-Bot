---
id: dsbot-development
type: module-design
status: draft
title: 开发、验证与验收规范
parent: dsbot-architecture
references: [dsbot-ui-design, dsbot-database, dsbot-release]
tags: [development, validation]
---

# 开发、验证与验收规范

本文维护开发边界、环境准备、代码约定、测试选择和验收的现行规范。插件做什么、用户怎么安装，见 [README.zh.md](../README.zh.md)。

## 最重要的规则

1. **基于 DSH 构建，不改 DSH。** Bot 功能是 DSH 插件：只用 DSH 有文档的插件接口（Cordis 服务、插件客户端入口、profile patch）。不修改 DeepSeek Harness，不依赖 DSH 安装目录里的文件。功能需要 DSH 未公开的能力时，先停止并说明缺口，不用补丁绕过；如需报告按 specs/git.md 核对目标和权限。
2. **Bot 的工作跑在 DSH Session 里。** Bot 的身份不变，工作跑在 DSH Session 里：私聊一条、每个群各一条，上下文快满时换一条新的。每个回合都走 DSH 正常的 agent 循环、工具和模型路由。不要另加一套 agent 运行时。
3. **任何地方都不放真实密钥。** 不要提交 API key、token、cookie、`DSH_HOME` 目录、日志，或带个人信息的截图。测试和测试台用脚本化的模拟模型，不需要密钥。
4. **只用原创素材。** 不要从其他产品或网站复制代码、文字、图标、logo 或其他图形。唯一例外是与 Apache 2.0 兼容许可的代码：注明出处，并把声明加进 `NOTICE`。界面标识已对接的第三方产品时，使用其官方标志，并在 `NOTICE` 列明来源和权利人。
5. **按改动范围验证。** 纯文档核对内容、链接和可执行示例。代码改动运行覆盖受影响行为的用例，见[测试改动](#测试改动)。

## 协作方式

Git、GitHub、Issue、PR、CI 与远端发布规则统一见 [git.md](git.md#11-ds-bot-的-github-协作补充)。本文只维护本地开发、验证、验收和代码约定。

## 搭建环境

需要 Node.js 22.19 或更高（或 24 及以上）、Git；测试台另需 pnpm 11 和与 README 一致的 DSH 源码。仓库及宿主源码获取见 [git.md](git.md#115-本仓库的-git-工具与源码获取)，目录归属见 specs/architecture.md。

在 `ds-bot/` 运行：

```sh
npm ci
npm run harness
```

单元测试和静态检查从 `dev/harness/` 加载 `@deepseek-ai/*` 包，`npm run harness` 按 `dev/harness/package.json` 从 npm 安装。测试台默认使用仓库中的 `deepseek-harness/` 源码，版本以 README 为准；可用 `DSH_HARNESS` 指定其他安装目录或源码检出目录，该变量也可替代单元测试和 lint 的 harness。`@deepseek-ai/*` 是 peer 依赖，真实插件由宿主 profile 提供；`ds-bot/.npmrc` 不让 npm 把它们装进插件目录。

## 目录结构

模块职责、新文件、任务材料、生成物和本地数据的位置统一见 [architecture.md](architecture.md)。

## 测试改动

- **只改文档或翻译**时，核对改动涉及的内容、链接和命令即可，跳过应用构建、代码静态检查和单元测试。若改写了可执行示例，验证该示例。
- **改代码**时，从变更的行为和受影响的调用方选择测试。例如，只改群聊搜索时，可在 `ds-bot/` 下运行 `npm test -- test/group-search.test.js`。改动涉及多个模块时，补跑这些模块的相关用例。修改客户端源码时按下方命令重新构建并检查生成文件。修改 `index.js` 或 `src/host/` 时，还须运行冒烟测试，使用空闲端口，并在结束后停止自己启动的测试环境和进程。
- **影响范围无法可靠界定**（例如更改公共测试加载器），或任务明确要求全量回归时，先核对本工作区最新规则和正在运行的测试，确认需要全量后由一个会话执行 `npm run test:all`。其他会话复用结果。修复失败后，先重跑失败项及修复影响的用例。

交付时说明实际验证的范围。远端 CI 及 PR 门禁见 specs/git.md。

在 `ds-bot/` 里按需运行：

```sh
npm run build                          # src/client → client.js
npm test -- test/group-search.test.js  # 示例：只跑与改动相关的测试文件
node scripts/build-client.mjs --check  # client.js 与 src/client 一致
npm run lint                           # oxlint
```

CI 与材料扫描规则统一见 [git.md](git.md#113-功能-pr-与持续集成)。


冒烟测试先选择空闲端口，结束后停止自己启动的环境并核实进程退出；不操作日用宿主。改服务端（`index.js`、`src/host/`）时，还要跑冒烟测试。它启动模拟模型和一个链接到你本地插件的 DSH Web，走一遍主要流程（Bot、群聊、对话分段、压缩、设置）。`CONTEXT_WINDOW` 和 `CHECK_RATIO` 让模拟模型的上下文窗口变小，几条长回复就能到达检查线：

```sh
CONTEXT_WINDOW=100000 CHECK_RATIO=0.45 dev/bench.sh smoke 3096 8796 reset && node dev/smoke.mjs smoke 3096
dev/bench.sh smoke 3096 8796 stop
```

想手动试用插件，启动一个测试台，打开它打印的地址：

```sh
dev/bench.sh dev 3081 8771 reset    # 模拟模型 + DSH Web；数据在 ../.dsh-test-dev
```

模拟模型只回应一组固定命令，所以测试台不花 token。命令列在 `dev/mock-llm.mjs` 开头。测试台数据放在插件目录旁边的 `.dsh-test-<名字>/`，不会碰你自己的 `~/.dsh`。

改上下文管家或它的提示词（`src/host/steward.js`）时，还要用真实模型检查。`dev/steward-eval.mjs` 在固定的对话结尾上跑它的决策，`dev/llm-tap.mjs` 记录真实测试台的每次调用。两者都花 token，用法写在文件开头。

改 Bot 浏览器时，要在 DSH Desktop 里检查。

## 功能开发与验收

功能在固定候选上由独立测试者或独立审核者只读验证，原任务卡登记当前检查、通过项和既有证据。完成清理后提交只读回执，管理者按原卡条件认可或退回。测试方法及样本数量取决于真实风险，不能把自选方法写成用户要求。Trellis 保存需求和证据；提交分组、候选集成及发布授权见 specs/git.md。

协作 work 完成不代表项目卡提交或验收，仍由原 `project_task` 流程决定。独立验证通过不自动触发安装或发布；获准本地交付时，按发布检查文档完成日用安装和回读。

功能任务的用户可见验收结果按以下规则交付：

1. 派工时从原卡提取需要证明的用户可见行为。一个独立结果占一个编号，同一行为的不同样本、测试命令、环境与清理记录归入该项证据。编号数量随需求决定。
2. 测试者在原卡用一句话写清每项的实际观察和结论。例如“项目卡显示‘开始 11-24 09:29:05’，与约定格式一致”。需要 UI 证据时，截取能读清目标值及必要标签的最小区域。一张局部图能证明就交这一张；仅当另一状态或布局关系影响判断时补图。通过项直接引用已有证据；失败项给出预期、实际和最短复现步骤，未验证项说明缺口。
3. 原卡回执是默认交付物。明确需要 Markdown 报告时，正文沿用相同的编号结论和必要证据链接；诊断日志、命令和环境细节留在执行记录。管理者按原卡条件认可或退回，所需结论与清理均已核实即可结单。与需求有关的真实回归须处理，自选的额外样本或报告形式不能成为结单门槛。


## 写改动

- 一个改动只做一件事。
- 不要手改 `client.js`。改 `src/client/`，运行 `npm run build`，核对源码与生成物一致。
- 在 `src/client/` 里，颜色用 `--bt-*` 变量，圆角只用 4、6、8、10、12、16、18、20、22、999px 和 50% 这几档，弹簧用 `motion.js` 里的。有单元测试检查这三项。测试之前就写成的地方列在 `test/style-debt.json` 里，这份清单只减不增。改掉一处后，运行 `node scripts/style-debt.mjs --write` 更新清单。
- 跟随改动周围代码的风格。函数保持短小，命名简明易懂。只有当代码本身看不出原因时才写注释，说明原因而非复述行为。

- 插件面向用户的文字使用英文；修改 README.md 或 README.zh.md 时同步另一份。
- 修改行为前阅读对应设计和项目目标；界面另读 UI 规范。已定设计的变更须经维护者认可，大型功能随功能 PR 附设计说明，GitHub 协作见 specs/git.md。

## 许可

DS Bot 使用 [Apache License 2.0](../LICENSE)。提交贡献即表示你同意按同一许可授权，如该许可第 5 条所述。
