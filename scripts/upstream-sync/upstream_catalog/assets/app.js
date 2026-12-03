'use strict'
const $ = id => document.getElementById(id)
const filters = ['q', 'status', 'wanted', 'group', 'category', 'min', 'max', 'sort', 'direction', 'stale']
const defaultDirection = field => ['weight', 'created', 'merged', 'synced', 'changed', 'time'].includes(field) ? 'desc' : 'asc'
const presenceLabels = { equivalent: '已有相同能力', related: '已有相关能力，仍有差异', absent: '尚无同类能力', excluded: '本地不适用', unknown: '待核实' }
function updateSortHeaders(tableName, field, direction) {
  for (const button of document.querySelectorAll(`[data-sort-table="${tableName}"] [data-sort-field]`)) {
    const active = button.dataset.sortField === field
    button.closest('th').setAttribute('aria-sort', active ? direction === 'asc' ? 'ascending' : 'descending' : 'none')
    const next = active ? direction === 'asc' ? 'desc' : 'asc' : defaultDirection(button.dataset.sortField)
    button.setAttribute('aria-label', `${button.dataset.sortLabel}，${active ? '当前' + (direction === 'asc' ? '升序' : '降序') + '，' : ''}点击按${next === 'asc' ? '升序' : '降序'}排序`)
  }
}
function sortDescription(tableName, field, direction) {
  const button = document.querySelector(`[data-sort-table="${tableName}"] [data-sort-field="${field}"]`)
  const label = button?.dataset.sortLabel || (field === 'priority' ? '待重审 → 权重' : '本地评估更新时间')
  return `排序：${label} ${direction === 'asc' ? '↑ 升序' : '↓ 降序'}`
}
let offset = 0, total = 0, selected = null, generation = 0, meta
let detailRequest = 0, drawerMotion, drawerOpener, drawerOverflow = '', drawerEpoch = 0
function openDrawer(panel, opener) {
  const drawer = $('detail-drawer'), wasOpen = drawer.open
  ++drawerEpoch;drawerMotion?.cancel()
  closeHelp()
  $('detail').hidden = panel !== 'detail';$('community-detail').hidden = panel !== 'community-detail'
  if (panel === 'detail') communityState.selected = null
  else selected = null
  $('drawer-title').textContent = panel === 'detail' ? 'PR 详情' : '功能与设计详情'
  if (!wasOpen) {
    drawerOpener = opener
    drawerOverflow = document.body.style.overflow;document.body.style.overflow = 'hidden'
    drawer.showModal()
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) drawerMotion = drawer.animate([{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }], { duration: 220, easing: 'cubic-bezier(.22,1,.36,1)' })
    $('drawer-close').focus({ preventScroll: true })
  }
  $('drawer-content').scrollTop = 0
}
async function closeDrawer() {
  const drawer = $('detail-drawer')
  if (!drawer.open) return
  const epoch = ++drawerEpoch
  ++detailRequest;drawerMotion?.cancel();closeHelp()
  selected = null;communityState.selected = null
  for (const tr of document.querySelectorAll('tr[data-selected]')) tr.removeAttribute('data-selected')
  const url = new URL(location.href);url.searchParams.delete('entry');url.searchParams.delete('discussion');url.hash = '';history.replaceState(null, '', url)
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    drawerMotion = drawer.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(100%)' }], { duration: 180, easing: 'cubic-bezier(.4,0,1,1)' })
    await drawerMotion.finished.catch(() => {})
  }
  if (epoch !== drawerEpoch) return
  drawer.close();document.body.style.overflow = drawerOverflow
  if (drawerOpener?.isConnected && drawerOpener !== document.body && !drawer.contains(drawerOpener) && drawerOpener.getClientRects().length) drawerOpener.focus({ preventScroll: true })
  else document.querySelector('[data-view][aria-pressed="true"]').focus({ preventScroll: true })
}
$('drawer-close').addEventListener('click', () => void closeDrawer())
$('detail-drawer').addEventListener('cancel', event => { event.preventDefault();void closeDrawer() })
$('detail-drawer').addEventListener('keydown', event => {
  if (event.key !== 'Tab') return
  const targets = [...$('detail-drawer').querySelectorAll('button,a[href],input,select,textarea,summary,[tabindex]')].filter(target => {
    if (target.disabled || target.tabIndex < 0 || !target.getClientRects().length || target.closest('[hidden]')) return false
    for (let parent = target.parentElement; parent; parent = parent.parentElement) if (parent.matches('details:not([open])') && parent.querySelector('summary') !== target) return false
    return true
  })
  const first = targets[0], last = targets.at(-1)
  if (event.shiftKey && document.activeElement === first) { event.preventDefault();last.focus() }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault();first.focus() }
})
let backdropPressed = false
$('detail-drawer').addEventListener('pointerdown', event => { backdropPressed = event.target === $('detail-drawer') && event.clientX < $('detail-drawer').getBoundingClientRect().left })
$('detail-drawer').addEventListener('click', event => { if (backdropPressed && event.target === $('detail-drawer') && event.clientX < $('detail-drawer').getBoundingClientRect().left) void closeDrawer();backdropPressed = false })
const element = (tag, text, attrs = {}) => {
  const node = document.createElement(tag)
  if (text !== undefined && text !== null) node.textContent = text
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value)
  return node
}
const clean = value => String(value ?? '').replace(/<br\s*\/?>/g, '\n').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[*`]/g, '')
const message = (text, error = false) => { $('notice').textContent = text; $('notice').toggleAttribute('data-error', error) }
async function request(url, body) {
  const response = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || `请求失败 (${response.status})`)
  return data
}
const groupLabel = group => group ? `${group} · ${meta?.groupNames?.[group] || '名称待补齐'}` : '—'
async function loadMeta() {
  meta = await request('/api/meta')
  $('context').textContent = `本地 SQLite · 共 ${meta.total} 个 PR`
  const coverage = meta.coverage, panel = $('coverage')
  panel.replaceChildren()
  const repository = element('p', '上游仓库：')
  repository.append(element('a', meta.source.canonical_url, { href: meta.source.canonical_url, target: '_blank', rel: 'noopener noreferrer' }))
  panel.append(repository)
  const date = value => value ? new Date(value).toLocaleString('sv-SE', { timeZone: 'Asia/Taipei' }) : '尚未记录'
  if (coverage) {
    panel.append(element('p', `完整评估覆盖至：${date(coverage.coveredAt)}（Asia/Taipei）`))
    panel.append(element('p', `资料采集至上游提交时间：${date(coverage.capturedTipAt)} · 采集时间：${date(coverage.capturedAt)}`))
    panel.append(element('p', `远端最近核对：${date(coverage.checkedAt)} · 当时上游最新提交时间：${date(coverage.checkedTipAt)}`))
    const state = coverage.error ? `远端核对异常：${coverage.error}` : !coverage.checkedAt ? '尚未核对上游，资料是否齐全未知' : coverage.uncapturedCommits === null ? '无法确认采集差距' : coverage.uncapturedCommits ? `上游待采集：${coverage.uncapturedPRs} 个 PR、${coverage.uncapturedDirectCommits} 个直接提交` : coverage.missingPRMetadata ? `上游资料待补齐：${coverage.missingPRMetadata} 个 PR 缺标题或原文` : coverage.captureVerified ? '上游资料已采集（截至最近核对时间）' : '完整资料采集终点待核实，请执行上游同步'
    $('pending').textContent = state
    panel.append(element('p', state), element('p', `待完成本地评估：${coverage.pendingAnalysis} 个 PR、${coverage.pendingDirectCommits} 个直接提交、${coverage.pendingDesigns} 个设计。采集完成不代表已评估或已合入本地。`))
    panel.append(element('p', `PR 讨论已缓存 ${meta.discussionCached || 0} / ${meta.total} 项；其余点击上游合并时间时采集。讨论以各自采集时间为准，可单独刷新。`))
    if (meta.comparisonCounts) panel.append(element('p', `本地同类功能：${Object.entries(meta.comparisonCounts).map(([key, count]) => `${presenceLabels[key] || key} ${count}`).join(' / ')}。功能等价性与采用状态分别判断。`))
  }
  $('counts').textContent = Object.entries(meta.statuses).map(([name, count]) => `${name} ${count}`).join(' / ')
  $('audit').textContent = meta.pendingExport ? `审计记录：${meta.pendingExport} 次变更待导出` : '审计记录：无待导出变更'
  $('export').disabled = !meta.pendingExport || !meta.canExport
  $('export').title = meta.canExport ? '将 SQLite 变更导出至本地 Markdown，不抓取 GitHub 更新' : '通过同步技能导出审计记录；页面选择会直接保存在 SQLite'
  $('storage').textContent = `来源：${meta.source.canonical_url}；完整盘点终点：${meta.source.checkpoint_sha || '尚未建立'}。数据库：${meta.database}。`
  if ($('group').options.length === 1) for (const group of meta.groups) $('group').append(element('option', groupLabel(group), { value: group }))
}
function parameters() {
  const query = new URLSearchParams({ offset, limit: 50 })
  for (const key of filters) {
    const input = $(key), value = input.type === 'checkbox' ? (input.checked ? '1' : '') : input.value
    if (value) query.set(key, value)
  }
  return query
}
function timestamp(value) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.getTime())) return element('span', '待补齐', { class: 'time-cell' })
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(p => [p.type, p.value]))
  return element('time', `${parts.year}-${parts.month}-${parts.day}\n${parts.hour}:${parts.minute}:${parts.second}`, { datetime: value, title: `${value} · Asia/Taipei`, class: 'time-cell' })
}
function localCapability(row) {
  const comparison = row.comparison || {}, cell = element('td', presenceLabels[comparison.presence] || '待核实', { class: 'capability-cell' })
  cell.append(element('span', clean(comparison.local || row.local_notes || row.local_difference) || '需要核对本地实现', { class: 'purpose' }))
  return cell
}
function comparisonSection(row) {
  const comparison = row.comparison || {}, section = element('section', null, { class: 'code-comparison' })
  section.append(element('h3', '本地是否已有同类功能'), element('p', presenceLabels[comparison.presence] || '待核实'))
  copySection(section, '本地主要实现', comparison.local || row.local_difference)
  copySection(section, '上游主要实现', comparison.upstream || row.purpose)
  copySection(section, '主要代码差异', comparison.difference || row.local_difference)
  if (comparison.basis) copySection(section, '判断依据与核实范围', comparison.basis)
  if (comparison.reviewedAt) section.append(element('p', '本地对比记录时间：' + comparison.reviewedAt, { class: 'time-note' }))
  for (const evidence of comparison.evidence || []) {
    const item = element('details', null, { class: 'source-panel' })
    item.append(element('summary', `${evidence.path}${evidence.line ? ':' + evidence.line : ''}${evidence.symbol ? ' · ' + evidence.symbol : ''}`), element('p', evidence.observation, { class: 'detail-copy' }))
    if (evidence.excerpt) item.append(element('pre', evidence.excerpt, { class: 'source-text' }))
    section.append(item)
  }
  const source = JSON.parse(row.upstream_json || '{}'), paths = element('div', null, { class: 'source-links' })
  const evidencePaths = new Set((comparison.evidence || []).map(item => item.path))
  const implementationPaths = (source.files || []).filter(p => p.startsWith('ds-bot/src/') && !p.includes('/locales/')).sort((a, b) => Number(evidencePaths.has(b)) - Number(evidencePaths.has(a)) || Number(/\/(?:i18n|icons|styles)\.js$/.test(a)) - Number(/\/(?:i18n|icons|styles)\.js$/.test(b)))
  for (const path of implementationPaths.slice(0, 8)) paths.append(sourceLink(path, `${meta?.source?.canonical_url || 'https://github.com/Fei-Craft/DS-Bot'}/blob/${source.sha}/${path}`))
  if (paths.children.length) { section.append(element('h3', '上游主要实现文件（固定合入版本）'), paths) }
  section.append(sourceLink('查看此 PR 的完整代码差异 ↗', row.url + '/files'))
  return section
}
function discussionSection(row) {
  const section = element('section', null, { class: 'discussion-section' }), heading = element('h3', '上游 PR 说明与讨论'), state = element('p', '', { role: 'status', class: 'time-note' }), entries = element('div'), refresh = element('button', '', { type: 'button', class: 'secondary' })
  section.append(heading, state, refresh, entries)
  let cached = row.discussion || { complete: false }
  function render() {
    refresh.textContent = cached.complete ? '刷新上游讨论' : '从上游加载讨论'
    refresh.disabled = !meta?.canExport
    state.textContent = cached.complete ? `讨论采集时间：${cached.fetchedAt} · ${cached.entries.length} 条评论／评审／代码行讨论。合并时间与讨论采集时间分别记录。` : '讨论尚未采集；可先阅读已缓存的 PR 说明。'
    if (!meta?.canExport) state.textContent += ' 请在专用同步工作树运行讨论采集。'
    entries.replaceChildren(rawSource('PR 说明（GitHub 原文）', cached.body ?? JSON.parse(row.upstream_json || '{}').prBody))
    if (cached.complete && !cached.entries.length) entries.append(element('p', '上游目前没有评论、评审或代码行讨论。'))
    for (const entry of cached.entries || []) {
      const article = element('article', null, { class: 'discussion-entry' })
      article.append(sourceLink(`${{ comment: '评论', review: '评审', code: '代码讨论' }[entry.kind]} · ${entry.author}${entry.state ? ' · ' + entry.state : ''} ↗`, entry.url), timestamp(entry.createdAt))
      if (entry.path) article.append(element('p', entry.path + (entry.line ? ':' + entry.line : ''), { class: 'detail-copy' }))
      article.append(element('p', entry.body || '（无文字内容）', { class: 'detail-copy' }));entries.append(article)
    }
  }
  async function load(force = false) {
    refresh.disabled = true;state.textContent = '正在从 GitHub 读取完整讨论并保存到 SQLite…'
    try {
      const result = await request('/api/discussion', { number: row.number, refresh: force })
      if (!section.isConnected || selected !== row.number || !$('detail-drawer').open) return
      cached = result;render();void loadMeta()
    } catch (error) { if (section.isConnected) { render();state.textContent = error.message + (cached.complete ? '；下方保留上次完整缓存。' : '；不能将未采集解释为没有讨论。') } }
  }
  refresh.addEventListener('click', () => void load(cached.complete));render()
  return { section, load, cached: cached.complete }
}
function relatedPRLinks(row) {
  const cell = element('td', null, { class: 'related-links-cell' }), links = element('div', null, { class: 'related-links' })
  for (const pr of row.relatedPRs || []) {
    const item = element('span', null, { class: 'related-link' }), open = element('button', '本地详情', { type: 'button', class: 'pr-open' })
    open.addEventListener('click', () => void openPRFromCommunity(pr.number))
    item.append(sourceLink('#' + pr.number + ' ↗', pr.url), element('span', pr.status, { class: 'status', 'data-status': pr.status }))
    if (pr.wanted === 0) item.append(element('span', '不需要', { class: 'stale' }))
    item.append(open);links.append(item)
  }
  cell.append(links.children.length ? links : element('span', countsLabel(row)))
  return cell
}
async function loadRows() {
  const current = ++generation
  $('summary').textContent = '正在筛选…'
  try {
    const data = await request('/api/prs?' + parameters())
    if (current !== generation) return
    total = data.total
    const nodes = data.rows.map(row => {
      const tr = element('tr');tr.toggleAttribute('data-selected', row.number === selected)
      const open = element('button', '#' + row.number, { class: 'pr-open', 'aria-label': `查看 PR ${row.number}` })
      open.addEventListener('click', () => showDetail(row.number))
      const number = element('td');number.append(open)
      const title = element('td', row.title);title.append(element('span', row.purpose || '功能说明尚待补齐', { class: 'purpose' }))
      if (row.needs_review) title.append(element('span', row.purpose ? '需重新评估' : '来源已采集 · 尚未评估', { class: 'stale' }))
      const status = element('td');status.append(element('span', row.status, { class: 'status', 'data-status': row.status }))
      const difference = element('td', null, { class: 'implementation-cell' });difference.append(element('span', clean(row.comparison?.difference || row.local_difference) || '待核实', { class: 'comparison-summary' }))
      tr.append(number, title, status, localCapability(row), difference, element('td', row.wanted === 0 ? '不需要' : row.wanted === 1 ? '需要' : '待评估'), element('td', row.purpose ? row.weight : '待评分'), element('td', groupLabel(row.dependency_group), { class: 'dependency-group' }))
      for (const [index, value] of [row.pr_created_at, row.pr_merged_at, row.synced_at].entries()) {
        const cell = element('td')
        if (index === 1) { const button = element('button', null, { type: 'button', class: 'merged-open', 'aria-label': `查看 PR ${row.number} 的合并说明与讨论` });button.append(timestamp(value));button.addEventListener('click', () => void showDetail(row.number, true));cell.append(button) }
        else cell.append(timestamp(value))
        tr.append(cell)
      }
      return tr
    })
    $('rows').replaceChildren(...nodes)
    $('empty').hidden = !!nodes.length
    updateSortHeaders('prs', $('sort').value, $('direction').value)
    $('summary').textContent = `匹配 ${total} 个 PR · 已标记不需要 ${meta?.notWanted ?? 0} 个 · ${sortDescription('prs', $('sort').value, $('direction').value)}`
    $('range').textContent = total ? `${offset + 1}–${Math.min(offset + 50, total)} / ${total}` : '0 / 0'
    $('prev').disabled = offset === 0; $('next').disabled = offset + 50 >= total
    const query = parameters();query.delete('offset');query.delete('limit')
    const url = new URL(location.href)
    for (const key of filters) url.searchParams.delete(key)
    for (const [key, value] of query) url.searchParams.set(key, value)
    if (selected) url.hash = 'pr-' + selected
    history.replaceState(null, '', url)
  } catch (error) { if (current === generation) { message(error.message, true); $('summary').textContent = '读取失败，可调整筛选后重试' } }
}
async function showDetail(number, showDiscussion = false) {
  const current = ++detailRequest, opener = document.activeElement
  selected = number
  try {
    const row = await request('/api/pr/' + number)
    if (selected !== number || current !== detailRequest) return
    const head = element('div', null, { class: 'detail-head' })
    const titles = element('div');titles.append(element('a', `PR #${number} ↗`, { href: row.url, target: '_blank', rel: 'noopener noreferrer' }), element('h2', row.title), element('p', `${row.status} · ${row.purpose ? "权重 " + row.weight : "尚未评估 · 待评分"} · ${row.dependency_group ? groupLabel(row.dependency_group) : '未分组'}`))
    const dates = element('p', null, { class: 'detail-dates' });dates.append(element('span', 'PR 创建时间（Asia/Taipei）'), timestamp(row.pr_created_at), element('span', '上游合并时间（Asia/Taipei）'), timestamp(row.pr_merged_at), element('span', '来源同步时间（Asia/Taipei）'), timestamp(row.synced_at));titles.append(dates)
    head.append(titles)
    const choice = element('form', null, { class: 'choice' })
    const pickLabel = element('label', '我的选择'), pick = element('select', null, { 'aria-label': '我的选择' })
    for (const [value, text] of [['', '待评估'], ['1', '需要'], ['0', '不需要']]) pick.append(element('option', text, { value }))
    pick.value = row.wanted === null ? '' : String(row.wanted); pickLabel.append(pick)
    const reasonLabel = element('label', '理由（可选）'), reason = element('textarea', row.choice_reason || '', { rows: '2', maxlength: '4000', 'aria-label': '选择理由' });reasonLabel.append(reason)
    const save = element('button', '保存选择', { type: 'submit' })
    choice.append(pickLabel, reasonLabel, save, element('p', '后续增量同步保留你的选择；不会自动回滚已采用代码。'))
    if (row.decided_at) choice.append(element('p', '上次保存：' + row.decided_at))
    choice.addEventListener('submit', async event => {
      event.preventDefault();save.disabled = true;save.textContent = '保存中…'
      try {
        await request('/api/preference', { number, wanted: pick.value === '' ? null : Number(pick.value), reason: reason.value, revision: row.choice_revision || 0 })
        message('选择已保存到 SQLite，重新加载和下次同步后仍保留。')
        await loadMeta()
        if (selected === number && $('detail-drawer').open && !$('detail').hidden) await showDetail(number)
        await loadRows()
      } catch (error) { message(error.message, true);save.disabled = false;save.textContent = '重试保存' }
    })
    const discussion = discussionSection(row)
    const contents = [head, comparisonSection(row), discussion.section, choice]
    for (const [label, value] of [['功能作用', row.purpose], ['场景与验证方法', row.scenario], ['效果与限制', row.effect], ['原因', row.reason], ['本地差异与历史已落地内容', row.local_difference], ['完整解决方式与通过条件', row.solution], ['已有验证证据', row.verification]]) {
      contents.push(element('h3', label), element('p', clean(value) || '来源已采集，本地评估尚未补齐；可先阅读下方 PR 原文和设计。', { class: 'detail-copy' }))
    }
    const source = JSON.parse(row.upstream_json || '{}')
    contents.push(rawSource('阅读 PR 功能说明（GitHub 原文，本地缓存）', source.prBody || source.body || '尚未缓存 PR 原文'))
    contents.push(renderPRDesigns(row, source))
    const files = element('details');files.append(element('summary', '上游来源和涉及文件'), element('p', source.sha || '尚待核对', { class: 'detail-copy' }), element('p', (source.files || []).join('\n'), { class: 'detail-copy' }), element('p', source.body || '', { class: 'detail-copy' }))
    contents.push(files, element('h3', '最近记录'))
    const events = element('ol', null, { class: 'history' })
    for (const item of row.history.slice(0, 20)) events.append(element('li', `${item.recorded_at} · ${item.actor} · ${item.kind}`))
    contents.push(events)
    $('detail').replaceChildren(...contents)
    openDrawer('detail', opener)
    for (const tr of $('rows').children) tr.toggleAttribute('data-selected', tr.querySelector('.pr-open')?.textContent === '#' + number)
    const url = new URL(location.href);url.searchParams.delete('entry');url.searchParams.delete('discussion');if (showDiscussion) url.searchParams.set('discussion', String(number));url.hash = 'pr-' + number;history.replaceState(null, '', url)
    if (showDiscussion) { discussion.section.scrollIntoView({ block: 'start' });if (!discussion.cached && meta.canExport) void discussion.load() }
  } catch (error) { message(error.message, true) }
}
let timer
for (const key of filters) $(key).addEventListener(key === 'q' ? 'input' : 'change', () => { if (key === 'sort') $('direction').value = defaultDirection($('sort').value);offset = 0; clearTimeout(timer);timer = setTimeout(loadRows, key === 'q' ? 180 : 0) })
$('clear').addEventListener('click', () => { for (const key of filters) { $(key).value = key === 'min' ? '1' : key === 'max' ? '10' : key === 'sort' ? 'status' : key === 'direction' ? 'asc' : '';if ($(key).type === 'checkbox') $(key).checked = false } offset = 0;loadRows() })
$('prev').addEventListener('click', () => { offset = Math.max(0, offset - 50);loadRows() })
$('next').addEventListener('click', () => { offset += 50;loadRows() })
$('export').addEventListener('click', async () => { $('export').disabled = true;try { const out = await request('/api/export', {});message(`已更新 ${out.changed} 项同步记录，没有提交或合并代码。`);await loadMeta() } catch (error) { message(error.message, true);$('export').disabled = false } })
async function start() {
  try {
    await loadMeta()
    const saved = new URLSearchParams(location.search)
    for (const key of filters) if (saved.has(key)) { if ($(key).type === 'checkbox') $(key).checked = saved.get(key) === '1';else $(key).value = saved.get(key) }
    if (!$('sort').value) $('sort').value = 'status'
    if (!['asc', 'desc'].includes($('direction').value) || !saved.has('direction')) $('direction').value = defaultDirection($('sort').value)
    const number = /^#pr-(\d+)$/.exec(location.hash)?.[1]
    await loadRows()
    if (number) await showDetail(Number(number), saved.get('discussion') === number)
  } catch (error) { message(error.message, true) }
}
void start()

const helpPopovers = [...document.querySelectorAll('.help-popover')]
let helpPopover
const helpTriggers = [...document.querySelectorAll('[data-help]')]
let helpAnchor, helpPinned = false, helpTimer
function positionHelp() {
  if (!helpPopover || helpPopover.hidden || !helpAnchor) return
  const anchor = helpAnchor.getBoundingClientRect(), box = helpPopover.getBoundingClientRect()
  helpPopover.style.left = Math.max(12, Math.min(anchor.left, innerWidth - box.width - 12)) + 'px'
  helpPopover.style.top = Math.max(12, Math.min(anchor.bottom + 8, innerHeight - box.height - 12)) + 'px'
}
function closeHelp() {
  clearTimeout(helpTimer)
  for (const popover of helpPopovers) popover.hidden = true
  for (const trigger of helpTriggers) trigger.setAttribute('aria-expanded', 'false')
  helpAnchor = null; helpPinned = false
}
function showHelp(trigger) {
  clearTimeout(helpTimer)
  if (helpAnchor !== trigger) helpPinned = false
  for (const popover of helpPopovers) popover.hidden = true
  helpPopover = $(trigger.dataset.help)
  helpAnchor = trigger
  for (const other of helpTriggers) other.setAttribute('aria-expanded', String(other === trigger))
  helpPopover.hidden = false
  positionHelp()
}
function leaveHelp() {
  clearTimeout(helpTimer)
  helpTimer = setTimeout(() => {
    if (!helpPinned && !helpPopover?.matches(':hover') && document.activeElement !== helpAnchor) closeHelp()
  }, 100)
}
for (const trigger of helpTriggers) {
  trigger.addEventListener('pointerenter', () => { if (!helpPinned) showHelp(trigger) })
  trigger.addEventListener('pointerleave', leaveHelp)
  trigger.addEventListener('focus', () => showHelp(trigger))
  trigger.addEventListener('click', () => {
    if (helpPinned && helpAnchor === trigger) closeHelp()
    else { showHelp(trigger);helpPinned = true }
  })
}
for (const popover of helpPopovers) {
  popover.addEventListener('pointerenter', () => clearTimeout(helpTimer))
  popover.addEventListener('pointerleave', leaveHelp)
}
document.addEventListener('click', event => {
  if (!event.target.closest('[data-help]') && !helpPopover?.contains(event.target)) closeHelp()
})
document.addEventListener('focusin', event => {
  if (helpAnchor && event.target !== helpAnchor && !helpPopover?.contains(event.target)) closeHelp()
})
document.addEventListener('keydown', event => { if (event.key === 'Escape' && helpAnchor) { event.preventDefault();closeHelp() } })
window.addEventListener('resize', positionHelp)
window.addEventListener('scroll', positionHelp, true)

const communityFilters = ['q', 'kind', 'stage', 'status', 'scope', 'recent', 'sort', 'direction']
const communityState = { offset: 0, total: 0, rows: [], selected: null, generation: 0 }
function setView(view) {
  $('community-view').hidden = view !== 'community';$('pr-view').hidden = view === 'community'
  for (const button of document.querySelectorAll('[data-view]')) button.setAttribute('aria-pressed', String(button.dataset.view === view))
  const url = new URL(location.href);url.searchParams.set('view', view);history.replaceState(null, '', url)
}
function sourceLink(label, url) {
  return element('a', label, { href: url, target: '_blank', rel: 'noopener noreferrer' })
}
function copySection(parent, title, value) {
  parent.append(element('h3', title), element('p', clean(value) || '说明待补齐，暂不能据此作采用判断。', { class: 'detail-copy' }))
}
function rawSource(label, body) {
  const section = element('details', null, { class: 'source-panel' });section.append(element('summary', label), element('pre', body || '未缓存此版本原文。', { class: 'source-text' }));return section
}
function countsLabel(row) {
  const rejected = row.relatedPRs?.filter(pr => pr.wanted === 0).length || 0
  const label = Object.entries(row.counts || {}).filter(([, count]) => count).map(([status, count]) => `${status} ${count}`).join(' / ') || '尚无已关联的实现 PR'
  return label + (rejected ? ` · 已标不需要 ${rejected}` : '')
}
async function openPRFromCommunity(number) {
  setView('prs')
  for (const key of filters) { const input = $(key);if (input.type === 'checkbox') input.checked = false;else input.value = key === 'min' ? '1' : key === 'max' ? '10' : key === 'sort' ? 'status' : key === 'direction' ? 'asc' : '' }
  $('q').value = String(number);offset = 0
  await loadRows();await showDetail(number)
}
function relationSection(title, rows, empty) {
  const section = element('section');section.append(element('h3', title))
  if (!rows?.length) { section.append(element('p', empty, { class: 'detail-copy' }));return section }
  for (const row of rows) {
    const item = element('details', null, { class: 'related-pr' })
    item.append(element('summary', `#${row.number} ${row.title} · ${row.status} · ${row.purpose ? "权重 " + row.weight : "尚未评估 · 待评分"}`))
    const links = element('div', null, { class: 'source-links' }), local = element('button', '查看本地 PR 与选择', { class: 'secondary', type: 'button' })
    local.addEventListener('click', () => openPRFromCommunity(row.number));links.append(sourceLink('上游 PR ↗', row.url), local);item.append(links)
    if (row.wanted === 0) item.append(element('p', '我的选择：不需要，后续不再推荐采用。', { class: 'stale' }))
    copySection(item, '这项 PR 做什么', row.purpose)
    copySection(item, '本地原因', row.reason)
    copySection(item, '双方差异和影响', row.local_difference)
    copySection(item, '解决方式与通过条件', row.solution)
    section.append(item)
  }
  return section
}
function renderPRDesigns(row, source) {
  const section = element('section', null, { class: 'pr-designs' });section.append(element('h3', '相关设计说明'))
  const designs = row.designs || []
  if (!designs.length) section.append(element('p', source.planFiles?.length ? '设计关系尚未补齐；请先通过同步技能更新设计资料。' : '本 PR 没有直接修改设计文档，也尚无已登记关联设计；功能说明和本地判断仍见上方。', { class: 'detail-copy' }))
  for (const design of designs) {
    const item = element('section', null, { class: 'design-reference' })
    item.append(element('h3', design.title), element('p', `上游阶段：${design.effective_stage}${design.needs_review ? ' · 说明基于旧版本，待重审' : ''}`))
    copySection(item, '用途', design.purpose);copySection(item, '使用场景', design.scenario)
    copySection(item, '阶段依据与限制', `${design.stage_evidence || ''}\n${design.limitations || ''}`)
    copySection(item, '本地适配注意事项', design.local_notes)
    const links = element('div', null, { class: 'source-links' }), open = element('button', '查看功能全貌与相关 PR', { class: 'secondary', type: 'button' })
    open.addEventListener('click', () => openDesign(design.id))
    links.append(sourceLink('固定版本设计原文 ↗', design.url), open)
    if (design.pr_url) links.append(sourceLink(design.change_kind === 'related' ? '关联设计版本 ↗' : '本 PR 对应设计版本 ↗', design.pr_url))
    item.append(links)
    if (design.change_kind === 'related') item.append(element('p', '这是后续综合设计或关联说明，不表示本 PR 原补丁包含其全部行为。', { class: 'detail-copy' }))
    item.append(rawSource('阅读关联版本原文（本地缓存）', design.pr_body));section.append(item)
  }
  if (source.designDiff) section.append(rawSource('查看本 PR 的设计差异（原始变更）', source.designDiff))
  return section
}
function communityParameters() {
  const query = new URLSearchParams({ offset: communityState.offset, limit: 50 })
  for (const key of communityFilters) { const input = $('community-' + key);const value = input.type === 'checkbox' ? input.checked ? '1' : '' : input.value;if (value) query.set(key, value) }
  return query
}
async function loadCommunity() {
  const generation = ++communityState.generation
  try {
    const query = communityParameters(), data = await request('/api/community?' + query)
    if (generation !== communityState.generation) return
    $('community-notice').textContent = ''
    communityState.rows = data.rows;communityState.total = data.total
    const update = data.lastUpdate || {}, historical = update.kind === '历史补齐'
    $('community-update').textContent = `${data.designCount} 项设计主题。${historical ? '当前为既有来源的历史补齐，不代表本次新增这些功能。' : update.kind ? '最近变化批次：' + update.kind + '。' : '设计资料尚未完成首次补齐。'}${update.sourceSHA ? ' 固定来源 ' + update.sourceSHA.slice(0, 8) + '。' : ''}${update.complete === false ? ' 新资料已缓存，完整盘点仍待补评估。' : ''}`
    $('community-standalone').textContent = `查看没有设计文件的单项变更（${data.standaloneCount || 0}）`
    updateSortHeaders('community', $('community-sort').value, $('community-direction').value)
    $('community-summary').textContent = `匹配 ${data.total} 项 · ${sortDescription('community', $('community-sort').value, $('community-direction').value)}`
    $('community-rows').replaceChildren(...data.rows.map(row => {
      const tr = element('tr');tr.dataset.entryKey = row.key;tr.toggleAttribute('data-selected', row.key === communityState.selected)
      const name = element('td'), button = element('button', row.title, { type: 'button', class: 'pr-open entry-open' })
      button.addEventListener('click', () => showCommunityEntry(row));name.append(button, element('span', row.purpose || '说明待补齐', { class: 'purpose' }), element('span', row.entry_kind === 'design' ? '功能设计 · ' + row.change_label : row.entry_kind === 'commit' ? '直接提交 ' + row.sha.slice(0, 8) : '单项功能 / 修复 #' + row.number, { class: 'entry-kind' }))
      const phase = element('td', row.effective_stage)
      if (row.needs_review) phase.append(element('span', '待补说明 / 重审', { class: 'stale' }))
      if (row.scope === 'excluded') phase.append(element('span', '本地长期排除', { class: 'stale' }))
      const time = element('td');time.append(timestamp(row.changed_at))
      tr.append(name, phase, relatedPRLinks(row), localCapability(row), element('td', row.purpose ? row.weight : '待评分'), time);return tr
    }))
    $('community-empty').hidden = data.total !== 0
    $('community-range').textContent = data.total ? `${communityState.offset + 1}–${Math.min(communityState.offset + 50, data.total)} / ${data.total}` : '0 / 0'
    $('community-prev').disabled = communityState.offset === 0;$('community-next').disabled = communityState.offset + 50 >= data.total
    const url = new URL(location.href)
    for (const key of communityFilters) url.searchParams.delete('community-' + key)
    for (const [key, value] of query) if (communityFilters.includes(key)) url.searchParams.set('community-' + key, value)
    history.replaceState(null, '', url)
  } catch (error) { $('community-notice').textContent = error.message;$('community-summary').textContent = '读取失败，已有 PR 清单仍可查看。' }
}
async function openDesign(id) {
  for (const key of communityFilters) { const input = $('community-' + key);if (input.type === 'checkbox') input.checked = false;else input.value = key === 'kind' ? 'design' : key === 'sort' ? 'priority' : key === 'direction' ? 'asc' : '' }
  communityState.offset = 0;setView('community');await loadCommunity()
  await showCommunityEntry({ entry_kind: 'design', id, key: 'design:' + id })
}
async function showCommunityEntry(entry) {
  const current = ++detailRequest, opener = document.activeElement
  if (entry.entry_kind === 'commit') {
    communityState.selected = entry.key
    const content = element('section')
    content.append(element('h2', entry.title), sourceLink('上游直接提交 ↗', entry.url))
    copySection(content, '功能说明与本地评估', entry.purpose || '来源已采集，尚未完成本地评估。')
    copySection(content, '原因与解决方式', `${entry.reason || ''}\n${entry.solution || ''}`)
    content.append(rawSource('提交原文和涉及文件（本地缓存）', `${entry.body || ''}\n${(entry.files || []).join('\n')}`))
    $('community-detail').replaceChildren(content)
    openDrawer('community-detail', opener)
    const url = new URL(location.href);url.hash = '';url.searchParams.set('entry', entry.key);history.replaceState(null, '', url)
    for (const tr of $('community-rows').children) tr.toggleAttribute('data-selected', tr.dataset.entryKey === entry.key)
    return
  }

  const key = entry.key;communityState.selected = key
  try {
    const row = entry.entry_kind === 'design' ? await request('/api/design/' + entry.id) : { ...entry, ...(await request('/api/pr/' + entry.number)) }
    if (communityState.selected !== key || current !== detailRequest) return
    const section = $('community-detail');section.replaceChildren()
    const head = element('div', null, { class: 'detail-head' }), titles = element('div')
    titles.append(element('h2', row.title), element('p', `上游实现阶段：${row.effective_stage || '待核实'}${row.needs_review ? ' · 说明待重审' : ''}`), element('p', '本地相关实现 PR：' + countsLabel(row)))
    if (row.document_state === 'deleted') titles.append(element('p', '此设计已从上游删除，以下保留最后版本供核对。', { class: 'stale' }))
    if (row.scope === 'excluded') titles.append(element('p', '本地长期排除范围，保留社区信息供了解。', { class: 'stale' }))
    head.append(titles);section.append(head)
    copySection(section, '这一来源区间改了什么', row.change_summary)
    copySection(section, '这项功能有什么用', row.purpose);copySection(section, '具体使用场景', row.scenario)
    copySection(section, '上游阶段的依据', row.stage_evidence);copySection(section, '使用条件与限制', row.limitations)
    copySection(section, '本地适配与判断建议', row.local_notes || row.local_difference)
    copySection(section, '本地是否有同类功能', `${presenceLabels[row.comparison?.presence] || '待核实'}\n${row.comparison?.local || row.local_notes || row.local_difference || ''}`)
    if (entry.entry_kind === 'design') {
      const links = element('div', null, { class: 'source-links' });links.append(sourceLink('固定版本设计原文 ↗', row.url));section.append(links)
      section.append(relationSection('相关实现 PR：采用状态、原因和解决方式', row.relatedPRs, '尚未关联已登记实现 PR；不能根据设计文档本身认定本地采用。'))
      section.append(relationSection('设计更新 PR：用于核对文档变化', row.designChanges, '没有已登记的设计变更 PR。'))
      section.append(rawSource('阅读设计原文（本地缓存）', row.body))
    } else {
      const source = JSON.parse(row.upstream_json || '{}')
      section.append(relationSection('本地 PR 判断与选择入口', [row], '暂无记录'), rawSource('阅读 PR 功能说明（GitHub 原文，本地缓存）', source.prBody || source.body || ''), renderPRDesigns(row, source))
    }
    openDrawer('community-detail', opener)
    const url = new URL(location.href);url.hash = '';url.searchParams.set('entry', key);history.replaceState(null, '', url)
    for (const tr of $('community-rows').children) tr.toggleAttribute('data-selected', tr.dataset.entryKey === key)
  } catch (error) { $('community-notice').textContent = error.message }
}
async function startCommunity() {
  const saved = new URLSearchParams(location.search)
  for (const key of communityFilters) if (saved.has('community-' + key)) { const input = $('community-' + key);if (input.type === 'checkbox') input.checked = saved.get('community-' + key) === '1';else input.value = saved.get('community-' + key) }
  if (!['priority', 'title', 'stage', 'status', 'local', 'weight', 'changed'].includes($('community-sort').value)) $('community-sort').value = 'priority'
  if (!['asc', 'desc'].includes($('community-direction').value) || !saved.has('community-direction')) $('community-direction').value = defaultDirection($('community-sort').value)
  setView(saved.get('view') || (/^#pr-/.test(location.hash) ? 'prs' : 'community'))
  await loadCommunity()
  const entry = saved.get('entry'), found = communityState.rows.find(row => row.key === entry)
  if (found) await showCommunityEntry(found)
  else if (/^design:\d+$/.test(entry || '')) await showCommunityEntry({ key: entry, id: Number(entry.split(':')[1]), entry_kind: 'design' })
}
for (const button of document.querySelectorAll('[data-view]')) button.addEventListener('click', () => setView(button.dataset.view))
let communityTimer
for (const key of communityFilters) $('community-' + key).addEventListener(key === 'q' ? 'input' : 'change', () => { clearTimeout(communityTimer);communityState.offset = 0;communityTimer = setTimeout(loadCommunity, key === 'q' ? 180 : 0) })
$('community-clear').addEventListener('click', () => { for (const key of communityFilters) { const input = $('community-' + key);if (input.type === 'checkbox') input.checked = false;else input.value = key === 'sort' ? 'priority' : key === 'direction' ? 'asc' : '' }communityState.offset = 0;loadCommunity() })
$('community-prev').addEventListener('click', () => { communityState.offset = Math.max(0, communityState.offset - 50);loadCommunity() })
$('community-next').addEventListener('click', () => { communityState.offset += 50;loadCommunity() })
void startCommunity()

for (const table of document.querySelectorAll('[data-sort-table]')) {
  const community = table.dataset.sortTable === 'community', prefix = community ? 'community-' : ''
  for (const button of table.querySelectorAll('[data-sort-field]')) button.addEventListener('click', () => {
    const sort = $(prefix + 'sort'), direction = $(prefix + 'direction'), field = button.dataset.sortField
    direction.value = sort.value === field ? direction.value === 'asc' ? 'desc' : 'asc' : defaultDirection(field)
    sort.value = field
    if (community) { clearTimeout(communityTimer);communityState.offset = 0;void loadCommunity() }
    else { clearTimeout(timer);offset = 0;void loadRows() }
  })
}

$('community-standalone').addEventListener('click', () => { $('community-kind').value = 'pr';$('community-q').value = '';communityState.offset = 0;loadCommunity() })
