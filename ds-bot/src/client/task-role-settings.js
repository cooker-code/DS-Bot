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
const roleLabel = role => role.name ?? role.label ?? role.id
const promptBody = prompt => prompt.content ?? prompt.body ?? ''

function latestPrompt(prompts, roleId) {
  return prompts.filter(prompt => prompt.roleId === roleId && prompt.active !== false)
    .sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
}

function RoleDefinition({ role, tools, protocols, readOnly, onUpdated }) {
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
      onUpdated()
    } catch (failure) { setError(failure.message) } finally { setBusy(false) }
  }
  const names = [...new Set([...tools.map(tool => tool.name), ...(selected ?? [])])].sort()
  const required = REQUIRED_ROLE_TOOLS
  const pick = tool => setSelected(current => current.includes(tool) ? current.filter(name => name !== tool) : [...current, tool])
  return h('section', { className: 'bt-role-definition' },
    h('div', { className: 'bt-role-heading' }, h('h3', null, t(roleLabel(role))),
      !role.protected ? h('span', { className: 'bt-tag' }, t(role.enabled === false ? 'Disabled' : 'Enabled')) : null,
      !readOnly && !editing ? h('button', { type: 'button', className: 'bt-mini', onClick: () => { reset(); setEditing(true) } }, t('Edit role')) : null),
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
        h('button', { type: 'button', className: 'bt-mini', disabled: busy || !!readOnly, onClick: () => { reset(); setEditing(false) } }, t('Cancel'))))
      : h('div', { className: 'bt-role-definition-body' },
        h('span', { className: 'bt-set-hint' }, role.tools == null ? t('All available tools') : t('{count} selected tools', { count: new Set([...role.tools, ...required]).size }))),
    h(MarkdownSetting, { title: t('Role description'), label: t('Description for {role}', { role: t(roleLabel(role)) }), settings: true, value: role.description ?? '', maxLength: 20000, readOnly: readOnly || busy, placeholder: t('Describe the responsibilities and expected results.'), onSave: async description => {
      await call('update-task-role-definition', { roleId: role.id, expectedVersion: role.version, description }); onUpdated()
    } }),
    error ? h('p', { role: 'alert', className: 'bt-task-error' }, error) : null)
}

function RolePrompt({ role, prompts, apiBindings, protocols, readOnly, onUpdated }) {
  const prompt = latestPrompt(prompts, role.id)
  const protocol = apiBindings.filter(binding => binding.roleId === role.id && binding.active !== false).sort((a, b) => (b.version ?? 0) - (a.version ?? 0))[0]
  const history = prompts.filter(item => item.roleId === role.id).sort((a, b) => (b.version ?? 0) - (a.version ?? 0))
  const definition = protocols.find(item => item.id === (role.protocol ?? role.id))
  return h('div', { className: 'bt-role-prompt' },
    h('details', null, h('summary', null, t('Default prompt'), prompt ? h('span', { className: 'bt-tag' }, t('Version {version}', { version: prompt.version })) : null),
    h(MarkdownSetting, { key: role.id, title: t('Default prompt'), label: t('Default prompt for {role}', { role: t(roleLabel(role)) }), settings: true, value: promptBody(prompt), maxLength: 20000,
      readOnly: readOnly || !prompt, headerControl: prompt ? h('span', { className: 'bt-tag' }, t('Version {version}', { version: prompt.version })) : null,
      onSave: async content => {
        if (!content.trim()) throw new Error(t('Enter a default prompt.'))
        await call('update-task-role-prompt', { roleId: role.id, expectedVersion: prompt.version, content }); onUpdated()
      } })),
    h('div', { className: 'bt-role-definition-body' },
      h('div', { className: 'bt-role-heading' }, h('h3', null, t('Work interfaces')), definition ? h('span', { className: 'bt-tag' }, t(definition.name)) : null,
        protocol ? h('span', { className: 'bt-tag' }, t('Version {version}', { version: protocol.version })) : null),
      protocol ? h('div', { className: 'bt-role-api-list' }, protocol.actions.map(action => h('code', { key: action }, `${protocol.tool ?? 'project_task'} · ${action}`))) : h('p', { className: 'bt-set-hint' }, t('No API protocol is available.')),
      h('p', { className: 'bt-set-hint' }, t('The work protocol handles task stages and formal results. Tool access is configured separately.')),
      history.length > 1 ? h('details', { className: 'bt-role-history' }, h('summary', null, t('Prompt history ({count})', { count: history.length })),
        history.map(item => h('details', { key: `${item.id}:${item.version}` }, h('summary', null, t('Version {version}', { version: item.version })),
          h(MarkdownSetting, { title: t('Default prompt'), settings: true, value: promptBody(item), readOnly: true })))) : null))
}

function ProtocolPicker({ protocols, value, disabled, onChange }) {
  return h('label', { className: 'bt-role-field' }, h('span', null, t('Work protocol')),
    h('select', { className: 'bt-select', 'aria-label': t('Work protocol'), value, disabled, onChange: event => onChange(event.target.value) },
      protocols.filter(item => item.assignable).map(item => h('option', { key: item.id, value: item.id }, t(item.name)))))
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
    try { await call('create-task-role-definition', { name: name.trim(), protocol, description, content }); onCreated() }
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
  useEffect(() => {
    const abort = new AbortController()
    call('task-role-catalog', undefined, abort.signal).then(value => {
      if (!abort.signal.aborted) { setCatalog(value); setError('') }
    }, failure => { if (!abort.signal.aborted) setError(failure.message) })
    return () => abort.abort()
  }, [reload])
  const refresh = () => setReload(value => value + 1)
  return h('div', { className: 'bt-role-definitions' },
    catalog && !readOnly && !creating ? h('div', { className: 'bt-role-page-actions' }, h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => setCreating(true) }, t('Add role'))) : null,
    creating && catalog ? h(CreateRole, { protocols: catalog.protocols ?? [], readOnly, onCreated: () => { setCreating(false); refresh() }, onCancel: () => setCreating(false) }) : null,
    error ? h('div', { className: 'bt-role-error', role: 'alert' }, error, h('button', { type: 'button', className: 'bt-mini', onClick: refresh }, t('Retry'))) : null,
    !catalog && !error ? h('p', { className: 'bt-set-hint', role: 'status' }, t('Loading roles…')) : null,
    asList(catalog?.roles).map(role => h(Card, { key: role.id },
      h(RoleDefinition, { role, tools: catalog.tools ?? [], protocols: catalog.protocols ?? [], readOnly, onUpdated: refresh }),
      h(RolePrompt, { role, prompts: asList(catalog.prompts), apiBindings: asList(catalog.apiBindings), protocols: catalog.protocols ?? [], readOnly, onUpdated: refresh }))))
}

export const TASK_ROLE_SETTINGS_CSS = `
.bt-role-page-actions{display:flex;justify-content:flex-end}
.bt-role-api-list{display:flex;flex-wrap:wrap;gap:6px;font-size:12px;line-height:18px}
.bt-role-api-list code{padding:2px 6px;border-radius:4px;background:var(--bt-hover);color:var(--bt-ink-2)}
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
