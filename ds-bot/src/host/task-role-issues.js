// Called inside the settings/advance save, so a lost role and its coordination
// problem survive a restart together.  It never changes a task's stage policy.
export function stageTaskRoleIssues(rt, rooms, evidence) {
  const previous = []
  const undo = () => { for (const [card, lifecycle] of previous) card.lifecycle = lifecycle }
  try {
    if (!rt.recordLifecycleIssue || !rt.projectLifecycleView) return undo
    for (const room of rooms) for (const card of Object.values(room.projectCards ?? {})) {
      if (!card.lifecycle || card.lifecycle.terminal || card.lifecycle.stages.overall?.state === 'completed') continue
      const view = rt.projectLifecycleView(card), plan = card.plans?.at(-1)
      const bindings = rt.getTaskRoleBindings(room)
      for (const node of plan?.nodes ?? []) {
        const itemId = card.planItemLinks?.[plan.version + ':' + node.no] ?? plan.version + ':' + node.no
        const todo = view?.todos.find(item => item.itemId === itemId)
        if (!todo || ['completed', 'not_applicable', 'stale'].includes(todo.status)) continue
        const role = rt.taskRoleForNode(node)
        if (room.members.includes(node.ownerId) && rt.taskRoleAllows(bindings, role, node.ownerId, rt.taskRoleForNode({ ...node, roleId: undefined }))) continue
        if (card.lifecycle.issues.some(issue => issue.kind === 'role_removed' && issue.itemId === itemId && issue.round === todo.round && issue.state !== 'resolved')) continue
        if (!previous.some(([saved]) => saved === card)) { previous.push([card, card.lifecycle]); card.lifecycle = structuredClone(card.lifecycle) }
        rt.recordLifecycleIssue(room, card, { kind: 'role_removed', stage: node.stage, itemId, round: todo.round,
          reason: `The assigned ${role} role is no longer available for its current owner.`, evidence,
          waitingFor: 'The original task assistant must restore the role or revise the affected work assignment.' }, 'user')
      }
    }
    return undo
  } catch (error) { undo(); throw error }
}
