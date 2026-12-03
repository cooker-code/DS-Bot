import { TASK_HANDOFF_TYPES } from '../shared/task-handoffs.js'
import { createElement as h, Fragment, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { viewBottom } from './motion.js'
import { RETRY_TEXT, RETRY_PROMISE_TEXT } from '../shared/retry-prompts.js'
import { ProjectQuestionHistory } from './project-questions.js'
import { TaskPlans, unsentPlanNotes } from './task-plans.js'
import { TaskContent, CopyTaskText } from './task-content.js'
import { TaskExecutionStatus } from './task-execution-status.js'
import { HelpCircleIcon, InfoIcon } from './icons.js'
import { colorOf } from './characters.js'
import { paintCss } from './inks.js'
import { language, t } from './i18n.js'
import { call } from './api.js'

function retryReason(retry) {
  if (retry.restart) return t('The host restarted during execution.')
  if (retry.input === RETRY_TEXT) return t('The Bot wrote the tool call as text, so the tool did not run.')
  if (retry.input === RETRY_PROMISE_TEXT) return t('The Bot ended its turn before calling a tool.')
  if (retry.failedAt) return retry.previousOutput || t('The previous attempt failed without an error message.')
  return t('No retry reason was recorded.')
}

// One row per delivered handoff. Only an explicit parent exchange attaches
// a later send as the receiving Bot’s output.
function handoffs(detail, history) {
  const rows = []
  const received = new Map()
  const rounds = detail.rounds ?? []
  const ordered = []
  for (const edge of history?.messages ?? []) {
    if ((!edge.from && edge.sender !== 'user') || !edge.to || edge.from === edge.to) continue
    ordered.push({ at: edge.at, edge })
    const index = rounds.findIndex(round => round.dispatchId && round.dispatchId === edge.exchangeId && round.ownerId === edge.to)
    const round = rounds[index] ?? {}
    const block = rounds[round.planNode?.previousRound - 1]?.planNode?.block
    const decision = block?.decisions?.find(item => item.nextRound === index + 1)
    if (round.planNode?.previousRound) ordered.at(-1).reason =
      [...new Set([block?.reason, decision?.reason].filter(Boolean))].join('\n') || t('No retry reason was recorded.')
    for (const [i, retry] of (round.retries?.length ? round.retries : edge.retries ?? []).entries())
      ordered.push({ at: retry.at, edge, attempt: i + 1, reason: retryReason(retry) })
  }
  for (const { at, edge, attempt, reason } of ordered.sort((a, b) => a.at - b.at)) {
    if (!attempt) {
      const parent = received.get(edge.replyTo)
      if (parent && parent.owner === edge.from) parent.outputs.push(edge)
    }
    const row = { key: edge.key + '/receive/' + (attempt ?? 0), owner: edge.to, incoming: edge, at, reason, outputs: [] }
    rows.push(row)
    if (edge.exchangeId) received.set(edge.exchangeId, row)
  }
  return rows
}

function contextLabel(edge) {
  if (!edge) return ''
  return [edge.kind && ['User request', 'Result return', 'Dispatch'].includes(edge.kind) && t(edge.kind),
    edge.requirementVersion && t('Requirement v{version}', { version: edge.requirementVersion }),
    edge.kind === 'Dispatch' && !edge.requirementVersion && t('Requirement version not recorded'),
    edge.planVersion && t('Plan v{version}', { version: edge.planVersion }),
    edge.node && [t('Node {n}', { n: edge.node }), edge.nodeTitle].filter(Boolean).join(' '),
    edge.round && t('Round {number}', { number: edge.round })].filter(Boolean).join(' · ')
}

function HandoffContext({ edge, onPlan, note, help = false }) {
  const id = useId()
  const trigger = useRef(null)
  const tooltip = useRef(null)
  const timer = useRef(null)
  const [place, setPlace] = useState(null)
  const close = () => { clearTimeout(timer.current); setPlace(null) }
  const cancelClose = () => clearTimeout(timer.current)
  const leave = () => { timer.current = setTimeout(close, 120) }
  const show = () => {
    clearTimeout(timer.current)
    const rect = trigger.current?.getBoundingClientRect()
    if (!rect) return
    const width = Math.min(560, window.innerWidth - 16)
    const below = viewBottom() - rect.bottom
    const above = rect.top - (window.visualViewport?.offsetTop ?? 0)
    const useAbove = below < 180 && above > below
    setPlace({ width, left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)),
      ...(useAbove ? { bottom: window.innerHeight - rect.top + 6 } : { top: rect.bottom + 6 }),
      maxHeight: Math.max(40, (useAbove ? above : below) - 16) })
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (!place) return
    const scroll = event => { if (event.target === window || !tooltip.current?.contains(event.target)) close() }
    const key = event => { if (event.key === 'Escape') { event.stopPropagation(); close() } }
    window.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    window.addEventListener('keydown', key, true)
    return () => {
      window.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', close)
      window.removeEventListener('keydown', key, true)
    }
  }, [Boolean(place)])
  if (!help && !note && !edge?.planVersion && !edge?.requirementVersion && !edge?.node) return null
  const version = note?.version ?? edge?.planVersion
  const description = note?.description ?? [contextLabel(edge), edge.planReason && t('Plan change reason') + ' · ' + edge.planReason].filter(Boolean).join('\n')
  return h(Fragment, null,
    h('button', { ref: trigger, type: 'button', className: 'bt-tool', 'aria-label': help ? t('About task handoffs') : description, 'aria-expanded': help ? Boolean(place) : undefined, 'data-plan-note-version': note?.version,
      'aria-describedby': place ? id : undefined, onMouseEnter: show, onMouseLeave: leave,
      onFocus: event => { if (!help || event.currentTarget.matches(':focus-visible')) show() }, onBlur: close,
      onClick: event => { event.preventDefault(); event.stopPropagation(); if (help) { if (place) close(); else show() } else { close(); if (version) onPlan(version) } } }, h(help ? HelpCircleIcon : InfoIcon)),
    place && createPortal(h('div', { ref: tooltip, id, role: 'tooltip', className: 'bt-handoff-tooltip', style: place,
      onMouseEnter: cancelClose, onMouseLeave: leave }, description), document.body))
}

function HandoffRow({ entry, children, onPlan, reveal, explain, explanationVersion }) {
  const row = useRef(null)
  const [open, setOpen] = useState(false)
  const [tab, select] = useState(0)
  const id = useId()
  useEffect(() => {
    if (!reveal) return
    row.current.open = true
    setOpen(true)
    const frame = requestAnimationFrame(() => {
      row.current?.querySelector('summary')?.focus({ preventScroll: true })
      row.current?.scrollIntoView({ block: 'start' })
    })
    return () => cancelAnimationFrame(frame)
  }, [reveal])
  const tabs = entry.reason ? ['Input', 'Output', 'Retry reason'] : ['Input', 'Output']
  const output = entry.outputs[0]
  const edge = tab === 0 ? entry.incoming : tab === 1 && entry.outputs.length === 1 ? output : undefined
  const text = [entry.incoming?.text ?? t('No recorded input'), output?.text ?? t('No recorded output'),
    entry.reason ?? t('No retry this time.')][tab]
  const tabBar = h('div', { className: 'bt-task-content-modes bt-handoff-tabs', role: 'tablist', 'aria-label': t('Task handoffs') },
    tabs.map((label, i) => h('button', { key: label, type: 'button', id: id + i, role: 'tab', 'aria-selected': i === tab,
      'aria-controls': id, tabIndex: i === tab ? 0 : -1, onClick: () => select(i), onKeyDown: e => {
        const next = { ArrowLeft: (i + tabs.length - 1) % tabs.length, ArrowRight: (i + 1) % tabs.length, Home: 0, End: tabs.length - 1 }[e.key]
        if (next === undefined) return
        e.preventDefault()
        e.currentTarget.parentElement.children[next].focus()
        select(next)
      } }, t(label))))
  const sections = tab === 1 && entry.outputs.length > 0 ? entry.outputs.map(item => ({
    key: item.key, label: item.route + (Number.isFinite(item.at) ? ' · ' + new Date(item.at).toLocaleString() : ''),
    text: item.text, control: h(HandoffContext, { edge: item, onPlan }),
  })) : undefined
  return h('details', { ref: row, id: entry.id, className: 'bt-handoff-row', onToggle: e => setOpen(e.currentTarget.open) },
    children, open && h('dl', { className: 'bt-handoff-times' }, ['Sent', 'Delivered', 'Started'].map((label, index) => {
      const value = [entry.incoming.sentAt, entry.incoming.deliveredAt, entry.incoming.startedAt][index]
      return h(Fragment, { key: label }, h('dt', null, t(label)), h('dd', null, Number.isFinite(value) ? new Date(value).toLocaleString() : t('Not recorded')))
    })), open && h(TaskContent, { key: tab, header: h('div', { className: 'bt-handoff-content-tabs' },
      tabBar, h(HandoffContext, { edge, onPlan })), panelId: id, selectedId: id + tab, text, sections,
      explanationVersion, explain: tab < 2 && (edge || sections?.length) ? block => explain(block.key ?? edge.key) : undefined }),
    open && [edge, ...(tab === 1 ? entry.outputs : [])].some(item => item?.partial) &&
      h('small', null, t('Only part of the message is available.')))
}

export function TaskHandoffs({ detail, roster, history, roomId, taskId, onAnswer }) {
  const [planVersion, selectPlan] = useState(null)
  const [reveal, setReveal] = useState(null)
  const id = useId()
  const name = id => id === 'user' ? t('User') : roster?.byId?.[id]?.name ?? id
  const messages = history?.messages.map(edge => ({ ...edge,
    nodeTitle: detail.plans?.find(plan => plan.version === edge.planVersion)?.nodes?.find(node => node.no === edge.node)?.title, route: (edge.sender === 'user' ? t('User') : name(edge.from)) + ' → ' + name(edge.to) }))
  const entries = handoffs(detail, history && { ...history, messages }).map((entry, index) => {
    const bot = roster?.byId?.[entry.owner]
    const label = [String(index + 1) + '. ' + (entry.incoming.sender === 'user' ? t('User') : name(entry.incoming.from)) + ' → ' + name(entry.incoming.to),
      t(entry.incoming.handoffType ?? (entry.incoming.sender === 'user' ? 'User request' : ['User request', 'Result return', 'Dispatch'].includes(entry.incoming.kind) ? entry.incoming.kind : entry.incoming.kind === 'Bot reply' ? 'Ordinary reply' : 'Type not recorded')), entry.incoming.outcome && t(entry.incoming.outcome), entry.reason && t('Retry')].filter(Boolean).join(' · ')
    return { ...entry, id: id + '-' + index, label, background: paintCss(colorOf(bot ?? { id: entry.owner })) }
  })
  const notes = history ? unsentPlanNotes(detail.plans ?? [], detail.rounds ?? [], entries, history.planDispatchFailures ?? [], roster) : []
  const noteIcon = note => h(HandoffContext, { key: note.version, note, onPlan: selectPlan })
  return h('section', { 'aria-label': t('Task handoffs') },
    detail.title && h('div', { className: 'bt-task-detail-name' }, h('h2', null, detail.title),
      h(CopyTaskText, { text: detail.title, label: t('Copy task name') })),
    h(TaskExecutionStatus, { detail, onAnswer }),
    h(TaskPlans, { plans: detail.plans, roster, version: planVersion, onSelect: selectPlan }),
    h(ProjectQuestionHistory, { questions: detail.questions, roster }),
    h('h3', { className: 'bt-section-title' }, t('Task handoffs'), h(HandoffContext, { help: true, note: { description: Object.entries(TASK_HANDOFF_TYPES).map(([label, description]) => t(label) + ': ' + t(description)).join('\n\n') + '\n\n' + t('Sent, delivered and started are different events. Missing timestamps are not inferred.') } })),
    notes.filter(note => !note.after).map(noteIcon),
    !history && h('small', { role: 'status' }, t('Loading message history…')),
    history?.incomplete && h('small', { role: 'status' }, t('Some session history is unavailable.')),
    entries.length ? h('div', { className: 'bt-handoff-bar' },
      entries.map(entry => h('button', { key: entry.key, type: 'button', style: { background: entry.background },
        title: entry.label, 'aria-label': entry.label, 'aria-controls': entry.id, 'data-retry': Boolean(entry.reason),
        onClick: () => setReveal({ key: entry.key }) })))
      : history && h('p', { className: 'bt-empty' }, t('No Bot handoffs recorded.')),
    entries.map(entry => h(HandoffRow, { key: entry.key, entry, onPlan: selectPlan, reveal: reveal?.key === entry.key ? reveal : null,
      explanationVersion: roster?.prefs?.taskExplanationPrompt,
      explain: messageKey => call('task-explanation', { roomId, taskId, messageKey, language: language() }) },
      h('summary', null, h('span', { className: 'bt-handoff-dot', style: { background: entry.background } }), entry.label, h(HandoffContext, { edge: entry.incoming, onPlan: selectPlan }),
        notes.filter(note => note.after === entry.key).map(noteIcon),
        Number.isFinite(entry.at) && h('time', { title: [t('Sent') + ': ' + (Number.isFinite(entry.incoming.sentAt) ? new Date(entry.incoming.sentAt).toLocaleString() : t('Not recorded')), t('Delivered') + ': ' + (Number.isFinite(entry.incoming.deliveredAt) ? new Date(entry.incoming.deliveredAt).toLocaleString() : t('Not recorded')), t('Started') + ': ' + (Number.isFinite(entry.incoming.startedAt) ? new Date(entry.incoming.startedAt).toLocaleString() : t('Not recorded'))].join('\n') }, new Date(entry.at).toLocaleString())))))
}
