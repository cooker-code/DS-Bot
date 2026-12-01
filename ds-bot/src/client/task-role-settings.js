import { createElement as h, Fragment, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Caret, useAnchoredMenu } from './model-menu.js'
import { CheckIcon } from './icons.js'
import { REQUIRED_ROLE_TOOLS } from '../shared/task-roles.js'
import { call } from './api.js'
import { Card } from './bot-settings.js'
import { MarkdownField, MarkdownSetting } from './markdown-field.js'
import { t } from './i18n.js'

// These are ordinary group roles.  Administrator and task-coordinator appointments
// deliberately stay on their existing, separately validated room fields.

const asList = value => Array.isArray(value) ? value : Object.values(value ?? {})
const roleLabel = role => role.id === 'reception' ? 'Admin' : role.name ?? role.label ?? role.id
const promptBody = prompt => prompt?.content ?? prompt?.body ?? ''
const orderedRoles = roles => asList(roles).sort((a, b) => {
  const rank = role => role.id === 'reception' ? 0 : role.id === 'coordination' ? 1 : 2
  return rank(a) - rank(b)
})
const ACTION_LABELS = {
  read: 'Read task', roles: 'View team roles', reply: 'Reply to user',
  delegate: 'Hand off task to assistant', retry_handoff: 'Retry task handoff', report: 'Report task progress',
  submit_requirements: 'Define requirements', resolve_issue: 'Resolve issues', inspect_recovery: 'Inspect recovery',
  resume: 'Resume work', takeover: 'Reassign work', clarify: 'Ask for clarification',
  start: 'Start work', checkpoint: 'Save progress', submit: 'Submit result', block: 'Report blocker',
  return_for_changes: 'Request changes', record_merge: 'Record merge result', integrate: 'Merge approved changes',
}
const PROTOCOL_LABELS = {
  development: 'Implementation and research', testing: 'Independent review', 'git-integration': 'Git merge',
}

function latestPrompt(prompts, roleId) {
  return prompts.filter(prompt => prompt.roleId === roleId && prompt.active !== false)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
}

function RoleDefinition({ role, tools, protocols, readOnly, onUpdated, onEditingChange }) {
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState(role.name ?? '')
  const [protocol, setProtocol] = useState(role.protocol ?? role.id)
  const [enabled, setEnabled] = useState(role.enabled !== false)
  const [selected, setSelected] = useState(role.tools ?? null)
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const reset = () => {
    setName(role.name ?? ''); setProtocol(role.protocol ?? role.id); setEnabled(role.enabled !== false)
    setSelected(role.tools ?? null); setSearch(''); setError('')
  }
  const save = async () => {
    if (readOnly || busy || !name.trim()) return
    setBusy(true); setError('')
    try {
      await call('update-task-role-definition', { roleId: role.id, expectedVersion: role.version, tools: selected,
        ...(!role.protected && { name: name.trim(), enabled, ...(role.source === 'user' && { protocol }) }) })
      setEditing(false)
      onEditingChange('definition', false)
      onUpdated()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const names = [...new Set([...tools.map(tool => tool.name), ...(selected ?? [])])].sort()
  const required = REQUIRED_ROLE_TOOLS
  const pick = tool => setSelected(current => current.includes(tool) ? current.filter(name => name !== tool) : [...current, tool])
  return h('section', { className: 'bt-role-definition' },
    h('div', { className: 'bt-role-heading' }, h('h3', null, t(roleLabel(role))),
      !role.protected ? h('span', { className: 'bt-tag' }, t(role.enabled === false ? 'Disabled' : 'Enabled')) : null,
      !readOnly && !editing ? h('button', { type: 'button', className: 'bt-mini', onClick: () => { reset(); setEditing(true); onEditingChange('definition', true) } }, t('Edit role')) : null),
    editing ? h('div', { className: 'bt-role-definition-body' },
      !role.protected ? h(Fragment, null,
        h('label', { className: 'bt-role-field' }, h('span', null, t('Name')), h('input', { className: 'bt-input', value: name, disabled: busy || !!readOnly, maxLength: 120, onChange: event => setName(event.target.value) })),
        role.source === 'user' ? h(ProtocolPicker, { protocols, value: protocol, disabled: busy || !!readOnly, onChange: setProtocol }) : null,
        h('label', { className: 'bt-role-enabled' }, h('input', { type: 'checkbox', checked: enabled, disabled: busy || !!readOnly, onChange: event => setEnabled(event.target.checked) }), t('Enabled'))) : null,
      h('label', { className: 'bt-role-enabled' }, h('input', { type: 'checkbox', checked: selected === null, disabled: busy || !!readOnly,
        onChange: event => setSelected(event.target.checked ? null : [...required]) }), t('Use all available tools')),
      selected !== null ? h('div', { className: 'bt-role-tool-picker' },
        h('input', { className: 'bt-input', type: 'search', value: search, placeholder: t('Search tools'), 'aria-label': t('Search tools'), onChange: event => setSearch(event.target.value) }),
        h('div', { className: 'bt-role-tool-list', role: 'group', 'aria-label': t('Allowed tools') },
          names.filter(name => name.toLowerCase().includes(search.toLowerCase())).map(name => h('label', { key: name, className: 'bt-role-enabled' },
            h('input', { type: 'checkbox', checked: required.includes(name) || selected.includes(name), disabled: busy || !!readOnly || required.includes(name), onChange: () => pick(name) }),
            h('span', null, name), required.includes(name) ? h('span', { className: 'bt-set-hint' }, t('Required')) : null)))) : null,
      h('p', { className: 'bt-set-hint' }, t('Task, messaging, and question tools remain available. Other permissions still apply. Local agents manage their own native tools.')),
      h('div', { className: 'bt-role-prompt-actions' },
        h('button', { type: 'button', className: 'bt-soft bt-soft-sm', disabled: busy || !!readOnly || !name.trim(), onClick: save }, t('Save changes')),
        h('button', { type: 'button', className: 'bt-mini', disabled: busy || !!readOnly, onClick: () => { reset(); setEditing(false); onEditingChange('definition', false) } }, t('Cancel'))))
      : h('div', { className: 'bt-role-definition-body' },
        h('span', { className: 'bt-set-hint' }, t('Allowed tools') + ': ' + (role.tools == null ? t('All available tools') : t('{count} selected tools', { count: new Set([...role.tools, ...required]).size })))),
    h(MarkdownSetting, { title: t('Role description'), label: t('Description for {role}', { role: t(roleLabel(role)) }), settings: true, value: role.description ?? '', maxLength: 20000, readOnly: readOnly || busy, placeholder: t('No role description yet.'), onEditingChange: active => onEditingChange('description', active), onSave: async description => {
      await call('update-task-role-definition', { roleId: role.id, expectedVersion: role.version, description }); onUpdated()
    } }),
    error ? h('p', { role: 'alert', className: 'bt-task-error' }, error) : null)
}

function RolePrompt({ role, prompts, apiBindings, readOnly, onUpdated, onEditingChange }) {
  const prompt = latestPrompt(prompts, role.id)
  const protocol = apiBindings.filter(binding => binding.roleId === role.id && binding.active !== false).sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
  const history = prompts.filter(item => item.roleId === role.id).sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
  const [version, setVersion] = useState('current')
  const [editing, setEditing] = useState(false)
  const displayed = version === 'current' ? prompt : history.find(item => String(item.version) === version) ?? prompt
  const historical = displayed !== prompt
  const translated = !historical && displayed?.displayContent
  return h('div', { className: 'bt-role-prompt' },
    h(MarkdownSetting, { key: `${role.id}:${version}`, title: t('Role instructions'), label: t('Default prompt for {role}', { role: t(roleLabel(role)) }), settings: true, value: translated || promptBody(displayed), maxLength: 20000,
      readOnly: readOnly || !prompt || historical || !!translated, hint: historical ? t('Historical instructions, read only.') : translated ? t('Chinese translation of the system instructions. The saved version is unchanged.') : undefined,
      headerControl: history.length > 1 ? h('select', { className: 'bt-select', value: version, disabled: editing, 'aria-label': t('Instruction history'), onChange: event => setVersion(event.target.value) },
        h('option', { value: 'current' }, t('Current instructions')),
        history.filter(item => item !== prompt).map(item => h('option', { key: item.version, value: String(item.version) }, t('Version {version}', { version: item.version })))) : null,
      onEditingChange: active => { setEditing(active); onEditingChange('prompt', active) },
      onSave: async content => {
        if (!content.trim()) throw new Error(t('Enter a default prompt.'))
        await call('update-task-role-prompt', { roleId: role.id, expectedVersion: prompt.version, content }); onUpdated()
      } }),
    h('section', { className: 'bt-set-row bt-bs-stack', 'aria-label': t('Task actions') },
      h('h3', { className: 'bt-bs-label' }, t('Task actions')),
      protocol ? h('ul', { className: 'bt-role-action-list' }, protocol.actions.map(action => h('li', { key: action }, t(ACTION_LABELS[action] ?? action))))
        : h('p', { className: 'bt-set-hint' }, t('No task actions are available.'))))
}

function ProtocolPicker({ protocols, value, disabled, onChange }) {
  return h('label', { className: 'bt-role-field' }, h('span', null, t('Task type')),
    h('select', { className: 'bt-select', 'aria-label': t('Task type'), value, disabled, onChange: event => onChange(event.target.value) },
      protocols.filter(item => item.assignable).map(item => h('option', { key: item.id, value: item.id }, t(PROTOCOL_LABELS[item.id] ?? item.name)))))
}

function CreateRole({ protocols, readOnly, onCreated, onCancel }) {
  const [name, setName] = useState('')
  const [protocol, setProtocol] = useState('development')
  const [description, setDescription] = useState('')
  const [content, setContent] = useState(protocols.find(item => item.id === 'development')?.defaultPrompt ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const save = async () => {
    if (busy || readOnly || !name.trim() || !content.trim()) return
    setBusy(true); setError('')
    try { const created = await call('create-task-role-definition', { name: name.trim(), protocol, description, content }); onCreated(created.id) }
    catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  return h(Card, { title: t('Add role') },
    h('div', { className: 'bt-role-definition-body' },
      h('label', { className: 'bt-role-field' }, h('span', null, t('Name')), h('input', { className: 'bt-input', 'aria-label': t('Role name'), value: name, disabled: busy || readOnly, maxLength: 120, autoFocus: true, onChange: event => setName(event.target.value) })),
      h(ProtocolPicker, { protocols, value: protocol, disabled: busy || readOnly, onChange: next => { setProtocol(next); if (content === protocols.find(item => item.id === protocol)?.defaultPrompt) setContent(protocols.find(item => item.id === next)?.defaultPrompt ?? '') } })),
    h(MarkdownField, { title: t('Role description'), label: t('Role description'), settings: true, draft: description, value: description, maxLength: 20000, busy: busy || readOnly,
      onEdit: () => {}, onChange: setDescription, onCancel, showActions: false }),
    h(MarkdownField, { title: t('Default prompt'), label: t('Default prompt'), settings: true, draft: content, value: content, maxLength: 20000, busy: busy || readOnly,
      onEdit: () => {}, onChange: setContent, onCancel, showActions: false }),
    h('div', { className: 'bt-role-prompt-actions bt-role-definition-body' },
      h('button', { type: 'button', className: 'bt-soft bt-soft-sm', disabled: busy || readOnly || !name.trim() || !content.trim(), onClick: save }, t('Create role')),
      h('button', { type: 'button', className: 'bt-mini', disabled: busy, onClick: onCancel }, t('Cancel'))),
    error ? h('p', { className: 'bt-error', role: 'alert' }, error) : null)
}

export function useMemberRoles(room) {
  const [catalog, setCatalog] = useState(null)
  const [bindings, setBindings] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reload, setReload] = useState(0)
  const flight = useRef(false)
  useEffect(() => {
    const abort = new AbortController()
    setBindings(null)
    Promise.all([call('task-role-catalog', undefined, abort.signal), call('get-task-role-bindings', { roomId: room.id }, abort.signal)]).then(([nextCatalog, nextBindings]) => {
      if (!abort.signal.aborted) { setCatalog(nextCatalog); setBindings(nextBindings) }
    }, failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [room.id, room.memberRoleVersion, room.members.join('\0'), reload])
  const roles = asList(catalog?.roles).filter(role => !role.protected && !['reception', 'coordination'].includes(role.id))
  const selectedFor = botId => Object.entries(bindings?.roles ?? {}).filter(([id, role]) => roles.some(role => role.id === id) && role.members?.includes(botId)).map(([id]) => id)
  const toggle = async (botId, roleId) => {
    if (!bindings || flight.current) return
    flight.current = true; setBusy(true); setError('')
    const members = room.members.map(id => ({ botId: id, roleIds: selectedFor(id) }))
    const member = members.find(member => member.botId === botId)
    member.roleIds = member.roleIds.includes(roleId) ? member.roleIds.filter(id => id !== roleId) : [...member.roleIds, roleId]
    try { setBindings(await call('set-task-role-bindings', { roomId: room.id, expectedVersion: bindings.version, members })) }
    catch (failure) { setError(failure.message); setReload(value => value + 1) }
    finally { flight.current = false; setBusy(false) }
  }
  return { roles, bindings, selectedFor, toggle, error, busy, retry: () => { setError(''); setReload(value => value + 1) } }
}

export function MemberRoleMenu({ member, room, roleState, disabled, hasAdmin, update }) {
  const { isOpen, shownPlace, leaving, button, menu, open, close } = useAnchoredMenu()
  const admin = room.admin === member.id, assistant = room.projectAssistantId === member.id
  const [saving, setSaving] = useState(false)
  const current = admin ? 'admin' : assistant ? 'assistant' : 'member'
  const appointments = [['admin', 'Admin'], ['assistant', 'Task assistant']]
  const selected = roleState.selectedFor(member.id)
  const labels = [current !== 'member' && t(appointments.find(([id]) => id === current)[1]), ...roleState.roles.filter(role => selected.includes(role.id)).map(role => t(roleLabel(role)))].filter(Boolean)
  const appointment = async value => {
    if (saving) return
    setSaving(true)
    try {
      await update(value === current ? (admin ? { admin: null, projectAssistantId: null } : { projectAssistantId: null })
        : value === 'assistant' ? { projectAssistantId: member.id }
        : value === 'admin' ? { admin: member.id, ...(assistant && { projectAssistantId: null }) }
          : admin ? { admin: null, projectAssistantId: null } : { projectAssistantId: null })
    } finally { setSaving(false) }
  }
  const tick = checked => h('span', { className: 'bt-model-tick', 'aria-hidden': true }, checked ? h(CheckIcon) : null)
  return h(Fragment, null,
    h('button', { type: 'button', ref: button, className: 'bt-model-trigger bt-role-trigger', disabled, 'aria-label': `${member.name} · ${t('Role')}`,
      'aria-haspopup': 'menu', 'aria-expanded': isOpen, onClick: isOpen ? close : open, title: labels.join(', ') },
      h('span', { className: 'bt-model-name' }, labels.join(', ') || t('Select roles')), h(Caret)),
    shownPlace ? createPortal(h('div', { ref: menu, role: 'menu', className: 'bt-menu bt-model-menu', 'aria-label': `${member.name} · ${t('Role')}`, style: shownPlace, 'data-leaving': leaving || undefined },
      appointments.map(([id, label]) => h('button', { key: id, type: 'button', role: 'menuitemcheckbox', 'aria-checked': current === id,
        disabled: disabled || saving || roleState.busy || (id === 'assistant' && (admin || (!assistant && !hasAdmin))), onClick: () => { void appointment(id) } },
        h('span', { className: 'bt-menu-label' }, t(label)), tick(current === id))),
      !roleState.bindings ? h('div', { className: 'bt-model-none', role: 'status' }, t('Loading roles…')) : null,
      roleState.roles.filter(role => role.enabled !== false || selected.includes(role.id)).map(role => h('button', { key: role.id, type: 'button', role: 'menuitemcheckbox', 'aria-checked': selected.includes(role.id),
        disabled: disabled || saving || roleState.busy || !roleState.bindings, onClick: () => { void roleState.toggle(member.id, role.id) } },
        h('span', { className: 'bt-menu-label' }, t(roleLabel(role))), role.enabled === false ? h('span', { className: 'bt-tag' }, t('Disabled')) : null, tick(selected.includes(role.id))))) , document.body) : null)
}

export function RoleDefinitionsPage({ readOnly }) {
  const [creating, setCreating] = useState(false)
  const [catalog, setCatalog] = useState(null)
  const [error, setError] = useState('')
  const [reload, setReload] = useState(0)
  const [selected, setSelected] = useState('')
  const [editors, setEditors] = useState({})
  useEffect(() => {
    const abort = new AbortController()
    call('task-role-catalog', undefined, abort.signal).then(value => {
      if (!abort.signal.aborted) {
        setCatalog(value); setError('')
        const roles = orderedRoles(value.roles)
        setSelected(current => roles.some(role => role.id === current) ? current : roles[0]?.id ?? '')
      }
    }, failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [reload])
  const refresh = () => setReload(value => value + 1)
  const roles = orderedRoles(catalog?.roles)
  const role = roles.find(item => item.id === selected)
  const editing = Object.values(editors).some(Boolean)
  const onEditingChange = (field, active) => setEditors(current => ({ ...current, [field]: active }))
  return h('div', { className: 'bt-role-definitions' },
    catalog ? h('div', { className: 'bt-role-page-actions' },
      h('label', { className: 'bt-role-field' }, h('span', null, t('Current role')),
        h('select', { className: 'bt-select', 'aria-label': t('Current role'), value: selected, disabled: creating || editing, onChange: event => setSelected(event.target.value) },
          roles.map(item => h('option', { key: item.id, value: item.id }, t(roleLabel(item)))))),
      !readOnly ? h('button', { type: 'button', className: 'bt-soft bt-soft-sm', disabled: creating || editing, onClick: () => setCreating(true) }, t('Add role')) : null) : null,
    editing ? h('p', { className: 'bt-set-hint', role: 'status' }, t('Save or cancel your edits before switching roles.')) : null,
    creating && catalog ? h(CreateRole, { protocols: catalog.protocols ?? [], readOnly, onCreated: id => { setSelected(id); setCreating(false); refresh() }, onCancel: () => setCreating(false) }) : null,
    error ? h('div', { className: 'bt-role-error', role: 'alert' }, error, h('button', { type: 'button', className: 'bt-mini', onClick: refresh }, t('Retry'))) : null,
    !catalog && !error ? h('p', { className: 'bt-set-hint', role: 'status' }, t('Loading roles…')) : null,
    role && !creating ? h(Card, { key: role.id },
      h(RoleDefinition, { role, tools: catalog.tools ?? [], protocols: catalog.protocols ?? [], readOnly, onUpdated: refresh, onEditingChange }),
      h(RolePrompt, { role, prompts: asList(catalog.prompts), apiBindings: asList(catalog.apiBindings), readOnly, onUpdated: refresh, onEditingChange })) : null)
}

export const TASK_ROLE_SETTINGS_CSS = `
.bt-role-page-actions{display:flex;align-items:flex-end;gap:12px;flex-wrap:wrap}
.bt-role-page-actions .bt-role-field{flex:1;min-width:160px}
.bt-role-page-actions .bt-select{width:100%}
.bt-role-page-actions .bt-soft{flex:none;min-height:36px}
.bt-role-action-list{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:8px 24px;margin:0;padding-left:18px;font-size:13px;line-height:18px;color:var(--bt-ink-2)}
.bt-role-definitions{display:flex;flex-direction:column;gap:16px}
.bt-role-trigger{max-width:300px;min-width:140px}
.bt-role-trigger .bt-model-name{white-space:normal;overflow-wrap:anywhere;text-align:left}
.bt-role-heading{display:flex;align-items:center;gap:8px;padding:4px 6px}
.bt-role-heading h3{margin:0;font-size:13px;line-height:18px;font-weight:600}
.bt-role-heading .bt-mini{margin-left:auto}
.bt-role-tool-picker{display:flex;flex-direction:column;gap:8px}
.bt-role-tool-list{display:flex;flex-direction:column;gap:8px;max-height:220px;overflow:auto}
.bt-role-tool-list label{min-height:28px;overflow-wrap:anywhere}
.bt-role-error{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px;padding:8px 10px;border:1px solid color-mix(in srgb,var(--bt-danger) 28%,var(--bt-line));border-radius:8px;background:color-mix(in srgb,var(--bt-danger) 7%,var(--bt-card));color:var(--bt-danger);font-size:12px;line-height:16px}
.bt-role-error .bt-mini{flex:none}
.bt-role-definition{border-radius:8px}
.bt-role-definition-body{display:flex;flex-direction:column;gap:8px;padding:4px 6px 8px}
.bt-role-field{display:flex;flex-direction:column;gap:4px;font-size:12px;line-height:16px;color:var(--bt-ink-2)}
.bt-role-enabled{display:flex;align-items:center;gap:8px;font-size:12px;line-height:16px;color:var(--bt-ink)}
.bt-role-prompt{border-radius:8px}
.bt-role-prompt>summary{display:flex;align-items:center;gap:6px;min-height:28px;padding:0 6px;color:var(--bt-ink-2);font-size:12px;line-height:16px;cursor:pointer}
.bt-role-prompt>summary:hover{background:var(--bt-hover);color:var(--bt-ink)}
.bt-role-prompt-body{padding:4px 6px 8px}
.bt-role-copy{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;line-height:16px;color:var(--bt-ink)}
.bt-role-field textarea{height:auto;min-height:80px;resize:vertical}
.bt-role-prompt-edit textarea{height:auto;min-height:160px;resize:vertical}
.bt-role-prompt-edit{display:flex;flex-direction:column;gap:8px;margin-top:8px}
.bt-role-prompt-actions{display:flex;align-items:center;gap:6px}
`
