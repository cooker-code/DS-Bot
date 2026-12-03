export function taskInputError(message, code = 'TASK_INPUT_INVALID') {
  return Object.assign(new Error(message), { code, phase: 'input', commitState: 'not_saved' })
}

export function taskBusinessError(message, kind) {
  return Object.assign(new Error(message), { code: 'TASK_BUSINESS_BLOCKED', businessKind: kind, phase: 'input', commitState: 'not_saved' })
}

export const taskCheckpointParameters = {
  completed: { type: 'string', description: 'Ordinary checkpoint: completed work and observed evidence, with remaining. Also available for block/recovery where specified; independent validation uses named checks.' },
  remaining: { type: 'string', description: 'Ordinary checkpoint: remaining work, with completed. Also required for resume/takeover of remaining work; do not mix with named validation checks.' },
  checking: { type: 'string', description: 'Independent validation checkpoint only, when the host reports round.validation: the named check in progress. Ordinary investigation uses completed/remaining.' },
  passedCheck: { type: 'string', description: 'Independent validation checkpoint only: a named passed check with observed evidence. Ordinary investigation uses completed/remaining.' },
  checksComplete: { type: 'boolean', description: 'Independent validation checkpoint only: all recorded acceptance checks passed; cleanup is pending. Never use for an ordinary investigation.' },
  cleanupEvidence: { type: 'string', description: 'Independent validation checkpoint or submit only: actual cleanup evidence after recorded checks pass. Never use for ordinary progress or as a substitute for test evidence.' },
}

const validationFields = ['checking', 'passedCheck', 'checksComplete', 'cleanupEvidence']
export function taskActionContext(card, round) {
  const validation = Boolean(round?.validation)
  return { taskId: card.id, lifecycleRevision: card.lifecycle?.revision,
    ...(round ? { checkpoint: { mode: validation ? 'independent_validation' : 'ordinary',
      fields: validation ? ['checking', 'passedCheck', 'evidence', 'checksComplete', 'cleanupEvidence'] : ['completed', 'remaining', 'artifact'],
      example: validation ? { action: 'checkpoint', checking: 'Named acceptance check' } : { action: 'checkpoint', completed: 'Observed facts and finished work', remaining: 'Next checks' } } } : {}),
    clarification: { action: 'clarify', questionOperation: 'append', questions: [{ question: 'The specific missing user decision' }] },
    questionIdentity: 'The host binds a native tool call ID when available. Otherwise supply a unique questionRequestId for each new question request; reuse its saved identity unchanged on retries. Read the original question before retrying an unknown outcome.',
    correction: 'For a rejected, not_saved call, correct once using this contract. If it still fails, report one issue with both diagnostics. Never repeat a saved operation; read back an unknown outcome.' }
}

export function validateTaskAction(args, card, round) {
  if (!['checkpoint', 'submit'].includes(args.action)) {
    if (validationFields.some(key => args[key] !== undefined)) throw taskInputError('Named validation fields are only accepted by validation checkpoint and the designated testing submit contract.')
    return
  }
  const usage = taskActionContext(card, round).checkpoint ?? { mode: 'unbound', instruction: 'Read the original execution round first.' }
  if (args.action === 'submit') {
    const stage = round?.lifecycleBinding?.stage ?? card.plans?.find(plan => plan.version === round?.planNode?.version)?.nodes[round?.planNode?.node - 1]?.stage
    if (['checking', 'passedCheck', 'checksComplete'].some(key => args[key] !== undefined) ||
        (args.cleanupEvidence !== undefined && !round?.validation && stage !== 'testing'))
      throw taskInputError('Named checks belong to independent validation checkpoint. cleanupEvidence requires a validation or designated testing receipt; ordinary submit uses result. Current usage: ' + JSON.stringify(usage))
    return
  }
  if (!round?.validation && validationFields.some(key => args[key] !== undefined))
    throw taskInputError('This is an ordinary progress round. Use completed and remaining; named validation fields require round.validation. Current usage: ' + JSON.stringify(usage))
  if (round?.validation && ['completed', 'remaining'].some(key => args[key] !== undefined))
    throw taskInputError('This is a read-only independent validation round. Use named checking/passedCheck with evidence, not completed/remaining. Current usage: ' + JSON.stringify(usage))
  if (!round?.validation && ['completed', 'remaining'].some(key => typeof args[key] !== 'string' || !args[key].trim()))
    throw taskInputError('Ordinary checkpoint requires completed and remaining. Current usage: ' + JSON.stringify(usage))
}

export const localTaskErrorCodes = new Set(['TASK_SOURCE_ALREADY_ACCEPTED', 'TASK_INPUT_INVALID', 'TASK_CONTEXT_CONFLICT', 'TASK_REVISION_CONFLICT', 'TASK_NOT_READY', 'TASK_COMMIT_UNKNOWN', 'TASK_WRITE_UNAVAILABLE', 'GROUP_CONTEXT_REQUIRED', 'GROUP_CONTEXT_MISMATCH', 'NOT_GROUP_MEMBER', 'TASK_ROLE_REQUIRED', 'TASK_ASSISTANT_INVALID', 'TASK_MANAGEMENT_DISABLED', 'bot/invalid', 'bot/stale'])

export async function saveTaskMutation(rt, options) {
  let rejected = false, started = false
  try {
    return await rt.save({ ...options, mutate() {
      started = true
      try { return options.mutate() }
      catch (error) { rejected = true; error.commitState = 'not_saved'; error.phase ??= 'input'; throw error }
    } })
  } catch (error) {
    if (!started) Object.assign(error, { code: 'TASK_WRITE_UNAVAILABLE', phase: 'commit', commitState: 'not_saved' })
    else if (!rejected) {
      Object.assign(error, { code: 'TASK_COMMIT_UNKNOWN', phase: 'commit', commitState: 'unknown' })
      error.message = 'Task save outcome is unknown. Read the original task and request before retrying. ' + error.message
    }
    throw error
  }
}


export function taskContractsView(card, boundRound) {
  if (boundRound) return { ...taskActionContext(card, boundRound), round: card.rounds.indexOf(boundRound) + 1 }
  return { ...taskActionContext(card), rounds: (card.rounds ?? []).map((round, index) => ({ ...taskActionContext(card, round), round: index + 1, dispatchId: round.dispatchId })) }
}
