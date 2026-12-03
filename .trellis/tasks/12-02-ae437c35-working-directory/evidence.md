---
id: ae437c35-working-directory-evidence
type: evidence
status: draft
title: workingDirectory 入口修复与定向验证证据
references: [ae437c35-working-directory-prd]
---

# workingDirectory 入口修复与定向验证证据

## 版本和最小差异

- 独立分支：`fix/ae437c35-working-directory`，未改主 dev 或原功能树。
- 运行包基线：`afdec4313b222222045bc3b24a36b6d50bb96f7c`。
- 重新逐字节核对 tgz 中全部 203 个普通文件：与基线中 `ds-bot/` 内容完全一致；与 desktop 已安装插件包中的对应 203 个文件完全一致。仅读取插件包，未读取认证、profile 配置、用户数据或缓存，未纳入 node_modules。
- 业务差异仅 `ds-bot/src/host/entry.js` 的 inject 数组新增 `workingDirectory`；另加直接定向测试及本 Task。`plugin.js` 继续重导出相同声明，延迟导入业务模块不变。

## 验证

执行目录为本工作树的 `ds-bot/`：

```sh
DSH_HARNESS=/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/dev/harness node --import ./test/harness-resolve.mjs --test --test-timeout=10000 test/entry-working-directory.test.js
node --check src/host/entry.js
node --check test/entry-working-directory.test.js
node /Users/blank/wangliang/gitcode/DS-Bot/ds-bot/dev/harness/node_modules/oxlint/bin/oxlint -c .oxlintrc.json src/host/entry.js test/entry-working-directory.test.js
git diff --check
```

结果：定向测试 3/3 通过；语法和差异检查通过；lint 0 warning / 0 error。

1. 真实 `plugin.js` 与 entry 的 inject 为同一个声明，包含且仅包含一次 workingDirectory。
2. 真实 Cordis 插件上下文可通过 `ctx.workingDirectory` 访问已提供服务并完成隔离 agent 的 set/get。
3. 缺少服务时不激活，服务后来提供时激活一次；两条运行路径均执行并断言插件 disposer 一次。

修复前测试曾明确暴露缺少声明以及缺少服务仍激活两项失败；测试开发时另发现不存在的 `fiber.isActive` 与 `root.flush` 断言/同步 API，已改为真实 disposer 计数和激活 Promise，再执行上述最终版本通过。没有把测试代码错误当成产品缺陷。

## 清理与边界

测试同步命令自然退出（没有使用 test-force-exit）；finally 等待 Cordis root dispose 并清空内存目录记录，断言 disposer 计数为一。未创建浏览器、端口、服务进程、数据库、外部临时目录或后台 job。

系统 `ps` 进程枚举被当前沙盒拒绝，无法提供额外系统级进程表核查；此前管道打印的空列表不能作为进程清理证据。已确认的证据仅测试进程自然退出、生命周期 disposer 与内存清理断言。

不安装、不重启、不合并发布；未 start/submit 原功能 round1。日用真实派工未执行。本轮证明入口依赖声明及 Cordis 注入，不等同于实际运行加载或原功能验收。独立测试通过后另安排获准的最小安装，等待用户自行重启后核实实际运行；不能承诺无重启热更新。

## 规范审查

沿用既有 entry 声明模式，无新 API、持久化或架构规则，无需扩大修改 specs。本 Task 记录具体证据，未将测试通过标为用户验收。
