---
id: "dsbot-source-trellis-tasks-11-27-task-reply-composer-report"
type: "verification-report"
title: "群聊任务补充输入区：验证记录"
status: "draft"
parent: "dsbot-source-trellis-tasks-11-27-task-reply-composer-prd"
---
# 群聊任务补充输入区：验证记录

实现候选：`b800795c4f7223932cb33b4012805a3d58a5a3dd`，原分支 `fix/task-reply-composer`，基线 `352675bd`。实现已合入本地 dev，并以 0.3.10.34 安装到 Desktop profile；运行实例加载待用户手动重新加载后确认。以下是开发检查与隔离环境观察，用户验收另行判断。

1. **单一输入区已核实。** 从「＋ → 关联任务」进入补充模式后，普通消息编辑器、附件及工具栏由 DSH 公开 `conversation.composer` 的 overlay 模式隐藏。实际界面同时只有一个可见编辑器。任务标题与编号独立显示，切换任务保留补充正文，选择任务过程中不允许发送。
2. **取消恢复已核实。** 点击取消或按 Escape 后，普通消息输入恢复；原有中文草稿及 `draft-note.txt` 附件均保留，焦点回到普通消息编辑器。复核指出更换任务态第一次 Escape 只退出选择的缺口后，已统一为直接退出补充模式；新候选的实际 UI 与对应单元测试均已复验该路径。
3. **发送与失败处理已核实。** 隔离 UI 通过 Ctrl + Enter 调用原 `continue-project-task`，请求携带原卡 ID 和补充正文，成功后恢复普通输入与原草稿附件。单元测试覆盖空白正文、未选任务、重复提交、发送中取消、失败保留正文和沿用 requestId 重试。更早请求的关闭回调不会关闭后来打开的补充输入。
4. **布局与会话隔离已核实。** 已查看桌面和 390×844 窄屏的实际渲染，深色布局中标签、输入区和操作按钮可读且无横向溢出。slot 选择器只匹配打开模式的会话，并让位给宿主待处理交互。隔离运行没有 pageerror。
5. **自动检查。** `task-reply`、`composer-plus`、`composer-enter`、`team-actions`、`style-debt`、`styles` 共 34 项通过。构建及 `build-client.mjs --check` 通过，`office.js` 无变化。lint 成功，保留基线 86 条 warning，本次修改文件无新增。完整 i18n 检查的两项失败来自基线已有的 13 个键、五种语言共 65 条缺失；本次新增六个键在七种受检语言中均齐全。
6. **资源清理已核实。** UI 脚本进程与 Chromium 已退出，本次临时 profile 无残留。mock/web 进程组已退出，3197/8897 端口已释放，隔离 bench 数据目录已移除。保留普通工作树依赖与本任务本地证据，未操作日用 DSH。

本地证据位于本任务 `evidence/`（Git 忽略）：`ui-result.json`、`cleanup.json`、`lint.log`，以及 `task-reply-desktop.png`、`task-reply-narrow.png`、`cancel-restores-draft.png`。截图来自候选代码、隔离 DSH Web 与模拟模型，显示的 task 为测试卡，不是日用任务。

源码、测试和生成物已提交；本记录仅记录上面已发生的检查。

## 独立复核

候选 `b800795c` 已由独立只读审核者复核，通过。已核对注册与撤销、会话隔离、普通草稿与附件保留、失败重试与幂等、重复点击、键盘行为及可访问性；当前需求和已支持的群聊执行路径中没有剩余可行动问题。复用上述定向测试和隔离 UI 证据，未另行操作日用团队。

## 本地集成与 0.3.10.34 交付

- 本轮用户授权合入 dev、清理本次分支并打包，用户自行重新加载。保留合并提交 `21df34c3`，版本准备提交 `590a4511`；未推送远端。
- 显示版本为 `0.3.10.34`，npm 包版本为 `0.3.10-local.34`。安装包保留在主仓库 `ds-bot/ds-bot-0.3.10-local.34.tgz`，大小 1,733,950 字节，182 个文件；包来自已提交版本 `590a4511`。
- 合并后的同一代码树重新构建、通过生成物一致性检查及 34 项定向检查，源码实现与独立审核候选一致。Desktop profile 已从同一安装包更新，182 个文件逐字节一致；未主动重启 DSH，运行加载待用户确认。Web profile 未在本轮更新。
- 主目录原有 36 个改动路径保留。版本清单、锁文件和发布记录的既有暂存及未暂存内容也保留，未混入本次安装包。详情见本地 `evidence/integration.json` 和 `install-verification.json`。
- 本轮清理对象为 `fix/task-reply-composer`、`chore/task-reply-package` 及对应工作树；本任务证据已保留到主目录同一任务下。
