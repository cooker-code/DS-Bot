import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve, dirname, relative, extname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..')
const task = dirname(fileURLToPath(import.meta.url))
const yaml = createRequire(resolve(root, 'ds-bot/package.json'))('yaml')
const git = args => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 20e6 })
const all = [...new Set(git(['ls-files', '--cached', '--others', '--exclude-standard', '-z']).split('\0'))]
  .filter(p => p.endsWith('.md') && existsSync(resolve(root, p)))
const changed = new Set([...git(['diff', '--name-only', '-z']).split('\0'), ...git(['ls-files', '--others', '--exclude-standard', '-z']).split('\0')])
const inScope = p => (p.startsWith('specs/') || p.startsWith('docs/plans/') ||
  p.startsWith('.trellis/tasks/12-01-project-documentation-audit/') ||
  ['AGENTS.md', 'docs/README.md', 'docs/jiagou.md', '.trellis/spec/backend/index.md',
    '.trellis/spec/backend/directory-structure.md', '.trellis/spec/backend/database-guidelines.md',
    '.trellis/spec/frontend/directory-structure.md', '.agents/skills/write-design-note/SKILL.md',
    '.agents/skills/ds-bot-doc/SKILL.md'].includes(p))
const documents = new Map(), ids = new Map(), failures = [], existing = []
const split = text => {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(text)
  return { header: match?.[1], body: match ? text.slice(match[0].length) : text }
}
for (const p of all) {
  const source = readFileSync(resolve(root, p), 'utf8'), { header, body } = split(source)
  let meta
  if (header !== undefined) {
    try {
      const doc = yaml.parseDocument(header, { uniqueKeys: true })
      if (doc.errors.length) throw doc.errors[0]
      meta = doc.toJS()
    } catch (e) { (changed.has(p) && inScope(p) ? failures : existing).push({ file: p, kind: 'yaml', error: e.message }) }
  }
  documents.set(p, { source, meta, body })
  if (typeof meta?.id === 'string') ids.set(meta.id, [...(ids.get(meta.id) ?? []), p])
}
for (const [id, paths] of ids) if (paths.length > 1) {
  const issue = { kind: 'duplicate-id', id, paths }
  ;(paths.some(p => changed.has(p) && inScope(p)) ? failures : existing).push(issue)
}
for (const [p, { meta }] of documents) {
  if (!changed.has(p) || !inScope(p)) continue
  if (!meta || ['id', 'type', 'title', 'status'].some(key => typeof meta[key] !== 'string' || !meta[key].trim())) {
    failures.push({ file: p, kind: 'missing-metadata' }); continue
  }
  if (!['draft', 'active', 'stale', 'done', 'deprecated'].includes(meta.status)) failures.push({ file: p, kind: 'status', value: meta.status })
  if (p.endsWith('/SKILL.md') && (!/^[a-z0-9-]{1,64}$/.test(meta.name ?? '') || typeof meta.description !== 'string' || !meta.description.trim())) {
    failures.push({ file: p, kind: 'skill-metadata' })
  }
  for (const key of ['parent', 'depends-on', 'references', 'implements']) {
    const refs = key === 'parent' ? meta[key] ? [meta[key]] : [] : meta[key] ?? []
    if (!Array.isArray(refs)) { failures.push({ file: p, kind: 'relationship-type', key }); continue }
    for (const id of refs) if (!ids.has(id)) failures.push({ file: p, kind: 'dangling-id', key, id })
  }
  const seen = new Set([meta.id]); let id = meta.parent
  while (id && ids.has(id)) {
    if (seen.has(id)) { failures.push({ file: p, kind: 'parent-cycle', id }); break }
    seen.add(id); id = documents.get(ids.get(id)[0])?.meta?.parent
  }
}
const slug = value => value.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/<[^>]*>/g, '')
  .toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').replace(/\s/g, '-')
const stripCode = body => body.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[^\n]*(?:\n|$)/gm, '')
const anchors = text => {
  const result = new Set(), counts = new Map()
  for (const m of stripCode(text).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = slug(m[1]), n = counts.get(base) ?? 0
    result.add(base + (n ? '-' + n : '')); counts.set(base, n + 1)
  }
  for (const m of text.matchAll(/\b(?:id|name)=["']([^"']+)["']/g)) result.add(m[1])
  return result
}
const anchorCache = new Map()
let links = 0
for (const [p, { body }] of documents) {
  if (!changed.has(p) || !inScope(p)) continue
  for (const m of stripCode(body).matchAll(/!?\[[^\]\n]*\]\(([^\s)]+)(?:\s+"[^"]*")?\)/g)) {
    const dest = m[1].replace(/^<|>$/g, '')
    if (/^[a-z][\w+.-]*:/i.test(dest) || dest.startsWith('//')) continue
    const [file, fragment] = dest.split('#'), target = resolve(root, dirname(p), decodeURI(file || '.'))
    const actual = file ? target : resolve(root, p)
    links++
    if (!existsSync(actual)) { failures.push({ file: p, kind: 'missing-link', dest }); continue }
    if (fragment && extname(actual) === '.md' && statSync(actual).isFile()) {
      if (!anchorCache.has(actual)) anchorCache.set(actual, anchors(readFileSync(actual, 'utf8')))
      if (!anchorCache.get(actual).has(decodeURIComponent(fragment))) failures.push({ file: p, kind: 'missing-anchor', dest })
    }
  }
}
const migrations = JSON.parse(readFileSync(resolve(task, 'evidence/design-migration.json'), 'utf8'))
const pathMap = new Map(migrations.map(r => [resolve(root, r.old), resolve(root, r.new)]))
const note = '\n> 阅读边界：本页保留原设计与变更记录；计划、历史版本和既往验证按原范围解释。当前实现先对照[功能与源码核验](../README.md)，本轮迁移不代表整篇设计已经运行验收。\n'
for (const r of migrations) {
  const original = split(git(['show', 'HEAD:' + r.old]))
  const current = documents.get(r.new)
  const expected = original.body.replace(/(!?\[[^\]\n]*\]\()([^\s)]+)(\))/g, (whole, open, dest, close) => {
    if (/^[a-zA-Z][\w+.-]*:/.test(dest) || dest.startsWith('#') || dest.startsWith('/')) return whole
    const [file, fragment] = dest.split('#')
    const oldTarget = resolve(root, dirname(r.old), file)
    return open + relative(resolve(root, dirname(r.new)), pathMap.get(oldTarget) ?? oldTarget) + (fragment ? '#' + fragment : '') + close
  })
  if (current.body !== note + expected) failures.push({ file: r.new, kind: 'migration-body-changed' })
  const oldAnchors = anchors(documents.get(r.old).body)
  for (const anchor of anchors(original.body)) if (!oldAnchors.has(anchor)) failures.push({ file: r.old, kind: 'old-anchor-lost', anchor })
  if (original.header) {
    const meta = yaml.parse(original.header)
    for (const [key, value] of Object.entries(meta)) if (JSON.stringify(value) !== JSON.stringify(current.meta[key])) failures.push({ file: r.new, kind: 'migration-metadata-changed', key })
  }
}
// This checks coverage bookkeeping only; the prose and source branches need human reading.
const comparison = documents.get('specs/implementation-comparison.md').body
const coverageSection = comparison.split('## 4. 41 份设计逐份对照')[1]?.split('## 5.')[0] ?? ''
const coverage = [...coverageSection.matchAll(/^\| \[([^\]]+)\]\((features\/[^)]+)\) \| (.+) \| (.+) \|$/gm)]
  .map(([, title, path, scope, conclusion]) => ({ title, document: 'specs/' + path, scope, conclusion }))
for (const item of migrations) if (coverage.filter(row => row.document === item.new).length !== 1) {
  failures.push({ file: item.new, kind: 'semantic-coverage-missing-or-duplicate' })
}
for (const item of coverage) if (!migrations.some(row => row.new === item.document)) failures.push({ file: item.document, kind: 'unknown-semantic-coverage-document' })
writeFileSync(resolve(task, 'evidence/semantic-coverage.json'), JSON.stringify({
  scope: '41 design documents; explicit principal paths only, not exhaustive acceptance',
  documents: coverage,
}, null, 2) + '\n')
const result = { checked_documents: [...changed].filter(p => documents.has(p) && inScope(p)).length,
  indexed_identities: ids.size, local_links: links, complete_design_bodies: migrations.length,
  semantic_coverage_rows: coverage.length,
  failures, unrelated_existing_issues: existing }
writeFileSync(resolve(task, 'evidence/document-checks.json'), JSON.stringify(result, null, 2) + '\n')
console.log(JSON.stringify(result, null, 2))
if (failures.length) process.exitCode = 1
