import { createElement as h } from 'react'
import { t } from './i18n.js'

const stages = ['requirements', 'development', 'testing', 'integration', 'overall']
const stageLabels = {
  requirements: 'Requirements', development: 'Development', testing: 'Testing', integration: 'Git integration', overall: 'Overall',
}
const states = {
  pending: 'Pending', running: 'In progress', blocked: 'Blocked', failed: 'Failed', completed: 'Completed', stale: 'Stale', not_applicable: 'Not applicable',
}
const todoStates = {
  pending: 'Pending', assigned: 'Assigned', running: 'In progress', submitted: 'Submitted', completed: 'Completed',
  not_applicable: 'Not applicable', cancelled: 'Cancelled', stale: 'Stale', blocked: 'Blocked', failed: 'Failed',
}
const issueStates = { open: 'Open issue', decided: 'Decision recorded', waiting: 'Waiting on a decision', resolved: 'Resolved' }

function stateLabel(state, labels = states) {
  return t(labels[state] ?? state ?? 'Pending')
}

function ownerName(roster, id) {
  return roster?.byId?.[id]?.name ?? id ?? t('Unassigned')
}

function evidence(value) {
  if (!value) return null
  if (Array.isArray(value)) return value.filter(Boolean).join(', ')
  return typeof value === 'string' ? value : null
}

function nextAction(action) {
  switch (action?.kind) {
    case 'assistant_resolution': return t('Assistant coordination is required')
    case 'publish_requirements': return t('Assistant must publish requirements v2')
    case 'dispatch': return t('Assistant must dispatch the ready work')
    case 'await_human_acceptance': return t('Awaiting user final acceptance')
    case 'await_receipt': return t('Awaiting a formal delivery receipt')
    case 'complete': return t('All required lifecycle stages are complete')
    case 'none': return t('No further lifecycle action')
    default: return null
  }
}

function StageRows({ values }) {
  return h('ol', { className: 'bt-lifecycle-stages' }, stages.map(stage => {
    const value = values?.[stage] ?? { state: 'pending' }
    const detail = value.reason ?? value.waitingFor ?? value.terminal
    return h('li', { key: stage, 'data-state': value.state ?? 'pending' },
      h('span', { className: 'bt-lifecycle-stage-name' }, t(stageLabels[stage])),
      h('span', { className: 'bt-lifecycle-state' }, stateLabel(value.state)),
      detail ? h('small', { className: 'bt-lifecycle-detail' }, detail) : null)
  }))
}

function TodoRows({ todos, roster }) {
  if (!todos?.length) return h('p', { className: 'bt-empty' }, t('No work items are planned yet.'))
  return h('ol', { className: 'bt-lifecycle-todos' }, todos.map(todo => {
    const proof = evidence(todo.evidence ?? todo.receiptIds ?? todo.receiptId)
    return h('li', { key: todo.itemId, 'data-status': todo.status ?? 'pending' },
      h('span', { className: 'bt-lifecycle-todo-title' }, todo.title ?? todo.itemId),
      h('span', { className: 'bt-lifecycle-todo-meta' },
        h('span', null, t(stageLabels[todo.stage] ?? todo.stage ?? 'Development')),
        h('span', null, t('Owner: {owner}', { owner: ownerName(roster, todo.ownerId) })),
        h('span', null, stateLabel(todo.status, todoStates)),
        Number.isSafeInteger(todo.round) ? h('span', null, t('Round {round}', { round: todo.round })) : null),
      proof ? h('small', { className: 'bt-lifecycle-evidence' }, t('Evidence: {evidence}', { evidence: proof })) : null,
      todo.waitingFor ? h('small', { className: 'bt-lifecycle-detail' }, todo.waitingFor) : null)
  }))
}

function IssueRows({ issues, roster }) {
  const current = issues?.filter(issue => issue.state !== 'resolved') ?? []
  if (!current.length) return null
  return h('section', { className: 'bt-lifecycle-issues', 'aria-label': t('Assistant coordination') },
    h('h4', null, t('Assistant coordination')),
    h('ol', null, current.map(issue => h('li', { key: issue.id, 'data-state': issue.state ?? 'open' },
      h('span', { className: 'bt-lifecycle-state' }, stateLabel(issue.state, issueStates)),
      h('span', null, issue.reason ?? issue.id),
      issue.coordinatorId ? h('small', null, t('Coordinator: {owner}', { owner: ownerName(roster, issue.coordinatorId) })) : null,
      issue.waitingFor ? h('small', null, t('Waiting for: {value}', { value: issue.waitingFor })) : null,
      evidence(issue.evidence) ? h('small', { className: 'bt-lifecycle-evidence' }, t('Evidence: {evidence}', { evidence: evidence(issue.evidence) })) : null))))
}

// This component renders only the server-provided lifecycle view. It does not
// derive completion, send actions, or expose a client-side done control.
export function TaskLifecycle({ detail, roster }) {
  if (!detail?.stages) return null
  const action = nextAction(detail.nextAction)
  return h('section', { className: 'bt-task-lifecycle', 'aria-label': t('Task lifecycle') },
    h('h3', { className: 'bt-section-title' }, t('Task lifecycle')),
    Number.isSafeInteger(detail.requirementsVersion) ? h('p', { className: 'bt-lifecycle-version' }, t('Requirements v{version}', { version: detail.requirementsVersion })) : null,
    h(StageRows, { values: detail.stages }),
    h('details', { className: 'bt-lifecycle-todo-details' },
      h('summary', null, t('Work items ({count})', { count: detail.todos?.length ?? 0 })),
      h(TodoRows, { todos: detail.todos, roster })),
    h(IssueRows, { issues: detail.issues, roster }),
    action ? h('p', { className: 'bt-lifecycle-next-action' }, h('strong', null, t('Next action')), ': ', action) : null)
}
