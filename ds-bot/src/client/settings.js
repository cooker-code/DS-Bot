import { AppearancePreview, SettingsOverview, SettingsSearch, settingsSearchRows, SETTINGS_SEARCH_EVENT, focusSettingsTarget } from './settings-discovery.js'
import { Component, createElement as h, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ACCENT_INKS, INKS } from './inks.js'
import { isMainOf } from './sources.js'
import { MESSAGE_WIDTH, allThemes, effectsOf, flatWidthOf, layoutOf, thinkingShown, widthOf } from './themes.js'
import { SearchIcon, CloseIcon, ChevronLeftIcon, ChevronRightIcon, ChatsIcon, ClockIcon, ConnectorIcon, GlobeIcon, InfoIcon, MonitorIcon, PlugIcon, PlusIcon, SlidersIcon, TerminalIcon, SETTINGS_ICONS } from './icons.js'
import { IconAgentPresetOutlineMedium, IconArchiveOutlineMedium, IconPersonalizationOutlineMedium, IconSettingsOutlineMedium, IconUserOutlineMedium } from '@deepseek-ai/dsh-client-ui-primitives'
import { AdminStar, BotAvatar, RoomAvatar } from './mark.js'
import { useEscape } from './overlay-hooks.js'
import { BotSettingsForm, Switch } from './bot-settings.js'
import { Segmented, useGlide } from './motion.js'
import { GroupSettingsForm, NewGroupForm } from './group-settings.js'
import { CreateBot } from './create-bot.js'
import { KeptPrivateSection } from './kept-private.js'
import { KeyIcon, SecretsPage } from './secret-card.js'
import { UsagePage } from './usage-page.js'
import { ConnectorsPage } from './connectors-page.js'
import { ImPage } from './im-page.js'
import { CapabilitiesPage } from './capability-settings.js'
import { BrowserPage } from './browser-settings.js'
import { ComputerPage } from './computer.js'
import { SchedulesPage } from './schedules.js'
import { FeedbackIcon, FeedbackPage } from './feedback.js'
import { AboutPage } from './about.js'
import { ProvidersPage } from './providers-page.js'
import { LocalAgentsPage } from './local-agents-page.js'
import { BotModelsPage } from './bot-models-page.js'
import { RoleDefinitionsPage } from './task-role-settings.js'
import { PromptsPage } from './prompts-page.js'
import { FolderMenu } from './folder-menu.js'
import { ModelMenu } from './model-menu.js'
import { isLocalRoute } from './agent-routes.js'
import { t } from './i18n.js'

const capitalize = word => word[0].toUpperCase() + word.slice(1)

// Settings dialog: a 198px page list beside the page. Bots and group chats each list
// their members, and one opens on its own settings form. Usage widens the dialog.
// DS Bot's pages come first; below a rule, the pages DSH and other plugins register
// (`settings.section`), then Feedback and About. DSH's General rows join General, and
// its Models page opens from DS Bot's Models page as the advanced settings.
const SETTINGS_PAGES = [['overview', 'Overview'], ['general', 'General'], ['roles', 'Role definitions'], ['models', 'Models'], ['local-agents', 'Local agents'], ['bots', 'Bots'], ['bot-models', 'Bot models'], ['prompts', 'Prompts'], ['groups', 'Group chats'], ['connectors', 'Connectors'], ['im', 'IM'], ['capabilities', 'Capabilities'], ['browser', 'Browser'], ['computer', 'Computer use'], ['schedules', 'Scheduled tasks'], ['usage', 'Usage'], ['secrets', 'Secrets'], ['feedback', 'Feedback'], ['about', 'About DS Bot']]
const LAST_PAGES = new Set(['feedback', 'about'])
// DSH sections DS Bot's own pages already hold.
const MERGED_SECTIONS = new Set(['general', 'models'])
// DSH General rows that sit under Appearance; the rest go under More.
const LOOK_ITEMS = ['appearance', 'font-size']
const DSH_ICONS = { account: IconUserOutlineMedium, 'agent-presets': IconAgentPresetOutlineMedium, plugins: IconPersonalizationOutlineMedium, 'archived-sessions': IconArchiveOutlineMedium }
export const dshPages = dsh => (dsh?.sections ?? []).filter(row => row.id !== '' && !MERGED_SECTIONS.has(row.id))
const hasSection = (dsh, id) => (dsh?.sections ?? []).some(row => row.id === id)
const dshItem = (dsh, id) => h('div', { key: id, className: 'bt-dsh-item', 'data-item': id }, dsh.renderSlot('settings.general.item', {}, { only: id }))
const PAGE_ICONS = { ...SETTINGS_ICONS, overview: SlidersIcon, roles: IconUserOutlineMedium, prompts: SlidersIcon, models: SlidersIcon, 'bot-models': IconPersonalizationOutlineMedium, 'local-agents': TerminalIcon, connectors: ConnectorIcon, im: ChatsIcon, capabilities: PlugIcon, browser: GlobeIcon, computer: MonitorIcon, schedules: ClockIcon, secrets: KeyIcon, feedback: FeedbackIcon, about: InfoIcon }

// What each MEMORY.md holds by default, in characters of entry text.
const MEMORY_SIZES = [
  { scope: 'group', label: 'Group memory size', size: 12_000 },
  { scope: 'bot', label: 'Bot memory size', size: 8_000 },
  { scope: 'team', label: 'Team memory size', size: 4_000 },
]
function MemorySize({ label, value, save }) {
  const [text, setText] = useState(String(value))
  useEffect(() => setText(String(value)), [value])
  const commit = () => {
    const number = Number(text)
    if (Number.isInteger(number) && number >= 1_000 && number <= 200_000 && number !== value) save(number)
    else setText(String(value))
  }
  return h('input', { className: 'bt-input bt-set-number', type: 'number', min: 1_000, max: 200_000, step: 1_000, 'aria-label': label, value: text, onChange: event => setText(event.target.value), onBlur: commit, onKeyDown: event => { if (event.key === 'Enter') event.target.blur() } })
}

function SetSection({ title, action = null, className = '', children, setting }) {
  return h('section', { className: `bt-set-section ${className}`.trim(), 'data-setting': setting },
    action ? h('div', { className: 'bt-la-sec-head' }, h('h3', null, title), action) : title ? h('h3', null, title) : null,
    h('div', { className: 'bt-set-card' }, children))
}
function SetRow({ label, hint, children, className = '', setting }) {
  return h('div', { className: `bt-set-row ${className}`.trim(), 'data-setting': setting },
    h('div', { className: 'bt-set-copy' }, h('span', null, label), hint ? h('span', { className: 'bt-set-hint' }, hint) : null),
    children ? h('div', { className: 'bt-set-control' }, children) : null)
}

const LAYOUTS = [['bubble', 'Bubble'], ['flat', 'Flat']]
const EFFECTS = [['full', 'Full'], ['reduced', 'Reduced'], ['off', 'None']]

function Choice({ label, value, options, pick }) {
  return h(Segmented, { label, value, className: 'bt-look-seg' }, options.map(([id, text]) => h('button', {
    key: id, type: 'button', 'aria-pressed': value === id,
    onClick: () => { if (value !== id) pick(id) },
  }, t(text))))
}

// A width in percent of the column. A drag saves once it rests, as the custom accent
// does; a change still waiting when the dialog closes is saved, not dropped.
function WidthSlider({ label, value, save, preview }) {
  const [width, setWidth] = useState(value)
  const pending = useRef(null)
  const timer = useRef(0)
  const saveRef = useRef(save)
  saveRef.current = save
  useEffect(() => { if (pending.current === null) setWidth(value) }, [value])
  const flush = () => {
    const next = pending.current
    pending.current = null
    if (next !== null) saveRef.current(next)
  }
  useEffect(() => () => { clearTimeout(timer.current); flush() }, [])
  const pick = (next) => {
    setWidth(next)
    preview?.(next)
    pending.current = next
    clearTimeout(timer.current)
    timer.current = setTimeout(flush, 350)
  }
  const { min, max, step } = MESSAGE_WIDTH
  return h('div', { className: 'bt-range', style: { '--bt-fill': `${((width - min) / (max - min)) * 100}%` } },
    h('input', { type: 'range', min, max, step, value: width, 'aria-label': label, 'aria-valuetext': `${width}%`, onChange: event => pick(Number(event.target.value)) }),
    h('output', null, `${width}%`))
}

function GeneralPage({ roster, actions, run, dsh }) {
  const items = (dsh?.items ?? []).map(row => row.id).filter(id => id !== '')
  const look = LOOK_ITEMS.filter(id => items.includes(id))
  const more = items.filter(id => !LOOK_ITEMS.includes(id))
  const [draft, setDraft] = useState({})
  const prefs = { ...roster.prefs, ...draft }
  const timer = useRef(0)
  const pendingCustom = useRef(null)
  const preview = patch => setDraft(value => ({ ...value, ...patch }))
  const commit = patch => {
    const visual = Object.fromEntries(Object.entries(patch).filter(([key]) => ['theme', 'accent', 'layout', 'width', 'flatWidth', 'effects', 'thinking'].includes(key)))
    if (Object.hasOwn(patch, 'accent')) { clearTimeout(timer.current);pendingCustom.current = null }
    preview(visual)
    return run(actions.setPrefs(patch)).then(ok => {
      if (!ok) setDraft(value => Object.fromEntries(Object.entries(value).filter(([key, entry]) => !Object.hasOwn(visual, key) || entry !== visual[key])))
      return ok
    })
  }
  useEffect(() => { setDraft(value => Object.fromEntries(Object.entries(value).filter(([key, entry]) => roster.prefs?.[key] !== entry))) }, [roster.prefs])
  const themes = allThemes()
  const current = themes[prefs.theme] ? prefs.theme : 'deepseek'
  const [custom, setCustom] = useState(prefs.accent ?? '#4d6bfe')
  const commitRef = useRef(commit)
  commitRef.current = commit
  const flushCustom = () => {
    const value = pendingCustom.current
    pendingCustom.current = null
    if (value !== null) void commitRef.current({ accent: value })
  }
  useEffect(() => () => { clearTimeout(timer.current);flushCustom() }, [])
  const pickCustom = value => {
    setCustom(value);preview({ accent: value });pendingCustom.current = value
    clearTimeout(timer.current);timer.current = setTimeout(flushCustom, 350)
  }
  return [
    h(AppearancePreview, { key: 'preview', roster: { ...roster, prefs } }),
    h(SetSection, { key: 'look', title: t('Appearance') },
      h(SetRow, { setting: 'theme', label: t('Theme'), hint: t('Colors for the whole team, on every device.') },
        h('select', { className: 'bt-select', 'aria-label': t('Theme'), value: current, onChange: event => commit({ theme: event.target.value }) },
          Object.entries(themes).map(([id, theme]) => h('option', { key: id, value: id }, t(theme.label))))),
      h(SetRow, { setting: 'accent', label: t('Accent'), hint: t('Unread marks, badges, and the brand mark.') },
        h('div', { className: 'bt-swatches' },
          h('button', { type: 'button', className: 'bt-swatch bt-swatch-default', title: t('Theme accent'), 'aria-label': t('Theme accent'), 'aria-pressed': !prefs.accent, onClick: () => commit({ accent: null }) }),
          ACCENT_INKS.map(ink => h('button', {
            key: ink, type: 'button', className: 'bt-swatch', title: t(capitalize(ink)), 'aria-label': t(capitalize(ink)), 'aria-pressed': prefs.accent === INKS[ink][0],
            style: { background: INKS[ink][0] }, onClick: () => commit({ accent: INKS[ink][0] }),
          })),
          h('label', { className: 'bt-swatch bt-swatch-custom', title: t('Custom accent'), 'data-on': Boolean(prefs.accent) && !ACCENT_INKS.some(ink => INKS[ink][0] === prefs.accent) },
            h('input', { type: 'color', value: custom, 'aria-label': t('Custom accent'), onChange: event => pickCustom(event.target.value) })))),
      h(SetRow, { setting: 'layout', label: t('Message layout') }, h(Choice, { label: t('Message layout'), value: layoutOf(prefs), options: LAYOUTS, pick: layout => commit({ layout }) })),
      layoutOf(prefs) === 'flat' ? h(SetRow, { setting: 'flat-width', label: t('Text width') }, h(WidthSlider, { label: t('Text width'), value: flatWidthOf(prefs), preview: flatWidth => preview({ flatWidth }), save: flatWidth => commit({ flatWidth }) })) : null,
      h(SetRow, { setting: 'width', label: t('Bubble width') }, h(WidthSlider, { label: t('Bubble width'), value: widthOf(prefs), preview: width => preview({ width }), save: width => commit({ width }) })),
      h(SetRow, { setting: 'effects', label: t('Interface motion') }, h(Choice, { label: t('Interface motion'), value: effectsOf(prefs), options: EFFECTS, pick: effects => commit({ effects }) })),
      h(SetRow, { setting: 'thinking', label: t('Show thinking') }, h(Switch, { label: t('Show thinking'), on: thinkingShown(prefs), onChange: thinking => commit({ thinking }) })),
      look.map(id => dshItem(dsh, id))),
    h(SetSection, { key: 'new', title: t('New Bots') },
      h(SetRow, { setting: 'default-model', label: t('Default model'), className: 'bt-set-model' },
        h(ModelMenu, {
          bot: { id: 'new-bots', name: t('New Bots'), model: isLocalRoute(prefs.defaultBotModel) ? undefined : prefs.defaultBotModel },
          roster, actions, run, wide: true, withEfforts: false, onPick: defaultBotModel => commit({ defaultBotModel }),
        }),
        prefs.defaultBotModel ? h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => commit({ defaultBotModel: null }) }, t('Reset')) : null)),
    h(SetSection, { key: 'input', title: t('Input') },
      h(SetRow, { setting: 'enter-send', label: t('Enter sends message') }, h(Switch, { label: t('Enter sends message'), on: prefs.enterToSend !== false, onChange: enterToSend => commit({ enterToSend }) }))),
    h(SetSection, { key: 'memory', setting: 'memory', title: t('Memory') },
      h(SetRow, { label: t('Bring up related memory') }, h(Switch, { label: t('Bring up related memory'), on: prefs.memoryAutoRecall !== false, onChange: memoryAutoRecall => commit({ memoryAutoRecall }) })),
      MEMORY_SIZES.map(({ scope, label, size }) => h(SetRow, { key: scope, label: t(label) },
        h(MemorySize, { label: t(label), value: prefs.memoryLimits?.[scope] ?? size, save: value => commit({ memoryLimits: { [scope]: value } }) })))),
    actions.setSurface ? h(SetSection, { key: 'mode', title: t('Mode') },
      actions.surfaceMode?.() === 'agent'
        ? h(SetRow, { label: t('Bot mode') }, h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => actions.setSurface('bot') }, t('Switch')))
        : h(SetRow, { label: t('Classic Agent mode') }, h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => actions.setSurface('agent') }, t('Switch')))) : null,
    h(LocationsSection, { key: 'places', actions, run }),
    more.length > 0 ? h(SetSection, { key: 'more', title: t('More'), className: 'bt-dsh-items' }, more.map(id => dshItem(dsh, id))) : null,
  ]
}

function LocationsSection({ actions, run }) {
  const [team, setTeam] = useState(null)
  const [moving, setMoving] = useState(false)
  const busy = useRef(false)
  useEffect(() => {
    void Promise.resolve(actions.folders()).then(info => setTeam(info?.team ?? null)).catch(() => {})
  }, [])
  const pickTeam = (path) => {
    if (busy.current) return undefined
    busy.current = true
    setMoving(true)
    return run(Promise.resolve(actions.setTeamWorkspace(path)).then((answer) => {
      setTeam(answer.team)
    }).finally(() => {
      busy.current = false
      setMoving(false)
    }))
  }
  return h(SetSection, { setting: 'locations', title: t('Locations'), className: 'bt-set-places' },
    h(SetRow, { label: t('Team workspace'), hint: t('Where Bots without a folder of their own work.') },
      team === null ? null : h(FolderMenu, { value: team, team: true, actions, run, onPick: pickTeam, disabled: moving })))
}

// The first Main Bot is the sidebar tile. Picking another Bot there hands it the role
// in one step; more Main Bots can sit beside it.
function MainBotsSection({ roster, actions, run }) {
  const mains = (roster.mainBotIds ?? []).map(id => roster.byId[id]).filter(Boolean)
  const [first, ...others] = mains
  const candidates = roster.bots.filter(bot => !isMainOf(roster, bot.id))
  return h(SetSection, { title: t('Main Bot') },
    h(SetRow, {
      label: t('Main Bot'),
      hint: first ? t('First in the sidebar. Pick another Bot to hand it the role; {name} then stops being a Main Bot.', { name: first.name }) : undefined,
    },
    h('select', {
      className: 'bt-select', 'aria-label': t('Main Bot'), value: first?.id ?? '',
      onChange: event => run(actions.setMain(event.target.value, true, first ? { replace: first.id } : {})),
    }, first ? null : h('option', { value: '' }, t('Choose a Bot…')), roster.bots.map(bot => h('option', { key: bot.id, value: bot.id }, bot.name)))),
    others.map(bot => h(SetRow, { key: bot.id, label: bot.name, hint: t('Also a Main Bot.') },
      h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => run(actions.setMain(bot.id, true, { primary: true })) }, t('Move to first')),
      h('button', { type: 'button', className: 'bt-soft bt-soft-sm', onClick: () => run(actions.setMain(bot.id, false)) }, t('Remove Main Bot role')))),
    candidates.length > 0 ? h(SetRow, { label: t('Add a Main Bot'), hint: t('Main Bots can create and change Bots, and run every group chat.') },
      h('select', {
        className: 'bt-select', 'aria-label': t('Add a Main Bot'), value: '',
        onChange: (event) => { if (event.target.value) void run(actions.setMain(event.target.value, true)) },
      }, h('option', { value: '' }, t('Choose a Bot…')), candidates.map(bot => h('option', { key: bot.id, value: bot.id }, bot.name)))) : null)
}

const MOTIONS = [['quiet', 'Quiet'], ['normal', 'Normal'], ['lively', 'Lively']]
function MotionSection({ roster, actions, run }) {
  const motion = roster.prefs?.motion === 'quiet' || roster.prefs?.motion === 'lively' ? roster.prefs.motion : 'normal'
  return h(SetSection, { title: t('Animation') },
    h(SetRow, { label: t('Bot animation') },
      h(Segmented, { label: t('Bot animation'), value: motion, className: 'bt-motion-seg' }, MOTIONS.map(([id, label]) => h('button', {
        key: id, type: 'button', 'aria-pressed': motion === id,
        onClick: () => { if (motion !== id) run(actions.setPrefs({ motion: id })) },
      }, t(label))))))
}

function BotsPage({ roster, actions, run, start }) {
  const [creating, setCreating] = useState(start === 'new')
  useEffect(() => { if (start === 'new') setCreating(true) }, [start])
  const newBotBtn = creating ? null : h('button', { type: 'button', className: 'bt-soft bt-soft-sm bt-with-icon', onClick: () => setCreating(true) }, h(PlusIcon), t('New Bot'))
  return [
    h(MainBotsSection, { key: 'main', roster, actions, run }),
    h(MotionSection, { key: 'motion', roster, actions, run }),
    creating ? h(CreateBot, { key: 'create', roster, actions, inline: true, onBack: () => setCreating(false), onCreated: bot => actions.openSettings('bots', bot.id) }) : null,
    h(SetSection, { key: 'bots', title: t('Bots · {count}', { count: roster.bots.length }), action: newBotBtn },
      roster.bots.map(bot => h('button', { key: bot.id, type: 'button', className: 'bt-set-row', onClick: () => actions.openSettings('bots', bot.id) },
        h('span', { className: 'bt-set-bot' },
          h(BotAvatar, { bot, size: 28, badge: false, live: false }),
          h('span', { className: 'bt-row-title' }, bot.name),
          bot.role ? h('span', { className: 'bt-tag' }, bot.role) : null,
          isMainOf(roster, bot.id) ? h('span', { className: 'bt-tag' }, t('Main Bot')) : null,
          bot.hidden && !isMainOf(roster, bot.id) ? h('span', { className: 'bt-tag' }, t('Hidden')) : null),
        h('span', { className: 'bt-chevron' }, h(ChevronRightIcon))))),
    h(KeptPrivateSection, { key: 'kept', roster, actions, run, Section: SetSection, Row: SetRow }),
  ]
}

function GroupsPage({ roster, actions, run }) {
  const [creating, setCreating] = useState(false)
  const newGroupBtn = creating ? null : h('button', { type: 'button', className: 'bt-soft bt-soft-sm bt-with-icon', disabled: roster.bots.length < 2, title: roster.bots.length < 2 ? t('A group chat needs at least two Bots') : undefined, onClick: () => setCreating(true) }, h(PlusIcon), t('Create group chat'))
  return [
    creating ? h(NewGroupForm, { key: 'create', roster, actions, run, onCancel: () => setCreating(false), onCreated: room => actions.openSettings('groups', room.id) }) : null,
    h(SetSection, { key: 'groups', title: t('Group chats · {count}', { count: roster.rooms.length }), action: newGroupBtn },
      roster.rooms.length === 0
        ? h(SetRow, { label: t('No group chats yet.'), hint: t('A group chat lets several Bots work on one thing with you.') })
        : roster.rooms.map((room) => {
            const admin = roster.byId[room.admin]
            return h('button', { key: room.id, type: 'button', className: 'bt-set-row', onClick: () => actions.openSettings('groups', room.id) },
              h('span', { className: 'bt-set-bot' },
                h(RoomAvatar, { room, roster, size: 28 }),
                h('span', { className: 'bt-row-title' }, room.name),
                h('span', { className: 'bt-tag' }, t('{count} members', { count: room.members.length })),
                admin ? h('span', { className: 'bt-tag bt-tag-admin' }, h(AdminStar), admin.name) : null,
                room.hidden ? h('span', { className: 'bt-tag' }, t('Hidden')) : null),
              h('span', { className: 'bt-chevron' }, h(ChevronRightIcon)))
          })),
  ]
}

// A page that throws while it renders shows a line in its place. Uncaught, the
// error takes down the plugin's whole overlay, and no dialog opens again until
// the window reloads. The page's key resets it; Usage stays mounted, so its
// boundary resets when the shown page changes.
class PageBoundary extends Component {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidUpdate(previous) { if (this.state.failed && previous.reset !== this.props.reset) this.setState({ failed: false }) }
  componentDidCatch(error) { console.error('ds-bot: a settings page failed', error) }
  render() { return this.state.failed ? h('div', { className: 'bt-error', role: 'alert' }, t('This page could not be shown.')) : this.props.children }
}

export const SETTINGS_DOMAINS = [['models', 'local-agents', 'bot-models'], ['bots', 'groups', 'schedules'], ['connectors', 'im'], ['computer', 'browser', 'capabilities', 'secrets'], ['about', 'feedback']]

// While `leaving`, the dialog plays its exit and takes no input.
export function SettingsDialog({ page, id, roster, actions, useUpdate, leaving = false, dsh }) {
  const [error, setError] = useState('')
  const [searchOpen, setSearchOpen] = useState(page === 'search')
  useEffect(() => {
    const open = () => setSearchOpen(true)
    window.addEventListener(SETTINGS_SEARCH_EVENT, open)
    return () => window.removeEventListener(SETTINGS_SEARCH_EVENT, open)
  }, [])
  useEffect(() => { if (page === 'search') setSearchOpen(true) }, [page])
  const close = useCallback(() => { if (searchOpen) setSearchOpen(false); else actions.closeSettings() }, [searchOpen])
  useEscape(close)
  const run = promise => Promise.resolve(promise)
    .then(() => { setError(''); return true })
    .catch(failure => { setError(failure?.message ?? String(failure)); return false })
  // A Bot or group deleted while its form is open leaves its page on the list.
  const bot = page === 'bots' && id ? roster.byId[id] : undefined
  const room = page === 'groups' && id ? roster.roomsById[id] : undefined
  const pages = SETTINGS_PAGES.filter(([key]) => key !== 'models' || actions.providers !== undefined)
  const extra = dshPages(dsh)
  // A DSH page is `dsh` with its section id; one no longer registered falls back to General.
  const section = page === 'dsh' ? extra.find(row => row.id === id) : undefined
  // DSH's Models page, one level into Models.
  const advanced = page === 'models' && id === 'advanced' && hasSection(dsh, 'models')
  const shown = section ? 'dsh' : pages.some(([key]) => key === page) ? page : 'general'
  const domain = !bot && !room && !advanced && !section ? SETTINGS_DOMAINS.find(parts => parts.includes(shown))?.filter(key => pages.some(([pageKey]) => pageKey === key)) : undefined
  const scroll = useRef(null)
  const [activePart, setActivePart] = useState(shown)
  useLayoutEffect(() => {
    setActivePart(shown)
    const root = scroll.current
    if (!root) return undefined
    let following = true
    const align = () => { if (following) focusSettingsTarget(root, shown, id) }
    const release = () => { following = false }
    align()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(align) : null
    for (const child of root.children) observer?.observe(child)
    root.addEventListener('wheel', release, { passive: true })
    root.addEventListener('pointerdown', release)
    root.addEventListener('keydown', release)
    return () => { observer?.disconnect();root.removeEventListener('wheel', release);root.removeEventListener('pointerdown', release);root.removeEventListener('keydown', release) }
  }, [shown, id])
  const goPart = key => { focusSettingsTarget(scroll.current, key);setActivePart(key);actions.openSettings(key) }
  const spy = () => {
    if (!domain || !scroll.current) return
    const top = scroll.current.getBoundingClientRect().top + 60
    const parts = [...scroll.current.querySelectorAll('[data-settings-page]')]
    const visible = parts.filter(node => node.getBoundingClientRect().top <= top).at(-1) ?? parts[0]
    if (visible) setActivePart(visible.dataset.settingsPage)
  }
  const usageFocus = shown === 'usage' && id ? id : null
  const label = section ? section.label : advanced ? t('Advanced settings') : t(pages.find(([key]) => key === shown)[1])
  const back = bot ? t('Back to Bots') : room ? t('Back to group chats') : usageFocus ? t('All usage') : advanced ? t('Back to models') : null
  const nav = useGlide(section ? `dsh:${section.id}` : shown, { axis: 'y' })
  // A page enters from the right when it is one level in, from the left when it comes
  // back out, and from below beside it. Usage keeps its own entrance and its data
  // across its own levels, so they share one page.
  const pageKey = `${domain?.join('-') ?? shown}:${bot?.id ?? room?.id ?? section?.id ?? (advanced ? 'advanced' : '')}`
  const depth = bot || room || advanced ? 1 : 0
  const last = useRef({ key: pageKey, depth, move: 'up' })
  if (last.current.key !== pageKey) {
    last.current = { key: pageKey, depth, move: depth > last.current.depth ? 'in' : depth < last.current.depth ? 'out' : 'up' }
  }
  // Usage stays mounted from its first visit until Settings closes: coming back to it
  // shows the same page at once instead of loading it again. Meanwhile it keeps its
  // rendered state off screen (content-visibility).
  const [usageOpened, setUsageOpened] = useState(shown === 'usage')
  if (shown === 'usage' && !usageOpened) setUsageOpened(true)
  const errorLine = error ? h('div', { className: 'bt-error', role: 'alert', style: { padding: 0 } }, error) : null
  const pageButton = (key, text) => h('button', {
    key, type: 'button', className: 'bt-settings-item', 'aria-current': shown === key ? 'page' : undefined, onClick: () => actions.openSettings(key),
  }, h(PAGE_ICONS[key]), t(text))
  const renderPart = part => {
    if (bot && part === 'bots') return h('div', { className: 'bt-settings-form' }, h(BotSettingsForm, { key: bot.id, bot, roster, actions, run }))
    if (room && part === 'groups') return h('div', { className: 'bt-settings-form' }, h(GroupSettingsForm, { key: room.id, room, roster, actions, run }))
    switch (part) {
      case 'overview': return h(SettingsOverview, { roster, actions, run, pages, Section: SetSection, Row: SetRow })
      case 'roles': return h(RoleDefinitionsPage, { readOnly: roster.readOnly })
      case 'general': return h(GeneralPage, { roster, actions, run, dsh })
      case 'models': return advanced ? h('div', { className: 'bt-dsh-section' }, dsh.renderSlot('settings.section', { close }, { only: 'models' })) : h(ProvidersPage, { actions, run, roster, Section: SetSection, start: shown === 'models' && id?.startsWith('provider:') ? id.slice(9) : null, advanced: hasSection(dsh, 'models') ? () => actions.openSettings('models', 'advanced') : null })
      case 'local-agents': return h(LocalAgentsPage, { run, Section: SetSection, Row: SetRow })
      case 'bots': return h(BotsPage, { roster, actions, run, start: shown === part ? id : undefined })
      case 'bot-models': return h(BotModelsPage, { roster, actions, run, Section: SetSection, preset: shown === part ? id : null })
      case 'prompts': return h(PromptsPage, { roster, actions, run, Section: SetSection, Row: SetRow })
      case 'groups': return h(GroupsPage, { roster, actions, run })
      case 'connectors': return h(ConnectorsPage, { roster, actions })
      case 'im': return h(ImPage, { roster, actions })
      case 'capabilities': return h(CapabilitiesPage, { roster, actions, run })
      case 'browser': return h(BrowserPage, { roster, actions, run, Section: SetSection, Row: SetRow })
      case 'computer': return h(ComputerPage, { roster, actions, run, Section: SetSection, Row: SetRow, Switch })
      case 'schedules': return h(SchedulesPage, { roster, actions, start: shown === part ? id ?? undefined : undefined })
      case 'secrets': return h(SecretsPage, { roster, actions, run, Section: SetSection })
      case 'feedback': return h(FeedbackPage, { actions, run, Section: SetSection, Row: SetRow })
      case 'about': return h(AboutPage, { useUpdate, actions, run, Section: SetSection, Row: SetRow })
      case 'dsh': return section ? h('div', { className: 'bt-dsh-section' }, dsh.renderSlot('settings.section', { close }, { only: section.id })) : null
      default: return null
    }
  }
  return h('div', { className: 'bt-settings-layer', 'data-leaving': leaving || undefined },
    h('div', { className: 'bt-scrim', onMouseDown: close }),
    h('div', { className: 'bt-settings', role: 'dialog', 'aria-modal': true, 'aria-label': t('Settings'), 'data-shortcut-modal': 'settings' },
      h('nav', { ref: nav.box, className: 'bt-settings-nav', 'aria-label': t('Settings pages') },
        h('span', { ref: nav.thumb, className: 'bt-thumb', 'aria-hidden': true }),
        h('button', { type: 'button', className: 'bt-settings-item', onClick: () => setSearchOpen(true), 'aria-label': t('Search settings') }, h(SearchIcon), t('Search settings'), ' ⌘K'),
        pages.filter(([key]) => !LAST_PAGES.has(key)).map(([key, text]) => pageButton(key, text)),
        extra.length > 0 ? h('span', { className: 'bt-settings-rule', 'aria-hidden': true }) : null,
        extra.map(row => h('button', {
          key: `dsh:${row.id}`, type: 'button', className: 'bt-settings-item', 'aria-current': section?.id === row.id ? 'page' : undefined,
          onClick: () => actions.openSettings('dsh', row.id),
        }, h('span', { className: 'bt-settings-icon', 'aria-hidden': true }, dsh.renderSlot('settings.section.icon', { size: 16, active: section?.id === row.id }, {
          only: row.id, fallback: h(DSH_ICONS[row.id] ?? IconSettingsOutlineMedium, { size: 16 }),
        })), row.label)),
        h('span', { className: 'bt-settings-rule', 'aria-hidden': true }),
        pages.filter(([key]) => LAST_PAGES.has(key)).map(([key, text]) => pageButton(key, text))),
      h('div', { className: 'bt-settings-main' },
        h('div', { className: 'bt-settings-head' },
          back ? h('button', { type: 'button', className: 'bt-icon-btn', 'aria-label': back, title: back, onClick: () => actions.openSettings(shown) }, h(ChevronLeftIcon)) : null,
          h('h2', { key: bot?.id ?? room?.id ?? section?.id ?? (advanced ? 'advanced' : shown) }, bot?.name ?? room?.name ?? label),
          dsh ? h('div', { className: 'bt-settings-actions' }, dsh.renderSlot('settings.action', {})) : null),
        domain ? h('nav', { className: 'bt-settings-anchors', 'aria-label': t('On this page') }, domain.map(key => h('button', { key, type: 'button', className: 'bt-mini', 'aria-current': activePart === key ? 'location' : undefined, onClick: () => goPart(key) }, t(pages.find(([page]) => page === key)[1])))) : null,
        shown === 'usage' ? null : h('div', { ref: scroll, onScroll: spy, 'data-settings-page': domain ? undefined : shown, key: pageKey, className: 'bt-settings-scroll bt-settings-page', 'data-move': last.current.move },
          errorLine,
          domain ? domain.map(part => h('section', { key: part, className: 'bt-settings-domain', 'data-settings-page': part },
            h('h3', null, t(pages.find(([key]) => key === part)[1])), h(PageBoundary, { reset: part }, renderPart(part)))) : h(PageBoundary, { reset: shown }, renderPart(shown))),
        usageOpened ? h('div', { key: 'usage', className: 'bt-settings-scroll bt-settings-usage', 'data-off': shown === 'usage' ? undefined : '', 'aria-hidden': shown === 'usage' ? undefined : true },
          shown === 'usage' ? errorLine : null,
          h(PageBoundary, { reset: shown }, h(UsagePage, { roster, actions, focusId: usageFocus }))) : null),
      searchOpen ? h(SettingsSearch, { rows: settingsSearchRows(pages, extra, roster), close: () => setSearchOpen(false), onPick: item => { setSearchOpen(false); actions.openSettings(item.page, item.id) } }) : null,
      h('button', { type: 'button', className: 'bt-settings-close', 'aria-label': t('Close settings'), onClick: close }, h(CloseIcon))))
}
