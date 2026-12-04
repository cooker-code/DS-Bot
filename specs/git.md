---
id: dsbot-git-workflow
type: "policy"
status: draft
title: GIT：通用分支、工作树与合并规范
parent: "dsbot-docs-standards"
tags: [git, workflow]
---

# GIT：通用分支、工作树与合并规范

本规范适用于个人维护或参与的所有 Git 项目，不绑定具体产品、代码目录、版本格式或托管平台。全局主文档保存为 `~/.codex/GIT.md`，由全局 `AGENTS.md` 和 Git 技能引用；项目内的 `GIT.md` 可保留同版副本，便于阅读和协作。修改本规范时同步全局主文档与正在维护的项目副本。`AGENTS.md` 只保留读取本规范的入口，不再列出 Git 命令或分支、工作树、提交、合并等操作细则；Git 规则及其变更统一在 `GIT.md` 维护。

本文件第 1 至第 10 章保留个人通用规范；第 11 章仅适用于本仓库的 GitHub 协作，不写入全局主文档。其他项目从 `~/.codex/GIT.md` 读取通用规范，不复制本仓库附录。

默认流程是：**直接在项目主目录的 dev 分支开发 → 按需求分别提交并验证 → 基于获准交付的 dev 打包。** 只有用户明确要求、并行修改需要隔离或专项流程要求时才创建功能分支和独立工作树；功能分支经核验及授权后合回 dev，保留原始提交和 merge commit，再按清理授权处理分支。发布到 main 仍通过 dev → main 的 PR/MR，远端操作与安装各按本次授权执行。

项目可以补充自己的测试、版本、发布和权限要求，不能把本规范的全局默认悄悄改回旧约定。用户明确指定的当前任务范围和授权优先；本规范不自动授予推送、创建请求、合并、安装或发布权限。已明确授权的组合操作连续完成，不重复请求同一项授权。

命令是分阶段的操作示例。先替换项目路径、托管项目、需求编号、分支和版本，每条都核对退出码和实际结果；前一步失败、结果未知或候选不匹配时先停止，不整篇复制执行。没有 Issue 时使用原需求卡的稳定 ID，不伪造 Issue。

## 1. 基本术语

### 1.1 PR 和 MR

PR（Pull Request）和 MR（Merge Request）本质上都是“把一个源分支的改动提交给目标分支，请求审查、测试并合并”。

- GitHub 使用 PR。
- GitLab 使用 MR。
- 按实际托管平台使用名称：GitHub 称 PR，GitLab 称 MR。两者都必须有已上传的源分支和明确的目标分支；本地分支不能直接向同仓库的同名远端分支创建请求。

### 1.2 分支、worktree 与提交

- **分支**：保存提交历史的 Git 引用，例如 `feat/123-search`。
- **worktree**：某个分支对应的本地工作目录，便于多个需求并行开发。
- **提交（commit）**：一次有明确目的的代码或文档变更。
- **候选版本**：需求开发完成后，固定用于完整审核和验收的提交 SHA。

worktree 不是合并对象。实际合并的是 worktree 所在的功能分支。

## 2. 分支模型与完整流程

| 分支 | 用途 | 生命周期 |
|---|---|---|
| `main` | 已发布或准备发布的代码 | 长期保留，禁止直接开发 |
| `dev` | 默认开发与集成分支，普通需求直接在这里开发、提交和验证 | 长期保留 |
| `feat/<需求编号>-<短名>` | 功能开发 | 合入 `dev` 后保留 7 天，按第 9 节核对清理 |
| `fix/<需求编号>-<短名>` | 缺陷修复 | 合入 `dev` 后保留 7 天，按第 9 节核对清理 |
| `docs/<短名>` | 文档改动 | 合入 `dev` 后保留 7 天，按第 9 节核对清理 |
| `chore/<短名>` | 工程维护 | 合入 `dev` 后保留 7 天，按第 9 节核对清理 |
| `backup/*` 等特殊分支 | 仅在确有需要且有明确用途时临时使用 | 由对应任务决定，不纳入普通功能分支自动清理 |

`main`（或项目实际的 `master`）和 `dev` 是长期保留分支，禁止删除，禁止直接在 `main`、`master` 开发或提交；只读查询和审查允许。正文以 `dev` 和 `main` 为默认模型。已有项目尚无 `dev` 时，先核对当前分支模型和用户要求，暂沿用真实基线，不凭空创建远端分支；新建或调整长期分支须属于本次授权。

### 2.1 默认会话与工作目录

- **普通开发默认直接使用项目主工作目录的 `dev`。** 功能、修复和文档任务都可在这里开发、提交及验证，不因新会话、新 prompt 或新增需求自动创建分支和 worktree。
- 同一会话的多个需求按各自范围分别提交，保留需求与提交的关联；多个会话共享 `dev` 时，先核对现有改动和写入者，避免同时修改同一文件或把他人改动带入提交。
- 用户明确指定分支、并行写入确需隔离、托管协作要求 PR/MR，或上游适配等专项流程明确要求时，才从已核对的基线创建功能分支和独立 worktree。创建方式见第 4 节。
- 已绑定任务分支的会话继续使用分配的 worktree。首次写入前核对目录、分支和任务；不能为切回默认 `dev` 而丢弃未提交内容或移走其他任务的工作区。已有合规任务工作树直接复用。
- `dev` 上的提交、功能分支集成、远端 push、PR/MR、发布和安装是不同动作，各按已有授权执行。普通本地开发和打包不以功能 PR/MR 或远端 CI 为前置；使用功能 PR/MR 时仍按一个需求一个请求审查。
- 紧急修复从实际发布分支创建 `fix/hot-<短名>`，经 PR/MR 合入后再同步回 `dev`。上游适配等专项任务沿用已明确的候选基线和隔离要求。

### 2.2 功能分支命名

默认格式为 `<类型>/<需求标识>-<英文短名>`。已有 Issue 或需求卡时使用其真实编号或稳定短 ID；没有编号时使用 `<类型>/<英文短名>`，不为命名另外伪造编号。

| 类型 | 用途 | 示例 |
|---|---|---|
| `feat` | 新功能、用户可见能力 | `feat/123-search` |
| `fix` | 缺陷修复 | `fix/456-retry-timeout` |
| `docs` | 文档、翻译和说明 | `docs/git-workflow` |
| `refactor` | 保持行为的结构调整 | `refactor/task-8d0b7a5f-storage` |
| `perf` | 性能优化 | `perf/list-rendering` |
| `test` | 测试及验证设施 | `test/session-recovery` |
| `chore` | 构建、依赖、配置及版本准备 | `chore/release-1.2.3` |

新分支的类型与短名使用小写 ASCII 字母、数字和连字符；版本短名可以使用点号。类型后只有一个 `/`，短名内用 `-` 分词，不使用空格、中文、下划线、用户名、临时序号或无意义的 `test1`、`new`、`temp`。紧急修复使用 `fix/hot-<短名>`。

默认按实际任务类型命名，不以 `codex/` 或 `dev/` 代替类型。已有历史分支保留原名；复用用户明确指定的分支时先核对归属，不为了统一名称重写历史或移动他人任务。新建前使用 `git check-ref-format --branch` 检查 Git 合法性，并按本节核对命名语义。

分支名与工作树目录名不同：Git 分支是 `feat/123-search`，目录是 `.worktrees/feat%2F123-search`。`%2F` 只用于目录名，不能把它当作分支名。

### 2.3 从开发到发布

下图是约定流程，不表示当前任务已经通过验证或获得发布授权。普通需求直接在 dev 开发，只有需要隔离时走功能分支；本地打包与远端发布分别按授权执行。

```mermaid
flowchart TD
    D["主目录 dev：核对已有改动与授权"] --> Q{"本次是否明确需要分支隔离？"}
    Q -->|"否：默认"| W["在 dev 开发，按需求分别提交"]
    Q -->|"是"| F["功能分支与独立 worktree 开发"]
    F --> V["固定候选，验证与独立复核"]
    V -->|"获准集成，保留 merge commit"| M["合入 dev，验证实际合入结果"]
    M -->|"核对使用情况与清理授权"| C
    W --> C["固定 dev 候选，完成适用检查"]
    C -->|"获准本地交付"| P["基于 dev 构建、打包与安装核对"]
    C -->|"获准远端发布"| R["推送 dev，创建 dev → main PR/MR"]
    R -->|"检查与审核通过，获准合并"| H["保留 merge commit 合入 main"]
    H -->|"按需同步 main 历史回 dev"| D
    P -->|"继续下一需求"| D

    classDef focus fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class D,W,C focus;
```

### 2.4 保留记录的方式

功能 PR/MR 和发布 PR/MR 都选择保留合并提交的方式：GitHub 为 **Create a merge commit**，命令行对应 `gh pr merge --merge`；GitLab 为 **Merge commit**，并关闭该请求的 squash。原始提交内容、说明和 SHA 保留，并增加一条合并提交。禁止使用 squash 或 rebase 合并代替本流程，也不强制推送已发布的分支。

例如，一个功能分支有 A、B、C 三次开发提交，功能 PR/MR 合入 `dev` 后，历史包含 A、B、C 和功能合并提交 M；发布 PR/MR 合入 `main` 后，历史继续保留 A、B、C、M，并增加发布合并提交 R。删除已合入的功能分支只删除分支引用，不删除这些历史。

直接在 dev 开发时，按需求分别提交并保存原卡检查记录；采用功能分支协作时，每个需求独立 PR/MR。发布 PR/MR 展示整次发布的累计文件差异，不会自动按功能分组；第 7 节要求维护需求与文件对应表。

流程约定不等于托管平台已配置保护。需要服务端强制执行时，按授权配置必须经过 PR/MR、所需检查和保留 merge commit 的合并方式；不要启用与本流程冲突的强制线性历史，也不使用需要改写候选提交的 rebase 流程代替本流程。不能以管理员权限绕过实际门禁。

实现依据见 [GitHub 合并方式](https://docs.github.com/en/pull-requests/reference/pull-request-merges)、[GitLab 合并方式](https://docs.gitlab.com/user/project/merge_requests/methods/)和 [Git 工作树命令](https://git-scm.com/docs/git-worktree)。

## 3. 需求编号与追溯

每个需求必须有唯一编号。已有 Issue 时使用其编号；没有 Issue 时直接复用原项目卡的稳定 ID（可用唯一短号展示并保留完整 ID），不另建一套编号，也不为填写模板伪造 Issue。

普通 dev 开发以“需求卡 → dev 上的独立提交 → 固定候选与验证 → 打包／发布记录”追溯。采用功能分支时，需求编号还须贯穿以下对象：

```text
需求卡
  -> 功能分支
  -> worktree
  -> commit
  -> PR/MR
  -> dev 合并提交
  -> main 发布 PR/MR / 发布记录
```

推荐格式：

```text
需求编号：需求-123
分支：feat/123-search
PR 标题：[需求-123] 增加搜索
提交标题：[需求-123] 增加搜索服务
```

分支名和代码标识可使用英文短名，提交标题、提交正文、PR 标题和 PR 描述统一使用简体中文。

## 4. 创建分支和 worktree

本节只适用于已经明确需要功能分支或 worktree 的任务。普通开发直接在主目录 dev 进行，不执行创建步骤；开始写入前仍须核对实际分支、已有改动和任务范围。

### 4.1 在默认会话核对 dev

以下变量供第 4 至第 7 节示例连续使用；新终端需要重新设置。`repo` 必须是经工作树清单及公共 Git 目录确认的项目主工作目录；不能直接把当前功能工作树的顶层目录当作主目录。`origin` 和 `project` 按本次真实托管仓库设置，不沿用另一个项目的地址。下例项目地址和需求仅示范格式。

```sh
repo=/path/to/project
project=owner/repository
requirement_id=需求-123
feature=feat/123-search
branch_dir=$(python3 - "$feature" <<'PYCODE'
import sys
from urllib.parse import quote
print(quote(sys.argv[1], safe="~()*!.'-"))
PYCODE
)
worktree="$repo/.worktrees/$branch_dir"

cd "$repo"
git branch --show-current
git status --short --branch
git worktree list --porcelain
git remote get-url origin
git fetch origin dev main
git rev-list --left-right --count origin/dev...dev
```

确认主目录当前分支为 `dev`，不是其他需求的工作树。上述计数左边是仅远端有的提交数，右边是仅本地有的提交数：

- `0 0`：提交位置一致，可继续在本地 `dev` 开发；确需隔离时再创建功能分支。
- 左边大于 0、右边为 0：在妥善处理主目录未提交内容后，用下面的 fast-forward 命令同步，再继续开发或创建已要求的隔离分支。
- 右边大于 0：核对本地独有提交和本轮范围。直接在 dev 开发产生尚未推送的提交是受支持状态；保留历史，不 reset 或强推。仅本地开发／打包可按授权继续，上传哪些提交及远端目标另按 push 授权核对。双方都有独有提交时，先判断实际分叉再处理，不覆盖已有成果。

```sh
git -C "$repo" merge --ff-only origin/dev
```

`--ff-only` 仅让本地跟进远端既有历史；遇到分叉会停止，不制造新的本地合并提交。主目录有他人或无关改动时，不自动 stash、覆盖或清理；不能安全同步就保留现场，先说明具体差异。

### 4.2 从本地 dev 创建功能工作树

所有项目的新工作树统一放在 `<项目主工作目录>/.worktrees/<encodeURIComponent(完整分支名)>/`，使用复数 `.worktrees`。子目录是编码后的完整分支名，一层目录，不按分支中的 `/` 再嵌套。上例 Python 命令与 `encodeURIComponent` 保留相同字符。

确认需求编号、验收条件、分支名和目标目录。分支使用 ASCII 短名时，下例目录编码为 `feat%2F123-search`；其他名称按完整分支名的 `encodeURIComponent` 编码，中文也需要编码。

```sh
cd "$repo"
git check-ref-format --branch "$feature"
if ! git check-ignore -q .worktrees/workflow-probe; then
  printf '\n%s\n' '/.worktrees/' >> "$(git rev-parse --git-path info/exclude)"
fi
git worktree add -b "$feature" "$worktree" dev
git -C "$worktree" branch --show-current
git -C "$worktree" status --short --branch
```

确认实际分支就是 `$feature` 后再写入。分支或路径已经存在时，先核对是否属于本任务，匹配就复用，不覆盖。不要先在主目录检出功能分支，再把同一分支加到 worktree；Git 默认不允许同一分支同时被两个工作树检出。从已有 worktree 发起任务时，根据工作树清单找到主目录，不能嵌套创建 `.worktrees/`。

### 4.3 检查所有工作树位置

盘点、合并判断及清理都要覆盖 Git 登记和实际目录，不能只看当前检出目录：

```sh
git -C "$repo" worktree list --porcelain
git -C "$repo" rev-parse --git-common-dir
python3 - "$repo" <<'PYCODE'
from pathlib import Path
import sys
root = Path(sys.argv[1])
for name in (".worktrees", ".worktree"):
    directory = root / name
    if directory.is_dir():
        for child in sorted(directory.iterdir()):
            if child.is_dir():
                print(child)
PYCODE
```

对清单和目录逐项核对所属仓库、分支或 detached HEAD、提交位置、暂存／未暂存／未跟踪内容，以及候选是否被目标保留分支包含。实际目录没有登记、登记失效或登记仍指向项目外时也要列出。已登记在其他旧位置的工作树按其真实路径检查，不能因不在上述两个目录就漏掉。

`.worktree/`、`~/.codex/worktrees/`、项目同级目录等旧路径不再用于新建，但不因更新规范就移动或删除现有工作树。迁移须核对任务和进程引用、未提交内容及归属，并在对应授权内使用 `git worktree move` 等 Git 命令保留提交和文件；活跃工作树继续使用已分配位置，待适当时机处理。不要机械改写历史回执中的真实路径。

## 5. 多次提交与提交检查

一个需求可以有多次提交。每次提交应只完成一个清晰的开发动作，例如：

```text
[需求-123] 增加搜索服务
[需求-123] 增加搜索客户端入口
[需求-123] 补充搜索测试
```

在本次实际开发目录审阅改动和暂存区，只添加本次需求的明确文件。默认目录是主目录 dev；下例仅示范已明确采用功能 worktree 时的搜索服务及测试提交，真实清单以本次修改为准：

```sh
git -C "$worktree" diff --stat
git -C "$worktree" diff
git -C "$worktree" add -- src/search.js tests/search.test.js
git -C "$worktree" diff --cached --check
git -C "$worktree" diff --cached
git -C "$worktree" commit -m "[$requirement_id] 增加搜索服务"
```

保留多次有意义的开发提交，审核发现问题后新增修复提交。不得为整理 PR 而改写已推送的提交。提交作者和提交者应符合第 8 节，不能使用 Agent 身份。

### 5.1 每次提交前的自动自检

开发 Agent 自行审阅本次暂存区差异、排除无关文件，并按影响范围执行快速检查；不需要用户逐条审批 commit，也不代表已经获得 push 或合并授权：

- 受影响的单元测试；
- lint 或类型检查；
- 生成文件一致性检查；
- 敏感信息扫描；
- 其他能够快速发现明显错误的检查。

轻量检查用于及时发现问题，不等同于需求验收，也不要求每次提交都向用户报告完整文件清单。纯文档只检查正文、链接和命令；不强制每个 commit 跑完整测试，也不因没有覆盖当前风险的检查而堆叠检查项。当前没有自动为每个本地 commit 启动独立 Agent 的机制，不能把“要求 Agent 自检”说成“钩子已经自动执行”。

### 5.2 需求候选版本的完整审核

需求开发完成后固定候选提交 SHA，例如：

```text
需求：需求-123
分支：feat/123-search
候选提交：a1b2c3d
```

完整审核和独立验证必须针对这个固定候选版本进行。审核期间如果继续修改，必须生成新的候选 SHA，记录变化并重新验证受影响的检查；无关且仍有效的验证可复用；不能把不断变化的工作目录当作已验收版本。

完整审核至少核对：

1. 原需求验收条件是否逐项满足；
2. 相关测试是否通过；
3. 是否包含无关改动；
4. 生成文件是否同步；
5. 是否存在明显回归或敏感信息；
6. 需要用户可见证据的行为是否有证据。

开发 Agent 可以先自检，但最终候选应由独立测试者或独立审核 Agent 只读验证。直接在 dev 开发时也要记录固定候选和检查结果；功能分支验证通过不等于已经合并到 dev，dev 上有提交也不等于已经推送、安装或发布。

## 6. PR 与合并到 dev

普通需求默认直接在本地 dev 开发和提交，不要求先建功能 PR/MR。当前任务已授权本地开发时，按第 5 节完成需求提交、固定候选及验证；push、发布到 main、日用安装与对外发布分别按授权执行。

本节后续 PR/MR 命令仅用于明确采用功能分支的协作。功能 PR/MR 目标为 dev，一个请求原则上对应一个需求；验证通过后只有本次授权包含集成时才合入 dev。当前任务明确采用本地集成时，可用 git merge --no-ff 保留原始提交和合并节点，并验证实际合入结果；不为本地集成虚构 PR/MR 或远端 CI。

合并前必须确认：

- 合并请求标题和正文包含需求编号；
- 候选提交 SHA 已固定；
- 需求验收条件全部通过；
- 独立验证已完成；
- CI 通过；
- 已生成最终变更文件清单；
- 没有未说明的无关文件或未提交改动。

### 6.1 按实际托管平台选择工具

先从 remote 确认平台和目标仓库。GitHub 创建 PR，选择 **Create a merge commit**；GitLab 创建 MR，项目合并方式选择 **Merge commit**，请求不勾选 squash。两者都按源分支 → `dev`、固定候选、检查、独立审核、授权、合并和回读的顺序操作。

本节和第 7 节的 `gh` 命令只用于 GitHub；GitLab 使用当前宿主支持的 MR 界面、API 或 CLI 完成同样步骤，不能把 GitHub 命令发送给 GitLab。无 PR/MR 托管能力时，先说明可保存的记录类型；只有当前任务明确采用本地集成时才用 `git merge --no-ff`，不能声称生成了平台审核记录。

### 6.2 固定候选与完整变更文件清单

中间提交不要求向用户反复汇报文件清单。完整文件清单集中在合入 `dev` 前提供；审核者自行检查差异，无需另写重复报告。先记录目标 `dev` 的完整 SHA 和候选完整 SHA，再比较共同祖先到候选的差异：

```sh
git -C "$repo" fetch origin dev
base_sha=$(git -C "$repo" rev-parse origin/dev)
candidate_sha=$(git -C "$worktree" rev-parse HEAD)
git -C "$repo" diff --name-status "$base_sha...$candidate_sha"
git -C "$repo" log --oneline "$base_sha..$candidate_sha"
```

三点比较用于合并前审查。保留当时的 `$base_sha`、`$candidate_sha` 和清单，不能在合并后用已经移动的 `dev` 重算原始清单。发现混入其他需求提交时，先处理来源和授权，不直接推送。

处理历史任务时，可用 `git merge-base --is-ancestor "$candidate_sha" origin/dev` 核对候选是否已经被目标包含。退出码为 0 表示已包含，不重复创建空 PR 或重复合并；退出码为 1 表示未包含，其他错误先排查。**已包含只证明提交关系，不证明需求已验收，也不证明当前 dev 通过了集成测试。**

功能分支需要追上远端 `dev` 时，先核对其工作状态，再合入远端开发基线；项目有明确的生成文件或冲突处理脚本时按该项目说明执行。产生冲突或新提交后，更新候选 SHA，并验证受影响范围。

```sh
git -C "$worktree" fetch origin dev
git -C "$worktree" merge --no-ff origin/dev -m "同步 dev 更新到功能分支"
```

### 6.3 推送功能分支并创建 PR

确认当前授权包含推送和创建 PR，再执行。先检查本次将上传的全部提交；推送后将远端 SHA 与固定候选比较。

```sh
git -C "$worktree" push --set-upstream origin "refs/heads/$feature:refs/heads/$feature"
git -C "$repo" ls-remote origin "refs/heads/$feature"
gh pr list --repo "$project" --state open --base dev --head "$feature"
```

已有同源、同目标的开放 PR 时复用其实际 URL，后续命令将它赋给 `$feature_pr_url`。没有时，先按仓库模板填写完整正文，保存到临时文件；下面只复制模板，填写完成后才能创建 PR。没有 Issue 时删除模板中的空 `Fixes #`，改填原项目卡 ID，不伪造 Issue。创建请求失败或结果未知时，先查同源、同目标 PR 的实际状态，不能盲目重复创建。

```sh
pr_body=$(mktemp "${TMPDIR:-/tmp}/git-feature-pr.XXXXXX")
cp "$repo/.github/pull_request_template.md" "$pr_body"
```

正文须包含本次实际变化、需求编号、候选 SHA、目标基线 SHA、完整文件清单、独立验证证据和未验证项。填写后创建，并读取 GitHub 实际保存的字段：

```sh
feature_pr_url=$(gh pr create --repo "$project" --base dev --head "$feature" \
  --title "[$requirement_id] 增加搜索" --body-file "$pr_body")
gh pr view "$feature_pr_url" --repo "$project" \
  --json number,url,state,title,body,baseRefName,headRefName,headRefOid
rm -- "$pr_body"
```

核对目标为 `dev`、源分支为 `$feature`、`headRefOid` 与 `$candidate_sha` 一致。PR 正文或关联对象有误时先修正，不能把“创建成功”当作审核或验收通过。

### 6.4 检查、审核与保留合并提交

```sh
gh pr checks "$feature_pr_url" --repo "$project" --watch --fail-fast
gh pr view "$feature_pr_url" --repo "$project" \
  --json headRefOid,baseRefOid,reviewDecision,reviews,statusCheckRollup
```

本地检查按当前项目和变更风险选择，纯文档检查正文、链接及可执行示例，不强制应用构建或全量测试。未配置 CI 的项目须说明实际本地验证和检查缺口，不能虚报 CI 通过；现有 CI 是否满足合入要求按项目规则判断。CI 通过不代替独立验证；未配置 GitHub 必需审核规则时，`reviewDecision` 可能为空，仍须核对原卡和独立审核证据。候选变化或目标 `dev` 前进带来新风险时，更新记录并复验受影响部分。

确认检查、审核和本次集成授权后，使用 `--merge`；`--match-head-commit` 防止把审核后变化的候选直接合入。

```sh
feature_pr_number=$(gh pr view "$feature_pr_url" --repo "$project" --json number --jq '.number')
gh pr merge "$feature_pr_url" --repo "$project" --merge \
  --match-head-commit "$candidate_sha" \
  --subject "[$requirement_id] 合并搜索到 dev（PR #$feature_pr_number）"
gh pr view "$feature_pr_url" --repo "$project" \
  --json number,url,state,mergedAt,headRefOid,mergeCommit
```

不使用 `--squash`、`--rebase` 或 `--admin`，不绕过检查。合并与删除分别核对；清理按第 9 节及本次明确授权执行。

### 6.5 同步本地 dev，登记实际合入结果

确认 PR 已合并后，读取合并 SHA，并检查它被远端 `dev` 包含。再在主目录核对实际分支为 `dev`、妥善处理已有未提交内容，按第 4.1 节规则同步。

```sh
merge_sha=$(gh pr view "$feature_pr_url" --repo "$project" --json mergeCommit --jq '.mergeCommit.oid')
git -C "$repo" fetch origin dev
git -C "$repo" merge-base --is-ancestor "$merge_sha" origin/dev
git -C "$repo" show -s --format='%H %P%n%s' "$merge_sha"
git -C "$repo" diff --name-status "${merge_sha}^1" "$merge_sha"
git -C "$repo" branch --show-current
git -C "$repo" status --short --branch
git -C "$repo" merge --ff-only origin/dev
```

第一父提交到合并提交的差异是这次实际合入的内容，包含必要的冲突解决。根据最终合入内容完成针对性集成验证；沿用仍有效的证据，不把提交已包含当作测试结果。

原任务卡的合并回执至少包含：

```text
需求编号：
PR 编号：
源分支：
目标分支：dev
目标基线提交：
候选提交：
合并提交：
变更文件：
验证结果：
```

## 7. dev 合并 main 与需求追溯

发布时在实际项目仓库创建 **`dev → main` PR/MR**。一个发布 PR/MR 可以汇总多个已合入 `dev` 的功能 PR/MR；各功能的原始提交、合并节点和独立 PR 页面均保留。发布 PR/MR 的 Files changed 是本次发布的累计差异，不自动按功能拆分。

### 7.1 完成版本准备，固定发布候选

若需要修改版本号或发布记录，默认直接在 dev 维护、提交并验证；确需隔离版本准备时才创建 chore/release-<版本> 分支。禁止直接在 main 写入。版本格式、发布日志、产物和安装方式遵循当前项目约定。仅本地打包以获准的本地 dev 候选为准，不以远端 PR/MR 为前提；下文固定远端候选的命令仅用于远端发布。

版本准备完成后，从远端 `dev` 固定发布候选，并以远端 `main` 为目标基线。发布检查期间若 `dev` 又合入了新提交，发布 PR/MR 的候选也会变化；须重新核对发布范围、记录 SHA 并补充受影响验证，不能沿用旧候选的通过结论。

```sh
git -C "$repo" fetch origin dev main
release_candidate=$(git -C "$repo" rev-parse origin/dev)
main_base=$(git -C "$repo" rev-parse origin/main)
git -C "$repo" diff --name-status "$main_base...$release_candidate"
git -C "$repo" log --first-parent --oneline "$main_base..$release_candidate"
git -C "$repo" log --first-parent --merges --oneline "$main_base..$release_candidate"
```

第一份日志用于核对全部一级提交，第二份聚焦合并节点。发布清单按这次候选与 `main` 的包含关系确定，不能只按日期或最近若干个 PR 猜测；历史直接提交、版本准备提交和上游适配也要核对来源。

若 `main` 有开发基线尚未包含的历史，先按第 7.5 节通过同步 PR/MR 带回 `dev`，再重新固定发布候选和验证，避免遗漏热修。检查命令退出码为 0 表示已包含，为 1 表示需要先同步，其他错误先排查：

```sh
git -C "$repo" merge-base --is-ancestor "$main_base" "$release_candidate"
```

### 7.2 整理需求、PR 与文件对应关系

Git 可以追溯文件由哪些提交和 PR 修改，但不能仅凭文件差异自动理解“某一行属于哪个需求”。因此必须依靠需求编号关联。根据上述合并记录逐个读取对应功能 PR/MR，核对其正文、文件和验证证据：

```sh
gh pr view "$feature_pr_url" --repo "$project" \
  --json number,url,title,body,headRefOid,mergeCommit,files
```

发布 PR/MR 应同时列出需求清单和完整的“文件路径 → 需求 ID / PR / 提交”对应关系。下表仅为格式示例，不是实际验收结果；同一文件被多个需求修改时必须列出多个来源，而不是仅归给最后修改者：

| 文件路径 | 需求 | PR / 提交 | 验证状态 |
|---|---|---|---|
| `<文件路径>` | `<需求 ID，可有多个>` | `<PR / 提交>` | `<已有验证结论>` |

文件表应覆盖本次发布全部差异文件，版本文件与自动生成文件也要列明其发布维护或源需求归属。同一文件被多个需求修改时列出所有相关来源；后续功能修改或撤销了先前效果时，如实说明最终行为。

常用追溯命令（`file_path` 从本次真实文件清单选择；下例路径仅示范命令）：

```sh
file_path=src/search.js

# 查看固定发布范围的文件变化
git -C "$repo" diff --name-status "$main_base...$release_candidate"

# 查看 main 尚未包含的一级合并节点
git -C "$repo" log --first-parent --merges --oneline "$main_base..$release_candidate"

# 查看文件历史
git -C "$repo" log --follow "$release_candidate" -- "$file_path"

# 查看当前行最后由哪个提交修改
git -C "$repo" blame "$release_candidate" -- "$file_path"
```

`git blame` 只反映当前行的最近修改，不能代替完整需求来源。发布 PR/MR 不能只写“修改了若干文件”。

### 7.3 创建 dev → main 发布 PR/MR

检查同方向开放 PR，已有则复用其实际 URL，并赋给 `$release_pr_url`，不重复创建。`display_version` 使用当前项目已分配的真实版本；下面的值仅示范格式，不代表已分配该版本。

```sh
display_version=1.2.3
gh pr list --repo "$project" --state open --base main --head dev
release_body=$(mktemp "${TMPDIR:-/tmp}/git-release-pr.XXXXXX")
cp "$repo/.github/pull_request_template.md" "$release_body"
```

在临时文件中填写完整发布正文：发布版本与适用的产物版本、`$release_candidate`、`$main_base`、本次需求及功能 PR/MR 清单、完整文件对应表、发布检查和未验证项。只有真实存在的 Issue 才写 `Fixes #<编号>`。正文完整且当前授权包含创建发布 PR/MR 后执行：

```sh
release_pr_url=$(gh pr create --repo "$project" --base main --head dev \
  --title "发布：$display_version" --body-file "$release_body")
gh pr view "$release_pr_url" --repo "$project" \
  --json number,url,state,title,body,baseRefName,headRefName,headRefOid
rm -- "$release_body"
gh pr checks "$release_pr_url" --repo "$project" --watch --fail-fast
```

核对目标为 `main`、源为 `dev`、`headRefOid` 与 `$release_candidate` 一致，并按当前项目的发版前检查清单完成受影响环境的验证。CI、人工审核、发布验证分别登记，不能互相替代。

### 7.4 保留合并提交进入 main

检查与审核完成且当前授权包含发布合并后，使用相同的 merge commit 方式。目标 `main` 前进产生冲突或新风险时，先处理候选和验证，不绕过保护。

```sh
gh pr merge "$release_pr_url" --repo "$project" --merge \
  --match-head-commit "$release_candidate" --subject "发布：$display_version"
gh pr view "$release_pr_url" --repo "$project" \
  --json number,url,state,mergedAt,headRefOid,mergeCommit
release_merge=$(gh pr view "$release_pr_url" --repo "$project" --json mergeCommit --jq '.mergeCommit.oid')
git -C "$repo" fetch origin dev main
git -C "$repo" merge-base --is-ancestor "$release_merge" origin/main
git -C "$repo" diff --name-status "${release_merge}^1" "$release_merge"
```

核对实际合入文件与发布清单是否一致，并登记版本、源候选、目标基线、发布 PR/MR、合并 SHA、需求文件对应表及实际检查结果。所有普通功能提交及功能合并节点都保留在 `main` 历史中。

合入 `main` 不等于已经创建标签、对外发布、部署服务或安装到日用环境；这些动作按当前项目的流程和本次明确授权执行。

### 7.5 同步 main 的新增历史回 dev，开始下一轮

发布 merge commit 或热修可能使远端 `main` 出现 `dev` 尚未包含的提交。先检查包含关系：

```sh
git -C "$repo" fetch origin dev main
git -C "$repo" merge-base --is-ancestor origin/main origin/dev
```

退出码为 0 时无需重复同步；退出码为 1 时，创建或复用 `main → dev` 同步 PR/MR，将发布和热修历史带回开发基线。同步属于本次发布收尾的集成动作，须在已授权范围内执行；授权不足时保留当前分支并报告尚未完成的同步。其他 Git 错误先排查。

按功能 PR/MR 相同的模板准备同步正文，说明需带回的实际提交、文件差异和可复用证据，再执行：

```sh
main_sync_candidate=$(git -C "$repo" rev-parse origin/main)
gh pr list --repo "$project" --state open --base dev --head main
sync_body=$(mktemp "${TMPDIR:-/tmp}/git-main-sync-pr.XXXXXX")
cp "$repo/.github/pull_request_template.md" "$sync_body"
```

正文填写完成且没有同方向开放 PR 时创建；已有 PR 时将它的实际 URL 赋给 `$sync_pr_url`。第 6.3 节关于失败或结果未知时先查询、不盲目重复创建的规则，同样适用于发布 PR/MR 和同步 PR/MR。

```sh
sync_pr_url=$(gh pr create --repo "$project" --base dev --head main \
  --title "同步 main 发布历史回 dev" --body-file "$sync_body")
rm -- "$sync_body"
gh pr checks "$sync_pr_url" --repo "$project" --watch --fail-fast
gh pr view "$sync_pr_url" --repo "$project" \
  --json baseRefName,headRefName,headRefOid,reviews,statusCheckRollup
```

核对候选、检查、同步内容和独立审核证据；满足条件且获准合并后执行：

```sh
gh pr merge "$sync_pr_url" --repo "$project" --merge \
  --match-head-commit "$main_sync_candidate" --subject "同步 main 发布历史回 dev"
gh pr view "$sync_pr_url" --repo "$project" --json state,mergedAt,mergeCommit
git -C "$repo" fetch origin dev main
git -C "$repo" merge-base --is-ancestor "$main_sync_candidate" origin/dev
```

最后按第 4.1 节处理主目录工作状态，以 `--ff-only` 同步本地 `dev`。无需将默认会话切到 `main`；查看发布历史使用 `origin/main`。下一需求默认继续在本地 dev 开发；仅在明确需要隔离时创建功能分支。

## 8. 提交内容语言

所有项目新编写的 Git 提交信息使用**简体中文**：

- commit 标题；
- commit 正文；
- 合并提交说明（如需要人工填写）；
- PR 标题和 PR 描述；
- 审核与合并回执。

提交标题应简洁、以动词开头或直接说明动作，并带需求编号。例如：

```text
[需求-123] 增加搜索接口
```

正文说明改动原因和验证结果。新提交的作者为提出修改请求的人，使用其真实 Git 身份；禁止将 AI Agent 或 Bot 写为作者或提交者，禁止添加 `Co-authored-by`。

中文约束只针对 Git 元数据和协作说明；文件名、分支短名、函数名、API 名、命令、GitHub Actions 字段和协议标识继续使用项目既有的英文或代码格式。

Git 规则和命令的唯一维护入口是 `GIT.md`，全局主文档为 `~/.codex/GIT.md`。全局及项目 `AGENTS.md` 仅指向该文档，不内联复制命名、路径、提交或合并细则。Git 技能保留工具使用和平台认证说明，操作规范引用本文件；项目的测试、版本、安装和业务授权要求仍由相应项目文档维护。

上游引入的原始提交、历史提交不翻译、不改写；新编写的提交与人工合并说明使用中文。保留必要的 SHA、PR 标识、版本和英文代码名。当前以仓库文档约束执行，不宣称已有提交语言钩子或 CI 强制校验。

## 9. 分支清理

### 9.1 远端分支

长期保留 `main`（或项目实际的 `master`）和 `dev`。普通功能分支未另行指定清理时机时，合入 dev 后保留 7 天；用户明确要求本次合并并删除的，可在确认候选已合入、工作区内容保留及使用情况后执行，不再等待 7 天。远端删除另须属于本次远端操作授权。常规远端清理满 7 × 24 小时后，核对清单再处理：

- 分支不是长期分支，也不属于明确保留的特殊分支。
- 对应 PR/MR 已合并到 `dev`，且能核实合并时间。
- 没有其他开放 PR/MR 使用该分支。
- 当前分支 tip 被远端 `dev` 包含，且与审核时的候选一致，没有复用分支后新增加的提交。
- 本地关联工作树和未提交内容已按第 9.2 节核对。

分支引用删除后，已合入的原始提交和合并节点仍保留在目标历史中。自动清理只有在当前项目确实部署了相应任务时才算启用；文档规则不代表已有定时任务。平台的“合并后立即删除分支”不符合保留 7 天的要求，不能默认启用。

### 9.2 本地分支与 worktree

先按第 4.3 节覆盖全部登记、`.worktrees/` 实际目录和旧位置，逐项核对：

- 工作树是否仍有任务、会话或进程使用。
- 是否有暂存、未暂存或未跟踪内容。
- 提交是否已被目标保留分支包含。
- 是否有未登记目录、失效登记或不属于本仓库的目录。

提交已合并不代表未提交文件可删除。确认目标、所有权和清理授权后，用 Git 命令移除对应工作树，再删除已合并的本地分支；不默认使用 `--force`，不直接删除目录。

```sh
git -C "$repo" worktree remove "$worktree"
git -C "$repo" branch -d "$feature"
git -C "$repo" fetch --prune origin
```

这些命令仅用于已经满足清理条件的指定分支和工作树，不能因远端分支已删除就清理仍有未提交内容的本地目录。

## 10. 流程摘要

1. 普通会话默认在主目录 dev 直接开发；先核对已有改动、其他写入者及任务范围。
2. 按需求分别完成中文提交、针对性自检和固定候选的独立验证，不因新 prompt 自动建分支。
3. 只有明确需要隔离或专项流程要求时才创建功能分支和 worktree；已有任务工作树核对归属后复用。
4. 功能分支获准集成时，保留原始提交和 merge commit，核对实际合入 dev 的结果。使用托管 PR/MR 时遵守该请求的检查与审核门禁。
5. 获准本地交付时，直接在 dev 维护版本和记录，从固定 dev 候选构建、打包并按项目要求核对安装。
6. 获准远端发布时，固定已推送的 dev 候选，整理需求与文件对应表，创建 dev → main PR/MR，以 merge commit 合并并按需同步历史回 dev。
7. 功能分支按清理授权处理；用户明确要求本次合并并删除时，在内容与使用核验后执行，未另行指定时按第 9 节保留期处理。保留 main 和 dev，不把删除分支当作删除已合入的历史。
8. 下一需求继续在 dev 开发；push、PR/MR、标签、对外发布、安装与宿主重启分别按实际授权执行。

## 11. DS Bot 的 GitHub 协作补充

本章承接原 AGENTS.md 与贡献指南中的 Git/GitHub 规则；不改变前文的通用命名、工作树和保留提交流程。

### 11.1 仓库与协作权限

团队里谁都可以做任何工作：分诊、修 bug、做功能、改界面、写文档。只有一部分决定归维护者：产品方向、改动已定的设计、这些规则、发版和架构。需要这类决定的 Issue 和 Pull Request 带 `maintainer` 标签；开工前先等维护者回复。DS Bot 要做成什么，见 [项目愿景](goal-and-requirements.md#系统定位与边界)；已定的设计在 [docs/plans/](../docs/plans/)。拿不准是 bug 还是设计如此时，先查这两处，再在 Issue 里问。

执行前核对 remote。本次核对的二开仓库为 `cooker-code/DS-Bot`，上游为 `Fei-Craft/DS-Bot`，默认分支是 `main`。2026-11-26 只读核查时，二开仓库未启用 Issues 和 Discussions；本地需求沿用原项目卡 ID，不伪造 Issue，也不未经授权转到上游发帖。以下 Issue/讨论规则仅用于本次明确授权且已启用相应功能的目标仓库。

#### 贡献范围

现有贡献政策仅接受协作者的 PR：在本仓库推送功能分支，按通用流程请求合入 `dev`。非协作者的问题报告先确认本次获准的目标及其可用入口；不把当前未启用的 Issue/讨论入口当作自动向上游发帖的授权。

### 11.2 Issue、讨论与标签

1. **分诊。** 给每个新 Issue 打类型、优先级和领域标签（见[标签](#标签)）。每个 Issue 只有一个优先级标签。具体步骤和列出待分诊 Issue 的脚本见 [.agents/skills/issue-triage/](../.agents/skills/issue-triage/SKILL.md)，AI 也可以照着做。
   - 是提问（怎么装、怎么用）：选 **Convert to discussion**，转到 Q&A 分类。
   - 信息不够，找不到原因：加 `needs-info`，写清楚还缺什么。说明 14 天没有回复就关闭。
   - 原因在 DSH 或其他插件：加 `upstream`，并链接到应该处理它的地方。
   - 和已有的 Open Issue 相同：加 `duplicate`，链接原 Issue，关闭这一条。
2. **认领。** 开工前把 Issue 指派（Assign）给自己，并在 Issue 里写「我来做」，避免两个人做同一件事。已经有人认领的 Issue 不要抢；想接手先在 Issue 里问。
3. **功能。** 新想法先在 Discussions（Ideas）里讨论。维护者认可后，再开成带 `enhancement` 标签的 Issue。做功能前，先在 Issue 里写几句打算怎么做。大功能在同一个 Pull Request 里附上设计说明 `docs/plans/<日期>-<主题>.md`。
4. **有证据才关。** 关闭 Issue 时，附上修复它的 Pull Request 或提交、它重复的 Issue，或不修的原因。评论用 Issue 本身的语言。

#### 标签

| 维度 | 标签 |
|---|---|
| 类型 | `bug` · `enhancement` · `documentation` |
| 优先级 | `P0` 崩溃、丢数据或无法使用 · `P1` 影响日常使用 · `P2` 一般缺陷或功能 · `P3` 建议或窄场景 |
| 领域 | `area/host` 服务端（`index.js`、`src/host/`）· `area/client` 界面（`src/client/`）· `area/group` 群聊、@ 提及、Bot 之间的消息 · `area/memory` 记忆、对话分段、上下文 · `area/browser` Bot 浏览器、读网页、网页搜索 · `area/build` CI、发版、脚本、测试台 · `area/docs` |
| 流程 | `maintainer` 等维护者 · `needs-info` 等报告人 · `upstream` 原因在 DSH 或其他插件 · `duplicate` · `auto-found` 自动测试发现 |

跨多个领域或不属于任何领域的 Issue，不打领域标签。

#### 问题报告入口

下述入口用于准备问题材料。发帖前核对目标的启用状态和本次授权；当前二开仓库未启用 Issue 时，保存材料或记回原卡，不自动转向其他仓库。

最简单的方式是在 DS Bot 里：打开 **设置 → 反馈**，写下发生了什么，选 **在 GitHub 上报告**。它会新开一个 Issue，DS Bot 和 DSH 版本、系统、模型和最近的错误都已填好。**复制** 会把同样的内容放进剪贴板，**下载** 会保存完整的错误日志（`<DSH_HOME>/bot/logs/diagnostics.jsonl`）。

手动开 Issue 时，请写上：

- DSH 版本（DSH Desktop 或 `@deepseek-ai/dsh`）、操作系统，以及用的是 DSH Desktop 还是 DSH Web。
- DS Bot 的安装方式（npm、发布文件、Git 地址或命令行）和版本。
- 你做了什么、期望什么、实际发生了什么，报错请贴原文。
- 一张整窗截图，包含聊天和报错。
- 能让问题再次出现的步骤。

DS Bot 会从诊断信息里去掉 API key、token、保存的密钥和你的用户目录。发出前请读一遍，并去掉截图里的个人信息。

安全问题不发公开 Issue；目标仓库提供 **Security → Report a vulnerability** 时使用该私密入口，否则先向维护者确认正式渠道，不公开安全细节。

Issue 只用来报告 bug。提问、想法和功能建议请发到 [Discussions](https://github.com/Fei-Craft/DS-Bot/discussions)。维护者认可的想法会开成 Issue。

### 11.3 功能 PR 与持续集成

本节用于明确采用功能分支或外部贡献 PR 的协作；本地普通开发沿第 2.1 节直接在 dev 进行，不强制为每个需求创建分支和 PR。

1. 向 `dev` 提 Pull Request，按模板填写。只有存在真实且获准关联的 Issue 时才写 `Fixes #<号>`；否则填写原项目卡 ID，不为模板伪造 Issue。修 bug 的 PR 写明修复的问题。从 fork 提 Pull Request 时，请保持勾选 **Allow edits from maintainers**，方便维护者在合并前解决冲突或做小调整。
2. 在模板的 **Changelog** 一栏写一句用户能看到的变化，没有就写「无」。普通贡献 PR 不改 `CHANGELOG.md`，维护者发版时统一整理；上游适配按第 11.6 节更新本地插件章节。
3. 固定候选经独立只读验证且 CI 通过后，在获得集成授权时用 **Create a merge commit** 合入 `dev`，提供完整文件清单和合并回执；分支按本次清理授权及 [Git 清理规则](git.md#9-分支清理) 处理。独立验证通过不代表自动合并授权。
4. 合进 `dev` 的修复不会关闭对应的 Issue：`Fixes #<号>` 只在合入默认分支时生效。Issue 会一直开着，直到发版，意思是「已在 `dev` 修复，尚未发版」。

一个 Pull Request 对应一个需求；存在 Issue 时关联真实 Issue，否则沿用原项目卡的稳定 ID。大改动按需求边界拆分。

CI 在 macOS 上运行全量单元测试、生成文件一致性检查和静态检查。它还会扫描入库的文件，查找密钥、token、个人路径和邮箱，以及只应留在本地的材料。想自己扫描，在仓库根目录运行：

```sh
mkdir -p /tmp/ds-bot-tree && git archive HEAD | tar -x -C /tmp/ds-bot-tree && node scripts/scan.mjs /tmp/ds-bot-tree
```

「must fix」的结果会让 CI 失败；「can stay」的结果仅供阅读。工作流的汇总检查名为 **Test result**，合入前须确认适用检查通过；是否已配置为服务端必需检查，应另行核对分支保护，不能仅凭文档认定门禁已经部署。

2026-12-04 维护者批准按材料实际归属修正扫描误报：Trellis 任务内确实存在的调研链接、说明本地输出位置的文字、历史测试／扫描证据中的旧项目名称，以及带公开上游 PR 地址的原文作者邮箱按 can stay 保留。可点击的私有材料链接、私有目录文件、密钥、真实本机路径和自定义私有标记仍按 must fix 处理；历史材料中的实际个人路径先脱敏。代码只核对文件位置、链接目标和已记录的来源，不能替代对任意自然语言内容的隐私判断。相关边界由 repository-scan 测试覆盖。

#### 冲突与生成文件

- **`ds-bot/client.js`**：不要手工解决。先解决 `ds-bot/src/client/` 里的冲突，再在 `ds-bot/` 里运行 `npm run build`，提交新生成的 `client.js`。
- **`CHANGELOG.md`**：普通贡献 PR 不修改；发布或上游适配发生冲突时，保留双方有效记录，上游发布章节与本地插件章节分别核对。

### 11.4 本仓库的发布与变更记录

1. 默认在 dev 维护并提交版本号及发布记录；采用远端贡献 PR 流程时，可单独提交版本准备 PR 到 dev。正式版本按已合并需求整理 CHANGELOG.md，本地二次开发版本按 release.md 维护 local-changelog.md。
2. 提一个从 `dev` 到 `main` 的 Pull Request，标题为 `发布：vX.Y.Z`。在描述里列出这一版真实且获准关联的 `Fixes #<号>`；没有 Issue 时沿用原项目卡 ID。合并到默认分支时，符合平台条件的关联 Issue 会关闭。
3. 合并前在受影响的 macOS 环境做一遍[发版前真机检查](release.md)，结果贴在这个 PR 里。用 merge commit 合并，在 `main` 上发布 GitHub Release `vX.Y.Z`，发布时不勾「Set as the latest release」：插件包上传后，工作流会自己把它标为最新。Release 工作流会检查 tag 与版本号一致、且在 `main` 上，跑完检查后把包发到 npm（预发布版本发到 npm 的 `next` 标签）。不要手动 `npm publish`。
4. 热修：从 `main` 切 `fix/hot-<短名>`，向 `main` 提 Pull Request，发一个补丁版本，再把 `main` 合回 `dev`。

- **本地打包、部署与远端 Git 操作分开授权。** 用户要求「打包」「重新打包」「部署」「重新部署」时，默认只包括本地版本与发布记录维护、构建和必要验证、生成或复用安装包，以及本机日用安装和核对。推送（push）、创建或更新 PR、合并远端分支、对外发布须另有明确授权；不得为完成本地打包或部署自动执行这些动作，也不得把等待远端 CI 作为完成条件。
- **不把已完成任务的 Git 授权扩展到新任务。** 先前已完成的推送、PR、合并授权，不自动沿用于后续独立的打包或重新部署请求；当前任务明确包含的组合操作按原授权继续，无需重复确认。

本地二开发版的版本号、包版本与日用安装标准见[本地二次开发与日用安装](release.md#本地二次开发与日用安装)。发布 PR 使用实际四段显示版本，包与标签使用包清单的语义化版本；只有当前授权包含发布 PR 时才创建。GitHub Release 的标签须符合工作流校验，不把显示版本直接当作 npm 包版本。

### 11.5 本仓库的 Git 工具与源码获取

本地普通任务默认直接在 dev 开发、按需求提交并验证；只有明确需要隔离或专项流程要求时才创建分支。采用功能分支协作时目标为 dev，远端发布和紧急修复目标为 main。按适用流程固定候选、独立验证及核对实际授权；托管 PR 的 CI 门禁仍须满足，不能仅因检查通过就合并。

修改 `ds-bot/src/client/` 后，在 `ds-bot/` 运行 `npm run build`，将源文件和生成的 `client.js` 一并纳入对应需求提交，禁止手工编辑生成文件。

同步工作分支使用 `scripts/merge-dev.sh`：它将 `origin/dev` 合入功能分支；生成文件 `ds-bot/client.js` 冲突时取 dev 版本，再按源文件重新构建。禁止 rebase 已推送分支或强制推送。大功能在同一功能 PR 附上设计说明；目录按 architecture.md，设计变更仍需维护者认可。

需要新取源码时，先核对本次目标：二开仓库地址来自实际 `origin`，不能默认为上游。下面是首次检出二开仓库的示例；已有仓库直接复用，不重复克隆。

```sh
git clone https://github.com/cooker-code/DS-Bot.git ds-bot-repo
```

测试台需要 DeepSeek Harness 源码时，先按 README 核对版本。下面的标签与本次 README、`ds-bot/dev/harness/package.json` 一致，但执行时仍须重新核对；已有源码先核对其版本和改动，不覆盖。

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git deepseek-harness
git -C deepseek-harness checkout dsh-v0.2.2-rc.1
```

源码位置和本地依赖归属见 architecture.md；依赖安装、`DSH_HARNESS` 和验证命令见 [开发验收规范](development.md)。授权只含本地打包时，不要求推送、PR 或远端 CI。

### 11.6 上游适配的 Git 边界

每个新同步批次从已固定的本地 `dev` 或用户明确指定的候选创建新专用分支和独立工作树，禁止在本地 `dev`、`main`、`master` 移植、合并、提交或写同步审计记录。`upstream/dev` 是上游来源，本地 `dev` 仅作比较基线。同一未完成批次可以复用其登记分支，新批次不复用已完成批次。

工作树位置、编码和忽略遵循第 4 节。默认结果留在本批分支；“同步上游”、验收通过或本机插件更新，都不自动授权合回 `dev`。只有本次明确要求才集成指定候选，推送和对外发布另按授权。获准交付的同步版本可直接从已验证分支打包安装，不以合入 `dev` 为前提；此项优先于普通本地发版基线。

首次写入前，在实际执行目录核对 `pwd`、`git branch --show-current`、`git status --short`，确认与已登记的本批分支一致且不是 `dev`、`main`、`master`。不符时先进入正确工作树，再写代码、技能、版本号或同步材料，不在错误目录写完后补建分支。

上游适配与历史补记须按同步技能，将实际采用且用户可感知的变化更新到 `CHANGELOG.md` 的本地插件章节，附来源 PR 或批次，保留上游发布章节；这属于普通贡献 PR 不改该文件的专项例外。本机部署版本与日期另记 `local-changelog.md`。

历史证据留在其他分支时，可用 `git show <分支名>:<仓库相对文件路径>` 只读读取，无需为查看材料合入 `dev`。共享库定位程序使用 `git worktree list --porcelain -z` 取得主工作目录；材料和运行库位置由 architecture.md 规定。

上游迁名已核对为 `Fei2411/DS-Bot → Fei-Craft/DS-Bot`；核对实际 remote 和仓库身份再处理地址，不能仅凭名称猜测来源。盘点、评估、状态与采用规则见同步技能，材料位置见 architecture.md。

合并时跳过仅涉及 architecture.md 中已排除模块的改动，包括上游为它们新增或改名的文件、专用依赖、文档、测试和构建发布任务。遇到“本地已删除、上游已修改”的冲突，保留本地删除结果。若同一文件同时包含插件改动和已删除模块的改动，只合入插件需要的部分。

上游 [PR #2039](https://github.com/Fei-Craft/DS-Bot/pull/2039) 和 [PR #2042](https://github.com/Fei-Craft/DS-Bot/pull/2042) 的删除并行会话方案在本地跳过，保留理由与来源见同步记录和 architecture.md 的项目运行边界。新增后台或派活能力不得以删除这些入口为前置条件。
