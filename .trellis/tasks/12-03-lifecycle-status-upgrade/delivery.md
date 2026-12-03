---
id: dsbot-lifecycle-status-upgrade-delivery
type: delivery-record
title: 0.3.10.55 旧库加载兼容修复交付
status: draft
parent: dsbot-lifecycle-status-upgrade-prd
references: [dsbot-release, dsbot-database]
---

# 交付结果

0.3.10.55（npm 0.3.10-local.55）已安装到Desktop和Web，两处各208个包内文件与交付包逐字一致。业务候选c978c275729c55aeec5ad6b37104340a7a95479a通过独立只读终审。安装包：/Users/blank/wangliang/gitcode/DS-Bot/ds-bot/ds-bot-0.3.10-local.55.tgz，1867850字节。

## 原因与修复

.54修正了答复采用后的完成判定，却漏测旧库派生状态索引的跨版读取。原卡ae437c35-46e3-455b-8e88-7d197b60e6f8旧索引active/reviewPhase与当前done投影不同，加载器将其当作冲突拒绝整个团队；不是catalog.sqlite物理损坏。

.55仅允许这一已知旧reviewPhase、schema1、active→当前done，且移除已解决issue.decisions.questionIds后旧投影仍active的精确情形。计算旧投影时复制对象，不改变采用证据。新索引使用lifecyclePhase并严格校验，其他冲突、未采用、开放问题与人工终验边界不放行。正常启动推进产生完成阶段/修订变化后，通过既有保存事务刷新索引，不直接执行日用SQL修复。

## 数据与验证

整套5库已通过SQLite只读跨库事务备份：/Users/blank/.dsh/bot/repair-backups/20261203-172246-status-index，各库integrity_check均为ok。原库无写入、无移动、无删除，保留备份也未写入。

修复前用.54读取真实备份可复现同一错误；修复后同一备份完整读入14个Bot、3个群，原卡投影为done/completed/complete。另在可丢弃私有副本完成read→advancePlanLifecycle(target)→write→read，保存与再次加载通过，保留备份未修改。临时副本原路径已移除至废纸篓，没有启动真实DSH/runtime或浏览器。

新升级回归5/5通过。直接检查50项中48通过，另2项是父基线已有的schema发布文件漂移，本轮没有修改schema文件，按独立验证结果单独记录，不称全量回归通过。构建、生成物检查、定向lint及diff检查通过，生成client.js/office.js无变化。

## 日用生效状态

安装后Desktop/Web均为.55，但本机受限接口仍inactive，日用原卡索引仍active/reviewPhase、修订98；运行实例加载.55尚未核实。需要用户从Dock完全退出并重新打开DSH，再检查团队可读、侧栏版本0.3.10.55及原卡自动完成。没有主动重启宿主或把离线副本成功当成日用已经恢复。

本包延续.54/.53基础设施修复和开发本地提交约定，不合入管理员功能候选92fc173c7，不改变该功能分支、日用权限或用户验收结果。
