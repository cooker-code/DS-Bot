import { createElement as h, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { QuestionView } from './questions.js'
import { createSource } from './sources.js'
import { call } from './api.js'
import { sendsOnEnter } from './enter-key.js'
import { t } from './i18n.js'

const focusTarget = createSource(null)
export function focusProjectQuestion(roomId, taskId) { focusTarget.set({ roomId, taskId, at: Date.now() }) }

export function ProjectQuestionDock({ sessionId, useRoster }) {
  const roster = useRoster(value => value)
  const room = roster.roomsById?.[sessionId]
  const target = useSyncExternalStore(focusTarget.subscribe, focusTarget.getSnapshot)
  const [selected, select] = useState(null)
  const [hidden, hide] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState([])
  const lock = useRef(false)
  const panel = useRef(null)
  const drafts = useRef(new Map())
  const knownQuestions = useRef(new Set())
  const pending = (room?.projectCards ?? []).flatMap(card => (card.questions ?? []).filter(question => !question.answer && !question.withdrawnAt && !saved.includes(question.id)).map(question => ({ card, question })))
  const current = pending.find(item => item.card.taskId === selected) ?? pending[0]
  useEffect(() => { select(null); hide(false); setSaved([]); setError(''); drafts.current.clear(); knownQuestions.current.clear() }, [sessionId])
  const pendingIds = pending.map(item => item.question.id).join(',')
  useEffect(() => {
    if (pending.some(item => !knownQuestions.current.has(item.question.id))) hide(false)
    for (const item of pending) knownQuestions.current.add(item.question.id)
  }, [pendingIds])
  useEffect(() => {
    if (!target || target.roomId !== room?.id) return
    select(target.taskId); hide(false); setError('')
    requestAnimationFrame(() => { panel.current?.scrollIntoView({ block: 'nearest' }); panel.current?.querySelector('button,textarea')?.focus() })
  }, [target])
  if (!room) return null
  if (!current) {
    const last = room.projectCards?.flatMap(card => card.questions ?? []).find(question => question.id === saved.at(-1))
    return last ? h('div', { className: 'bt-q-dock bt-project-question-head', role: 'status' },
      h('span', null, t(last.handling === 'applied' ? 'Answer applied to this task' : last.answer?.deliveredAt ? 'Answer delivered to the task coordinator' : 'Answer saved; delivery pending')),
      h('button', { type: 'button', className: 'bt-mini', onClick: () => setSaved([]) }, t('Close'))) : null
  }
  const { card, question } = current
  const previousDraft = drafts.current.get(question.supersedesQuestionId)
  const ownQuestions = card.questions.filter(item => !item.withdrawnAt)
  const answer = async value => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try {
      await call('answer-project-question', { roomId: room.id, taskId: card.taskId, questionId: question.id, answer: value })
      setSaved(ids => [...ids, question.id])
    } catch (failure) { setError(failure.message) }
    finally { lock.current = false; setBusy(false) }
  }
  return h('div', { className: 'bt-q-dock', ref: panel },
    hidden ? h('button', { type: 'button', className: 'bt-soft', onClick: () => hide(false) }, t('{count} questions need your answer', { count: pending.length })) : h('div', null,
      h('div', { className: 'bt-project-question-head' },
        h('span', { className: 'bt-project-question-title' }, card.title),
        h('span', null, t('Question {current} of {total}', { current: ownQuestions.findIndex(item => item.id === question.id) + 1, total: ownQuestions.length }))),
      h(QuestionView, { key: question.id, question, onAnswer: answer, draft: drafts.current.get(question.id), onDraftChange: value => drafts.current.set(question.id, value), onDismiss: () => hide(true), busy, ownAnswer: true, raised: true, enterToSend: sendsOnEnter(roster.prefs) }),
      previousDraft?.custom && h('details', null, h('summary', null, t('Draft for the previous question')), h('p', null, previousDraft.custom)),
      h('p', { className: 'bt-project-question-head' }, t('Received by {name}; the task coordinator continues the work.', { name: roster.byId?.[room.projectAssistantId ?? room.admin]?.name ?? t('Group admin') })),
      error && h('p', { role: 'alert' }, error)))
}

export function ProjectQuestionHistory({ questions = [], roster }) {
  if (!questions.length) return null
  return h('details', { className: 'bt-project-question-history' }, h('summary', null, t('Questions and answers')),
    h('ol', null, questions.map(question => h('li', { key: question.id },
      h('strong', null, question.question),
      h('p', null, t('Asked by {name}', { name: roster.byId?.[question.askedBy]?.name ?? t('Not recorded') })),
      h('p', null, question.answer?.text ?? t(question.withdrawnAt ? 'Superseded question' : 'Waiting for your answer')),
      question.answer && h('small', { role: 'status' }, question.waitingFor?.length ? t('Answer applied; waiting for {condition}', { condition: question.waitingFor.join('; ') }) : t(question.handling === 'applied' ? 'Answer applied to this task' : 'Answer saved; awaiting coordinator review')),
      question.answer && question.handling !== 'applied' && !question.answer.deliveredAt && h('small', { role: 'status' }, t('Answer saved; delivery pending')),
      question.answer?.error && h('p', { role: 'alert' }, question.answer.error)))))
}
