---
id: dsbot-lifecycle-status-upgrade-prd
type: trellis-prd
title: 旧生命周期状态索引兼容加载
status: draft
parent: dsbot-tasks-trellis
references: [dsbot-database, dsbot-completion-answer-evidence-prd]
---

# 故障与范围

用户重启0.3.10.54后，整个团队因Project status conflicts with the saved rounds加载失败。原卡索引为active、shape.status=reviewPhase，任务事实仍为修订98；.54已采用答复修复将当前事实正确派生为done，旧索引校验没有升级兼容路径。这是.54交付遗漏，不能要求用户删除、移动或强改团队数据库。

已通过引擎只读跨库事务备份完整5库，原库无写入，各库integrity_check为ok。备份目录/Users/blank/.dsh/bot/repair-backups/20261203-172246-status-index。hsql本机启动器失效，使用Python sqlite3 mode=ro完成，不修复无关工具安装。

## 修复与验收

1. 仅兼容旧reviewPhase且stored=active/current=done，并且临时剔除问题决定中的questionIds后旧投影确实为active的已知旧索引；保留原任务、回执、问题及采用证据。
2. 新生命周期索引使用独立lifecyclePhase标记并严格校验；其他旧非生命周期不一致继续拒绝，未解决问题或必需人工验收不被误判完成。
3. 读取只恢复对象，不写库；原宿主正常required save刷新索引及新标记，不直接执行线上SQL修复。
4. 新测试先复现.54失败，后证明旧库加载、正常保存刷新、重载与冲突守卫；直接只读加载真实备份5库，核对原卡当前派生状态，不能仅用新版本写入的新夹具往返代替跨版验证。
5. 独立验证与固定候选只读终审通过后打包0.3.10.55并安装Desktop/Web。保留原库及备份，不修改宿主、不主动重启DSH；运行加载与原卡结单仍须实际核验。

## 上游与实现归属

缓存upstream/main=5e9b7da8882da3b68d8a0624342708c2150a9156中未包含本地team-storage/records.js模块；本地已有phase旧投影兼容先例。本次在records.js保存与读取边界补严格限定兼容，不改当前生命周期计算，不增加第二套任务事实，不移植上游存储。
