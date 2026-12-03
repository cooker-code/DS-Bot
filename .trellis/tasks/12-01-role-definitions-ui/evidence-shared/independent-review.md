---
id: review-role-settings-0-3-10-43
type: verification
title: 共享角色精简与删除的独立只读复核
status: draft
references: [delivery-role-settings-0-3-10-43, dsbot-task-roles]
parent: "task-role-definitions-ui-1201"
---

# 独立只读复核

独立 deep_reviewer 对 dev@29565dc197b93984c9dca15bc0c517de785a106d 相对 a31262d0242fdcbb4e2e882a85395d8992bc57cb 复核，结论：未发现阻塞交付的正确性、安全性、兼容性或行为回归问题，可继续已获准的本地安装。复核未修改任何文件，未操作日用宿主。

- 核对删除在同一写队列及事务内重读角色、版本、群引用、当前未完成计划与未交卷轮次；只读和系统管理身份不可绕过。
- 核对 tombstone、审计和目录 revision 一起保存或回滚，保留 Prompt/API 历史和任务快照；初始化不恢复已删除内置角色，旧 ID 不可重新分配或编辑。
- 核对角色页省略 tools 写入、保留后台 guard；UI 两步确认、编辑保护、成功刷新和失败取消；群内引用共享目录。
- 核对 Bot 原个人说明保留，角色上下文按实际会话或轮次快照读取；正式状态仍由 project_task 校验和回执推进。
- 独立最小测试4项通过：删除合同与SQLite锁失败/重启历史、角色保存不发送tools、删除确认/版本、保护及只读入口。
- 另以不写文件的纯函数检查验证：删除 builtin testing 后，dev-only 且不需测试的任务正常；显式使用自定义 testing 角色正常；使用缺失默认 testing 得到明确配置拒绝，未发生缺失对象崩溃。

104项相关测试、两条原生隔离rc.5流程、真实UI、195个包文件比较及资源清理采用父任务的固定候选证据，未重复无关全量测试。复核不替代用户验收，也不代表已完成日用安装或已在运行实例加载；后续结果由交付回执记录。
