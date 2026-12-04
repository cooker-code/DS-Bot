import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'ds-bot-repository-scan-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'ds-bot'))
  for (const file of ['LICENSE', 'README.md', 'README.zh.md', 'CONTRIBUTING.md', 'CHANGELOG.md', 'AGENTS.md', '.gitignore', 'ds-bot/LICENSE'])
    writeFileSync(join(root, file), '')
  writeFileSync(join(root, 'ds-bot/package.json'), JSON.stringify({ name: 'ds-bot', files: ['LICENSE'],
    repository: 'https://example.invalid/repo', homepage: 'https://example.invalid', bugs: 'https://example.invalid/issues' }))
  const report = join(root, 'result.json')
  const scan = (text, extra = '') => {
    writeFileSync(join(root, 'feature.md'), text)
    const result = spawnSync(process.execPath, [resolve('../scripts/scan.mjs'), root, '--json', report], {
      encoding: 'utf8', env: { ...process.env, SCAN_EXTRA_PATTERNS: extra },
    })
    return { status: result.status, findings: JSON.parse(readFileSync(report, 'utf8')).filter(row => row.level === 'must fix') }
  }
  return { root, scan }
}

test('repository scanning distinguishes product drafts from unfinished documents and still rejects secrets', t => {
  const { scan } = fixture(t)
  const draft = String.fromCodePoint(0x8349, 0x7a3f)
  assert.equal(scan('The editor preserves ' + draft + ' until saving.').status, 0)
  for (const text of ['# ' + draft + ': incomplete', '状态：' + draft, '# Design（' + draft + '）', ['DRAFT', 'for review'].join(' ')]) {
    const result = scan(text)
    assert.equal(result.status, 1)
    assert.ok(result.findings.some(row => row.id === 'draft-marker'))
  }
  const secret = ['sk', randomBytes(24).toString('hex')].join('-')
  const result = scan('Editor ' + draft + ' contains ' + secret)
  assert.equal(result.status, 1)
  assert.ok(result.findings.some(row => row.id === 'secret-openai-style'))
  const privateDirectory = ['private', 'account'].join('-')
  const nested = scan('/Users/<user>/' + privateDirectory + '/project', privateDirectory)
  assert.equal(nested.status, 1)
  assert.ok(nested.findings.some(row => row.id === 'extra-pattern'))
})

test('tracked task research and local-output descriptions stay, while private links and files fail', t => {
  const { root, scan } = fixture(t)
  const task = '.trellis/tasks/release'
  mkdirSync(join(root, task, 'research'), { recursive: true })
  writeFileSync(join(root, task, 'research/findings.md'), 'Recorded public findings')
  writeFileSync(join(root, task, 'prd.md'), '[Findings](research/findings.md#source)')
  assert.equal(scan('Local output uses `shots/`; it is not tracked.').status, 0)
  writeFileSync(join(root, task, 'prd.md'), '[Missing](research/missing.md)')
  assert.ok(scan('').findings.some(row => row.id === 'not-public-path-in-docs'))
  writeFileSync(join(root, task, 'prd.md'), '')
  assert.ok(scan('[Private](backup/result.md)').findings.some(row => row.id === 'not-public-path-in-docs'))
  mkdirSync(join(root, 'backup'))
  writeFileSync(join(root, 'backup/result.md'), 'Private material')
  assert.ok(scan('').findings.some(row => row.id === 'forbidden-file'))
})

test('historical names and sourced public PR author email stay, but private data and secrets in evidence still fail', t => {
  const { root, scan } = fixture(t)
  const evidence = join(root, '.trellis/tasks/release/evidence')
  mkdirSync(evidence, { recursive: true })
  const oldName = ['dsh', 'bot'].join('-')
  writeFileSync(join(evidence, 'tests.log'), `Migration test: ${oldName}`)
  const source = join(root, 'scripts/upstream-sync/reviews/release')
  mkdirSync(source, { recursive: true })
  const publicMail = ['public-author', 'qq.com'].join('@')
  writeFileSync(join(source, 'pr-sources.json'), JSON.stringify([{ url: 'https://github.com/Fei-Craft/DS-Bot/pull/1', source: { prBody: `Author: ${publicMail}` } }], null, 2))
  assert.equal(scan('').status, 0)
  assert.ok(scan(oldName).findings.some(row => row.id === 'old-package-name'))
  assert.ok(scan(publicMail).findings.some(row => row.id === 'personal-email'))
  writeFileSync(join(evidence, 'tests.log'), ['/Users', 'PrivateOwner', 'work'].join('/') + '/')
  assert.ok(scan('').findings.some(row => row.id === 'personal-path'))
  const secret = ['sk', randomBytes(24).toString('hex')].join('-')
  writeFileSync(join(evidence, 'tests.log'), secret)
  assert.ok(scan('').findings.some(row => row.id === 'secret-openai-style'))
  writeFileSync(join(source, 'pr-sources.json'), JSON.stringify([{ url: 'https://example.invalid/private', source: { prBody: publicMail } }], null, 2))
  assert.ok(scan('').findings.some(row => row.id === 'personal-email'))
})
