"""Load repository DDL in memory; never opens a team or user database."""
import json
from pathlib import Path
import re
import sqlite3

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'ds-bot/src/host/team-storage/split-schema.sql'
PURPOSES = {
    'team_state': '唯一团队根记录、修订号与共享配置；JSON 容器不是独立关系表。',
    'room_catalog': '按群业务 ID 定位群库 storage_key，并保存群排列。',
    'role_definitions': '团队专业角色定义、启用状态与版本。',
    'role_prompt_versions': '按角色、Prompt ID 和版本保存指引正文历史。',
    'role_api_bindings': '角色的受信任动作与阶段协议版本。',
    'role_config_events': '角色配置变更记录；catalog 和 room 各有一张同名表，作用域不同。',
    'bots': '跨群共享的 Bot 基础身份、默认模型／目录／权限和私聊会话关联。',
    'rooms': '单群根记录、管理员、成员会话与群配置；一份群库最多一行。',
    'room_members': '按原位置保存群成员；历史重复 Bot ID 允许存在。',
    'room_member_settings': '群内成员目录规则和模型覆盖，不要求仍是现成员。',
    'room_todos': '群共享待办及完成事实；与项目卡生命周期不同。',
    'tasks': '成员任务和项目任务共用的实体表，以 source_kind 区分。',
    'task_intakes': '项目任务关联的有序收件号，原话按群账本序号追溯。',
    'task_rounds': '实际执行轮次、负责人、派工、送达、开工和提交时间。',
    'task_notes': '成员任务的有序备注。',
    'task_blocks': '成员任务当前系统阻塞；与项目节点阻塞表不同。',
    'project_inbox': '群收件记录、原消息序号、处理状态及分析时间；不直接存原文。',
    'task_plans': '项目卡的计划版本、制定者、原因及工作区政策。',
    'task_plan_nodes': '每版计划的节点、负责人、仓库、目录、交付与验收合同。',
    'task_plan_dependencies': '同卡同版显式依赖边；前驱号小于后继号。',
    'task_round_plans': '实际轮次与计划节点的绑定、替代关系、检查点与认可产物。',
    'task_round_inputs': '本轮消费的前驱节点与其确切历史轮次。',
    'task_node_blocks': '项目轮次的当前节点阻塞、原因、证据及解决时间。',
    'task_recovery_decisions': '节点阻塞后的 wait/resume/takeover/replan 决定与后继轮次。',
    'project_branches': '群内观察到的仓库分支、目标、工作树与最近观察时间。',
    'group_member_roles': '群成员专业角色关系；管理员和任务助理不在这里重复任命。',
    'task_role_snapshots': '任务分析或执行时采用的角色、Prompt 版本及正文快照。',
}


def quote(value):
    return '"' + value.replace('"', '""') + '"'


def main():
    ddl = SOURCE.read_text()
    parts = re.split(r'^-- @database \w+\r?$', ddl, flags=re.M)[1:]
    catalog = re.split(r'^-- @catalog-upgrade \d+\r?$', parts[0], flags=re.M)[0]
    specs = [('catalog', 2, catalog), ('bots', 1, parts[1].replace('bot_base.', 'main.')),
             ('room', 10, parts[2].replace('room.', 'main.'))]
    snapshot = []
    lines = ['---', 'id: dsbot-database-tables', 'type: submodule-design',
             'title: 团队数据库表与字段字典', 'status: draft', 'parent: dsbot-database-design',
             'references: [dsbot-database]', 'tags: [database, schema, fields]', '---', '',
             '# 团队数据库表与字段字典', '',
             '本表由仓库 `split-schema.sql` 在独立内存数据库中执行后读取，覆盖当前新建库结构及群库升级 2～10 的最终结构；未连接日用数据。来源与关系解释见[数据库设计](database-design.md)。', '',
             '字段列表为物理结构，业务对象的 camelCase 字段应继续对照 `fields.js`、`project-plans.js`、`project-roles.js`。`PK1/PK2` 表示复合主键次序；“列声明”中的 `NULL` 仅表示未显式声明 NOT NULL，主键语义还受 STRICT 和 SQLite 规则约束。默认值与外键均来自实际 DDL。', '',
             '共同约定：时间字段以 Unix 毫秒保存；带 CHECK 的布尔列使用 0/1；`shape_json` 保存缺键／null／集合顺序等形态，`extra_json` 保留该层尚未映射的属性。具体 CHECK、STRICT、唯一索引及触发器以链接的 SQL 为准，不从字段类型推断业务枚举。', '']
    for name, version, sql in specs:
        db = sqlite3.connect(':memory:')
        db.row_factory = sqlite3.Row
        try:
            db.execute('PRAGMA foreign_keys=ON')
            db.executescript(sql)
            tables = db.execute("SELECT name,sql FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").fetchall()
            lines += [f'## {name}（当前新库版本 {version}）', '', '| 表 | 用途 |', '| --- | --- |']
            for table in tables:
                lines.append(f'| [{table["name"]}](#{name}-{table["name"]}) | {PURPOSES[table["name"]]} |')
            lines.append('')
            for table in tables:
                t = table['name']
                columns = [dict(row) for row in db.execute('PRAGMA table_info(' + quote(t) + ')')]
                fks = [dict(row) for row in db.execute('PRAGMA foreign_key_list(' + quote(t) + ')')]
                indexes = [dict(row) for row in db.execute('PRAGMA index_list(' + quote(t) + ')')]
                snapshot.append({'database': name, 'version': version, 'table': t, 'sql': table['sql'],
                                 'columns': columns, 'foreign_keys': fks, 'indexes': indexes})
                lines += [f'### {name} {t}', '', PURPOSES[t], '', '| 字段 | 类型 | 列声明 | 主键 | 默认值 | 本库外键 |', '| --- | --- | --- | --- | --- | --- |']
                for c in columns:
                    targets = [f'{fk["table"]}.{fk["to"]}（组 {fk["id"]}）' for fk in fks if fk['from'] == c['name']]
                    default = str(c['dflt_value']).replace('|', '\\|') if c['dflt_value'] is not None else '无'
                    lines.append(f'| `{c["name"]}` | {c["type"]} | {"NOT NULL" if c["notnull"] else "NULL"} | {"PK" + str(c["pk"]) if c["pk"] else "—"} | {default} | {"；".join(targets) or "—"} |')
                if t == 'task_round_plans':
                    lines += ['', '`current_node_round` 是部分唯一索引：同卡、同计划版、同节点只允许一个 `superseded_by IS NULL` 的当前轮次；不是禁止所有历史轮次。']
                if t == 'task_role_snapshots':
                    lines += ['', '`round_no` 的任务轮次关系由编解码核实；DDL 没有给它建立指向 task_rounds 的复合外键。角色与 Prompt 引用是跨库逻辑关联，快照保留正文。']
                lines.append('')
            if db.execute('PRAGMA integrity_check').fetchone()[0] != 'ok' or db.execute('PRAGMA foreign_key_check').fetchall():
                raise AssertionError(name)
        finally:
            db.close()
    lines += ['## 与团队库分开的数据库', '',
              '`chat-index.sqlite` 的 `messages/lines/marks` 用于聊天索引，其中 `lines` 是 FTS5 虚表；`usage.sqlite` 的 `calls/marks/owners/kinds` 用于模型调用用量。它们各自有存储和迁移策略，不属于上面的团队拆库版本，也不与群库声明跨文件外键。见 [chat-index.js](../ds-bot/src/host/chat-index.js)、[usage.js](../ds-bot/src/host/usage.js)。', '']
    (ROOT / 'specs/database-tables.md').write_text('\n'.join(lines))
    out = Path(__file__).parent / 'evidence/schema-snapshot.json'
    out.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'databases': len(specs), 'tables': len(snapshot), 'columns': sum(len(t['columns']) for t in snapshot),
                      'integrity': 'ok', 'foreign_key_check': 'empty', 'production_connections': 0}))


if __name__ == '__main__':
    main()
