export const TASK_HANDOFF_TYPES = {
  'User request': 'A user requirement or supplement; it does not create an execution round by itself.',
  'Management handoff': 'The group admin hands the original requirement to the task coordinator.',
  Dispatch: 'A saved work item and round are assigned to their executor.',
  'Execution supplement': 'Information added to an existing execution; no second result is required.',
  'Coordination request': 'A request to check facts or make a concrete coordination decision.',
  'Result return': 'The formal result of a work item, with its saved outcome.',
  'Ordinary reply': 'An answer to a message; it does not complete a project work item.',
  'Silent note': 'Information is saved without starting a new model turn.',
  'Control notice': 'A pause or cancellation notice; actual stopping requires separate evidence.',
  'User question': 'A saved question on this task that the user can answer.',
  'User answer': 'A saved answer to that question; it does not grant new permissions.',
}

export function recordedHandoffType(record) {
  if (Object.hasOwn(TASK_HANDOFF_TYPES, record.handoffType)) return record.handoffType
  if (record.silent) return 'Silent note'
  if (record.controlNotice) return 'Control notice'
  if (record.protocolReturn) return 'Result return'
  if (record.role === 'reply') return 'Ordinary reply'
}
