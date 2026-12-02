import { taskPlanItemId, allProjectQuestions, questionState, evaluateTaskReadiness, hasHistoricalAnswerCompletion, touchQuestionRevision } from './project-question-state.js'
import { taskInputError } from './task-action-contracts.js'
import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { assistantId } from './project-assistant.js'
import { taskManagementEnabled } from '../shared/task-settings.js'

const invalid = message => Object.assign(new Error(message), { code: 'bot/invalid' })
const allQuestions = allProjectQuestions
export const openProjectQuestions = card => allQuestions(card).filter(question => !question.answer && !question.withdrawnAt)
export function questionBlocksNode(card, no) {
  const plan = card.plans?.at(-1), node = plan?.nodes[no - 1]
  if (!node) return openProjectQuestions(card).some(question => !(question.nodes?.length || question.itemIds?.length))
  const candidate = { ...node, itemId: taskPlanItemId(card, plan, node) }
  return evaluateTaskReadiness({ ...card, lifecycle: card.lifecycle && { ...card.lifecycle, issues: [] } }, candidate).questionIds.length > 0
}
export const publicProjectQuestions = card => allQuestions(card).map(({ imOrigin: _origin, ...question }) => {
  if (!question.answer) return { ...question, handling: questionState(card, question) }
  const { deliveries: _deliveries, ...answer } = question.answer
  if (card.lifecycle && questionState(card, question) === 'applied') delete answer.error
  const waitingFor = (card.lifecycle?.issues ?? []).filter(issue => issue.state !== 'resolved' && issue.decisions?.some(decision => decision.questionIds?.includes(question.id))).map(issue => issue.waitingFor ?? issue.reason)
  return { ...question, answer, handling: questionState(card, question), ...(waitingFor.length ? { waitingFor } : {}) }
})

export function setProjectQuestions(rt, room, card, args, actor) {
  const operation = args.questionOperation ?? 'append'
  if (!['append', 'revise', 'withdraw'].includes(operation)) throw taskInputError('Use append, revise or withdraw for questionOperation.')
  const requestId = args.questionRequestId
  if (typeof requestId !== 'string' || !requestId.trim() || requestId.length > 200) throw taskInputError('Supply a stable questionRequestId before writing questions. Reuse it unchanged on retry; omitted questionOperation means append.')
  const input = JSON.parse(JSON.stringify({ operation, questionId: args.questionId, reason: args.reason, questions: args.questions, questionPhase: args.questionPhase }))
  if (args.questionPhase !== undefined && !['requirements', 'execution'].includes(args.questionPhase)) throw taskInputError('Use requirements or execution for questionPhase.')
  const previousRequest = card.questionRequests?.[requestId]
  if (previousRequest) {
    if (!isDeepStrictEqual(previousRequest.input, input)) throw taskInputError('This questionRequestId already has different content. Read its saved questions.')
    return previousRequest.questionIds
  }
  const target = operation === 'append' ? undefined : allQuestions(card).find(question => question.id === args.questionId)
  if (operation !== 'append' && (!target || target.withdrawnAt || target.answer)) throw taskInputError('Revise or withdraw only the specified open, unanswered question on this card.')
  if (operation !== 'append' && (typeof args.reason !== 'string' || !args.reason.trim())) throw taskInputError('Explain why this question is revised or withdrawn.')
  const supplied = operation === 'withdraw' ? [] : args.questions ?? [{ question: args.reason }]
  if (!Array.isArray(supplied) || (operation !== 'withdraw' && !supplied.length) || supplied.length > 10 || (operation === 'revise' && supplied.length !== 1)) throw invalid('Provide one to ten focused questions.')
  const plan = card.plans?.at(-1)
  const text = (value, limit) => typeof value === 'string' && value.trim() && value.length <= limit ? value.trim() : undefined
  const origin = room.projectIntakeOrigins?.[card.intakes?.[0]]
  const questions = supplied.map(raw => {
    const question = text(raw.question, 2000)
    if (!Array.isArray(raw.options ?? [])) throw invalid('Supply an array of answer options.')
    const options = (raw.options ?? []).map(option => typeof option === 'string' ? { label: option } : option)
    if (!question || !Array.isArray(raw.options ?? []) || options.length > 6 || options.some(option => !text(option?.label, 200) || (option.description !== undefined && !text(option.description, 500))) || new Set(options.map(option => option.label)).size !== options.length) throw invalid('Supply a question and distinct short answer options.')
    const nodes = raw.nodes ?? []
    if (!Array.isArray(nodes) || new Set(nodes).size !== nodes.length || nodes.some(no => !Number.isSafeInteger(no) || !plan?.nodes[no - 1])) throw invalid('Question dependencies must name nodes in the current plan.')
    return { id: randomUUID(), question, options, nodes, itemIds: nodes.map(no => taskPlanItemId(card, plan, plan.nodes[no - 1])), version: plan?.version, askedBy: actor, askedAt: Date.now(), requestId, phase: args.questionPhase ?? (card.lifecycle?.requirements ? 'execution' : 'requirements'),
      ...(target && { supersedesQuestionId: target.id }),
      ...(raw.detail && { detail: text(raw.detail, 1000) }), ...(origin && { imOrigin: origin }) }
  })
  if (target) { target.withdrawnAt = Date.now(); target.withdrawalReason = args.reason; target.withdrawnBy = actor }
  ;(card.questions ??= []).push(...questions)
  ;(card.questionRequests ??= {})[requestId] = { input, questionIds: questions.map(question => question.id), by: actor, at: Date.now() }
  const pending = openProjectQuestions(card)
  if (pending.length) card.clarification = pending.map(question => question.question).join('\n')
  else delete card.clarification
  touchQuestionRevision(card)
  return questions.map(question => question.id)
}

const answerCoordinator = (room, card) => assistantId(room) ?? (!card.lifecycle ? room.admin : undefined)
const needsAnswerDelivery = (room, card, question) => Boolean(question.answer && !hasHistoricalAnswerCompletion(card) && !(card.lifecycle && questionState(card, question) === 'applied') && !question.answer.deliveries?.[answerCoordinator(room, card)]?.deliveredAt)

export function installProjectQuestions(rt) {
  let stopped = false, timer, running, dirty = false
  const syncCards = () => {
    let changed = false
    for (const room of Object.values(rt.state.rooms)) {
      const session = room.sessions?.[room.admin]
      if (!session || !taskManagementEnabled(room)) continue
      const existing = rt.state.questions[session]
      if (existing && !existing.projectTask) continue
      const card = Object.values(room.projectCards ?? {}).find(card => openProjectQuestions(card).length)
      const question = card && openProjectQuestions(card)[0]
      if (!question?.imOrigin) {
        if (existing?.projectTask) { delete rt.state.questions[session]; changed = true }
        continue
      }
      if (existing?.id === question.id) continue
      changed = true
      rt.state.questions[session] = { ...question, allowCustom: true, projectTask: { roomId: room.id, taskId: card.id, questionId: question.id } }
    }
    return changed
  }
  const deliver = async () => {
    if (stopped || rt.readOnly() !== undefined) return
    if (syncCards()) await rt.save({ required: true })
    for (const room of Object.values(rt.state.rooms)) for (const card of Object.values(room.projectCards ?? {})) {
      if (!taskManagementEnabled(room)) continue
      for (const question of card.questions ?? []) {
        const current = () => rt.roomOf(room.id)?.projectCards?.[card.id]?.questions?.find(item => item.id === question.id)
        const update = change => rt.save({ required: true, mutate() {
          const saved = current()
          if (!saved?.answer) return
          const before = structuredClone(saved.answer)
          change(saved.answer)
          return () => { saved.answer = before }
        } })
        if (!needsAnswerDelivery(room, card, question)) continue
        const coordinatorId = answerCoordinator(room, card)
        rt.restoreProjectQuestionOrigin?.(room.id, question.imOrigin)
        const recipients = coordinatorId ? [coordinatorId] : []
        try {
          if (!recipients.length) throw new Error('Answer saved; appoint a legal task assistant to continue delivery.')
          for (const botId of recipients) {
            const coordinator = botId === (assistantId(room) ?? room.admin)
            const text = `The user answered a clarification on the existing task ${card.id}.\nQuestion: ${question.question}\nAnswer: ${question.answer.text}\n` +
              (coordinator ? 'Read this card and the current plan. Adopt questionIds in submit_requirements or the original resolve_issue decision. An answer is not a permission grant or a recovery instruction. Verify actual readiness, preserve existing evidence, and continue only affected work.' : 'Record this business decision on the original card when needed and report it to the user. The task assistant has the same answer and coordinates execution.')
            let receipt
            await update(answer => { receipt = (answer.deliveries ??= {})[botId] ??= { id: randomUUID() } })
            if (!receipt || receipt.deliveredAt) continue
            const sessionId = await rt.taskCoordinationSession?.(room, card, botId) ?? await rt.memberSession(room, botId)
            if (stopped) return
            let found = false
            if (receipt.sessionId && receipt.sessionId !== sessionId) for await (const event of rt.eventsBackwards(receipt.sessionId, AbortSignal.timeout(5000))) {
              if (event.type === 'user/message' && event.data?.source?.exchangeId === receipt.id) { found = true; break }
            }
            if (!found) {
              await update(answer => { const saved = answer.deliveries?.[botId]; if (saved?.id === receipt.id) saved.sessionId = sessionId })
              if (stopped) return
              await rt.deliver({ toId: botId, sessionId, roomId: room.id, taskId: card.id, exchangeId: receipt.id,
                deduplicate: true, recordExchange: false, role: 'request', audience: 'user', text,
                validateDestination: () => !stopped && Boolean(current()?.answer) && (!card.lifecycle || questionState(rt.roomOf(room.id).projectCards[card.id], current()) !== 'applied') && rt.roomOf(room.id) === room && (assistantId(room) ?? (!card.lifecycle ? room.admin : undefined)) === botId })
            }
            await update(answer => { const saved = answer.deliveries?.[botId]; if (saved?.id === receipt.id) saved.deliveredAt = Date.now() })
          }
          await update(answer => {
            if (recipients.every(id => answer.deliveries?.[id]?.deliveredAt)) { answer.deliveredAt = Date.now(); delete answer.error }
          })
        } catch (error) {
          if (stopped) return
          await update(answer => { answer.error = rt.redactSecrets?.(String(error.message)) ?? String(error.message) })
          dirty = false
        }
      }
    }
  }
  const schedule = () => {
    if (stopped) return
    dirty = true
    clearTimeout(timer)
    if (running) return
    timer = setTimeout(() => {
      timer = undefined
      dirty = false
      running = deliver().catch(error => rt.warn('ds-bot: project answer delivery: %s', error)).finally(() => {
        running = undefined
        if (stopped) return
        if (dirty) schedule()
        else if (Object.values(rt.state.rooms).some(room => Object.values(room.projectCards ?? {}).some(card => card.questions?.some(question => needsAnswerDelivery(room, card, question))))) {
          timer = setTimeout(schedule, 30_000); timer.unref?.()
        }
      })
    }, 0)
    timer.unref?.()
  }
  rt.onSaved(schedule)
  rt.answerProjectQuestion = async ({ roomId, taskId, questionId, answer }) => {
    let room = rt.roomOf(roomId)
    let card = room?.projectCards?.[taskId]
    if (!card || !taskManagementEnabled(room)) throw invalid('Choose an enabled task in this group.')
    let question = allQuestions(card).find(question => question.id === questionId)
    if (!question || question.withdrawnAt) throw Object.assign(new Error('This question is no longer open'), { code: 'bot/stale' })
    const selected = answer?.selected ?? []
    const custom = typeof answer?.custom === 'string' ? answer.custom.trim() : ''
    if (!Array.isArray(selected) || selected.length > 1 || selected.some(label => !question.options.some(option => option.label === label)) || (!selected.length && !custom) || custom.length > 4000) throw invalid('Choose a listed answer or enter your answer.')
    const text = [...selected, custom].filter(Boolean).join('\n')
    const asked = question.question
    await rt.save({ required: true, mutate() {
      room = rt.roomOf(roomId)
      card = room?.projectCards?.[taskId]
      question = card && allQuestions(card).find(item => item.id === questionId)
      if (!question || question.question !== asked || question.withdrawnAt) throw Object.assign(new Error('This question is no longer open'), { code: 'bot/stale' })
      if (question.answer) {
        if (question.answer.text !== text) throw Object.assign(new Error('This question was already answered'), { code: 'bot/stale' })
        return
      }
      const previousQuestions = card.questions
      if (!card.questions?.length) card.questions = [question]
      const previous = card.clarification
      const previousLifecycle = card.lifecycle && structuredClone(card.lifecycle)
      question.answer = { text, selected, custom, by: 'user', at: Date.now() }
      touchQuestionRevision(card)
      if (!openProjectQuestions(card).length) delete card.clarification
      return () => { if (previousLifecycle) card.lifecycle = previousLifecycle; card.questions = previousQuestions; delete question.answer; if (previous !== undefined) card.clarification = previous }
    } })
    schedule()
    return { saved: true, questionId, delivered: Boolean(question.answer.deliveredAt) }
  }
  rt.syncProjectQuestionCards = syncCards
  rt.ctx.effect(() => {
    void rt.load().then(schedule).catch(() => {})
    return async () => { stopped = true; clearTimeout(timer); await running }
  }, 'ds-bot: project questions')
}
