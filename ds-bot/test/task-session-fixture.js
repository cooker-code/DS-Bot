// Resolve an explicit test address; the runtime never rewrites a caller's identity.
export function taskSession(rt, taskId, botId, purpose = 'execution') {
  const card = rt.state.rooms.r.projectCards[taskId]
  return Object.values(card?.taskSessions ?? {}).findLast(binding => binding.botId === botId && binding.purpose === purpose)?.sessionId ?? rt.state.rooms.r.sessions[botId]
}
