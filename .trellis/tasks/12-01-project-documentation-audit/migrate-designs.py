"""One-time documentation move; preserve original prose and existing YAML fields."""
import json
import os
from pathlib import Path
import re
import unicodedata

ROOT = Path(__file__).resolve().parents[3]
GROUPS = {
    'team': ['roles-and-permissions', 'bot-runtime', 'avatar-library', 'private-bots', 'bot-models', 'parallel-sessions'],
    'collaboration': ['group-chat', 'bot-handoffs', 'group-goal', 'group-todos', 'message-ledger', 'group-task-board', 'group-changes'],
    'tasks': ['project-task-dispatch', 'group-roles-and-prompts-requirements', 'task-lifecycle-role-plugins'],
    'context': ['context-and-memory', 'memory-restore', 'memory-layers'],
    'capabilities': ['browser-and-secrets', 'browser-plugins', 'office-documents', 'computer-use', 'connectors', 'im', 'local-agents', 'encrypted-secrets', 'search-summaries', 'gpt-fast-mode'],
    'interface': ['long-messages', 'widget-views', 'btw', 'message-layout', 'sidebar-sections', 'bot-slash-commands', 'long-reply-reading'],
    'engineering': ['dsh-concessions', 'agents-md-upkeep', 'team-sqlite-storage', 'async-dev-integration', 'backdoor'],
}
LINK = re.compile(r'(!?\[[^\]\n]*\]\()([^\s)]+)(\))')


def heading_links(body, target):
    body = re.sub(r'^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*(?:\n|$)', '', body, flags=re.M)
    counts = {}
    lines = ['', '## 原章节入口', '']
    for match in re.finditer(r'^#{1,6}\s+(.+?)\s*#*$', body, re.M):
        title = match[1]
        plain = re.sub(r'\[([^\]]+)\]\([^)]*\)', r'\1', title)
        plain = re.sub(r'<[^>]*>', '', plain).lower()
        base = ''.join('-' if c.isspace() else c for c in plain if c.isspace() or c in '_-' or unicodedata.category(c)[0] in 'LNM')
        number = counts.get(base, 0)
        anchor = base + ('-' + str(number) if number else '')
        counts[base] = number + 1
        label = re.sub(r'[`\[\]]', '', title)
        lines.append('- <a id="' + anchor + '"></a>[' + label + '](' + target + '#' + anchor + ')')
    return '\n'.join(lines) + '\n'


def main():
    source = ROOT / 'docs/plans'
    paths = sorted(p for p in source.glob('*.md') if p.name != 'README.md')
    mapping = {}
    records = []
    for old in paths:
        topic = old.stem[11:]
        groups = [group for group, items in GROUPS.items() if topic in items]
        if len(groups) != 1:
            raise ValueError('Unclassified design: ' + str(old))
        mapping[old] = ROOT / 'specs/features' / groups[0] / old.name
    for old, new in mapping.items():
        if new.exists():
            raise FileExistsError(new)
        original = old.read_text()
        match = re.match(r'\A---\n(.*?)\n---\n', original, re.S)
        header = match[1] if match else ''
        original_body = original[match.end():] if match else original
        title_match = re.search(r'^#\s+(.+)', original_body, re.M)
        title = title_match[1] if title_match else old.stem
        topic = old.stem[11:]
        fields = {m[1]: m[2] for m in re.finditer(r'^([\w-]+):\s*(.*)$', header, re.M)}
        identity = fields.get('id', 'dsbot-design-' + topic)
        additions = {
            'id': identity, 'type': 'detailed-design', 'title': json.dumps(title, ensure_ascii=False),
            'status': 'draft', 'parent': 'dsbot-features',
        }
        for key, value in additions.items():
            if key not in fields:
                header += ('\n' if header else '') + key + ': ' + value

        def rewrite(match):
            dest = match[2]
            if re.match(r'[a-zA-Z][\w+.-]*:', dest) or dest.startswith(('#', '/')):
                return match[0]
            path, sep, fragment = dest.partition('#')
            if not path:
                return match[0]
            target = (old.parent / path).resolve()
            target = mapping.get(target, target)
            return match[1] + os.path.relpath(target, new.parent) + (sep + fragment if sep else '') + match[3]

        body = LINK.sub(rewrite, original_body)
        new.parent.mkdir(parents=True, exist_ok=True)
        note = '\n> 阅读边界：本页保留原设计与变更记录；计划、历史版本和既往验证按原范围解释。当前实现先对照[功能与源码核验](../README.md)，本轮迁移不代表整篇设计已经运行验收。\n'
        new.write_text('---\n' + header + '\n---\n' + note + body)
        # Compare complete bodies, not a heading or paragraph sample.
        written = new.read_text()
        actual_body = re.sub(r'\A---\n.*?\n---\n', '', written, count=1, flags=re.S)
        if actual_body != note + body:
            raise AssertionError(new)
        if match and not written.startswith('---\n' + match[1]):
            raise AssertionError('Existing metadata changed: ' + str(old))
        target = os.path.relpath(new, old.parent)
        pointer = ('---\nid: dsbot-design-pointer-' + topic + '\ntype: navigation\n'
                   + 'title: ' + json.dumps(title + '（旧址导航）', ensure_ascii=False)
                   + '\nstatus: draft\nreferences: [' + identity + ']\n---\n\n'
                   + '# 设计正文已归位\n\n本页仅保留旧链接入口。正文已迁至 [' + title + ']('
                   + target + ')，后续只维护新位置。当前实现与源码核验范围见 [功能导航](../../specs/features/README.md)。\n')
        old.write_text(pointer + heading_links(original_body, target))
        records.append({'old': str(old.relative_to(ROOT)), 'new': str(new.relative_to(ROOT)),
                        'id': identity, 'original_body_bytes': len(original_body.encode()),
                        'preserved_existing_metadata': True, 'complete_body_compared': True,
                        'body_changes': '新增阅读边界提示；原正文仅调整相对 Markdown 链接'})
    evidence = Path(__file__).parent / 'evidence'
    evidence.mkdir(exist_ok=True)
    (evidence / 'design-migration.json').write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({'moved_designs': len(records), 'groups': len(GROUPS), 'complete_body_compared': True}))


if __name__ == '__main__':
    main()
