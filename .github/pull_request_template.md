---
id: "dsbot-source-github-pull-request-template"
type: "policy"
title: "pull_request_template"
status: "draft"
parent: "dsbot-docs-standards"
---
<!--
Base branch: dev. Hotfixes and releases only: main.
目标分支选 dev。只有热修和发版才选 main。
新提交说明、PR 标题和正文使用简体中文，保留必要英文标识；参见 [git.md](../specs/git.md)。
需求：填写原项目卡 ID 或 Issue 编号；未建 Issue 不要伪造 Fixes。
合入 dev 前：填写固定候选 SHA、目标 dev SHA、完整变更文件清单和独立验证结果。
dev 合入 main 前：列出需求 / PR / 文件对应表，同一文件可对应多个需求。
-->

## Issue

Fixes #

## What changed / 改了什么



## Changelog

<!-- One sentence that users will notice, or "none". Do not edit CHANGELOG.md. / 一句用户能看到的变化，没有写「无」。不要改 CHANGELOG.md。 -->



## How I checked it / 怎么验证的

- List the checks you ran and the behavior they cover. / 列出实际执行的检查及覆盖的行为。
- For plugin code, run the affected test files. CI runs the full suite. / 插件代码按影响范围选测试文件，全量单测由 CI 执行。
- [ ] Client changes / 改了客户端时运行 `node scripts/build-client.mjs --check`
- [ ] Lint, if applicable / 需要静态检查时运行 `npm run lint`
- [ ] Smoke test, for changes to `index.js` or `src/host/` / 改了 `index.js` 或 `src/host/` 时跑冒烟测试
- [ ] Screenshot attached, for interface changes / 界面改动已附截图

## Checklist / 检查

- [ ] One issue, one subject. / 只做一件事。
- [ ] `src/client/` changed → `npm run build` ran and `client.js` is committed. / 改了 `src/client/` 就已重新 build 并提交 `client.js`。
- [ ] No keys, tokens or personal data, also in screenshots. / 没有密钥、token 或个人信息，截图里也没有。
- [ ] No AI tool as author or `Co-authored-by`. / 没有把 AI 工具写成作者或 `Co-authored-by`。
