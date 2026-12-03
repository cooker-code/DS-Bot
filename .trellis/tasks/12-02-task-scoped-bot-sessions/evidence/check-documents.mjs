import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { resolve, dirname, relative } from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import YAML from '../../../../ds-bot/node_modules/yaml/dist/index.js'
const root = process.cwd(), task = resolve('.trellis/tasks/12-02-task-scoped-bot-sessions')
const names = ['prd.md', 'design.md', 'implement.md', 'delivery-47.md', 'evidence/implementation-progress.md', 'evidence/verification.md', 'evidence/code-review.md'].map(file => relative(root, resolve(task, file))).concat([
  'local-changelog.md',
  'specs/features/tasks/2026-11-19-project-task-dispatch.md', 'specs/features/context/2026-10-09-context-and-memory.md',
  'specs/architecture.md', 'specs/code-structure.md', 'specs/runtime-flows.md', 'specs/task-roles.md', 'specs/database.md', 'specs/database-tables.md',
  '.agents/skills/ds-bot-doc/references/runtime-api.md', '.agents/skills/ds-bot-task-slicing/SKILL.md', '.trellis/spec/backend/project-handoffs.md',
])
const documents = new Map(), ids = new Map(), errors = [], existingLinkGaps = [], checked = []
// Canonical repository files, excluding ignored browser/test snapshots and dependencies.
for (const name of execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard', '--', '*.md'], { encoding: 'utf8' }).split('\0').filter(Boolean)) {
  const path = resolve(name)
  try {
    const body = readFileSync(path, 'utf8'), front = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(body)
    if (!front) continue
    const meta = YAML.parse(front[1]); documents.set(path, { body, meta })
    if (typeof meta?.id === 'string') ids.set(meta.id, [...ids.get(meta.id) ?? [], path])
  } catch {}
}
function slug(heading) { return heading.toLowerCase().replace(/[^\p{L}\p{N}_\-\s]/gu, '').trim().replace(/\s/g, '-') }
function headings(path) {
  const body = readFileSync(path, 'utf8').replace(/```[\s\S]*?```/g, ''), result = new Set(), counts = new Map()
  for (const [, heading] of body.matchAll(/^#{1,6}\s+(.+)$/gm)) { const key = slug(heading), count = counts.get(key) ?? 0; counts.set(key, count + 1); result.add(key + (count ? '-' + count : '')) }
  return result
}
for (const name of names) {
  const path = resolve(name), document = documents.get(path), meta = document?.meta
  if (!meta) { errors.push(name + ': invalid YAML'); continue }
  const required = meta.type === 'skill' ? ['id', 'type', 'status'] : ['id', 'type', 'title', 'status']
  if (meta.type === 'skill' && meta.status !== 'active') errors.push(name + ': protected skill status must be active')
  for (const key of required) if (typeof meta[key] !== 'string' || !meta[key]) errors.push(name + ': missing ' + key)
  if (ids.get(meta.id)?.length !== 1) errors.push(name + ': nonunique id ' + meta.id)
  for (const key of ['parent', 'references', 'depends-on', 'implements']) for (const id of typeof meta[key] === 'string' ? [meta[key]] : meta[key] ?? []) if (!ids.has(id)) errors.push(name + ': missing ' + key + ' ' + id)
  let current = meta; const parents = new Set()
  while (current?.parent) { if (parents.has(current.parent)) { errors.push(name + ': parent cycle'); break } parents.add(current.parent); current = documents.get(ids.get(current.parent)?.[0])?.meta }
  let links = 0
  for (const [, href] of document.body.matchAll(/\]\(([^)\n]+)\)/g)) {
    const url = href.replace(/^<|>$/g, '')
    if (/^[\w+.-]+:/.test(url)) continue
    const [file, anchor] = url.split('#'), target = file ? resolve(dirname(path), file) : path
    let problem
    try { statSync(target); if (anchor && target.endsWith('.md') && !headings(target).has(decodeURIComponent(anchor))) problem = 'unknown anchor' }
    catch { problem = 'missing target' }
    if (problem) (path.startsWith(task + '/') ? errors : existingLinkGaps).push(name + ' -> ' + url + ': ' + problem)
    else links++
  }
  checked.push({ file: name, id: meta.id, links, sha256: createHash('sha256').update(document.body).digest('hex') })
}
const report = { checked, errors, existingLinkGaps, scope: 'Real YAML parsing; changed-ID uniqueness, relation targets, parent cycles, local link targets and Markdown heading anchors. Historical long-form gaps are separately listed; semantics and diagram self-review remain separate.' }
writeFileSync(resolve(task, 'evidence/document-validation.json'), JSON.stringify(report, null, 2) + '\n')
console.log(JSON.stringify({ checked: checked.length, errors, existingLinkGaps }, null, 2))
if (errors.length) process.exitCode = 1
