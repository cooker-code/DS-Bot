import { createElement as h } from 'react'
import { TASK_STATUS } from './task-board.js'
import { t } from './i18n.js'
import { recoveryStatusLabel, TaskRecoveryProgress } from './task-recovery.js'

export function TaskExecutionStatus({ detail, onAnswer }) {
  const nodes = detail.plans?.at(-1)?.nodes ?? []
  const blocked = nodes.filter(node => ['blocked', 'failed'].includes(node.status)).map(node => ({
    key: node.no, title: node.title, block: detail.rounds?.[node.round - 1]?.planNode?.block,
    contextGap: node.contextGap,
  }))
  const elapsed = detail.timing?.firstStartedAt - detail.timing?.receivedAt
  return h('div', { className: 'bt-task-execution-status', 'data-status': detail.status, role: 'status' },
    TASK_STATUS[detail.status] && h('strong', null, recoveryStatusLabel(detail) ?? t(TASK_STATUS[detail.status])),
    detail.recovery?.workId && h(TaskRecoveryProgress, { recovery: detail.recovery }),
    (detail.issues ?? []).filter(issue => issue.state !== 'resolved' && !blocked.some(item => item.block?.reason === issue.reason)).map(issue => h('div', { key: issue.id, className: 'bt-task-blocker' },
      h('strong', null, issue.reason), issue.waitingFor && h('p', null, t('Waiting for'), ': ', issue.waitingFor))),
    detail.timing && h('small', null, Number.isFinite(elapsed) && elapsed >= 0 ? t('First start after intake: {minutes}m {seconds}s', { minutes: Math.floor(elapsed / 60000), seconds: Math.floor(elapsed / 1000) % 60 }) : t('First start time not recorded')),
    detail.clarification && h('button', { type: 'button', className: 'bt-mini', onClick: onAnswer }, t('{count} questions need your answer', { count: detail.questions?.filter(question => !question.answer && !question.withdrawnAt).length || 1 })),
    blocked.map(({ key, title, block, contextGap }) => h('div', { key, className: 'bt-task-blocker' },
      h('strong', null, title),
      (block?.reason || contextGap) && h('p', null, block?.reason || contextGap),
      block?.waitingFor && h('p', null, t('Waiting for'), ': ', block.waitingFor))))
}
