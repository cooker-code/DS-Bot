---
id: "dsbot-source-trellis-tasks-12-01-merge-dev-package-delivery-41"
type: "guide"
title: "默认 dev 开发、分支清理与 .41 交付"
status: "draft"
parent: "dsbot-task-merge-dev-package-20261201"
---
# 默认 dev 开发、分支清理与 .41 交付

日期：2026-12-01。用户明确要求默认在 dev 开发，合并并删除现有功能分支，再基于 dev 打包。本次授权为本地集成、清理与日用安装，不含远端写入或宿主重启。

## 规则与集成

全局 GIT.md、specs/git.md 和 Trellis 候选记录提示已同步：普通功能、修复和文档直接在 dev 开发，按需求分别提交；不因会话、prompt 或需求数自动建分支。明确隔离、托管贡献或专项流程仍按对应分支要求执行。

角色定义 UI 的5个提交以 merge commit `bd9fe16466b26cba0d7261b2e1557d7ce0b19876` 合入 dev，保留原候选 `454dcd1d2456c1679e11cfb9b90590eca85ad584` 和全部原始提交。产品源代码与原独立复核候选一致；在主目录重建产生的 client.js／office.js 差异仅为依赖源路径。

## 分支与历史

15个临时本地分支已用 git branch -d 删除，全部原 tip 仍被 dev 包含；12个空闲工作树已通过 git worktree remove 移除。保留 main、dev。原4179上游管理服务仍以原PID运行，所属工作树在同一提交进入 detached HEAD，保留目录并删除分支名；清理前后HTTP均为200。详见 [清理证据](evidence/cleanup-41.json) 和 [原分支提交清单](evidence/cleanup-41-before.json)。

代码历史由Git提交和合并节点保存；删除已合入的分支仅移除名称，不移除被dev保留的提交。.40的 `791bed3b9` 和本次角色UI的 `454dcd1d2` 仍可读取或导出。未提交／忽略文件、日用数据库和聊天记录不属于Git版本快照。

## 验证

104/104项相关测试通过；lint退出0，保留既有warning；200个业务接口恰好登记一次；构建及生成物一致。ThinkRail校验14项规格、0关系问题，不代替用户审查。复用角色UI原候选的独立代码复核和真实页面证据；本轮重新跑隔离rc.5的“需要独立测试”和“无需测试”两条真实宿主／模拟模型主线，均通过。未重跑无关全量，也不把模拟模型结果作为日用业务验收。详见 [验证证据](evidence/validation-41.json)。

4个自建宿主／模拟模型进程均已退出，4个测试端口释放，两份隔离测试目录已移除。本轮没有启动浏览器，保留原有4179服务和用户日用DSH。

## 打包与安装

显示版本 **0.3.10.41**，npm包版本 `0.3.10-local.41`。从固定本地dev候选 `24a1e9acc90e8b404e5aab395d2221c170180642` 运行 npm pack，安装包为 `<repo>/ds-bot/ds-bot-0.3.10-local.41.tgz`。包内196个文件逐字节匹配该dev源码。

日用 **desktop、web** 均通过正式dsh plugin CLI更新；每个profile的196个插件文件都与同一安装包逐字节一致，缺失、差异和额外插件文件均为0，版本均为 `0.3.10-local.41`。见 [包核对](evidence/package-41.json)、[安装回读](evidence/installation-41.json)。日用DSH未退出或重启；已安装，待用户从Dock完全退出再重新打开后加载。运行实例加载和用户业务验收未在本轮确认。

原有 specs/development.md 面板审核元数据和 .DS_Store 保留在工作区，本次提交不包含它们。
