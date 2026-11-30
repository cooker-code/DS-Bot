---
id: dsbot-architecture
type: architecture-design
status: draft
title: DS Bot 项目目录与文件归属
parent: dsbot-project
tags: [architecture]
---

# DS Bot 项目目录与文件归属

本文说明项目的目录职责，并约定源码、文档、任务材料、生成物和本地数据应保存的位置。新增或移动文件时，必须能按本文确定归属；尚未规定的位置应先补充归属规则，再写入文件。

DS Bot 是由 DeepSeek Harness（DSH）Desktop 或 Web 加载的插件。主插件在 `ds-bot/`，可选浏览器插件在 `browser-plugins/`，其余目录承担项目文档、开发支持和仓库维护职责。本文维护这些目录边界；开发与验收见 [开发与验收规范](development.md)，本地交付见 [发布检查](release.md)，Git 与 GitHub 协作见 [git.md](git.md)，系统模块、通信机制与详细设计导航见[系统架构与设计](goal-and-requirements.md)。规格更新责任见 [Thinkrail 与规格维护规范](thinkrail.md#架构变化时谁更新)。

## 项目运行边界

DS Bot 仅以 DeepSeek Harness（DSH）插件提供。团队功能和界面位于 `ds-bot/`，可由 DSH Desktop 或 DSH Web 加载。

Bot 团队的工作方式如下。

- 每个 Bot 都有持久身份，通过 DSH 会话（Session）工作。它的私聊和它加入的每个群聊各有独立会话。某个会话的上下文用满后，会新建会话接续，旧会话仍可查阅。每一轮交互都使用 DSH 的标准智能体循环、工具和模型路由。
- Bot 可以互发消息、参与同一群聊，也可以查看其他 Bot 正在做什么。每个 Bot 独立运行，互不干扰。
- Bot 分工明确。主 Bot（Main Bot）可以创建和修改其他非隐私 Bot，普通 Bot 可以修改自身设置；删除 Bot、任免主 Bot 及设置沙盒权限由用户操作。一个团队可以有多个主 Bot，具体边界见[角色与权限](../docs/plans/2026-10-07-roles-and-permissions.md)。
- 用户可以自定义每个 Bot 的名称、角色标签、指令、模型和角色形象。
- Bot 的行为必须可靠。它应根据证据行动，在既定目标范围内工作，并确保结果可核查。

同一 Bot 的多个并行会话，以及手动新建、切换入口必须保留；新增后台或派活能力不能以删除这些入口为前置。协作 work 完成与项目卡验收的区别见[功能开发与验收](development.md#功能开发与验收)。

## 1. 文件归属规则

1. **按所属模块和用途存放。** 主插件、浏览器插件各自拥有源码、测试和构建配置。模块专用文件放在模块内部，仓库级工具才放根目录的 `scripts/`。
2. **根目录只放项目入口和根级配置。** 专题说明、单次任务报告、截图、日志、安装包和临时脚本不得随意放到根目录。允许保留的入口见第 3 节。
3. **区分规范、详细正文与单次任务材料。** 项目目标、现行约束、设计导航和通信机制放 `specs/`；详细设计的原因与历史、使用和开发手册、长期图解放 `docs/`。每项规则只维护一份正文，其他位置引用。需求梳理、研究、实施记录和验收证据随对应任务保存；上游同步材料统一归 `scripts/upstream-sync/`。
4. **生成物、运行数据和缓存使用指定位置。** 可提交的构建产物、测试夹具与本地运行输出分别保存，不能因为已被 Git 忽略就随意选择位置。
5. **已有目录不自动获得额外用途。** 目录名为 `docs`、`dev`、`scripts` 或 `test`，不代表可以收纳所有文档、临时文件、脚本或截图。应继续按下文的具体职责归类。
6. **新增归属先写清楚。** 现有目录可容纳时直接复用；确需新增顶层目录、根目录文件或新的材料类别时，在同一改动中先更新本文，写明用途、允许保存的内容和是否提交 Git。未归类的现有文件也不能成为继续随意放置的依据。

## 2. 目录结构与职责

下列结构表示主要目录的归属。目录内部的新文件沿用所属模块的命名和组织方式；本地运行目录另见第 6 节。

```text
DS-Bot/
├── specs/                       项目目标、现行规范正文与设计导航，随仓库提交 Git
│   ├── README.md                规范导航及维护责任
│   ├── goal-and-requirements.md 系统定位、核心模块、通信、任务协作与设计索引
│   ├── architecture.md          本文：目录职责与文件归属约定
│   ├── thinkrail.md             规格关系、维护流程与更新责任
│   ├── git.md                   通用 Git 规范及本仓库 GitHub 协作补充
│   ├── database.md              数据库、API 与持久化规范正文
│   ├── design-ui.md             UI 设计规范正文
│   ├── development.md           开发、验证与验收规范
│   ├── release.md               发布检查与本地交付规范
│   ├── upstream.md              项目级上游检索与采用规范
│   ├── ideas/                   用户明确提出的未定想法，不纳入正式规格图
│   └── adr/                     架构与工程决策记录
├── ds-bot/                      DS Bot 主插件及 npm 包
│   ├── package.json             包入口、导出、依赖、脚本与 DSH 插件声明
│   ├── plugin.js                DSH 加载的服务端入口，激活时导入 index.js
│   ├── index.js                 创建运行时，按顺序安装各业务模块
│   ├── cordis.patch.yml         声明插件装配、搜索配置与设置界面配置
│   ├── src/
│   │   ├── host/                宿主端业务、API、会话、权限与持久化
│   │   │   ├── team-storage/    团队 SQLite 拆库、表结构、编码及迁移
│   │   │   ├── local-agents/    本地智能体 CLI 适配、进程与工具桥
│   │   │   ├── browser/         浏览器相关能力的内部实现
│   │   │   ├── computer/        电脑操控、授权与租约
│   │   │   ├── connectors/      连接器、OAuth 与邮箱等集成
│   │   │   ├── im/              即时通信平台接入
│   │   │   └── skills/          插件使用的技能资源
│   │   ├── client/              浏览器界面源码：侧栏、聊天、设置和任务详情
│   │   ├── shared/              前后端共用的任务、消息、文件及凭据脱敏规则
│   │   └── office/              Office 文档处理命令及配套技能
│   ├── client.js                从 src/client/ 构建生成的界面入口
│   ├── office.js                从 src/office/ 构建生成的命令行入口
│   ├── web-search.js            独立注册的 auto 网页搜索提供方
│   ├── bin/                     ds-bot doctor 等人工诊断入口
│   ├── scripts/                 主插件的构建、测试选择与静态检查脚本
│   ├── test/                    主插件单元测试与可重复使用的夹具
│   └── dev/                     模拟模型、隔离环境、冒烟脚本及 harness 依赖
├── browser-plugins/             可选的浏览器后端插件，独立于主插件包
│   ├── refs/                    按快照编号查看、点击、填写
│   ├── script/                  执行浏览器脚本
│   ├── task/                    按目标执行浏览器任务
│   ├── test/                    浏览器插件测试
│   └── bench/                   基准测试与报告生成
├── docs/                        功能设计、使用手册与项目讲解
│   ├── README.md                文档职责与阅读导航
│   ├── plans/                   已定的功能与行为设计
│   ├── design/                  专题设计讲解和旧规范阅读导航
│   ├── dev/                     开发使用说明与旧发布规范导航
│   ├── images/                  项目文档直接引用的图片与图形
│   └── reviews/                 仓库级专项评审及其证据
├── scripts/                     Git 合并、敏感信息扫描等仓库维护脚本
│   └── upstream-sync/           上游同步工具、台账、评估和验证材料
├── .agents/skills/              本项目的操作与开发技能
├── .dsh/                        DSH 专用的项目规则与角色技能
├── .trellis/                    开发任务、工作记录、规范与流程工具
├── .diffmap/specs/              Diffmap 维护的项目与功能导览
├── .github/                     Issue、PR 模板和 CI 工作流
├── README.md / README.zh.md     项目介绍、安装与使用说明
├── CONTRIBUTING.md              贡献流程，另有 CONTRIBUTING.zh.md
├── AGENTS.md                    关键边界及按任务读取的规则入口
├── PRODUCT.md                   产品定位、用户与设计原则
├── SECURITY_MODEL.md            权限和信任边界
├── CHANGELOG.md                 上游版本及本地插件变更记录
├── local-changelog.md           本地二次开发的逐版交付记录
└── LICENSE / NOTICE             许可证、版权与第三方来源声明
```

## 3. 根目录保留哪些文件

根目录保留以下项目入口。新增专题内容应放入所属目录，通过入口链接引用。

| 文件 | 保存内容 |
| --- | --- |
| `README.md`、`README.zh.md` | 项目介绍、安装、使用及文档导航。 |
| `AGENTS.md` | 约千字的智能体入口：关键禁令及按任务必读的文档；专题规则在所属文档维护。 |
| `CONTRIBUTING.md`、`CONTRIBUTING.zh.md` | 中英文贡献导航。开发验收正文在 `specs/development.md`，Git 正文在 `specs/git.md`。 |
| `PRODUCT.md` | 产品上下文；产品与工程团队愿景统一见 `specs/goal-and-requirements.md`。 |
| `SECURITY_MODEL.md` | 安全模型、权限和信任边界。 |
| `CHANGELOG.md`、`local-changelog.md` | 项目版本变更和本地交付记录。 |
| `LICENSE`、`NOTICE` | 许可证、版权和第三方来源声明。 |
| `.editorconfig`、`.gitattributes`、`.gitignore` | 仓库级编辑、Git 属性和忽略配置。 |

已有工具约定的 `.env`、`.scan-extra` 属于根级本地配置，按忽略规则保存，不提交 Git，也不用于保存项目说明或任务材料。

根目录不新建 `report.md`、`plan.md`、`test.js`、`截图.png` 等未说明归属的文件，也不新建 `tmp/`、`backup/`、`reports/` 等通用收纳目录。根级 `.git/` 由 Git 管理，不能存放自定义任务材料或备份。

## 4. 源码、测试与构建文件

| 文件类型 | 应保存的位置 | 放置边界 |
| --- | --- | --- |
| 主插件宿主端业务 | `ds-bot/src/host/` 及对应功能子目录 | API、权限、会话、群聊和存储实现随业务模块组织，不放到仓库维护脚本中。 |
| 主插件界面源码 | `ds-bot/src/client/` | 组件、界面状态、样式、图标及翻译随界面源码保存。 |
| 前后端共同使用的规则 | `ds-bot/src/shared/` | 确有两端复用的消息、任务和文件规则放这里；单端专用实现保留在所属端。 |
| Office 文档能力 | `ds-bot/src/office/` | 实现和配套技能资源随能力保存。 |
| 插件入口及包配置 | `ds-bot/` 已有入口、`package.json` 和锁文件 | 根仓库不另设一套主插件包配置。 |
| 主插件构建产物 | `ds-bot/client.js`、`ds-bot/office.js` | 由 `ds-bot/scripts/build-client.mjs` 生成并随源码提交，不手工编辑。 |
| 主插件单元测试与固定样本 | `ds-bot/test/`、`ds-bot/test/fixtures/` | 可重复使用的测试脚本、模拟程序和无敏感信息的固定样本；实际运行日志和截图另存。 |
| 主插件开发验证工具 | `ds-bot/dev/` | 可复用的冒烟、评测、模拟模型和隔离环境脚本，不收纳单次任务报告。 |
| 主插件构建与检查工具 | `ds-bot/scripts/` | 构建、测试文件选择和 lint 等包内工具。 |
| 浏览器插件实现与验证 | `browser-plugins/refs/`、`script/`、`task/`、`test/`、`bench/` | 浏览器插件自己的源码、包配置、测试和基准工具留在该包内。 |
| 仓库级维护工具 | 根目录 `scripts/` | 影响整个仓库的 Git、内容扫描等工具；上游同步工具必须进入专用子目录。 |

安装包由主插件目录运行 `npm pack` 产生，默认保存在 `ds-bot/`，作为本地交付产物忽略，不复制到仓库根目录或源码目录中。已有交付包继续按原版本使用，本文不规定打包或发布操作。

## 5. 文档、任务材料与证据

| 内容 | 应保存的位置 | 放置边界 |
| --- | --- | --- |
| 项目目标、现行约束、设计导航及通信机制 | `specs/` | 各专题保存完整规范正文；UI、数据库、开发验收、发布安装和上游检索不得只留目录外正文的入口。Thinkrail 关系与更新责任见 [thinkrail.md](thinkrail.md)。 |
| 用户明确说明是想法的内容 | [`specs/ideas/`](ideas/README.md) | Markdown 笔记随仓库提交，不作为现行规格、已定设计或开发任务。 |
| 长期维护的专题说明、使用手册和架构讲解 | `docs/` | 可使用 Markdown 或 HTML；功能专题应有清楚名称，不能把单次执行日志包装成长期文档。 |
| 已定功能与行为的详细设计 | `docs/plans/<日期>-<主题>.md` | 保留具体行为、原因、限制与变更历史；按[设计与规划](goal-and-requirements.md#设计与规划)维护正文及索引，目录 README 只作入口；上游同步专用设计除外。 |
| 具体设计讲解、历史材料和旧规范导航 | `docs/design/` | UI、数据库等跨功能现行规范正文归 `specs/`；本目录可以解释设计和保留旧址导航，不维护第二份规范。 |
| 开发使用说明与旧发布规范导航 | `docs/dev/` | 开发验收和发布安装的规则、检查表及完成标准归 `specs/`；使用讲解可留在本目录，单次结果归对应任务。 |
| 文档图片与图形 | `docs/images/` | 仅保存项目文档直接引用且需要长期维护的素材；测试过程截图不混入这里。 |
| 普通开发任务的需求、研究、方案、实施与验收记录 | `.trellis/tasks/<任务目录>/` | 原型放任务内的 `prototype/`，保留的验证证据放任务内的 `evidence/`，归档随任务整体移动。 |
| 仓库级专项评审 | `docs/reviews/`，证据在其 `evidence/` | 适用于不归属于单个功能任务的仓库评审；已有任务拥有的证据仍留在原任务，不重复复制。 |
| 开发者跨任务日志 | `.trellis/workspace/<开发者>/` | 记录工作摘要并链接任务，不代替任务的需求和验收正文。 |
| Trellis 注入导航与源码层约定 | `.trellis/spec/` | 导航指向 `specs/` 的项目级规范；可保留特定源码层的实现约定，不能以空模板代替必读规则或复制另一份通用规范。 |
| 项目和功能的 Diffmap 导览 | `.diffmap/specs/` | 仅保存该工具维护的导览，不作为通用文档目录。 |
| 通用项目技能与 DSH 专用技能 | `.agents/skills/`、`.dsh/skills/` | 入口、脚本和支持参考跟随对应技能；技能目录不保存实际业务运行数据。 |
| Issue、PR 模板与 CI 配置 | `.github/` | 按平台约定的子目录保存，不能作为任务报告目录。 |

**上游同步专项工具和执行材料全部归 `scripts/upstream-sync/`，优先于上表的一般分类；项目级检索与采用规范正文归 `specs/upstream.md`。** 工具和页面源码、台账导出、PR 评估、同步设计、任务材料和验收证据均保存于该目录已有的 `upstream_catalog/`、`docs/`、`plans/`、`references/`、`tasks/`、`reviews/` 等位置。技能发现入口保留在 `.agents/skills/sync-upstream/SKILL.md`；产品源码及上游原始产品设计保留在各自模块。不得在根目录、普通 `docs/`、`.trellis/tasks/` 或 `.git/` 另建一份同步材料。具体分工见 [上游同步目录说明](../scripts/upstream-sync/README.md)。

例如，新增“群聊搜索说明”放 `docs/`；某次群聊搜索修复的复现截图放对应任务的 `evidence/`；评估一个上游搜索 PR 的记录和截图放 `scripts/upstream-sync/reviews/` 及其 `evidence/`。同为 Markdown 或图片，归属由用途决定。

## 6. 本地数据、缓存与临时产物

以下位置不作为产品源码或普通文档提交，必须由 `.gitignore` 或本地 `.git/info/exclude` 排除。下表中的 `<名称>` 等尖括号内容表示实际实例名，不是要创建的字面目录名。

| 内容 | 指定位置 | 约束 |
| --- | --- | --- |
| Git 独立工作树 | 位置和编码统一按 [git.md](git.md#4-创建分支和-worktree) | 不在本文另定义工作树创建、迁移或清理规则。 |
| 隔离 DSH 测试数据与该实例的临时输出 | `.dsh-test-<名称>/` | 按测试实例区分；需长期保留的证据提取到对应任务或专项评审。 |
| 现有测试工具的专用本地目录 | `.dsh-home/`、`.ds-bot-local/`、`deepseek-harness/` | 仅用于已有工具定义的隔离数据或测试依赖，不扩展为一般文件收纳位置。 |
| `dev/check.sh` 截图和日志 | **项目主工作目录**的 `shots/<运行标识>/` | 沿用脚本默认输出位置；调用方指定输出时，也必须落在本文规定的任务或本地输出目录内。 |
| 浏览器插件基准运行输出 | `browser-plugins/bench/out/` | 原始结果和运行截图忽略；已有 `browser-plugins/report.html` 是专门的报告产物，不代表其他 HTML 可以随意放包根目录。 |
| 浏览器自动化工具的本地输出 | `.playwright-mcp/` | 仅限该工具的输出；正式证据按第 5 节归档。 |
| 依赖与工具缓存 | 各包的 `node_modules/`、项目已有 `.pnpm-store/`、`.gitnexus/` | 由相应工具维护并排除，不放业务文件，不提交缓存。 |
| Trellis 本地状态 | `.trellis/.runtime/` 及其自身忽略规则声明的位置 | 由工作流工具管理，不与任务正文混放。 |
| 上游同步共享数据库及备份 | **项目主工作目录**的 `scripts/upstream-sync/upstream.sqlite3`、`scripts/upstream-sync/backups/` | 所有同步工作树共享；数据库、事务日志和备份不提交，不在工作树中另建运行主库。 |

产品实际运行数据由宿主和插件配置指定的数据目录管理，不能写入源码、文档或夹具目录。临时文件优先使用系统临时目录；确需留在仓库中时，归入上表对应运行目录，不能临时发明新的根目录位置。`.DS_Store`、编辑器备份和操作系统缓存不属于项目文件。

## 7. 新增文件时怎样判断

新增文件前，应能明确回答：它属于哪个模块或哪项任务、由哪个目录拥有、是源文件还是生成物、是否需要提交 Git。按这些答案选择第 4 至第 6 节中的位置。

需要新增目录时，沿用所属目录已有组织方式。改变目录职责、新增根级入口或出现现有分类无法表达的内容，应同步更新本文及相关导航；不能只把文件放下，再用“目录已经存在”解释其合理性。

已有文件与本文不一致时，先识别其来源、引用和使用者，再按对应任务整理。本文声明存放规则，不自动授权删除、移动其他任务文件、工作树或运行数据。

## 8. 支持范围与已移除模块

本仓库只维护 macOS 上的插件。上游同步时跳过 Windows 和 Linux 专用代码、测试、夹具和 CI 作业。以下已删除模块不再跟随上游更新：

- DS Bot 独立桌面应用（`app/`、`start.ps1`）及其安装包。
- iOS 和 Android 客户端（`mobile/`），以及手机配对、远程访问和加密中继（`link/`）。
- Docker 部署（`docker/`、`docker-compose.yml`、`docker-compose.dev.yml`）。

上游混合改动的选择、保留本地删除及提交处理规则见 [git.md](git.md#116-上游适配的-git-边界)。插件在 DSH Desktop 或 DSH Web 中的修复仍属于维护范围。
