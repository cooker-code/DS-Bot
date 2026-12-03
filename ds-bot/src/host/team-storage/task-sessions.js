export const taskSessionTables = { task_session_bindings: ['binding_id'] }
const scalar = { id: 'binding_id', botId: 'bot_id', purpose: 'purpose', workId: 'work_id', sessionId: 'session_id', phase: 'phase', createdAt: 'created_at', closedAt: 'closed_at' }
const json = { parts: 'parts_json', contextRefs: 'context_refs_json', checkpoint: 'checkpoint_json', transition: 'transition_json' }

export function encodeTaskSessions(rows) {
  rows.task_session_bindings = []
  for (const task of rows.tasks.filter(row => row.source_kind === 'project')) {
    const extra = JSON.parse(task.extra_json)
    if (extra.taskSessions === undefined) continue
    const bindings = extra.taskSessions
    if (!bindings || typeof bindings !== 'object' || Array.isArray(bindings)) throw new Error('Invalid task session bindings.')
    const shape = JSON.parse(task.shape_json)
    shape.taskSessionKeys = Object.keys(bindings)
    shape.taskSessionFields = Object.fromEntries(Object.entries(bindings).map(([key, binding]) => [key, Object.keys(binding)]))
    task.shape_json = JSON.stringify(shape)
    delete extra.taskSessions
    task.extra_json = JSON.stringify(extra)
    for (const [key, binding] of Object.entries(bindings)) {
      if (key !== binding.id) throw new Error('Task session binding identity mismatch.')
      const rest = { ...binding }, row = { task_pk: task.task_pk }
      for (const [field, column] of Object.entries(scalar)) { row[column] = binding[field] ?? null; delete rest[field] }
      for (const [field, column] of Object.entries(json)) {
        row[column] = binding[field] === undefined ? (field === 'parts' || field === 'contextRefs' ? '[]' : null) : JSON.stringify(binding[field])
        delete rest[field]
      }
      row.extra_json = JSON.stringify(rest)
      rows.task_session_bindings.push(row)
    }
  }
}

export function decodeTaskSessions(rows) {
  const tasks = new Map(rows.tasks.map(task => [task.task_pk, task]))
  const bindings = new Map()
  for (const row of rows.task_session_bindings ?? []) {
    if (!tasks.has(row.task_pk)) throw new Error('Task session references an unknown task.')
    const binding = { ...JSON.parse(row.extra_json) }
    for (const [field, column] of Object.entries(scalar)) if (row[column] !== null) binding[field] = row[column]
    for (const [field, column] of Object.entries(json)) if (row[column] !== null) binding[field] = JSON.parse(row[column])
    if (!bindings.has(row.task_pk)) bindings.set(row.task_pk, new Map())
    bindings.get(row.task_pk).set(binding.id, binding)
  }
  for (const task of rows.tasks) {
    const shape = JSON.parse(task.shape_json)
    if (!shape.taskSessionKeys && !bindings.has(task.task_pk)) continue
    const saved = bindings.get(task.task_pk) ?? new Map()
    const keys = shape.taskSessionKeys ?? [...saved.keys()]
    if (keys.length !== saved.size || keys.some(key => !saved.has(key))) throw new Error('Task session collection does not match its stored identity.')
    const extra = JSON.parse(task.extra_json)
    extra.taskSessions = Object.fromEntries(keys.map(key => {
      const binding = saved.get(key), fields = shape.taskSessionFields?.[key]
      return [key, fields ? Object.fromEntries(fields.map(field => [field, binding[field] ?? null])) : binding]
    }))
    task.extra_json = JSON.stringify(extra)
    delete shape.taskSessionKeys
    delete shape.taskSessionFields
    task.shape_json = JSON.stringify(shape)
  }
}
