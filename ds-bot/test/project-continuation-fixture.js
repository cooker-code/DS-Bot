export function startedContinuationFixture() {
  const round = { ownerId: 'dev', dispatchId: 'dispatch', executionSession: 'exec', sessionBindingId: 'binding', startedAt: 10,
    startReceipt: { dispatchId: 'dispatch', sessionId: 'exec', startedAt: 10 },
    planNode: { version: 2, node: 1, session: 'exec', checkpointAt: 20, completed: 'Read original worktree.', remaining: 'Implement the requested change.',
      block: { at: 21, cause: 'reported', by: 'dev', reason: 'task context too large' } } }
  const card = { id: 'task', rounds: [round], plans: [{ version: 2, nodes: [{ no: 1, itemId: '2:1', ownerId: 'dev', stage: 'development', status: 'blocked', dependsOn: [] }] }], taskSessions: { binding: { botId: 'dev', purpose: 'execution', workId: 'dispatch', phase: 'ready', sessionId: 'exec', contextFailure: { reason: 'too large' } } },
    lifecycle: { schemaVersion: 1, revision: 7, requirements: { version: 2, executionPlan: { version: 2 } }, policy: { completionPolicy: { development: { required: true }, testing: { required: false, reason: 'not applicable' }, integration: { required: false, reason: 'not applicable' } }, humanAcceptanceRequired: false }, stages: { requirements: { state: 'completed' }, development: { state: 'blocked' }, testing: { state: 'not_applicable' }, integration: { state: 'not_applicable' }, overall: { state: 'blocked' } }, receipts: [], deliveries: { execution: { id: 'execution', kind: 'execution', round: 1, dispatchId: 'dispatch', ownerId: 'dev', state: 'sent' } },
      formalResults: { 'formal-result:dispatch': { id: 'formal-result:dispatch', dispatchId: 'dispatch', state: 'settled', text: 'blocked', issueIds: ['execution'] } },
      issues: [{ id: 'context', kind: 'task_context', evidence: 'binding', state: 'waiting' }, { id: 'execution', kind: 'execution', round: 1, evidence: 'dispatch', state: 'waiting' }] } }
  round.deliveryReceipt = { dispatchId: 'dispatch', sessionId: 'exec', receivedAt: 5, confirmedAt: 6, basis: 'session_flush' }
  const room = { id: 'room', admin: 'assistant', projectAssistantId: 'assistant' }
  const rt = { live: new Map(), resolveAgent: async () => ({ status: 'idle', inbox: { nextTurn: [], nextStep: [] } }) }
  const args = { action: 'resume', continueStarted: true, taskId: 'task', roomId: 'room', version: 2, node: 1, round: 1, ownerId: 'dev', reason: 'Persisted checkpoint and original task context were verified.' }
  return { card, room, rt, args }
}
