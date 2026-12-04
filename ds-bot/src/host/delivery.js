// Delivery: how one Bot, the user, or DS Bot itself puts a message into a Bot Session.
import { scopeFields, scopeOf, tagged } from './task-routing.js'
import { projectRoomForCard } from './project-tasks.js'
import { randomUUID } from 'node:crypto'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { HISTORY_TIMEOUT_MS, LONG_HEAD, MESSAGE_INLINE_MAX, READ_LINE_MAX, SOURCE_KIND, TEXT_KEPT, TEXT_SHOW_MAX } from './constants.js'
import { headOf, textOf } from './text.js'

export function install(rt) {
  const { ctx, state } = rt

  const resolveAgent = async (sessionId) => {
    const resolved = await ctx.sessionController.resolveAgent(sessionId)
    if ('error' in resolved) throw Object.assign(new Error(resolved.error?.message ?? 'Session unavailable'), { code: resolved.error?.code })
    rt.hideBotUnusedTools(resolved.agent)
    return resolved.agent
  }

  const headerFor = (role, fromName, roomName, audience, note = 'new message', deferred = false, { resumed = false, retried = false, resent = false, abandoned = false, asker } = {}) => {
    // What came back for work another Bot gave this one says where its answer goes.
    const goesOn = asker === undefined ? '' : ` · for the work ${asker} asked you for; your answer goes to ${asker} once everything you handed on is back`
    // A wait the user gave up reads as its own thing: the other Bot never answered.
    if (abandoned) return `[Waiting given up · ${fromName} did not hand back this work; go on with the work it was for${goesOn}]`
    if (deferred && role === 'reply') return `[Reply from ${fromName} · you read it during your last task; go on with the work it is for now${goesOn}]`
    if (deferred && role === 'report') return `[Group chat "${roomName}" · replies to your post · you read them during your last task; go on with the work they are for now${goesOn}]`
    if (deferred && role !== 'room') return `[Message from ${fromName} · you read it during your last task; answer it now]`
    if (retried && role !== 'room') return '[Your last reply wrote a tool call as text, so nothing ran]'
    if (resumed && role === 'resume') return '[DeepSeek Harness restarted while you were working]'
    if (resumed && role !== 'room') return `[Message from ${fromName} · DeepSeek Harness restarted while you were working on it]`
    if (resent && role === 'reply') return `[Reply from ${fromName} · DeepSeek Harness restarted before it could reach you]`
    if (resent && role !== 'room') return `[Message from ${fromName} · DeepSeek Harness restarted before it could reach you]`
    if (role === 'reply') return `[Reply from ${fromName}${goesOn}]`
    if (role === 'stopped') return `[Stopped by ${fromName}]`
    if (role === 'room') return `[Group chat "${roomName}" · ${note}]`
    if (role === 'report') return `[Group chat "${roomName}" · replies to your post${goesOn}]`
    if (role === 'kickoff') return '[Bot team setup]'
    if (role === 'continue') return '[Retry after a failed turn]'
    // The editor can be the user or a Bot (its own tool call, or a Main Bot's):
    // the header stays neutral about who changed the profile.
    if (role === 'update') return '[Your profile was updated — follow the latest version]'
    if (role === 'secret') return '[Secret card]'
    if (audience === 'user') return `[Message from ${fromName} · the user sees your reply here]`
    return `[Message from ${fromName}]`
  }

  // Roles recorded as team exchanges.
  const EXCHANGE_ROLES = new Set(['request', 'reply', 'stopped', 'note'])

  // What two Bots say to each other is in the book of the pair (ledger.js), whole, written
  // before the message goes out. A message is shown once a record says it was delivered.
  const pairBook = (a, b) => `pair-${[String(a), String(b)].sort().join('-')}`
  // A pair's book starts from the exchanges a team kept in state.json before the ledger.
  rt.ledger.importer('pair-', book => state.exchanges
    .filter(entry => entry.from !== undefined && entry.to !== undefined && pairBook(entry.from, entry.to) === book)
    .map(entry => ({ ...entry, delivered: true })))
  // A message shows the text its delivery carried: the last record of its id written before
  // a delivery mark. A merged request whose replacement never went out keeps the text that did.
  function pairMessages(a, b) {
    const written = new Map()
    const shown = new Map()
    for (const record of rt.ledger.records(pairBook(a, b))) {
      if (record.event === 'delivered') {
        if (written.has(record.id)) shown.set(record.id, written.get(record.id))
      } else if (record.event === undefined) {
        written.set(record.id, record)
        if (record.delivered === true) shown.set(record.id, record)
      }
    }
    return [...shown.values()]
  }

  // `sessionId` defaults to the recipient's own chat; group turns name its group Session.
  // `deferred`: a request the Bot already read mid-turn, handed back to answer in a
  // turn of its own; its exchange was recorded when it first arrived. `resumed` and
  // `retried` carry on a turn that a restart cut off or that wrote its tool call as
  // text (resume.js, turns.js); their exchange is recorded already too. `resent` is
  // a message a shutdown cancelled; its first send may not have been recorded.
  // `askedBy` is the member whose @mention called a group turn (groups.js).
  // `fromRoomId`: the group whose Session the sender wrote from; the reply goes back
  // to that Session (turns.js). `images` and `files` go along as image and file blocks,
  // which DSH projects for the recipient's model and tools. `length`: the whole message's
  // length when it went as a file (attachLong). `work`: the work (handoffs.js) a
  // result that came back goes on with. `merged`: a request that takes in an earlier
  // one its recipient had not read, under that one's exchange. `fromPart`: the Session
  // of the sending Bot, which a reply comes back to when that is a background part.
  async function deliver({ deduplicate = false, validateDestination, taskId, requirementVersion, retryOf, handoffType, handoffText, parentExchangeId, workProtocol = false, silent = false, workQuestion, workAnswer = false, protocolReturn, protocolDeliveryId, controlNotice = false, groupHandoffSeqs, projectActorId, cardRound, dispatchInput, retryFailedAt, previousOutput, intakeId, intakeSeq, receptionContractVersion, fromId, fromName: senderName, toId, sessionId, text, role, replyTo, roomId, audience, note, exchangeId = randomUUID(), steer = false, deferred = false, resumed = false, retried = false, resent = false, merged = false, abandoned = false, recordExchange = true, askedBy, fromRoomId, fromPart, images = [], files = [], length, work }) {
    if (!controlNotice && [exchangeId, work, replyTo, workQuestion].some(id => rt.protocolCancelled?.(id))) return exchangeId
    const key = taskId ?? intakeId
    const from = rt.botOf(fromId)
    const to = rt.botOf(toId)
    if (to === undefined) throw new Error(`Unknown Bot ${toId}`)
    const fromName = senderName ?? from?.name ?? 'You'
    const room = rt.roomOf(roomId)
    const asker = work === undefined ? undefined : rt.botOf(state.works?.[work]?.from)?.name
    // Session events reject `undefined` members, so optional fields are omitted instead.
    const source = {
      kind: SOURCE_KIND,
      form: 'relay',
      ...(projectActorId && { projectActorId }),
      ...(projectActorId && handoffText && { handoffText }),
      ...(groupHandoffSeqs?.length && { groupHandoffSeqs }),
      ...scopeFields(key),
      ...(intakeSeq !== undefined ? { intakeSeq } : {}),
      ...(receptionContractVersion !== undefined ? { receptionContractVersion } : {}),
      role,
      exchangeId,
      ...(silent ? { silent: true } : {}),
      ...(controlNotice ? { controlNotice: true } : {}),
      ...(handoffType ? { handoffType } : {}),
      ...(workProtocol || state.works?.[exchangeId]?.protocol || state.works?.[exchangeId]?.protocolInherited || state.works?.[work]?.protocol ? { workProtocol: true } : {}),
      senderName: fromName,
      ...(work ? { work } : {}),
      ...(workQuestion ? { workQuestion } : {}),
      ...(workAnswer ? { workAnswer: true } : {}),
      ...(protocolReturn ? { protocolReturn } : {}),
      ...(protocolDeliveryId ? { protocolDeliveryId } : {}),
      ...(fromId ? { senderSessionId: fromId } : {}),
      ...(fromPart ? { senderPart: fromPart } : {}),
      ...(replyTo ? { replyTo } : {}),
      ...(roomId ? { roomId } : {}),
      ...(audience === 'user' ? { audience } : {}),
      ...(deferred ? { deferred: true } : {}),
      ...(resumed ? { resumed: true } : {}),
      ...(retried ? { retried: true } : {}),
      ...(retryOf && { retryOf }),
      ...(parentExchangeId && { parentExchangeId }),
      ...(askedBy ? { askedBy } : {}),
      ...(fromRoomId ? { senderRoomId: fromRoomId } : {}),
      ...(abandoned ? { abandoned: true } : {}),
    }
    const saveFormalDeliveryReceipt = async (targetSessionId, basis = 'session_flush') => {
      if (cardRound === undefined || dispatchInput === undefined) return
      const receivedAt = Date.now()
      try {
        await rt.save({ required: true, mutate() {
          const round = rt.roomOf(roomId)?.projectCards?.[taskId]?.rounds[cardRound - 1]
          if (round?.dispatchId !== exchangeId || round.ownerId !== toId || round.planNode?.supersededBy)
            throw new Error('The dispatched round changed after its message entered the execution session.')
          if (round.executionSession && round.executionSession !== targetSessionId)
            throw new Error('A different execution session already owns the dispatched round.')
          const receipt = round.deliveryReceipt
          if (receipt && (receipt.dispatchId !== exchangeId || receipt.sessionId !== targetSessionId))
            throw new Error('A different delivery receipt already owns the dispatched round.')
          const before = structuredClone(round)
          round.executionSession ??= targetSessionId
          round.deliveryReceipt ??= { dispatchId: exchangeId, sessionId: targetSessionId, receivedAt, basis, confirmedAt: receivedAt }
          round.sentAt ??= receivedAt
          round.dispatchInput ??= dispatchInput ?? text
          if (Number.isSafeInteger(requirementVersion)) round.requirementVersion ??= requirementVersion
          const names = [...images, ...files].map(file => file.name).filter(Boolean)
          if (names.length) round.inputFiles ??= names
          return () => { for (const key of Object.keys(round)) delete round[key]; Object.assign(round, before) }
        } })
      } catch (error) {
        // The Session accepted the assignment.  A missing or conflicting task
        // receipt must be reconciled before any caller attempts another delivery.
        throw Object.assign(error, { deliveryUncertain: true })
      }
    }
    const member = rt.groupOwners.get(sessionId) ?? rt.pastOwners.get(sessionId)
    const destination = () => {
      const taskSession = rt.taskSessionDestination?.(sessionId, key, toId)
      if (taskSession !== undefined) return taskSession
      if (!member?.roomId || member.botId !== toId) return sessionId ?? rt.chatOf(toId)
      const current = rt.roomOf(member.roomId)?.sessions?.[toId]
      if (!current) throw new Error('The recipient no longer has a session in this group.')
      return current
    }
    // On disk before it goes out: a message the book could not keep is not sent, so none is
    // delivered with no record of it. A resend keeps the record it has; only a merged request
    // replaces it with its added text.
    const book = fromId !== undefined && from !== undefined && recordExchange && EXCHANGE_ROLES.has(role) && !deferred && !resumed && !retried ? pairBook(fromId, toId) : undefined
    if (book !== undefined && (merged || !rt.ledger.records(book).some(record => record.event === undefined && record.id === exchangeId))) {
      rt.ledger.append(book, { id: exchangeId, ...scopeFields(key), from: fromId, to: toId, role, text, ...(handoffType ? { handoffType } : {}), ...(silent ? { silent: true } : {}), ...(controlNotice ? { controlNotice: true } : {}), ...(protocolReturn ? { protocolReturn } : {}), ...(handoffText !== undefined && { handoffText }), ...(parentExchangeId && { parentExchangeId }), time: Date.now(), ...(length !== undefined ? { length, files } : {}), ...(replyTo ? { replyTo } : {}), ...(audience === 'user' ? { audience } : {}), ...(roomId ? { roomId } : {}) })
      await rt.ledger.written(book)
    }
    let agent, targetSessionId
    do {
      targetSessionId = destination()
      await rt.ensureCapabilities(targetSessionId)
      agent = await resolveAgent(targetSessionId)
    } while (targetSessionId !== destination())
    // A steered message cuts into a running turn at its next step; a follow-up
    // queues for the next turn (see turns.js for how each is routed).
    const message = createUserMessage({
      content: [
        { type: 'text', text: `${tagged(key, headerFor(role, fromName, room?.name, audience, note, deferred, { resumed, retried, resent, abandoned, asker }))}\n${text}` },
        ...images.map(attachment => ({ type: 'image', attachment })),
        ...files.map(attachment => ({ type: 'file', attachment })),
      ],
      source,
    })
    if (!silent && (deduplicate || protocolDeliveryId || source.workProtocol || role === 'reply' && replyTo && rt.protocolClosed?.(replyTo))) {
      const matchesId = item => protocolDeliveryId ? item?.protocolDeliveryId === protocolDeliveryId : item?.exchangeId === exchangeId
      const formal = dispatchInput !== undefined && cardRound !== undefined
      const confirmSource = item => {
        if (formal && !(item.kind === SOURCE_KIND && item.role === 'request' && item.taskId === taskId &&
            item.roomId === roomId && item.senderSessionId === fromId && item.exchangeId === exchangeId))
          throw Object.assign(new Error('The existing Session message does not match the original project handoff.'), { deliveryUncertain: true })
      }
      const queued = [...(agent.inbox?.nextStep ?? []), ...(agent.inbox?.nextTurn ?? [])].find(item => matchesId(item.source))
      let logged = queued?.source
      if (!logged) for await (const event of rt.eventsBackwards(targetSessionId, AbortSignal.timeout(HISTORY_TIMEOUT_MS))) {
        if (event.type === 'user/message' && matchesId(event.data?.source) && (protocolDeliveryId || !resumed)) {
          logged = event.data.source
          break
        }
      }
      if (logged) {
        confirmSource(logged)
        if (queued && (formal || protocolDeliveryId)) {
          try { await ctx.sessions.flush(agent.session) } catch (error) { throw Object.assign(error, { deliveryUncertain: true }) }
        }
        await saveFormalDeliveryReceipt(targetSessionId, queued ? 'session_flush' : 'session_history')
        return exchangeId
      }
    }
    if (silent) return rt.bufferProtocolNote(targetSessionId, message, book)
    const retryRoom = taskId && (retried || resumed || retryFailedAt !== undefined)
      ? room ?? (!roomId && projectRoomForCard(rt, taskId)) : undefined
    const retryRound = retryRoom?.projectCards?.[taskId]?.rounds.find(r => r.dispatchId === exchangeId && r.ownerId === toId)
    const previousFailure = retryRound?.failedAt ?? retryFailedAt
    const live = rt.live?.get(targetSessionId)
    if (validateDestination && !validateDestination()) throw new Error('The project recipient changed before enqueue. Scan the original card again.')
    if (steer && scopeOf(live?.info) === key) agent.steer(message)
    else agent.followup(message)
    try { await ctx.sessions.flush(agent.session) } catch (error) {
      // followup/steer already accepted the message: callers must not create a
      // second work item when persistence of the receiving Session is uncertain.
      throw Object.assign(error, { deliveryUncertain: true })
    }
    if (book !== undefined) {
      rt.ledger.append(book, { event: 'delivered', id: exchangeId, sessionId: targetSessionId, time: Date.now() })
      // The message went out either way; a mark that is lost only hides it from the dialog.
      await rt.ledger.written(book).catch(() => {})
    } else if (recordExchange && EXCHANGE_ROLES.has(role) && !deferred && !resumed && !retried) {
      // A message no Bot of the team sent keeps the record it had before the ledger.
      // Recorded once the message is in the Session: an earlier record would show
      // a failed delivery as delivered. The whole text is in its file, or in the
      // Session it goes to; exchangeText reads it back there. Resends keep any
      // existing record; only a merged request replaces it with its added text.
      const kept = headOf(text, TEXT_KEPT)
      const whole = length !== undefined ? { length, files } : kept.length < text.length ? { length: text.length, sessionId: targetSessionId } : {}
      const entry = { id: exchangeId, from: fromId, to: toId, text: kept, ...whole, role, time: Date.now(), ...(replyTo ? { replyTo } : {}), ...(audience === 'user' ? { audience } : {}) }
      const earlier = state.exchanges.findIndex(other => other.id === exchangeId)
      if (earlier === -1) state.exchanges.push(entry)
      else if (merged) state.exchanges[earlier] = entry
      void rt.save().catch(() => {})
    }
    await saveFormalDeliveryReceipt(targetSessionId)
    if (retryRound) {
      const run = rt.roomOf(retryRoom.id)?.projectCards?.[taskId]?.rounds.find(r => r.dispatchId === exchangeId && r.ownerId === toId)
      if (run) {
        ;(run.retries ??= []).push({ at: Date.now(), input: text, ...(previousFailure && { failedAt: previousFailure }),
          ...(previousOutput && { previousOutput }), ...(resumed && { restart: true }) })
        await rt.save({ required: true })
      }
    }
    return exchangeId
  }

  // A message between Bots, whole, from the Session it was delivered to: the message
  // there is its header line, then the text. `whole` is false when only the start could
  // be read (the Session is gone, or the message is past what the dialog shows).
  async function exchangeText(entry) {
    // A message of the ledger is whole there, or in its file when it went as one.
    if (entry.ledger === true && entry.files?.length > 0) return await fileText(entry.files[0]) ?? { text: headOf(entry.text, TEXT_SHOW_MAX), whole: false }
    if (entry.ledger === true) return { text: headOf(entry.text, TEXT_SHOW_MAX), whole: entry.text.length <= TEXT_SHOW_MAX }
    if (entry.length === undefined) return { text: entry.text, whole: true }
    if (entry.files?.length > 0) return await fileText(entry.files[0]) ?? { text: entry.text, whole: false }
    try {
      for await (const event of rt.eventsBackwards(entry.sessionId ?? rt.chatOf(entry.to), AbortSignal.timeout(HISTORY_TIMEOUT_MS))) {
        if (event.type !== 'user/message' || event.data?.source?.exchangeId !== entry.id) continue
        const delivered = textOf(event.data.content)
        const text = delivered.slice(delivered.indexOf('\n') + 1)
        return { text: headOf(text, TEXT_SHOW_MAX), whole: text.length <= TEXT_SHOW_MAX }
      }
    } catch (error) {
      rt.warn('ds-bot: message %s not read back: %s', entry.id, error)
    }
    return { text: entry.text, whole: false }
  }

  // A message a Bot sends past MESSAGE_INLINE_MAX goes as a DSH file: it is stored once,
  // not in every Session it reaches, and the model reads it with its file tools when it
  // needs it. Undefined when this DSH cannot store files.
  async function attachLong(text, name) {
    if (text.length <= MESSAGE_INLINE_MAX) return { text, files: [] }
    try {
      const file = await ctx.get?.('attachments')?.saveFile({ data: new TextEncoder().encode(text), name })
      if (file === undefined) return undefined
      // The file stays verbatim, so a line past what the read tool shows needs another way.
      const wide = text.split('\n').some(line => line.length > READ_LINE_MAX)
      const note = `[A long message: ${text.length} characters. Its start is below; all of it is in the attached file. Read the file before you act on it.${wide ? ` Some lines are longer than the ${READ_LINE_MAX} characters the read tool shows of a line; read those with a shell command.` : ''}]`
      return { text: `${note}\n${headOf(text, LONG_HEAD)}…`, files: [file], length: text.length }
    } catch (error) {
      rt.warn('ds-bot: long message not stored as a file: %s', error)
      return undefined
    }
  }

  // The text of a stored file, up to what the dialogs show.
  async function fileText(file) {
    const attachments = ctx.get?.('attachments')
    if (attachments === undefined) return undefined
    const decoder = new TextDecoder()
    let text = ''
    try {
      for await (const chunk of attachments.readFileStream(file, AbortSignal.timeout(HISTORY_TIMEOUT_MS))) {
        text += decoder.decode(chunk, { stream: true })
        if (text.length > TEXT_SHOW_MAX) return { text: headOf(text, TEXT_SHOW_MAX), whole: false }
      }
    } catch (error) {
      rt.warn('ds-bot: file %s not read: %s', file?.name, error)
      return undefined
    }
    text += decoder.decode()
    return { text, whole: true }
  }

  const exchangesOf = (a, b) => pairMessages(a, b).map((record) => {
    const kept = headOf(record.text ?? '', TEXT_KEPT)
    const { delivered: _delivered, ...rest } = record
    return { ...rest, text: kept, ...(record.length === undefined && kept.length < (record.text ?? '').length ? { length: record.text.length } : {}) }
  })
  const exchangeOf = (id, a, b) => {
    const record = pairMessages(a, b).find(item => item.id === id)
    if (record === undefined) return undefined
    // Imported from before the ledger: as whole as it was kept then.
    if (record.sessionId !== undefined || (record.length !== undefined && !(record.files?.length > 0))) return record
    return { ...record, ledger: true }
  }

  Object.assign(rt, { resolveAgent, deliver, taskPairMessages: pairMessages, exchangeText, attachLong, fileText, exchangesOf, exchangeOf })
}
