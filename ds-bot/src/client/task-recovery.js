import { createElement as h } from 'react'
import { t } from './i18n.js'

export function recoveryStatusLabel(card) {
  return card.status === 'blocked' && card.recovery?.state === 'working' ? t('Blocked · resolution in progress') : undefined
}

export function TaskRecoveryProgress({ recovery, roster, compact = false }) {
  if (!recovery) return null
  const owner = roster?.byId?.[recovery.ownerId]?.name
  const work = [recovery.workRef, owner].filter(Boolean).join(' · ')
  return h(compact ? 'span' : 'div', { className: compact ? 'bt-project-meta' : 'bt-task-blocker', 'data-recovery-state': recovery.state },
    h('span', null, t(recovery.state === 'working' ? 'Support work is resolving the blocker' : 'Waiting for blocker resolution'), work ? ': ' + work : ''),
    !compact && recovery.waitingFor && h('p', null, t('Waiting for'), ': ', recovery.waitingFor),
    !compact && !recovery.functionStarted && h('p', null, t('The original task has not started. Support work does not complete the requested feature.')))
}
