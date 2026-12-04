// Pure projections shared by lifecycle, questions and dispatch.  The original
// answer, current requirement contract and issue decisions remain authoritative.
export const taskPlanItemId = (card, plan, node) => card.planItemLinks?.[plan.version + ':' + node.no] ?? plan.version + ':' + node.no

export const allProjectQuestions = card => card.questions?.length ? card.questions : card.clarification ? [{ id: 'legacy', question: card.clarification, nodes: [], options: [] }] : []

export function questionItemIds(card, question, fallbackVersion) {
  if (question.itemIds) return question.itemIds
  const version = question.version ?? fallbackVersion ?? (card.plans?.length === 1 ? card.plans[0].version : undefined)
  const plan = card.plans?.find(item => item.version === version)
  return (question.nodes ?? []).flatMap(no => {
    const node = plan?.nodes.find(item => item.no === no)
    return node ? [taskPlanItemId(card, plan, node)] : []
  })
}

function applies(card, question, candidate) {
  if (!(question.nodes?.length || question.itemIds?.length)) return true
  const ids = questionItemIds(card, question)
  return !ids.length || !candidate || ids.includes(candidate.itemId)
}

export function questionState(card, question, { requirements = card.lifecycle?.requirements, planVersion = card.plans?.at(-1)?.version } = {}) {
  if (question.withdrawnAt) return 'withdrawn'
  if (!question.answer) return 'awaiting_input'
  if (!card.lifecycle) return 'applied'
  if (requirements?.questionIds?.includes(question.id)) return 'applied'
  const adopted = card.lifecycle.issues?.some(issue => issue.decisions?.some(decision => decision.questionIds?.includes(question.id) &&
    decision.requirementsVersion === requirements?.version && decision.planVersion === planVersion))
  return adopted ? 'applied' : 'answer_not_applied'
}

// Preserve the old runtime's completed fact, without inventing answer adoption.
// This exception is only for completion projection, never for a new action.
export function hasHistoricalAnswerCompletion(card) {
  const lifecycle = card.lifecycle, requirements = lifecycle?.requirements
  if (lifecycle?.stages?.overall?.state !== 'completed' || !Number.isFinite(requirements?.submittedAt) ||
      requirements.executionPlan?.version !== card.plans?.at(-1)?.version) return false
  return allProjectQuestions(card).every(question => question.withdrawnAt || questionState(card, question) === 'applied' ||
    (!question.requestId && Number.isFinite(question.answer?.at) && question.answer.at <= requirements.submittedAt))
}

export function evaluateTaskReadiness(card, candidate, operation = 'dispatch', options = {}) {
  const reasons = [], questionIds = [], issueIds = []
  const requirements = options.requirements ?? card.lifecycle?.requirements
  const planVersion = options.planVersion ?? card.plans?.at(-1)?.version
  for (const question of allProjectQuestions(card)) {
    if (question.withdrawnAt || !applies(card, question, candidate)) continue
    const state = questionState(card, question, { requirements, planVersion })
    if (state === 'applied') continue
    questionIds.push(question.id)
    reasons.push(state === 'awaiting_input' ? 'AWAITING_INPUT' : 'ANSWER_NOT_APPLIED')
  }
  const blockingIssues = options.checkIssues === false ? [] : card.lifecycle?.issues ?? []
  for (const issue of blockingIssues) {
    if (issue.state === 'resolved' || issue.blocksCompletion === false) continue
    if (operation !== 'publish' && candidate && ((issue.itemId && issue.itemId !== candidate.itemId) || (issue.stage && issue.stage !== candidate.stage))) continue
    issueIds.push(issue.id); reasons.push('BLOCKED_BY_ISSUE')
  }
  if (card.lifecycle?.terminal) reasons.push('TASK_STOPPED')
  return { ready: !reasons.length, reasons: [...new Set(reasons)], questionIds, issueIds,
    requirementsVersion: requirements?.version, planVersion }
}

export function assertQuestionAdoption(card, questionIds, { issue } = {}) {
  if (!Array.isArray(questionIds) || new Set(questionIds).size !== questionIds.length || questionIds.some(id => typeof id !== 'string'))
    throw Object.assign(new Error('Supply distinct questionIds from this card.'), { code: 'TASK_INPUT_INVALID', phase: 'input', commitState: 'not_saved' })
  for (const id of questionIds) {
    const question = allProjectQuestions(card).find(item => item.id === id)
    if (!question?.answer || question.withdrawnAt) throw Object.assign(new Error('Adopt only an answered, current question on this card: ' + id), { code: 'TASK_INPUT_INVALID', phase: 'input', commitState: 'not_saved' })
    const round = Number.isSafeInteger(issue?.round) ? card.rounds?.[issue.round - 1] : undefined
    const plan = round && card.plans?.find(plan => plan.version === round.planNode?.version)
    const node = plan?.nodes?.find(node => node.no === round.planNode.node)
    const itemIds = questionItemIds(card, question, round?.planNode?.version)
    if (question.nodes?.length && !itemIds.length)
      throw Object.assign(new Error('The question work item cannot be uniquely identified.'), { code: 'TASK_INPUT_INVALID', phase: 'input', commitState: 'not_saved' })
    const issueItemId = issue?.itemId ?? round?.lifecycleBinding?.itemId ?? (node && taskPlanItemId(card, plan, node))
    if (issue && itemIds.length && !itemIds.includes(issueItemId))
      throw Object.assign(new Error('This question does not apply to the work item of this issue: ' + id), { code: 'TASK_INPUT_INVALID', phase: 'input', commitState: 'not_saved' })
  }
}

export function readinessError(readiness) {
  return Object.assign(new Error('Task is waiting: ' + readiness.reasons.join(', ') + '. Read the saved questions and issues; do not dispatch or create another issue.'),
    { code: 'TASK_NOT_READY', phase: 'input', commitState: 'not_saved', readiness })
}

export function touchQuestionRevision(card) {
  if (!card.lifecycle) return
  card.lifecycle.revision = (card.lifecycle.revision ?? 0) + 1
  card.lifecycle.updatedAt = Date.now()
}
