import { createElement as h, Fragment, useEffect, useMemo, useState } from 'react'
import { call } from './api.js'
import { Card } from './bot-settings.js'
import { t } from './i18n.js'

// These are ordinary group roles.  Administrator and task-coordinator appointments
// deliberately stay on their existing, separately validated room fields.
const ORDINARY_ROLE_IDS = new Set(['development', 'testing', 'git-integration'])

const asList = value => Array.isArray(value) ? value : Object.values(value ?? {})
const roleLabel = role => role.name ?? role.label ?? role.id
const promptBody = prompt => prompt.content ?? prompt.body ?? ''

function latestPrompt(prompts, roleId) {
  return prompts.filter(prompt => prompt.roleId === roleId && prompt.active !== false)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
}

function RoleDefinition({ role, readOnly, onUpdated }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(role.name ?? '')
  const [description, setDescription] = useState(role.description ?? '')
  const [enabled, setEnabled] = useState(role.enabled !== false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const cancel = () => {
    setName(role.name ?? ''); setDescription(role.description ?? ''); setEnabled(role.enabled !== false)
    setError(''); setEditing(false)
  }
  const save = async () => {
    if (busy || !name.trim()) return
    setBusy(true); setError('')
    try {
      await call('update-task-role-definition', { roleId: role.id, expectedVersion: role.version,
        name: name.trim(), description: description.trim(), enabled })
      setEditing(false)
      onUpdated()
    } catch (failure) {
      setError(failure.message)
    } finally { setBusy(false) }
  }
  return h('details', { className: 'bt-role-definition' },
    h('summary', null, t(roleLabel(role)), h('span', { className: 'bt-tag' }, t(role.enabled === false ? 'Disabled' : 'Enabled'))),
    h('div', { className: 'bt-role-definition-body' },
      editing ? h(Fragment, null,
        h('label', { className: 'bt-role-field' }, h('span', null, t('Name')), h('input', { className: 'bt-input', value: name, disabled: busy, maxLength: 120,
          'aria-label': t('Name'), onChange: event => setName(event.target.value) })),
        h('label', { className: 'bt-role-field' }, h('span', null, t('Description')), h('textarea', { className: 'bt-input', value: description, disabled: busy, maxLength: 1000, rows: 3,
          'aria-label': t('Description'), onChange: event => setDescription(event.target.value) })),
        h('label', { className: 'bt-role-enabled' }, h('input', { type: 'checkbox', checked: enabled, disabled: busy, onChange: event => setEnabled(event.target.checked) }), t('Enabled')),
        h('div', { className: 'bt-role-prompt-actions' },
          h('button', { type: 'button', className: 'bt-mini', disabled: busy || !name.trim(), onClick: save }, t('Save changes')),
          h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: cancel }, t('Cancel'))))
        : h(Fragment, null,
          role.description ? h('p', { className: 'bt-set-hint' }, role.description) : null,
          !readOnly && !role.protected ? h('button', { type: 'button', className: 'bt-mini', onClick: () => { setError(''); setEditing(true) } }, t('Edit')) : null),
      error ? h('p', { role: 'alert', className: 'bt-task-error' }, error) : null))
}

function RolePrompt({ role, prompts, apiBindings, readOnly, onUpdated }) {
  const [open, setOpen] = useState(false)
  const prompt = latestPrompt(prompts, role.id)
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const protocol = apiBindings.filter(binding => binding.roleId === role.id && binding.active !== false)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
  const history = prompts.filter(item => item.roleId === role.id).sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
  const show = () => {
    setDraft(promptBody(prompt))
    setError('')
    setOpen(true)
  }
  const save = async () => {
    if (!prompt || busy || !draft.trim()) return
    setBusy(true); setError('')
    try {
      await call('update-task-role-prompt', {
        roleId: role.id, expectedVersion: prompt.version, content: draft.trim(), ...(prompt.purpose ? { purpose: prompt.purpose } : {}),
      })
      setOpen(false)
      onUpdated()
    } catch (failure) {
      setError(failure.message)
    } finally { setBusy(false) }
  }
  const editor = prompt && !readOnly ? h('div', { className: 'bt-role-prompt-edit' },
    open ? h('textarea', { className: 'bt-input', value: draft, rows: 6, maxLength: 20000, disabled: busy,
      'aria-label': t('Default prompt for {role}', { role: roleLabel(role) }), onChange: event => setDraft(event.target.value) }) : null,
    h('div', { className: 'bt-role-prompt-actions' },
      h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: open ? save : show }, t(open ? 'Save new prompt version' : 'Edit default prompt')),
      open ? h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: () => { setOpen(false); setError('') } }, t('Cancel')) : null)) : null
  return h('details', { className: 'bt-role-prompt', open: open || undefined, onToggle: event => {
    if (!event.currentTarget.open) { setOpen(false); setError('') }
  } },
  h('summary', null, t('Default prompt'), prompt?.version ? h('span', { className: 'bt-tag' }, t('Version {version}', { version: prompt.version })) : null),
  h('div', { className: 'bt-role-prompt-body' },
    prompt ? h('p', { className: 'bt-role-copy' }, promptBody(prompt)) : h('p', { className: 'bt-set-hint' }, t('No default prompt is available.')),
    protocol ? h('p', { className: 'bt-set-hint' }, t('API protocol v{version}: {actions}', {
      version: protocol.version ?? protocol.protocolVersion ?? 1, actions: (protocol.actions ?? []).join(', ') || t('No actions recorded'),
    })) : h('p', { className: 'bt-set-hint' }, t('No API protocol is available.')),
    history.length > 1 ? h('details', { className: 'bt-role-history' }, h('summary', null, t('Prompt history ({count})', { count: history.length })),
      h('ol', null, history.map(item => h('li', { key: `${item.id}:${item.version}` }, h('span', null, t('Version {version}', { version: item.version })), item.purpose ? h('span', null, ' · ', item.purpose) : null)))) : null,
    editor,
    error ? h('p', { role: 'alert', className: 'bt-task-error' }, error) : null))
}

function RoleChips({ member, roles, selected, disabled, onToggle }) {
  return h('div', { className: 'bt-role-member' },
    h('span', { className: 'bt-role-member-name' }, member.name),
    h('div', { className: 'bt-role-chips', role: 'group', 'aria-label': t('Professional roles for {name}', { name: member.name }) }, roles.map(role => {
      const checked = selected.includes(role.id)
      return h('button', { key: role.id, type: 'button', className: 'bt-role-chip', role: 'checkbox', 'aria-checked': checked,
        disabled, onClick: () => onToggle(member.id, role.id) }, t(roleLabel(role)))
    })))
}

// Catalog and room bindings are intentionally fetched through the same public APIs
// used by the runtime.  The UI does not derive roles from names, room extra JSON, or
// a local cache, so a refreshed setting surface observes the saved configuration.
export function TaskRoleSettings({ room, roster, readOnly }) {
  const [catalog, setCatalog] = useState(null)
  const [bindings, setBindings] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    setError('')
    Promise.all([call('task-role-catalog', undefined, abort.signal), call('get-task-role-bindings', { roomId: room.id }, abort.signal)]).then(([nextCatalog, nextBindings]) => {
      if (!abort.signal.aborted) { setCatalog(nextCatalog); setBindings(nextBindings) }
    }, failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [room.id, reload])
  const roleDefinitions = useMemo(() => asList(catalog?.roles).filter(role => role?.id), [catalog])
  const roles = useMemo(() => roleDefinitions.filter(role => ORDINARY_ROLE_IDS.has(role.id) && role.enabled !== false), [roleDefinitions])
  const prompts = useMemo(() => asList(catalog?.prompts), [catalog])
  const apiBindings = useMemo(() => asList(catalog?.apiBindings), [catalog])
  const membersForBindings = current => {
    if (Array.isArray(current?.members)) return current.members.map(member => ({ botId: member.botId, roleIds: [...(member.roleIds ?? [])] }))
    const ids = new Map()
    for (const [roleId, binding] of Object.entries(current?.roles ?? {})) {
      if (!ORDINARY_ROLE_IDS.has(roleId)) continue
      for (const botId of binding?.members ?? []) ids.set(botId, [...(ids.get(botId) ?? []), roleId])
    }
    return [...ids.entries()].map(([botId, roleIds]) => ({ botId, roleIds }))
  }
  const selectedFor = botId => membersForBindings(bindings).find(member => member.botId === botId)?.roleIds ?? []
  const toggle = async (botId, roleId) => {
    if (!bindings || busy || readOnly) return
    const members = membersForBindings(bindings)
    const row = members.find(member => member.botId === botId) ?? { botId, roleIds: [] }
    if (!members.includes(row)) members.push(row)
    row.roleIds = row.roleIds.includes(roleId) ? row.roleIds.filter(id => id !== roleId) : [...row.roleIds, roleId]
    setBusy(true); setError('')
    try {
      const saved = await call('set-task-role-bindings', { roomId: room.id, expectedVersion: bindings.version, members })
      setBindings(saved)
    } catch (failure) {
      setError(failure.message)
      setReload(value => value + 1)
    } finally { setBusy(false) }
  }
  const members = room.members.map(id => roster.byId[id]).filter(Boolean)
  return h(Card, { title: t('Professional roles') },
    h('p', { className: 'bt-set-hint bt-role-intro' }, t('Professional roles describe who may be assigned work. They do not change the administrator or task assistant appointment.')),
    bindings && !bindings.coordinatorBotId ? h('p', { className: 'bt-set-hint', role: 'status' }, t('Choose a different task assistant in Special appointments. The administrator receives v1 requests and communicates results; it does not plan or coordinate task work.')) : null,
    error ? h('div', { className: 'bt-role-error', role: 'alert' }, h('span', null, error), h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: () => setReload(value => value + 1) }, t('Retry'))) : null,
    !catalog || !bindings ? h('p', { className: 'bt-set-hint', role: 'status' }, t('Loading roles…'))
      : roles.length === 0 ? h('p', { className: 'bt-set-hint' }, t('No professional roles are available.'))
        : h('div', { className: 'bt-role-members', 'aria-busy': busy || undefined }, members.map(member =>
          h(RoleChips, { key: member.id, member, roles, selected: selectedFor(member.id), disabled: readOnly || busy, onToggle: toggle }))),
    catalog ? h('div', { className: 'bt-role-prompts' }, roleDefinitions.map(role => h('section', { key: role.id, className: 'bt-role-card' },
      h(RoleDefinition, { role, readOnly: readOnly || role.protected, onUpdated: () => setReload(value => value + 1) }),
      h(RolePrompt, { role, prompts, apiBindings, readOnly, onUpdated: () => setReload(value => value + 1) })))) : null)
}

export const TASK_ROLE_SETTINGS_CSS = `
.bt-role-intro{margin:0 0 10px}
.bt-role-members{display:flex;flex-direction:column;gap:8px}
.bt-role-member{display:flex;align-items:center;gap:8px;min-width:0}
.bt-role-member-name{flex:0 1 132px;min-width:72px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;line-height:18px;color:var(--bt-ink)}
.bt-role-chips{display:flex;flex:1;flex-wrap:wrap;gap:4px;min-width:0}
.bt-role-chip{height:28px;padding:0 8px;border:1px solid var(--bt-line);border-radius:999px;background:var(--bt-card);color:var(--bt-ink-2);font:inherit;font-size:12px;line-height:16px;cursor:pointer;transition:background-color .12s ease,color .12s ease,border-color .12s ease}
.bt-role-chip:hover:not(:disabled){background:var(--bt-hover);color:var(--bt-ink)}
.bt-role-chip[aria-checked=true]{background:var(--bt-active);border-color:var(--bt-line-2);color:var(--bt-ink);font-weight:500}
.bt-role-chip:focus-visible{outline:2px solid var(--bt-accent);outline-offset:2px}
.bt-role-chip:disabled{cursor:default;opacity:.58}
.bt-role-error{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--bt-danger) 28%,var(--bt-line));border-radius:8px;background:color-mix(in srgb,var(--bt-danger) 7%,var(--bt-card));color:var(--bt-danger);font-size:12px;line-height:16px}
.bt-role-error .bt-mini{flex:none}
.bt-role-prompts{display:flex;flex-direction:column;gap:4px;margin-top:12px;padding-top:10px;border-top:1px solid var(--bt-line)}
.bt-role-card{padding:2px 0;border-bottom:1px solid var(--bt-line)}
.bt-role-card:last-child{border-bottom:0}
.bt-role-definition{border-radius:8px}
.bt-role-definition>summary{display:flex;align-items:center;gap:6px;min-height:28px;padding:0 6px;color:var(--bt-ink);font-size:13px;line-height:18px;cursor:pointer}
.bt-role-definition>summary:hover{background:var(--bt-hover)}
.bt-role-definition>summary .bt-tag{margin-left:auto}
.bt-role-definition-body{display:flex;flex-direction:column;gap:8px;padding:4px 6px 8px}
.bt-role-field{display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-role-enabled{display:flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--bt-ink)}
.bt-role-prompt{border-radius:8px}
.bt-role-prompt>summary{display:flex;align-items:center;gap:6px;min-height:28px;padding:0 6px;color:var(--bt-ink-2);font-size:12px;line-height:16px;cursor:pointer}
.bt-role-prompt>summary:hover{background:var(--bt-hover);color:var(--bt-ink)}
.bt-role-prompt-body{padding:4px 6px 8px}
.bt-role-copy{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:16px;color:var(--bt-ink)}
.bt-role-prompt-edit{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.bt-role-prompt-actions{display:flex;align-items:center;gap:6px}
@media (max-width:520px){.bt-role-member{align-items:flex-start;flex-direction:column;gap:4px}.bt-role-member-name{flex:none}.bt-role-chips{width:100%}}
`
