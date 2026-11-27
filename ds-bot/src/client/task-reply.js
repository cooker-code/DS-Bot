import { createElement as h, useId, useLayoutEffect, useRef, useState } from 'react'
import { call } from './api.js'
import { GoalIcon, PeopleIcon } from './icons.js'
import { t } from './i18n.js'

// The shell's composer chain hides its fallback without losing drafts or files.
export function installTaskReplyComposer({ shadow, ui, inject, priority }) {
  let current
  let dispose
  const refresh = () => {
    const reply = ui.getSnapshot().taskReply
    if (reply === current) return
    dispose?.()
    current = reply
    dispose = reply ? shadow('conversation.composer', {
      priority, inject,
      select: owner => owner.sessionId === reply.sessionId && !owner.pendingInteraction ? reply : null,
    }, TaskReplyComposer) : undefined
  }
  const unsubscribe = ui.subscribe(refresh)
  try { refresh() } catch (error) { unsubscribe(); throw error }
  return () => { unsubscribe(); dispose?.() }
}

export function TaskReplyComposer({ matched, useRoster, actions }) {
  const room = useRoster(state => state.roomsById[matched.sessionId])
  if (!room) return null
  return h(TaskReply, { key: room.id, room, close: () => actions.closeTaskReply(matched) })
}

export function TaskReply({ room, initialId, close }) {
  const [id, select] = useState(initialId ?? '')
  const [choosing, choose] = useState(!initialId)
  const [text, write] = useState('')
  const [busy, pending] = useState(false)
  const [error, fail] = useState('')
  const [requestId, setRequestId] = useState(() => crypto.randomUUID())
  const sending = useRef(false)
  const form = useRef(null)
  const editor = useRef(null)
  const picker = useRef(null)
  const fieldId = useId()
  const card = (room.projectCards ?? []).find(item => item.taskId === id)
  useLayoutEffect(() => {
    if (choosing) picker.current?.focus()
    else editor.current?.focus()
  }, [choosing])
  const done = () => {
    const seat = form.current?.closest('[data-composer-seat]')
    close()
    requestAnimationFrame(() => {
      const input = seat?.querySelector('[data-composer-input][contenteditable=true]')
      if (input?.getClientRects().length) input.focus()
    })
  }
  const submit = async event => {
    event.preventDefault()
    if (sending.current || choosing || !card || !text.trim()) return
    sending.current = true
    pending(true)
    fail('')
    try {
      await call('continue-project-task', { roomId: room.id, taskId: id, text, requestId })
      done()
    } catch (failure) { fail(failure.message) }
    finally { sending.current = false; pending(false) }
  }
  return h('div', { className: 'bt-task-reply-wrap' }, h('form', {
    ref: form, className: 'bt-task-reply', onSubmit: submit, 'aria-label': t('Add task update'), 'aria-busy': busy,
    onKeyDown: event => {
      if (event.nativeEvent.isComposing) return
      if (event.key === 'Escape' && !sending.current) {
        event.preventDefault()
        event.stopPropagation()
        if (choosing && card) choose(false)
        else done()
      }
      if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        void submit(event)
      }
    },
  },
  h('div', { className: 'bt-task-reply-head' },
    h('h2', null, h(GoalIcon), t('Add task update')),
    h('span', { className: 'bt-task-reply-room' }, h(PeopleIcon), room.name)),
  h('div', { className: 'bt-task-reply-task' },
    choosing || !card ? h('label', { className: 'bt-field' }, t('Link task'),
      h('select', { ref: picker, className: 'bt-select', value: id, disabled: busy,
        onChange: event => { select(event.target.value); choose(false); fail(''); setRequestId(crypto.randomUUID()) } },
      h('option', { value: '', disabled: true }, t('Choose a task')),
      (room.projectCards ?? []).map(item => h('option', { key: item.taskId, value: item.taskId }, item.title + ' · ' + item.taskId.slice(-8)))))
      : h('div', { className: 'bt-task-reply-selection' },
        h('div', { className: 'bt-task-reply-copy' }, h('span', { className: 'bt-task-reply-label' }, t('Link task')),
          h('p', null, card.title), h('code', null, card.taskId.slice(-8))),
        h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: () => choose(true) }, t('Change linked task')))),
  h('label', { className: 'bt-task-reply-label', htmlFor: fieldId }, t('Task update')),
  h('textarea', { ref: editor, id: fieldId, className: 'bt-task-reply-input', placeholder: t('Add requirements, changes or feedback…'),
    value: text, disabled: busy, rows: 4,
    onChange: event => { write(event.target.value); setRequestId(crypto.randomUUID()) } }),
  error ? h('div', { className: 'bt-error', role: 'alert' }, error) : null,
  h('div', { className: 'bt-task-reply-foot' },
    h('span', { className: 'bt-task-reply-shortcut' }, t('Ctrl / ⌘ + Enter to send')),
    h('div', { className: 'bt-task-reply-actions' },
      h('button', { type: 'button', className: 'bt-soft', disabled: busy, onClick: done }, t('Cancel')),
      h('button', { type: 'submit', className: 'bt-send', disabled: busy || choosing || !card || !text.trim() }, t('Send update'))))))
}

export const TASK_REPLY_CSS = `
.bt-task-reply-wrap{width:100%;box-sizing:border-box;padding:0 11px 13px 16px;color:var(--bt-ink);font-family:var(--bt-font)}
.bt-task-reply{width:100%;max-width:992px;min-width:0;box-sizing:border-box;padding:20px;border:1px solid var(--bt-line);border-radius:18px;background:var(--bt-card)}
.bt-task-reply-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px}
.bt-task-reply-head h2{display:flex;align-items:center;gap:8px;margin:0;font-size:15px;font-weight:600;line-height:20px}
.bt-task-reply-head svg{width:16px;height:16px;flex:none}
.bt-task-reply-room{display:flex;align-items:center;gap:6px;min-width:0;overflow-wrap:anywhere;font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-task-reply-task{padding-bottom:16px;margin-bottom:16px;border-bottom:1px solid var(--bt-line)}
.bt-task-reply-task .bt-field{margin:0}
.bt-task-reply-task .bt-select{width:100%;min-width:0;box-sizing:border-box}
.bt-task-reply-selection{display:flex;align-items:flex-start;gap:12px}
.bt-task-reply-copy{flex:1;min-width:0}
.bt-task-reply-label{display:block;margin-bottom:6px;font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-task-reply-copy p{margin:0;font-size:14px;line-height:22px;overflow-wrap:anywhere}
.bt-task-reply-copy code{display:block;margin-top:6px;font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-task-reply-selection .bt-mini{min-height:28px}
.bt-task-reply-input{display:block;width:100%;min-height:112px;max-height:240px;box-sizing:border-box;padding:4px 0;resize:vertical;border:0;border-radius:4px;background:var(--bt-card);color:var(--bt-ink);font-family:inherit;font-size:14px;line-height:22px}
.bt-task-reply-input::placeholder{color:var(--bt-ink-3)}
.bt-task-reply-input:focus-visible{outline:2px solid var(--bt-accent);outline-offset:2px}
.bt-task-reply-foot{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-top:12px}
.bt-task-reply-shortcut{font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-task-reply-actions{display:flex;align-items:center;gap:8px;margin-left:auto}
.bt-task-reply-actions .bt-send{height:36px}
@media(max-width:640px){.bt-task-reply{padding:16px}.bt-task-reply-head{flex-wrap:wrap}.bt-task-reply-shortcut{display:none}}
`
