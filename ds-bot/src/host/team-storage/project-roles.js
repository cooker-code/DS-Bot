// Group role configuration has its own tables.  The legacy object shape is
// retained only at this boundary so callers never need to know physical rows.
const take = (row, key, valid) => {
  const extra = JSON.parse(row.extra_json)
  const value = extra[key]
  if (!valid(value)) return undefined
  delete extra[key]
  row.extra_json = JSON.stringify(extra)
  return value
}
const put = (row, value) => { row.extra_json = JSON.stringify({ ...JSON.parse(row.extra_json), ...value }) }
const array = value => Array.isArray(value)
const object = value => value && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' && value.length > 0

// Collection order belongs to the existing shape metadata; values stay in their
// dedicated rows.  Primary-key order is not the caller's append/adoption order.
const collectionKeys = (row, key) => JSON.parse(row.shape_json).roleCollections?.[key]
const rememberCollection = (row, key, values, identity) => {
  const shape = JSON.parse(row.shape_json)
  ;(shape.roleCollections ??= {})[key] = values.map(identity)
  row.shape_json = JSON.stringify(shape)
}
const orderedCollection = (row, key, values, identity) => {
  const keys = collectionKeys(row, key)
  if (!keys) return values
  const positions = new Map(keys.map((id, index) => [id, index]))
  return values.toSorted((a, b) => (positions.get(identity(a)) ?? keys.length) - (positions.get(identity(b)) ?? keys.length))
}
const promptKey = value => JSON.stringify([value.roleId, value.id, value.version])
const bindingKey = value => JSON.stringify([value.roleId, value.version])
const memberKey = value => JSON.stringify([value.botId, value.roleId])

export const roleCatalogTables = {
  role_definitions: ['role_id'],
  role_prompt_versions: ['role_id', 'prompt_id', 'version'],
  role_api_bindings: ['role_id', 'protocol_version'],
  role_config_events: ['event_id'],
}

export const roleRoomTables = {
  group_member_roles: ['room_id', 'bot_id', 'role_id'],
  role_config_events: ['event_id'],
  task_role_snapshots: ['snapshot_id'],
}

const definition = value => ({
  role_id: value.id, name: value.name ?? null, description: value.description ?? null,
  role_version: value.version ?? null, enabled: value.enabled === false ? 0 : 1,
  source: value.source ?? null, protected: value.protected === undefined ? null : Number(value.protected === true),
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['id', 'name', 'description', 'version', 'enabled', 'source', 'protected'].includes(key)))),
})
const prompt = value => ({
  role_id: value.roleId, prompt_id: value.promptId ?? value.id, version: value.version,
  purpose: value.purpose ?? null, body: value.body ?? value.content ?? null, source: value.source ?? null,
  created_by: value.createdBy ?? null, created_at: value.createdAt ?? null,
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['roleId', 'promptId', 'id', 'version', 'purpose', 'body', 'content', 'source', 'createdBy', 'createdAt'].includes(key)))),
})
const binding = value => ({
  role_id: value.roleId, protocol_version: value.protocolVersion ?? value.version,
  actions_json: JSON.stringify(value.actions ?? []), stages_json: JSON.stringify(value.stages ?? []),
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['roleId', 'protocolVersion', 'version', 'actions', 'stages'].includes(key)))),
})
const event = (value, room_id = null) => ({
  event_id: value.id, room_id, entity_type: value.entityType ?? null, entity_id: value.entityId ?? null,
  version: value.version ?? null, actor: value.actor ?? null, at: value.at ?? null,
  before_json: value.before === undefined ? null : JSON.stringify(value.before),
  after_json: value.after === undefined ? null : JSON.stringify(value.after),
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['id', 'entityType', 'entityId', 'version', 'actor', 'at', 'before', 'after'].includes(key)))),
})
const memberRole = (room_id, value) => ({
  room_id, bot_id: value.botId, role_id: value.roleId, enabled: value.enabled === false ? 0 : 1,
  assigned_by: value.assignedBy ?? null, assigned_at: value.assignedAt ?? null, config_version: value.version ?? null,
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['botId', 'roleId', 'enabled', 'assignedBy', 'assignedAt', 'version'].includes(key)))),
})
const snapshot = (task_pk, round_no, value, fallback) => ({
  snapshot_id: value.id ?? fallback, task_pk, round_no,
  role_id: value.roleId ?? null, role_version: value.roleVersion ?? null, prompt_id: value.promptId ?? null,
  prompt_version: value.promptVersion ?? null, prompt_body: value.promptBody ?? null, bot_id: value.botId ?? null,
  stage: value.stage ?? null, item_id: value.itemId ?? null, adopted_at: value.adoptedAt ?? null,
  extra_json: JSON.stringify(Object.fromEntries(Object.entries(value).filter(([key]) => !['id', 'roleId', 'roleVersion', 'promptId', 'promptVersion', 'promptBody', 'botId', 'stage', 'itemId', 'adoptedAt'].includes(key)))),
})

export function encodeRoleCatalog(rows) {
  for (const table of Object.keys(roleCatalogTables)) rows[table] = []
  const root = rows.team_state[0]
  const definitions = take(root, 'roleDefinitions', object)
  rows.role_definitions = Object.values(definitions ?? {}).filter(value => object(value) && text(value.id)).map(definition)
  if (definitions) rememberCollection(root, 'roleDefinitions', Object.keys(definitions), value => value)
  const collections = [
    ['rolePromptVersions', 'role_prompt_versions', prompt, value => JSON.stringify([value.roleId, value.promptId ?? value.id, value.version]), value => object(value) && text(value.roleId) && text(value.promptId ?? value.id) && Number.isSafeInteger(value.version)],
    ['roleApiBindings', 'role_api_bindings', binding, value => JSON.stringify([value.roleId, value.protocolVersion ?? value.version]), value => object(value) && text(value.roleId) && Number.isSafeInteger(value.protocolVersion ?? value.version)],
    ['roleConfigEvents', 'role_config_events', value => event(value), value => value.id, value => object(value) && text(value.id)],
  ]
  for (const [key, table, encode, identity, valid] of collections) {
    const values = take(root, key, array)
    rows[table] = (values ?? []).filter(valid).map(encode)
    if (values) rememberCollection(root, key, values, identity)
  }
}

export function decodeRoleCatalog(rows) {
  const root = rows.team_state[0]
  const definitions = Object.fromEntries((rows.role_definitions ?? []).map(row => [row.role_id, {
    ...JSON.parse(row.extra_json), id: row.role_id, ...(row.name !== null && { name: row.name }),
    ...(row.description !== null && { description: row.description }), ...(row.role_version !== null && { version: row.role_version }),
    enabled: Boolean(row.enabled), ...(row.source !== null && { source: row.source }), ...(row.protected !== null && { protected: Boolean(row.protected) }),
  }]))
  const prompts = (rows.role_prompt_versions ?? []).map(row => ({ ...JSON.parse(row.extra_json), roleId: row.role_id, id: row.prompt_id, version: row.version,
    ...(row.purpose !== null && { purpose: row.purpose }), ...(row.body !== null && { content: row.body }), ...(row.source !== null && { source: row.source }),
    ...(row.created_by !== null && { createdBy: row.created_by }), ...(row.created_at !== null && { createdAt: row.created_at }) }))
  const bindings = (rows.role_api_bindings ?? []).map(row => ({ ...JSON.parse(row.extra_json), roleId: row.role_id, version: row.protocol_version,
    actions: JSON.parse(row.actions_json), stages: JSON.parse(row.stages_json) }))
  const events = (rows.role_config_events ?? []).map(row => ({ ...JSON.parse(row.extra_json), id: row.event_id,
    ...(row.entity_type !== null && { entityType: row.entity_type }), ...(row.entity_id !== null && { entityId: row.entity_id }),
    ...(row.version !== null && { version: row.version }), ...(row.actor !== null && { actor: row.actor }), ...(row.at !== null && { at: row.at }),
    ...(row.before_json !== null && { before: JSON.parse(row.before_json) }), ...(row.after_json !== null && { after: JSON.parse(row.after_json) }) }))
  if (Object.keys(definitions).length || collectionKeys(root, 'roleDefinitions')) put(root, { roleDefinitions: definitions })
  if (prompts.length || collectionKeys(root, 'rolePromptVersions')) put(root, { rolePromptVersions: orderedCollection(root, 'rolePromptVersions', prompts, promptKey) })
  if (bindings.length || collectionKeys(root, 'roleApiBindings')) put(root, { roleApiBindings: orderedCollection(root, 'roleApiBindings', bindings, bindingKey) })
  if (events.length || collectionKeys(root, 'roleConfigEvents')) put(root, { roleConfigEvents: orderedCollection(root, 'roleConfigEvents', events, value => value.id) })
}

export function encodeRoomRoles(rows, roomId, sourceRoom = {}) {
  for (const table of Object.keys(roleRoomTables)) rows[table] = []
  const root = rows.rooms[0]
  const rootExtra = JSON.parse(root.extra_json)
  const explicitMembers = Array.isArray(rootExtra.memberRoles)
  let members = take(root, 'memberRoles', array)
  // Versions written before group_member_roles kept professional membership
  // under taskRoleBindings.  Import only ordinary roles; admin and coordinator
  // remain the room columns that already own those appointments.
  if (!members) {
    const legacy = JSON.parse(root.extra_json).taskRoleBindings?.roles
    const actualMembers = new Set(sourceRoom.members ?? [])
    members = ['development', 'testing', 'git-integration'].flatMap(role => {
      const binding = legacy?.[role]
      return binding?.enabled ? (binding.members ?? []).filter(botId => actualMembers.has(botId)).map(botId => ({
        botId, roleId: role, enabled: true, version: JSON.parse(root.extra_json).taskRoleBindings?.version ?? 0,
      })) : []
    })
    // Keep the historical raw binding for lossless legacy export/import.  Once
    // group_member_roles exists, runtime selection prefers memberRoles and does
    // not treat that old copy as a second writable source of truth.
  }
  rows.group_member_roles = members.filter(value => object(value) && text(value.botId) && text(value.roleId)).map(value => memberRole(roomId, value))
  if (explicitMembers) {
    rememberCollection(root, 'memberRoles', members, memberKey)
    const shape = JSON.parse(root.shape_json)
    shape.memberRoles = 'array'
    root.shape_json = JSON.stringify(shape)
  }
  const events = take(root, 'roleConfigEvents', array)
  rows.role_config_events = (events ?? []).filter(value => object(value) && text(value.id)).map(value => event(value, roomId))
  if (events) rememberCollection(root, 'roleConfigEvents', events, value => value.id)
  for (const task of rows.tasks.filter(row => row.source_kind === 'project')) {
    const cardSnapshots = take(task, 'roleSnapshots', array)
    const values = (cardSnapshots ?? []).filter(object).map((value, index) => snapshot(task.task_pk, null, value, 'card:' + task.task_pk + ':' + index))
    rows.task_role_snapshots.push(...values)
    if (cardSnapshots) rememberCollection(root, 'cardSnapshots:' + task.task_pk, values, row => row.snapshot_id)
  }
  for (const round of rows.task_rounds) {
    const snapshots = take(round, 'roleSnapshots', array)
    const values = (snapshots ?? []).filter(object).map((value, index) => snapshot(round.task_pk, round.round_no, value, 'round:' + round.task_pk + ':' + round.round_no + ':' + index))
    rows.task_role_snapshots.push(...values)
    if (snapshots) rememberCollection(root, 'roundSnapshots:' + round.task_pk + ':' + round.round_no, values, row => row.snapshot_id)
  }
}

export function decodeRoomRoles(rows) {
  const root = rows.rooms[0]
  const members = (rows.group_member_roles ?? []).map(row => ({ ...JSON.parse(row.extra_json), botId: row.bot_id, roleId: row.role_id, enabled: Boolean(row.enabled),
    ...(row.assigned_by !== null && { assignedBy: row.assigned_by }), ...(row.assigned_at !== null && { assignedAt: row.assigned_at }), ...(row.config_version !== null && { version: row.config_version }) }))
  members.sort((a, b) => ['development', 'testing', 'git-integration'].indexOf(a.roleId) - ['development', 'testing', 'git-integration'].indexOf(b.roleId) || a.botId.localeCompare(b.botId))
  const events = (rows.role_config_events ?? []).map(row => ({ ...JSON.parse(row.extra_json), id: row.event_id,
    ...(row.entity_type !== null && { entityType: row.entity_type }), ...(row.entity_id !== null && { entityId: row.entity_id }),
    ...(row.version !== null && { version: row.version }), ...(row.actor !== null && { actor: row.actor }), ...(row.at !== null && { at: row.at }),
    ...(row.before_json !== null && { before: JSON.parse(row.before_json) }), ...(row.after_json !== null && { after: JSON.parse(row.after_json) }) }))
  const shape = JSON.parse(root.shape_json)
  if (members.length || shape.memberRoles === 'array') put(root, { memberRoles: orderedCollection(root, 'memberRoles', members, memberKey) })
  if (events.length || collectionKeys(root, 'roleConfigEvents')) put(root, { roleConfigEvents: orderedCollection(root, 'roleConfigEvents', events, value => value.id) })
  const tasks = new Map(rows.tasks.map(row => [row.task_pk, row]))
  const rounds = new Map(rows.task_rounds.map(row => [row.task_pk + ':' + row.round_no, row]))
  for (const [id, target] of tasks) if (collectionKeys(root, 'cardSnapshots:' + id)) put(target, { roleSnapshots: [] })
  for (const [id, target] of rounds) if (collectionKeys(root, 'roundSnapshots:' + id)) put(target, { roleSnapshots: [] })
  for (const row of rows.task_role_snapshots ?? []) {
    const value = { ...JSON.parse(row.extra_json), id: row.snapshot_id, ...(row.role_id !== null && { roleId: row.role_id }),
      ...(row.role_version !== null && { roleVersion: row.role_version }), ...(row.prompt_id !== null && { promptId: row.prompt_id }),
      ...(row.prompt_version !== null && { promptVersion: row.prompt_version }), ...(row.prompt_body !== null && { promptBody: row.prompt_body }),
      ...(row.bot_id !== null && { botId: row.bot_id }), ...(row.stage !== null && { stage: row.stage }),
      ...(row.item_id !== null && { itemId: row.item_id }), ...(row.adopted_at !== null && { adoptedAt: row.adopted_at }) }
    const target = row.round_no === null ? tasks.get(row.task_pk) : rounds.get(row.task_pk + ':' + row.round_no)
    if (!target) throw new Error('Role snapshot references an unknown task or round.')
    const extra = JSON.parse(target.extra_json)
    ;(extra.roleSnapshots ??= []).push(value)
    target.extra_json = JSON.stringify(extra)
  }
  for (const [id, target] of tasks) {
    const values = JSON.parse(target.extra_json).roleSnapshots
    if (values) put(target, { roleSnapshots: orderedCollection(root, 'cardSnapshots:' + id, values, value => value.id) })
  }
  for (const [id, target] of rounds) {
    const values = JSON.parse(target.extra_json).roleSnapshots
    if (values) put(target, { roleSnapshots: orderedCollection(root, 'roundSnapshots:' + id, values, value => value.id) })
  }
}
