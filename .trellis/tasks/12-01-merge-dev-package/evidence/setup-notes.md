---
id: "dsbot-source-trellis-tasks-12-01-merge-dev-package-evidence-setup-notes"
type: "verification-report"
title: "测试设置更正"
status: "draft"
parent: "dsbot-task-merge-dev-package-20261201"
---
# 测试设置更正

首次在同一隔离团队连续运行 test/na 两个样本，第二次创建同名Bot被拒绝。该次结果未当作产品失败；停止本次所有进程并按独立空数据目录分别运行，最终两条主线通过。首次通用样本未使用空数据，已主动停止；最终通用冒烟另在全新目录完成。

首次接口文档检查在ds-bot包目录运行而未指定repo，被工具拒绝；随后从仓库根目录指定真实repo，200个动作检查通过。角色源首轮55项使用主目录rc.1 harness，不作为rc.5交付证明；集成85项及独立合同/设置检查使用rc.5。
