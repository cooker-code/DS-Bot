// The user appoints a coordinator for this room only. The group admin keeps intake.
export function assistantId(room) {
  const id = room?.projectAssistantId
  return id && room.admin && id !== room.admin && room.members.includes(id) ? id : undefined
}

export const requiresTaskAssistant = (room, card) => Array.isArray(room?.memberRoles) || Boolean(card?.lifecycle) || Object.values(room?.projectCards ?? {}).some(task => task.lifecycle)

export function runsProject(rt, room, actor, card) {
  const assistant = assistantId(room)
  if (room?.unresolvedTaskAssistant || (room?.projectAssistantId && !assistant)) return false
  if (!assistant && requiresTaskAssistant(room, card)) return false
  return assistant ? actor === assistant : rt.isAdminOf(room, actor)
}

export function decidesGitWorkspace(rt, room, actor) {
  if (room.unresolvedTaskAssistant) return false
  if (!assistantId(room) && requiresTaskAssistant(room)) return false
  return room.projectAssistantId ? actor === assistantId(room) : rt.isMain(actor)
}

export function stageMissingTaskAssistant(rt, room, card) {
  if (!card?.lifecycle || card.lifecycle.terminal || card.lifecycle.stages.overall.state === 'completed' || assistantId(room) ||
      card.lifecycle.issues.some(issue => issue.kind === 'assistant_missing' && issue.state !== 'resolved')) return
  rt.recordLifecycleIssue(room, card, { kind: 'assistant_missing', stage: 'requirements',
    reason: 'No task assistant is appointed for this task.', evidence: 'The administrator receives original requests and cannot also coordinate the task.',
    waitingFor: 'Appoint a different group member as task assistant in group settings, then continue the original task.' }, 'system')
}

export async function projectNotice(rt, room, toId, scope, event, text, attachments = {}, details) {
  const card = room.projectCards?.[scope.taskId]
  if (toId === room.admin && card?.managementReception && card.managementReception.adminId !== toId)
    await rt.taskReceptionSession(room, card, toId)
  const appointment = toId === room.admin ? card?.managementReception?.id : undefined
  const key = rt.requestIdentity({ caller: toId, context: 'project-coordination:' + room.id + (appointment ? ':' + appointment : ''),
    name: event, payload: { event, details } })
  const result = await rt.admitRequest(key, async () => rt.deliver({
    ...scope, roomId: room.id, toId, exchangeId: event,
    sessionId: await rt.taskReceptionSession?.(room, card, toId) ??
      await rt.taskCoordinationSession?.(room, card, toId) ?? await rt.memberSession(room, toId), role: 'request', audience: 'user',
    recordExchange: false, text, ...attachments,
    ...(typeof details === 'string' ? { handoffText: details } : details?.goal && { handoffText: [details.goal, details.acceptance].join('\n\n') }),
  }))
  if (!['sent', 'replay', 'expired'].includes(result.status)) throw new Error('Check project message delivery: ' + result.status)
  return { event, toId }
}
