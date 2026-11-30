import { randomUUID } from 'node:crypto'
import { expandCapabilityNames } from '../shared/capability-names.js'
import { assistantId } from './project-assistant.js'
import { taskRolePromptText } from './task-role-prompts.js'

export const TASK_ROLE_IDS = Object.freeze(['reception', 'coordination', 'development', 'testing', 'git-integration'])

const definitions = Object.freeze({
  reception: { version: 1, stages: ['intake', 'clarification', 'reporting'], promptIds: ['P00', 'P01', 'P07', 'P09'] },
  coordination: { version: 1, stages: ['requirements', 'coordination'], promptIds: ['P00', 'P02', 'P06'] },
  development: { version: 1, stages: ['development'], promptIds: ['P00', 'P03'] },
  testing: { version: 1, stages: ['testing'], promptIds: ['P00', 'P04'] },
  'git-integration': { version: 1, stages: ['integration'], promptIds: ['P00', 'P05'] },
})

const clone = value => structuredClone(value)
const members = value => {
  if (value === undefined) return undefined
  if (!Array.isArray(value) || value.some(id => typeof id !== 'string' || !id)) throw new Error('Role members must be Bot IDs.')
  return [...new Set(value)]
}
const policyStage = (policy, stage) => policy?.completionPolicy?.[stage] ?? policy?.[stage] ?? {}
const roleValue = (id, enabled, ids) => ({ id, version: definitions[id].version, enabled, members: ids })

export function taskRoleForNode(node) {
  if (node?.stage === 'testing' || (!node?.stage && node?.independentReview)) return 'testing'
  if (node?.stage === 'integration') return 'git-integration'
  return 'development'
}

export function taskRoleAllows(snapshot, role, botId) {
  const binding = snapshot?.roles?.[role]
  return Boolean(binding?.enabled && typeof botId === 'string' && binding.members?.includes(botId))
}

export function roleBindingsForRoom(room) {
  const saved = room?.taskRoleBindings
  if (saved?.roles && Number.isSafeInteger(saved.version)) return clone(saved)
  const groupMembers = [...new Set(room?.members ?? [])]
  // An explicitly configured but invalid assistant is a configuration problem, not
  // permission to silently fall back to the administrator.
  const coordinator = room?.projectAssistantId === undefined
    ? (room?.admin && groupMembers.includes(room.admin) ? room.admin : undefined)
    : assistantId(room)
  return {
    version: 0,
    testingRequired: false,
    roles: {
      reception: roleValue('reception', Boolean(room?.admin && groupMembers.includes(room.admin)), room?.admin ? [room.admin] : []),
      coordination: roleValue('coordination', Boolean(coordinator), coordinator ? [coordinator] : []),
      development: roleValue('development', true, groupMembers),
      testing: roleValue('testing', false, []),
      'git-integration': roleValue('git-integration', true, groupMembers),
    },
    integrationAuthorizations: [],
  }
}

function validBindings(room, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Supply task role bindings.')
  const previous = roleBindingsForRoom(room)
  const groupMembers = new Set(room?.members ?? [])
  const roles = {}
  for (const id of TASK_ROLE_IDS) {
    const given = raw.roles?.[id]
    const old = previous.roles[id]
    const selected = members(given?.members) ?? old.members
    if (selected.some(botId => !groupMembers.has(botId))) throw new Error('Every role member must remain in this group.')
    const enabled = given?.enabled === undefined ? old.enabled : given.enabled === true
    roles[id] = roleValue(id, enabled, selected)
  }
  if (!roles.reception.enabled || roles.reception.members.length !== 1 || roles.reception.members[0] !== room.admin) throw new Error('The group admin is the only reception role member.')
  const coordinator = room.projectAssistantId === undefined ? room.admin : assistantId(room)
  if (!coordinator || !roles.coordination.enabled || roles.coordination.members.length !== 1 || roles.coordination.members[0] !== coordinator)
    throw new Error('The appointed coordinator must remain the only coordination role member.')
  return roles
}

function authorIds(nodes, node) {
  const byNo = new Map((nodes ?? []).map((item, index) => [item.no ?? index + 1, item]))
  const out = new Set()
  const visit = number => {
    const input = byNo.get(number)
    if (!input || out.has(input.ownerId)) return
    if (taskRoleForNode(input) === 'development') out.add(input.ownerId)
    for (const dependency of input.dependsOn ?? []) visit(dependency)
  }
  for (const dependency of node.dependsOn ?? []) visit(dependency)
  return out
}

export function snapshotTaskRoles(room, completionPolicy, nodes = []) {
  const bindings = roleBindingsForRoom(room)
  const roles = clone(bindings.roles)
  const testing = policyStage(completionPolicy, 'testing')
  const integration = policyStage(completionPolicy, 'integration')
  for (const node of nodes) {
    const role = taskRoleForNode(node)
    if (!taskRoleAllows({ roles }, role, node.ownerId)) throw new Error(`Work item ${node.itemId ?? node.no ?? '?'} owner is not configured for the ${role} role.`)
    if (role === 'testing' && testing.required && authorIds(nodes, node).has(node.ownerId))
      throw new Error('Required testing must be assigned to a Bot independent of the candidate producer.')
  }
  const testingRequired = bindings.testingRequired === true || testing.required === true
  if (bindings.testingRequired === true && testing.required !== true) throw new Error('This group requires testing; do not mark it optional.')
  if (testingRequired && (!roles.testing.enabled || !roles.testing.members.length)) throw new Error('Required testing has no configured testing role.')
  const snapshot = { version: bindings.version, roles, testingRequired }
  if (integration.required) {
    if (!roles['git-integration'].enabled || !roles['git-integration'].members.length) throw new Error('Required Git integration has no configured integration role.')
    const authorizationId = integration.authorizationId
    if (authorizationId !== undefined) {
      const authorization = bindings.integrationAuthorizations?.find(item => item.id === authorizationId)
      if (!authorization) throw new Error('The referenced Git integration authorization is not saved for this group.')
      snapshot.integrationAuthorization = clone(authorization)
    }
  }
  return snapshot
}

export function knowledgeSkillsFor(bot, library = {}) {
  if (!bot) return []
  const enabled = expandCapabilityNames(bot.capabilities ?? [], library)
  return [...enabled].sort().flatMap(name => {
    const item = library[name]
    return item?.kind === 'skill' ? [{ name: item.name, description: item.description ?? '' }] : []
  })
}

function authorizations(raw) {
  if (raw === undefined) return undefined
  if (!Array.isArray(raw)) throw new Error('Integration authorizations must be a list.')
  return raw.map(input => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Supply a valid integration authorization.')
    const repository = String(input.repository ?? '').trim(), targetRef = String(input.targetRef ?? '').trim()
    const targetKind = input.targetKind
    const operations = members(input.operations)
    if (!repository || !targetRef || !['local', 'remote'].includes(targetKind) || !operations?.length) throw new Error('An integration authorization needs repository, target kind, target ref, and operations.')
    return { id: input.id, repository, targetKind, targetRef, operations, by: 'user' }
  })
}

export function install(rt) {
  const bindings = room => roleBindingsForRoom(room)
  Object.assign(rt, {
    taskRoleCatalog: () => Object.fromEntries(TASK_ROLE_IDS.map(id => [id, { id, ...definitions[id] }])),
    getTaskRoleBindings: room => bindings(room),
    taskRoleAllows,
    taskRoleForNode,
    snapshotTaskRoles: (room, policy, nodes) => snapshotTaskRoles(room, policy, nodes),
    taskKnowledgeSkills: botId => knowledgeSkillsFor(rt.botOf(botId), rt.state.capabilities?.items ?? {}),
    taskRolePrompt(sessionId) {
      const owner = rt.groupOwners.get(sessionId) ?? rt.pastOwners.get(sessionId)
      const room = rt.roomOf(owner?.roomId)
      const botId = rt.selfOf(sessionId)
      if (!room || !botId) return ''
      const enabled = bindings(room).roles
      // Development/testing/integration prompts are attached only to a concrete
      // execution Session. Membership alone must not turn a coordinator's group
      // management conversation into a developer turn.
      const executionRoles = Object.values(room.projectCards ?? {}).flatMap(card => {
        if (card.lifecycle?.terminal) return []
        return (card.rounds ?? []).flatMap(round => {
          if (round.executionSession !== sessionId || round.ownerId !== botId || round.planNode?.supersededBy) return []
          const plan = card.plans?.find(item => item.version === round.planNode?.version)
          const node = plan?.nodes?.[round.planNode?.node - 1]
          return node ? [taskRoleForNode(node)] : []
        })
      })
      const managementRoles = executionRoles.length ? [] : ['reception', 'coordination'].filter(role => taskRoleAllows({ roles: enabled }, role, botId))
      return taskRolePromptText([...managementRoles, ...executionRoles])
    },
    async setTaskRoleBindings(roomId, body = {}) {
      await rt.load()
      const room = rt.roomOf(roomId)
      if (!room) throw new Error('Unknown group.')
      let result
      await rt.save({ required: true, mutate() {
        const current = rt.roomOf(roomId)
        if (current !== room) throw new Error('Read the group again before changing its role bindings.')
        const previous = current.taskRoleBindings
        const currentBindings = bindings(current)
        if (body.expectedVersion !== undefined && body.expectedVersion !== currentBindings.version) throw new Error('Read the current role bindings before changing them.')
        const roles = validBindings(current, body)
        const requested = authorizations(body.integrationAuthorizations)
        const known = new Map((previous?.integrationAuthorizations ?? []).map(item => [item.id, item]))
        const integrationAuthorizations = requested?.map(item => {
          if (item.id === undefined) return { ...item, id: randomUUID() }
          const old = known.get(item.id)
          if (!old) throw new Error('Read the current integration authorization before changing it.')
          if (JSON.stringify(old) !== JSON.stringify(item)) throw new Error('Create a new integration authorization instead of changing a saved one.')
          return old
        }) ?? previous?.integrationAuthorizations ?? []
        if (body.testingRequired !== undefined && typeof body.testingRequired !== 'boolean') throw new Error('testingRequired must be true or false.')
        result = { version: currentBindings.version + 1, testingRequired: body.testingRequired ?? previous?.testingRequired === true, roles, integrationAuthorizations }
        current.taskRoleBindings = result
        return () => { current.taskRoleBindings = previous }
      } })
      return clone(result)
    },
  })
}
