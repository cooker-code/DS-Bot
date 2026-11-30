import { randomUUID } from 'node:crypto'
import { expandCapabilityNames } from '../shared/capability-names.js'
import { assistantId, requiresTaskAssistant } from './project-assistant.js'
import { P00, BY_ROLE } from './task-role-prompts.js'
import { stageTaskRoleIssues } from './task-role-issues.js'
import { plannedDevelopmentProducers } from './project-producers.js'

// Product roles share the ordinary DSH Bot runtime; they are not plugins.
export const TASK_ROLE_IDS = Object.freeze(['reception', 'coordination', 'development', 'testing', 'git-integration'])
export const ORDINARY_TASK_ROLE_IDS = Object.freeze(['development', 'testing', 'git-integration'])
const BUILTINS = Object.freeze({
  reception: { id: 'reception', name: 'Reception', version: 1, protected: true, enabled: true, stages: ['intake', 'clarification', 'reporting'], promptIds: ['P00', 'P01', 'P07', 'P09'] },
  coordination: { id: 'coordination', name: 'Task assistant', version: 1, protected: true, enabled: true, stages: ['requirements', 'coordination'], promptIds: ['P00', 'P02', 'P06'] },
  development: { id: 'development', name: 'Development', version: 1, protected: false, enabled: true, stages: ['development'], promptIds: ['P00', 'P03'] },
  testing: { id: 'testing', name: 'Testing', version: 1, protected: false, enabled: true, stages: ['testing'], promptIds: ['P00', 'P04'] },
  'git-integration': { id: 'git-integration', name: 'Git integration', version: 1, protected: false, enabled: true, stages: ['integration'], promptIds: ['P00', 'P05'] },
})
const ACTIONS = Object.freeze({
  reception: ['reply', 'delegate', 'retry_handoff', 'report'], coordination: ['read', 'roles', 'submit_requirements', 'resolve_issue', 'inspect_recovery', 'resume', 'takeover', 'clarify'],
  development: ['start', 'checkpoint', 'submit', 'block'], testing: ['start', 'checkpoint', 'submit', 'return_for_changes', 'block'], 'git-integration': ['start', 'integrate', 'block'],
})
const clone = value => structuredClone(value)
const has = (object, key) => Object.prototype.hasOwnProperty.call(object ?? {}, key)
const stagePolicy = (policy, stage) => policy?.completionPolicy?.[stage] ?? policy?.[stage] ?? {}
const text = (value, name, max) => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${name} must be non-empty text of at most ${max} characters.`)
  return value.trim()
}
const roleId = value => {
  if (typeof value !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/.test(value)) throw new Error('Role IDs use lowercase letters, numbers, and hyphens.')
  return value
}
function catalog(state) {
  return {
    definitions: state?.roleDefinitions && typeof state.roleDefinitions === 'object' && !Array.isArray(state.roleDefinitions) ? state.roleDefinitions : {},
    prompts: Array.isArray(state?.rolePromptVersions) ? state.rolePromptVersions : [],
    bindings: Array.isArray(state?.roleApiBindings) ? state.roleApiBindings : [],
    events: Array.isArray(state?.roleConfigEvents) ? state.roleConfigEvents : [],
  }
}
function definitions(state) {
  const saved = catalog(state).definitions
  return Object.fromEntries(TASK_ROLE_IDS.map(id => [id, { ...BUILTINS[id], ...(saved[id] ?? {}), id, protected: BUILTINS[id].protected }]))
}
function activePrompt(state, role) {
  const saved = catalog(state).prompts.filter(item => item?.roleId === role && item.active !== false).sort((a, b) => a.version - b.version || a.createdAt - b.createdAt).at(-1)
  return saved ? clone(saved) : { id: `builtin:${role}:1`, roleId: role, version: 1, purpose: 'default', content: BY_ROLE[role] ?? '', active: true, source: 'builtin', createdAt: 0, createdBy: 'system' }
}
function activeApiBinding(state, role) {
  const saved = catalog(state).bindings.filter(item => item?.roleId === role && item.active !== false).sort((a, b) => a.version - b.version).at(-1)
  return saved ? clone(saved) : { roleId: role, version: 1, actions: ACTIONS[role] ?? [], stages: BUILTINS[role]?.stages ?? [], source: 'builtin', active: true }
}
function appendEvent(target, event) {
  const list = [...(target.roleConfigEvents ?? []), { ...event, actor: event.by,
    entityType: event.kind, entityId: event.roleId ?? target.id, version: event.afterVersion }]
  target.roleConfigEvents = list
}
function ensureCatalog(state) {
  const current = catalog(state)
  const nextDefinitions = { ...current.definitions }
  const nextPrompts = [...current.prompts]
  const nextBindings = [...current.bindings]
  for (const id of TASK_ROLE_IDS) {
    if (!nextDefinitions[id]) nextDefinitions[id] = clone(BUILTINS[id])
    if (!nextPrompts.some(item => item.roleId === id && item.version === 1)) nextPrompts.push(activePrompt(undefined, id))
    if (!nextBindings.some(item => item.roleId === id && item.version === 1)) nextBindings.push(activeApiBinding(undefined, id))
  }
  state.roleDefinitions = nextDefinitions
  state.rolePromptVersions = nextPrompts
  state.roleApiBindings = nextBindings
}
function legacyMemberRoles(room) {
  const roles = room?.taskRoleBindings?.roles
  if (!roles) return []
  return ORDINARY_TASK_ROLE_IDS.flatMap(roleId => roles[roleId]?.enabled ? (roles[roleId].members ?? []).map(botId => ({ botId, roleId, enabled: true, assignedAt: 0, assignedBy: 'legacy', version: room.taskRoleBindings.version ?? 0, migratedFrom: 'taskRoleBindings' })) : [])
}
function memberRoles(room) {
  const records = Array.isArray(room?.memberRoles) ? room.memberRoles : legacyMemberRoles(room)
  return records.filter(item => item && ORDINARY_TASK_ROLE_IDS.includes(item.roleId) && typeof item.botId === 'string')
}
function roleMembers(room, role) { return memberRoles(room).filter(item => item.enabled !== false && item.roleId === role && room.members?.includes(item.botId)).map(item => item.botId) }
function managementMembers(room) {
  const group = new Set(room?.members ?? [])
  const coordinator = room?.projectAssistantId === undefined && !requiresTaskAssistant(room) ? (room?.admin && group.has(room.admin) ? room.admin : undefined) : assistantId(room)
  return { reception: room?.admin && group.has(room.admin) ? [room.admin] : [], coordination: coordinator ? [coordinator] : [] }
}

export function taskRoleForNode(node) {
  if (node?.stage === 'testing' || (!node?.stage && node?.independentReview)) return 'testing'
  if (node?.stage === 'integration') return 'git-integration'
  return 'development'
}
export function taskRoleAllows(snapshot, role, botId) {
  const binding = snapshot?.roles?.[role]
  return Boolean(binding?.enabled && typeof botId === 'string' && binding.members?.includes(botId))
}
export function roleBindingsForRoom(room, state) {
  const catalogRoles = definitions(state), management = managementMembers(room), previous = room?.taskRoleBindings ?? {}
  const roles = Object.fromEntries(TASK_ROLE_IDS.map(id => {
    // Existing groups that have not yet saved the new relation keep the old
    // practical defaults until their first role-configuration save migrates them.
    const members = ORDINARY_TASK_ROLE_IDS.includes(id)
      ? (Array.isArray(room?.memberRoles) || previous.roles ? roleMembers(room, id) : (id === 'testing' ? [] : [...new Set(room?.members ?? [])]))
      : management[id]
    return [id, { id, version: catalogRoles[id]?.version ?? 1, enabled: ORDINARY_TASK_ROLE_IDS.includes(id) ? catalogRoles[id]?.enabled !== false && members.length > 0 : members.length === 1, members }]
  }))
  return { version: Number.isSafeInteger(room?.memberRoleVersion) ? room.memberRoleVersion : (Number.isSafeInteger(previous.version) ? previous.version : 0), testingRequired: previous.testingRequired === true, roles, integrationAuthorizations: clone(previous.integrationAuthorizations ?? []), adminBotId: room?.admin, coordinatorBotId: management.coordination[0] }
}
function authorIds(nodes, node) {
  return new Set(plannedDevelopmentProducers(nodes, node).map(input => input.ownerId))
}
export function snapshotTaskRoles(room, completionPolicy, nodes = [], state) {
  const bindings = roleBindingsForRoom(room, state), roles = clone(bindings.roles), testing = stagePolicy(completionPolicy, 'testing'), integration = stagePolicy(completionPolicy, 'integration')
  for (const node of nodes) {
    const role = taskRoleForNode(node)
    if (!taskRoleAllows({ roles }, role, node.ownerId)) throw new Error(`Work item ${node.itemId ?? node.no ?? '?'} owner is not configured for the ${role} role.`)
    if (role === 'testing' && testing.required && authorIds(nodes, node).has(node.ownerId)) throw new Error('Required testing must be assigned to a Bot independent of the candidate producer.')
  }
  const testingRequired = bindings.testingRequired || testing.required === true
  if (bindings.testingRequired && testing.required !== true) throw new Error('This group requires testing; do not mark it optional.')
  if (testingRequired && !roles.testing.enabled) throw new Error('Required testing has no configured testing role.')
  const adopted = Object.fromEntries(TASK_ROLE_IDS.map(id => [id, { role: { id, version: roles[id].version }, prompt: activePrompt(state, id), apiBinding: activeApiBinding(state, id) }]))
  const snapshot = { version: bindings.version, roles, testingRequired, adopted }
  if (integration.required) {
    if (!roles['git-integration'].enabled) throw new Error('Required Git integration has no configured integration role.')
    if (integration.authorizationId !== undefined) {
      const authorization = bindings.integrationAuthorizations.find(item => item.id === integration.authorizationId)
      if (!authorization) throw new Error('The referenced Git integration authorization is not saved for this group.')
      snapshot.integrationAuthorization = clone(authorization)
    }
  }
  return snapshot
}
export function knowledgeSkillsFor(bot, library = {}) {
  if (!bot) return []
  return [...expandCapabilityNames(bot.capabilities ?? [], library)].sort().flatMap(name => library[name]?.kind === 'skill' ? [{ name: library[name].name, description: library[name].description ?? '' }] : [])
}
function authorizations(raw) {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) throw new Error('Integration authorizations must be a list.')
  return raw.map(input => {
    const repository = String(input?.repository ?? '').trim(), targetRef = String(input?.targetRef ?? '').trim(), operations = input?.operations
    if (!input || typeof input !== 'object' || !repository || !targetRef || !['local', 'remote'].includes(input.targetKind) || !Array.isArray(operations) || !operations.length || operations.some(value => typeof value !== 'string' || !value)) throw new Error('An integration authorization needs repository, target kind, target ref, and operations.')
    return { id: input.id, repository, targetKind: input.targetKind, targetRef, operations: [...new Set(operations)], by: 'user' }
  })
}
function catalogView(state) {
  const stored = catalog(state)
  return { revision: Number.isSafeInteger(state?.roleCatalogVersion) ? state.roleCatalogVersion : 0, roles: Object.values(definitions(state)).sort((a, b) => a.id.localeCompare(b.id)),
    prompts: TASK_ROLE_IDS.flatMap(id => stored.prompts.some(item => item.roleId === id) ? stored.prompts.filter(item => item.roleId === id) : [activePrompt(undefined, id)]).map(clone),
    apiBindings: TASK_ROLE_IDS.flatMap(id => stored.bindings.some(item => item.roleId === id) ? stored.bindings.filter(item => item.roleId === id) : [activeApiBinding(undefined, id)]).map(clone) }
}
function normalizeMembers(room, raw, state) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Supply task role bindings.')
  if (has(raw, 'promptOverride') || has(raw, 'groupPromptOverride')) throw new Error('Group prompt overrides are not supported.')
  if (raw.roles?.reception || raw.roles?.coordination) throw new Error('The appointed coordinator and group admin are not ordinary role bindings.')
  const previous = roleBindingsForRoom(room, state), validMembers = new Set(room?.members ?? [])
  const requested = raw.members !== undefined ? raw.members : ORDINARY_TASK_ROLE_IDS.flatMap(roleId => (raw.roles?.[roleId]?.members ?? previous.roles[roleId].members).map(botId => ({ botId, roleIds: [roleId] })))
  if (!Array.isArray(requested)) throw new Error('Role bindings must list group members.')
  const old = new Map(memberRoles(room).map(item => [`${item.botId}\u0000${item.roleId}`, item])), records = []
  for (const item of requested) {
    if (!item || typeof item !== 'object' || !validMembers.has(item.botId) || !Array.isArray(item.roleIds ?? item.roles)) throw new Error('Every role member must remain in this group.')
    for (const roleId of new Set(item.roleIds ?? item.roles)) {
      if (!ORDINARY_TASK_ROLE_IDS.includes(roleId)) throw new Error('Only ordinary development, testing, and Git integration roles can be assigned here.')
      const previousRole = old.get(`${item.botId}\u0000${roleId}`)
      records.push({ botId: item.botId, roleId, enabled: true, assignedAt: previousRole?.assignedAt ?? Date.now(), assignedBy: previousRole?.assignedBy ?? 'user', version: previous.version + 1 })
    }
  }
  return { records, previous }
}

export function install(rt) {
  const bindings = room => roleBindingsForRoom(room, rt.state)
  Object.assign(rt, {
    taskRoleCatalog: () => catalogView(rt.state), getTaskRoleBindings: bindings, taskRoleAllows, taskRoleForNode,
    // Call only from the caller's existing rt.save mutation (A08 / dispatch).
    // It materializes builtin directory records in that same SQLite transaction and
    // gives the caller an undo for any later failure in its larger mutation.
    ensureTaskRoleCatalog() {
      const definitions = rt.state.roleDefinitions, prompts = rt.state.rolePromptVersions, bindings = rt.state.roleApiBindings
      ensureCatalog(rt.state)
      return () => { rt.state.roleDefinitions = definitions; rt.state.rolePromptVersions = prompts; rt.state.roleApiBindings = bindings }
    },
    snapshotTaskRoles: (room, policy, nodes) => snapshotTaskRoles(room, policy, nodes, rt.state),
    captureTaskRoleSnapshot(room, card, round, role, botId) {
      const snapshot = card?.lifecycle?.roleSnapshot ?? snapshotTaskRoles(room, card?.lifecycle?.policy, [], rt.state)
      // Membership/policy is a task contract, but a role's default prompt is
      // deliberately adopted at dispatch.  An older dispatched round retains its
      // own body while a rework/new round can use the newly published default.
      const adopted = { role: { id: role, version: snapshot.roles?.[role]?.version ?? 1 }, prompt: activePrompt(rt.state, role), apiBinding: activeApiBinding(rt.state, role) }
      const adoptedAt = Date.now()
      const record = { id: randomUUID(), at: adoptedAt, adoptedAt, botId, roleId: role, roleVersion: definitions(rt.state)[role]?.version ?? adopted.role.version,
        promptId: adopted.prompt.id, promptVersion: adopted.prompt.version, promptBody: adopted.prompt.content, apiBindingVersion: adopted.apiBinding.version,
        taskId: card?.id, requirementsVersion: card?.lifecycle?.requirements?.version ?? 2,
        stage: round?.lifecycleBinding?.stage ?? 'requirements', ...(round?.lifecycleBinding?.itemId && { itemId: round.lifecycleBinding.itemId }),
        ...(round && { round: card?.rounds?.indexOf(round) + 1 }) }
      if (round) (round.roleSnapshots ??= []).push(clone(record))
      return record
    },
    taskKnowledgeSkills: botId => knowledgeSkillsFor(rt.botOf(botId), rt.state.capabilities?.items ?? {}),
    taskRoleHistory(roomId, taskId) {
      const room = rt.roomOf(roomId), card = taskId ? room?.projectCards?.[taskId] : undefined
      return { catalogEvents: clone(catalog(rt.state).events), roomEvents: clone(room?.roleConfigEvents ?? []), snapshots: clone(card ? [...(card.roleSnapshots ?? []), ...(card.rounds ?? []).flatMap(round => round.roleSnapshots ?? [])] : []), ...(card?.lifecycle?.roleSnapshot && { taskPolicy: clone(card.lifecycle.roleSnapshot) }), commonProtocol: P00 }
    },
    taskRolePrompt(sessionId) {
      const owner = rt.groupOwners.get(sessionId) ?? rt.pastOwners.get(sessionId), room = rt.roomOf(owner?.roomId) ?? rt.protocolRoomOf?.(sessionId), botId = rt.selfOf(sessionId)
      if (!room || !botId) return ''
      const works = rt.protocolWorksView?.() ?? []
      const candidates = Object.values(room.projectCards ?? {}).flatMap(card => card.lifecycle?.terminal ? [] : (card.rounds ?? []).flatMap((round, index) => {
        const execution = works.find(work => work.taskId === card.id && work.dispatchId === round.dispatchId && work.to === botId)?.toSession ?? round.executionSession
        if (execution !== sessionId || round.ownerId !== botId || round.result || round.failedAt || round.planNode?.supersededBy) return []
        const latest = card.plans?.at(-1)
        const carried = Object.entries(card.planCarriedRounds ?? {}).some(([key, number]) => key.startsWith(latest?.version + ':') && number === index + 1)
        if (round.planNode?.version !== latest?.version && !carried) return []
        const node = card.plans?.find(plan => plan.version === round.planNode?.version)?.nodes?.[round.planNode?.node - 1]
        return node ? [{ card, round, role: taskRoleForNode(node) }] : []
      }))
      const live = rt.live?.get(sessionId)?.info
      const exact = live && candidates.filter(({ card, round }) => (!live.taskId || live.taskId === card.id) &&
        [live.dispatchId, live.exchangeId, live.work, live.parentExchangeId].includes(round.dispatchId))
      const execution = exact?.length ? exact : candidates
      if (execution.length) {
        if (execution.length !== 1) return P00
        const { round, role } = execution[0]
        const body = round.roleSnapshots?.findLast(snapshot => snapshot.roleId === role && snapshot.botId === botId)?.promptBody
        return [P00, body ?? activePrompt(rt.state, role).content].filter(Boolean).join('\n\n')
      }
      const roles = room.sessions?.[botId] === sessionId ? ['reception', 'coordination'].filter(role => taskRoleAllows(bindings(room), role, botId)) : []
      return roles.length ? [P00, ...roles.map(role => activePrompt(rt.state, role).content)].filter(Boolean).join('\n\n') : ''
    },
    async setTaskRoleBindings(roomId, body = {}) {
      await rt.load(); const room = rt.roomOf(roomId); if (!room) throw new Error('Unknown group.'); let result, undoIssues
      await rt.save({ required: true, mutate() {
        const current = rt.roomOf(roomId); if (current !== room) throw new Error('Read the group again before changing its role bindings.')
        const currentBindings = bindings(current); if (body.expectedVersion !== undefined && body.expectedVersion !== currentBindings.version) throw new Error('Read the current role bindings before changing them.')
        const oldRoles = current.memberRoles, oldVersion = current.memberRoleVersion, oldLegacy = current.taskRoleBindings, oldEvents = current.roleConfigEvents
        const oldDefinitions = rt.state.roleDefinitions, oldPrompts = rt.state.rolePromptVersions, oldApiBindings = rt.state.roleApiBindings
        try {
          ensureCatalog(rt.state)
          const { records } = normalizeMembers(current, body, rt.state), requested = authorizations(body.integrationAuthorizations), known = new Map((oldLegacy?.integrationAuthorizations ?? []).map(item => [item.id, item]))
          const integrationAuthorizations = requested?.map(item => { if (item.id === undefined) return { ...item, id: randomUUID() }; const saved = known.get(item.id); if (!saved || JSON.stringify(saved) !== JSON.stringify(item)) throw new Error('Create a new integration authorization instead of changing a saved one.'); return saved }) ?? oldLegacy?.integrationAuthorizations ?? []
          if (body.testingRequired !== undefined && typeof body.testingRequired !== 'boolean') throw new Error('testingRequired must be true or false.')
          current.memberRoles = records; current.memberRoleVersion = currentBindings.version + 1
          current.taskRoleBindings = { version: current.memberRoleVersion, testingRequired: body.testingRequired ?? oldLegacy?.testingRequired === true, integrationAuthorizations }
          appendEvent(current, { id: randomUUID(), kind: 'member_roles_changed', at: Date.now(), by: 'user', beforeVersion: currentBindings.version, afterVersion: current.memberRoleVersion, before: clone(currentBindings.roles), after: clone(records), members: clone(records) })
          undoIssues = stageTaskRoleIssues(rt, [current], 'The user saved a changed group role binding.')
          result = bindings(current)
          return () => { undoIssues?.(); current.memberRoles = oldRoles; current.memberRoleVersion = oldVersion; current.taskRoleBindings = oldLegacy; current.roleConfigEvents = oldEvents; rt.state.roleDefinitions = oldDefinitions; rt.state.rolePromptVersions = oldPrompts; rt.state.roleApiBindings = oldApiBindings }
        } catch (error) {
          undoIssues?.(); current.memberRoles = oldRoles; current.memberRoleVersion = oldVersion; current.taskRoleBindings = oldLegacy; current.roleConfigEvents = oldEvents; rt.state.roleDefinitions = oldDefinitions; rt.state.rolePromptVersions = oldPrompts; rt.state.roleApiBindings = oldApiBindings
          throw error
        }
      } })
      for (const card of Object.values(room.projectCards ?? {})) if (card.lifecycle) await rt.taskLifecycleChanged?.(roomId, card.id)
      return clone(result)
    },
    async updateTaskRolePrompt(body = {}) {
      await rt.load(); const role = roleId(body.roleId); if (!TASK_ROLE_IDS.includes(role)) throw new Error('Unknown role.'); const content = text(body.content, 'Prompt content', 20000); let result
      await rt.save({ required: true, mutate() {
        const oldPrompts = rt.state.rolePromptVersions, oldDefinitions = rt.state.roleDefinitions, oldBindings = rt.state.roleApiBindings, oldEvents = rt.state.roleConfigEvents, oldVersion = rt.state.roleCatalogVersion
        try {
          ensureCatalog(rt.state)
          const current = activePrompt(rt.state, role)
          if (!Number.isSafeInteger(body.expectedVersion) || body.expectedVersion !== current.version) throw new Error('Read the current role prompt before changing it.')
          result = { id: randomUUID(), roleId: role, version: current.version + 1, purpose: body.purpose === undefined ? current.purpose : text(body.purpose, 'Prompt purpose', 200), content, active: true, source: 'user', createdAt: Date.now(), createdBy: 'user' }
          rt.state.rolePromptVersions = [...catalog(rt.state).prompts, result]; rt.state.roleCatalogVersion = (oldVersion ?? 0) + 1
          appendEvent(rt.state, { id: randomUUID(), kind: 'prompt_changed', roleId: role, at: result.createdAt, by: 'user', beforeVersion: current.version, afterVersion: result.version,
            before: clone(current), after: clone(result), promptId: result.id })
          return () => { rt.state.rolePromptVersions = oldPrompts; rt.state.roleDefinitions = oldDefinitions; rt.state.roleApiBindings = oldBindings; rt.state.roleConfigEvents = oldEvents; rt.state.roleCatalogVersion = oldVersion }
        } catch (error) { rt.state.rolePromptVersions = oldPrompts; rt.state.roleDefinitions = oldDefinitions; rt.state.roleApiBindings = oldBindings; rt.state.roleConfigEvents = oldEvents; rt.state.roleCatalogVersion = oldVersion; throw error }
      } })
      return clone(result)
    },
    async updateTaskRoleDefinition(body = {}) {
      await rt.load()
      const id = roleId(body.roleId)
      if (!ORDINARY_TASK_ROLE_IDS.includes(id)) throw new Error('Only ordinary built-in roles can be changed through this API.')
      if (body.enabled !== undefined && typeof body.enabled !== 'boolean') throw new Error('Role enabled must be true or false.')
      let result, undoIssues
      await rt.save({ required: true, mutate() {
        const oldDefinitions = rt.state.roleDefinitions, oldPrompts = rt.state.rolePromptVersions, oldBindings = rt.state.roleApiBindings, oldEvents = rt.state.roleConfigEvents, oldVersion = rt.state.roleCatalogVersion
        try {
          ensureCatalog(rt.state)
          const current = definitions(rt.state)[id]
          if (body.expectedVersion !== current.version) throw new Error('Read the current role definition before changing it.')
          result = { ...current, name: body.name === undefined ? current.name : text(body.name, 'Role name', 120), description: body.description === undefined ? current.description : text(body.description, 'Role description', 1000), enabled: body.enabled === undefined ? current.enabled !== false : body.enabled === true, version: current.version + 1, changedAt: Date.now(), changedBy: 'user' }
          rt.state.roleDefinitions = { ...rt.state.roleDefinitions, [id]: result }
          rt.state.roleCatalogVersion = (oldVersion ?? 0) + 1
          appendEvent(rt.state, { id: randomUUID(), kind: 'definition_changed', roleId: id, at: result.changedAt, by: 'user', beforeVersion: current.version, afterVersion: result.version,
            before: clone(current), after: clone(result), enabled: result.enabled })
          undoIssues = stageTaskRoleIssues(rt, Object.values(rt.state.rooms ?? {}), 'The user changed the shared role definition.')
          return () => { undoIssues?.(); rt.state.roleDefinitions = oldDefinitions; rt.state.rolePromptVersions = oldPrompts; rt.state.roleApiBindings = oldBindings; rt.state.roleConfigEvents = oldEvents; rt.state.roleCatalogVersion = oldVersion }
        } catch (error) { undoIssues?.(); rt.state.roleDefinitions = oldDefinitions; rt.state.rolePromptVersions = oldPrompts; rt.state.roleApiBindings = oldBindings; rt.state.roleConfigEvents = oldEvents; rt.state.roleCatalogVersion = oldVersion; throw error }
      } })
      for (const room of Object.values(rt.state.rooms ?? {})) for (const card of Object.values(room.projectCards ?? {})) if (card.lifecycle) await rt.taskLifecycleChanged?.(room.id, card.id)
      return clone(result)
    },
  })
}
