import { taskPlanItemId } from './project-question-state.js'
import { taskInputError } from './task-action-contracts.js'
import { randomUUID } from 'node:crypto'
import { assistantId } from './project-assistant.js'
import { workspacePolicyOf, usesGitWorkspace } from '../shared/project-workspace.js'
import { isDeepStrictEqual } from 'node:util'
import { codeDelivery, projectStatus, taskPhase } from './project-status.js'
import { advanceLifecycle, lifecycleView, lifecycleRequirementsVersion } from './project-lifecycle.js'
import { legacyLifecycleProjection } from './project-lifecycle-reconcile.js'
import { taskRoleEventContext } from './task-role-prompts.js'
import { taskRoleAllows, taskRoleForNode } from './task-role-plugins.js'
import { developmentProducerRounds, isInputProducer } from './project-producers.js'

export function field(value, label, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw taskInputError('Supply ' + label + ' (up to ' + max + ' characters).')
  return value.trim()
}
export function checkOwner(room, manager, owner, contract) {
  const combined = contract?.card?.lifecycle && taskRoleAllows(contract.card.lifecycle.roleSnapshot, taskRoleForNode(contract.node), owner)
  if ((!combined && (owner === manager || (assistantId(room) && owner === room.admin))) || !room.members.includes(owner)) throw taskInputError('Pick a qualified executing Bot from this group; management and execution require separate contexts.')
}
const contextFields = ['repository', 'baseRef', 'workRef', 'workDir', 'environment', 'contextGap']
export const planParameters = {
  workspaceMode: { type: 'string', enum: ['current', 'worktree'], description: 'Choose one checkout for the entire task. All Git steps inherit it.' },
  workspaceReason: { type: 'string', description: 'Explain the task checkout choice to the user.' },
  version: { type: 'integer', description: 'Plan version: first is 1, revisions increment by one. Dispatch and approve must name the current version.' },
  node: { type: 'integer', description: 'Node number, starting at 1.' },
  reason: { type: 'string', description: 'Reason for a revision, clarification or chat classification.' },
  artifact: { type: 'string', description: 'Verified immutable commit or identifiable deliverable for downstream workers.' },
  nodes: { type: 'array', description: 'Complete plan in topological order. Node numbers are their one-based positions. Only explicit dependsOn edges constrain parallel work.',
    items: { type: 'object', additionalProperties: false, properties: {
      itemId: { type: 'string', description: 'Preserve this stable work item ID from read when revising or reordering a plan. Omit for new work.' },
      stage: { type: 'string', enum: ['development', 'testing', 'integration'], description: 'The task stage this work item delivers. Requirements are submitted by the coordinator, outside execution nodes.' },
      roleId: { type: 'string', description: 'The configured role ID returned by project_task roles. Select the exact custom role for this work item; its work protocol must handle this stage.' },
      deliveryKind: { type: 'string', enum: ['code', 'document', 'investigation', 'other'], description: 'Code requires an immutable delivery commit. Documents and investigations use their recorded artifacts and evidence.' },
      ...Object.fromEntries(['title', 'ownerId', 'instructions', 'deliverable', 'acceptance'].map(key => [key, { type: 'string', required: true }])),
      dependsOn: { type: 'array', items: { type: 'integer' }, description: 'Earlier node numbers whose approved artifacts this node needs.' },
      ...Object.fromEntries(contextFields.map(key => [key, { type: 'string' }])),
      workspaceMode: { type: 'string', enum: ['current', 'worktree', 'none'], description: 'Required in Git projects: current checkout, a separate prepared worktree, or none for non-repository work.' },
      workspaceReason: { type: 'string', description: 'Brief user-facing reason for this Git workspace choice, required when the group lets the Main Bot decide.' },
      writePaths: { type: 'array', items: { type: 'string' }, description: 'Exclusive files or directory subtrees relative to workDir. Use [] for read-only work. Include generated files.' },
      fixedOwner: { type: 'boolean', description: 'Require the planned owner across recoveries when the requirement names that person.' },
      independentReview: { type: 'boolean', description: 'The executor must not have produced any actual upstream development input.' },
      mergeToDev: { type: 'boolean', description: 'Legacy integration node only. For new feature tasks use independentReview=true and writePaths=[] to test the fixed feature commit.' },
      candidateCommit: { type: 'string', description: 'Only for testing an existing candidate from an older round without a verified code receipt. Pin its full commit in the revised plan.' },
      reuseRound: { type: 'integer', description: 'Revision only: reuse the identified, already approved output from this card.' },
    } } },
}

export const planItemId = taskPlanItemId

function sameWork(a, b) {
  const execution = node => Object.fromEntries(Object.entries(node).filter(([key]) => !['no', 'title', 'dependsOn', 'reuseRound', 'itemId', 'ownerId'].includes(key)))
  return isDeepStrictEqual(execution(a), execution(b))
}

function previousPlanNode(card, latest, raw) {
  if (!latest) return
  if (raw.itemId) return latest.nodes.find(node => planItemId(card, latest, node) === raw.itemId)
  const candidate = node => Object.fromEntries(Object.entries(node).filter(([key]) => !['no', 'title', 'dependsOn', 'reuseRound', 'itemId', 'ownerId', 'fixedOwner', 'independentReview'].includes(key)))
  const matches = latest.nodes.filter(node => node.title === raw.title && isDeepStrictEqual(candidate(node), candidate(raw)))
  if (matches.length === 1) return matches[0]
  const legacyIntegration = latest.nodes.filter(node => raw.mergeToDev && node.mergeToDev && node.title === raw.title && node.ownerId === raw.ownerId)
  return legacyIntegration.length === 1 ? legacyIntegration[0] : undefined
}

// Identity survives renaming and reordering. Only an unchanged execution contract
// and the same approved inputs allow old evidence or a live execution to carry.
function inheritPlanItems(card, latest, nodes, rawNodes, version, requirementsVersion) {
  const links = { ...card.planItemLinks }
  const carried = { ...card.planCarriedRounds }
  const used = new Set()
  for (const node of nodes) {
    const raw = rawNodes[node.no - 1]
    const previous = previousPlanNode(card, latest, raw)
    if (raw.itemId && !previous) throw taskInputError('Use a work item ID from the current plan.')
    const itemId = previous ? planItemId(card, latest, previous) : version + ':' + node.no
    if (used.has(itemId)) throw taskInputError('A work item may appear only once in a plan.')
    used.add(itemId)
    if (previous) links[version + ':' + node.no] = itemId
    if (!previous || node.reuseRound || !sameWork(previous, node) || node.contextGap) continue
    const oldView = nodeViews(card, latest).find(old => old.no === previous.no)
    const round = card.rounds[oldView?.round - 1]
    const inputRounds = node.dependsOn.map(no => nodes[no - 1].reuseRound).sort((a, b) => a - b)
    if (!round?.planNode || !isDeepStrictEqual(round.planNode.inputs.map(input => input.round).sort((a, b) => a - b), inputRounds)) continue
    if (round.planNode.acceptedAt && !card.lifecycle) node.reuseRound = oldView.round
    else if (requirementsVersion > lifecycleRequirementsVersion(card)) continue
    else if (node.ownerId === round.ownerId && !(card.humanReview?.status === 'returned' && card.humanReview.round === oldView.round) && !round.planNode.block && !round.planNode.supersededBy && !round.failedAt)
      carried[version + ':' + node.no] = oldView.round
  }
  return { links, carried }
}

// Files and directory subtrees share the same repository-relative spelling.
export function pathsOverlap(left, right) {
  const key = path => path.normalize('NFC').toLowerCase()
  const covers = (a, b) => a === b || a.startsWith(b + '/')
  return left.some(a => right.some(b => covers(key(a), key(b)) || covers(key(b), key(a))))
}

function checkParallelScopes(nodes) {
  const ancestors = []
  for (const node of nodes) {
    const inputs = new Set(node.dependsOn.flatMap(no => [no, ...ancestors[no - 1]]))
    ancestors.push(inputs)
    if (!node.writePaths?.length || node.reuseRound) continue
    for (const earlier of nodes.slice(0, node.no - 1)) {
      if (earlier.workDir === node.workDir && earlier.writePaths?.length && !earlier.reuseRound && !inputs.has(earlier.no) &&
          pathsOverlap(earlier.writePaths, node.writePaths)) throw taskInputError('Nodes ' + earlier.no + ' and ' + node.no +
          ' have overlapping write paths. Add a dependency or divide the files.')
    }
  }
}

function checkoutOf(node) {
  if (!node || (!node.workDir && !node.workRef)) return
  const { repository, workRef, workDir, workspaceMode } = node
  return { repository, workRef, workDir, workspaceMode }
}

// Older cards kept the checkout on individual steps. Prefer a dispatched step
// over a tentative entry. Never substitute the project root for a missing tree.
export function plannedCheckout(card) {
  if (card.plannedWorkspace) return card.plannedWorkspace
  const plan = card.plans?.at(-1)
  for (const round of (card.rounds ?? []).toReversed()) {
    const binding = round.planNode
    if (binding && binding.version !== plan?.version) continue
    const node = binding && plan.nodes[binding.node - 1]
    if (node?.workspaceMode === 'none') continue
    if (round.workspace) return round.workspace
    if (binding?.workDir && binding.workDir !== node?.workDir) return { workDir: binding.workDir }
    const assigned = checkoutOf(node)
    if (assigned) return assigned
  }
  return checkoutOf(plan?.nodes.find(n => n.workspaceMode !== 'none' && (n.workDir || n.workRef)))
}

export function taskCheckout(card) {
  return card.workspace ?? plannedCheckout(card)
}

export function sameCheckout(a, b) {
  return a?.repository === b?.repository && a?.workRef === b?.workRef && a?.workDir === b?.workDir
}

export function savePlan(card, args, room, actor) {
  const latest = card.plans?.at(-1)
  const v = args.version
  if (!Number.isSafeInteger(v) || v < 1 || (v !== (latest?.version ?? 0) + 1 && v !== latest?.version)) throw taskInputError('Read the current plan version before planning.')
  if (!Array.isArray(args.nodes) || !args.nodes.length || args.nodes.length > 100) throw taskInputError('Provide a complete plan of 1 to 100 nodes.')
  const reason = v > 1 ? field(args.reason, 'the reason for changing the plan', 2000) : undefined
  const nodes = args.nodes.map((raw, i) => {
    const no = i + 1
    checkOwner(room, actor, raw.ownerId, { card, node: raw })
    const dependsOn = raw.dependsOn ?? []
    if (!Array.isArray(dependsOn) || new Set(dependsOn).size !== dependsOn.length ||
        dependsOn.some(n => !Number.isSafeInteger(n) || n < 1 || n >= no)) throw taskInputError('Each dependency must name a distinct earlier node in this plan.')
    const node = { no, ownerId: raw.ownerId, dependsOn: [...dependsOn].sort((a, b) => a - b) }
    if (raw.stage !== undefined || card.lifecycle) {
      const stage = raw.stage ?? (raw.independentReview ? 'testing' : 'development')
      if (!['development', 'testing', 'integration'].includes(stage)) throw taskInputError('Choose a supported task stage.')
      node.stage = stage
    }
    if (raw.roleId !== undefined) node.roleId = field(raw.roleId, 'an existing role ID', 64)
    if (raw.deliveryKind !== undefined) {
      if (!['code', 'document', 'investigation', 'other'].includes(raw.deliveryKind)) throw taskInputError('Choose a supported delivery kind.')
      node.deliveryKind = raw.deliveryKind
    }
    for (const key of ['title', 'instructions', 'deliverable', 'acceptance']) node[key] = field(raw[key], key, key === 'title' ? 200 : 4000)
    const prior = previousPlanNode(card, latest, raw)
    if (prior?.fixedOwner && raw.ownerId !== prior.ownerId) throw taskInputError('This node requires its designated owner.')
    for (const key of ['fixedOwner', 'independentReview']) {
      if (prior?.[key] && raw[key] === false) throw taskInputError('A plan revision must preserve the existing node constraints.')
      if (raw[key] === true || prior?.[key]) node[key] = 1
    }
    for (const key of contextFields) if (raw[key] != null) node[key] = field(raw[key], key, 2000)
    if (raw.workspaceReason != null) node.workspaceReason = field(raw.workspaceReason, 'the reason for the workspace choice', 500)
    if (raw.workspaceMode) node.workspaceMode = raw.workspaceMode
    if (raw.writePaths) node.writePaths = raw.writePaths
    if (raw.mergeToDev) {
      if (!prior?.mergeToDev) throw taskInputError('Keep feature validation on the feature branch. Plan an independent read-only test and arrange integration separately.')
      if (!node.independentReview || !usesGitWorkspace(node) || node.writePaths?.length !== 0 || ['dev', 'main', 'master'].includes(node.workRef))
        throw taskInputError('Test and merge requires independent review on a read-only candidate feature checkout.')
      if (raw.candidateCommit) {
        if (!latest || !/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(raw.candidateCommit) ||
            dependsOn.some(no => args.nodes[no - 1]?.writePaths?.length))
          throw taskInputError('Pin an existing candidate from a previous developer round.')
        node.candidateCommit = raw.candidateCommit
      } else if (!dependsOn.length) throw taskInputError('Depend on the developer candidate round.')
      node.mergeToDev = 1
    }
    if (raw.reuseRound != null) {
      const previous = card.rounds[raw.reuseRound - 1]?.planNode
      if (!Number.isSafeInteger(raw.reuseRound) || !previous?.acceptedAt || previous.version >= v) throw taskInputError('Reuse an approved artifact from an earlier plan of this card.')
      node.reuseRound = raw.reuseRound
    }
    return node
  })
  const itemLinks = inheritPlanItems(card, latest, nodes, args.nodes, v, args.requirementsVersion)
  const allowedRetiredStages = new Set(args.allowedRetiredStages ?? [])
  if (latest?.nodes.some(old => (old.fixedOwner || old.independentReview) &&
      !allowedRetiredStages.has(old.stage ?? (old.independentReview ? 'testing' : 'development')) &&
      !nodes.some(node => (itemLinks.links[v + ':' + node.no] ?? v + ':' + node.no) === planItemId(card, latest, old))))
    throw taskInputError('A plan revision must preserve the existing constrained nodes.')
  for (const node of nodes.filter(n => n.reuseRound)) {
    const reused = card.rounds[node.reuseRound - 1]
    const original = card.plans.find(plan => plan.version === reused.planNode.version)?.nodes[reused.planNode.node - 1]
    if (!original || !sameWork(original, node)) throw taskInputError('Reused output must satisfy the same execution requirements.')
    if (node.fixedOwner && reused.ownerId !== node.ownerId) throw taskInputError('This node requires its designated owner.')
    if (node.independentReview && isInputProducer(card, reused, reused.ownerId))
      throw taskInputError('The review must be independent of upstream producers.')
    const previousInputs = card.rounds[node.reuseRound - 1].planNode.inputs.map(input => input.round).sort((a, b) => a - b)
    const currentInputs = node.dependsOn.map(no => nodes[no - 1].reuseRound).sort((a, b) => a - b)
    if (node.contextGap || !isDeepStrictEqual(previousInputs, currentInputs)) throw taskInputError('Reused output must have the same approved inputs and no unresolved context gap.')
  }
  if (latest?.version === v) {
    if (latest.reason !== reason || !isDeepStrictEqual(nodes, latest.nodes)) throw taskInputError('That plan version already has different details.')
    return
  }
  const policy = workspacePolicyOf(room)
  const gitNodes = nodes.filter(usesGitWorkspace)
  if (card.workspace && policy !== 'auto' && card.workspace.workspaceMode !== policy && nodes.some(n => taskWorkspaceFor(card, n)))
    throw taskInputError('Select a task workspace that matches the group policy before revising the plan.')
  for (const node of gitNodes) {
    if (policy !== 'auto' && node.workspaceMode !== policy) throw taskInputError('This group requires workspaceMode=' + policy + ' for new Git plans.')
    if (!card.workspace && policy === 'auto' && !node.workspaceReason) throw taskInputError('Supply workspaceReason to explain this Git workspace choice to the user.')
  }
  const first = gitNodes[0]
  const previous = taskCheckout(card)
  const changesTree = first && previous?.workDir && (first.workDir !== previous.workDir ||
    (usesGitWorkspace(previous) && !sameCheckout(first, previous)))
  if (changesTree || gitNodes.some(n => !sameCheckout(n, first)))
    throw taskInputError('Use the same task worktree and branch for every Git step.')
  checkParallelScopes(nodes)
  if (!card.lifecycle && latest && nodeViews(card, latest).every(node => ['verified','omitted'].includes(node.status))) throw taskInputError('This task is complete.')
  if ((card.humanAcceptanceRequired || (card.humanReview && card.humanReview.status !== 'approved')) && nodes.every(node => node.reuseRound))
    throw taskInputError('Keep a final deliverable for the requested human acceptance.')
  const at = Date.now()
  if (latest) for (const round of card.rounds) {
    const b = round.planNode
    if (b && nodeViews(card, latest).some(node => card.rounds[node.round - 1] === round) && b.block && !b.block.resolvedAt) {
      b.block.resolvedAt = at
      b.block.decisions.push({ action: 'replan', at, by: actor, reason })
    }
  }
  if (first && !card.plannedWorkspace) card.plannedWorkspace = checkoutOf(first)
  card.planItemLinks = itemLinks.links
  card.planCarriedRounds = itemLinks.carried
  ;(card.plans ??= []).push({ version: v, at, by: actor, ...(gitNodes.length && { workspacePolicy: policy }), ...(reason ? { reason } : {}), nodes })
}

export function nodeViews(card, plan) {
  const dispatched = new Map()
  card.rounds.forEach((round, i) => {
    if (round.planNode?.version === plan.version) dispatched.set(round.planNode.node, i + 1)
  })
  const numberOf = node => node.reuseRound ?? dispatched.get(node.no) ?? card.planCarriedRounds?.[plan.version + ':' + node.no]
  return plan.nodes.map(node => {
    const number = numberOf(node)
    const round = card.rounds[number - 1]
    const waiting = node.dependsOn.filter(no => !card.rounds[numberOf(plan.nodes[no - 1]) - 1]?.planNode?.acceptedAt)
    const omitted = card.finishAfterIntegration?.version === plan.version && node.no > card.finishAfterIntegration.node
    const needsReceipt = card.finishAfterIntegration?.version === plan.version && node.no === card.finishAfterIntegration.node && card.finishAfterIntegration.needsReceiptRound
    const status = omitted ? 'omitted' : needsReceipt ? 'blocked' : round?.planNode?.acceptedAt ? 'verified' : projectStatus(round) ?? (node.contextGap ? 'blocked' : waiting.length ? 'waiting' : 'ready')
    const workspace = round ? round.workspace : plan === card.plans.at(-1) ? taskWorkspaceFor(card, node) : undefined
    return { ...node, itemId: planItemId(card, plan, node), ...workspace, ownerId: round?.ownerId ?? node.ownerId, status, round: number || undefined, waiting }
  })
}

export function executionNode(card, round) {
  const binding = round?.planNode
  if (!binding) return
  return nodeViews(card, card.plans.at(-1)).find(node => card.rounds[node.round - 1] === round)
    ?? card.plans.find(plan => plan.version === binding.version)?.nodes[binding.node - 1]
}

// Already dispatched rounds retain their snapshot. Pending Git steps share the task checkout.
export function taskWorkspaceFor(card, node) {
  if (!node || node.workspaceMode === 'none') return
  const pick = taskCheckout(card)
  if (!pick?.repository || !pick.workRef || !pick.workDir || !usesGitWorkspace(pick)) return
  return pick
}

// Replace changed cards so the caller can roll the entire room mutation back.
export function completeRelatedCards() {
  // A relationship identifies shared work, not permission to accept another card.
  // Reused deliveries must be checked against each card's own completion contract.
  return false
}

export function lifecyclePlanInputs(card) {
  const legacy = legacyLifecycleProjection(card)
  const plan = card.plans?.at(-1)
  const views = plan ? nodeViews(card, plan) : []
  const states = { ready: 'pending', waiting: 'pending', active: 'running', delivered: 'assigned', review: 'submitted', verified: 'completed', omitted: 'not_applicable', superseded: 'stale' }
  const nodes = legacy?.nodes ?? views.map(node => ({ ...node, stage: node.stage ?? (node.independentReview ? 'testing' : 'development'),
    deliveryKind: node.deliveryKind ?? (node.writePaths?.length ? 'code' : 'other'), planVersion: plan.version,
    status: states[node.status] ?? node.status, dependsOn: node.dependsOn.map(no => views[no - 1].itemId) }))
  const receipts = [...(legacy?.receipts ?? [])]
  for (const node of nodes) {
    const round = card.rounds[node.round - 1]
    if (!round?.submittedAt || !round.result || node.stage === 'integration' || round.planNode?.block || round.planNode?.supersededBy) continue
    if (legacy && !round.lifecycleBinding) continue
    const binding = round.lifecycleBinding ?? {}
    const sourceRequirementsVersion = binding.requirementsVersion ?? lifecycleRequirementsVersion(card)
    const sourcePlanVersion = binding.planVersion ?? round.planNode?.version
    const sourceItemId = binding.itemId ?? node.itemId
    const sourceStage = binding.stage ?? node.stage
    const explicitReuse = node.reuseRound === node.round && Boolean(round.planNode?.acceptedAt)
    const artifact = round.mainReview?.commit ?? round.validation?.candidates?.[0] ?? round.planNode?.artifact ?? round.dispatchId
    const sourceReceiptId = 'round:' + round.dispatchId
    const source = { receiptId: sourceReceiptId, stage: sourceStage, effective: true,
      result: sourceStage === 'testing' ? 'passed' : 'completed', itemId: sourceItemId, round: node.round,
      planVersion: sourcePlanVersion, requirementsVersion: sourceRequirementsVersion,
      targetKind: sourceStage === 'testing' && round.validation ? 'candidate' : node.deliveryKind === 'code' ? 'commit' : node.deliveryKind,
      independent: Boolean(node.independentReview && !isInputProducer(card, round, round.ownerId)),
      artifact, at: round.submittedAt }
    receipts.push(source)
    const targetRequirementsVersion = lifecycleRequirementsVersion(card)
    const adopted = explicitReuse || sourcePlanVersion !== plan.version || sourceRequirementsVersion !== targetRequirementsVersion || sourceItemId !== node.itemId || sourceStage !== node.stage
    if (adopted) receipts.push({ ...source,
      receiptId: ['adoption', round.dispatchId, targetRequirementsVersion, plan.version, node.itemId].join(':'),
      stage: node.stage, itemId: node.itemId, planVersion: plan.version, requirementsVersion: targetRequirementsVersion,
      adoptedFrom: { receiptId: sourceReceiptId, requirementsVersion: sourceRequirementsVersion, planVersion: sourcePlanVersion, itemId: sourceItemId, round: node.round },
    })
  }
  if (card.humanReview?.status === 'approved' && card.humanReview.version === plan?.version)
    receipts.push({ receiptId: 'acceptance:' + card.humanReview.id, stage: 'acceptance', effective: true,
      result: 'passed', planVersion: plan.version, requirementsVersion: lifecycleRequirementsVersion(card),
      artifact: card.humanReview.artifact, at: card.humanReview.decidedAt })
  return { nodes, receipts }
}

export function lifecyclePlanView(card) {
  if (!card?.lifecycle) return undefined
  const inputs = lifecyclePlanInputs(card)
  const view = lifecycleView(card, inputs)
  const receipts = [...(card.lifecycle.receipts ?? []), ...inputs.receipts]
  view.todos = view.todos.map(todo => {
    const proofs = receipts.filter(receipt => receipt.effective && !receipt.voidedAt && !receipt.supersededAt && receipt.itemId === todo.itemId && receipt.round === todo.round && receipt.stage === todo.stage &&
      receipt.planVersion === todo.planVersion && receipt.requirementsVersion === lifecycleRequirementsVersion(card))
    const round = card.rounds[todo.round - 1]
    return { ...todo, receiptIds: [...new Set(proofs.map(receipt => receipt.receiptId))],
      evidence: [...new Set(proofs.map(receipt => receipt.artifact).filter(Boolean))],
      ...(round?.workspace && { workspace: round.workspace }) }
  })
  return { ...inputs, ...view }
}

export function advancePlanLifecycle(card) {
  const inputs = lifecyclePlanInputs(card)
  const result = advanceLifecycle(card, inputs)
  const view = lifecyclePlanView(card)
  for (const todo of view?.todos ?? []) {
    if (todo.status !== 'completed') continue
    const node = inputs.nodes.find(node => node.itemId === todo.itemId)
    const round = card.rounds[node?.round - 1]
    if (!round?.result || round.planNode?.block || round.planNode?.supersededBy) continue
    round.planNode.acceptedAt ??= round.submittedAt
    round.planNode.acceptedBy ??= 'system:delivery-contract'
    round.planNode.artifact ??= [...inputs.receipts, ...(card.lifecycle.receipts ?? [])].find(receipt => receipt.itemId === todo.itemId && receipt.round === todo.round)?.artifact ?? round.dispatchId
  }
  return result
}

export function planStage(views) {
  views = views.filter(n => n.status !== 'omitted')
  return ['active', 'blocked', 'failed', 'review', 'delivered', 'assigned'].find(s => views.some(n => n.status === s))
    ?? (views.every(n => n.status === 'verified') ? 'verified' : views.some(n => n.status === 'ready') ? 'planned' : 'blocked')
}

export function plannedSummary(card) {
  const plan = card.plans.at(-1)
  const views = nodeViews(card, plan)
  const status = planStage(views)
  const current = views.filter(n => n.status === status && n.round).map(n => card.rounds[n.round - 1])
  const round = current.length === 1 ? current[0] : undefined
  const started = current.filter(r => Number.isFinite(r.startedAt))
  const submissions = current.map(r => r.submittedAt).filter(Number.isFinite)
  const stops = (started.length ? started : current).map(r => r.planNode?.block?.at ?? r.failedAt).filter(Number.isFinite)
  const updatedAt = card.rounds.reduce((time, r) => Math.max(time, r.retries?.at(-1)?.at ?? 0, r.planNode?.acceptedAt ?? 0, r.mergeReceipt?.at ?? 0, r.submittedAt ?? 0, r.failedAt ?? 0, r.planNode?.checkpointAt ?? 0, r.planNode?.lateAt ?? 0, r.planNode?.block?.at ?? 0, r.planNode?.block?.decisions.at(-1)?.at ?? 0, r.startedAt ?? 0, r.sentAt ?? 0, r.assignedAt ?? 0), plan.at)
  const awaitingCode = status === 'review' && views.some(node => {
    const run = card.rounds[node.round - 1]
    return codeDelivery(card, run, node) && !run?.mainReview
  })
  const validating = status === 'active' && current.find(r => r.mergeReceipt && !r.submittedAt)
  const validationProgress = views.filter(n => n.status !== 'omitted').flatMap(n => {
    const run = card.rounds[n.round - 1]
    if (!run?.validation) return []
    const { checking, passed } = run.validation
    return [{ round: n.round, checking: n.status === 'active' ? checking : undefined, checksComplete: run.validation.checksComplete, cleaned: Boolean(run.validation.cleanup), lastPassed: passed.at(-1)?.name, passedCount: passed.length, submitted: Boolean(run.submittedAt) }]
  })
  return { ...(validationProgress.length && { validationProgress }), ...(validating && { validatingMerge: validating.mergeReceipt }), status: taskPhase(card, status, awaitingCode), version: plan.version, owners: [...new Set(current.map(r => r.ownerId))], ownerId: round?.ownerId,
    submittedAt: submissions.length && submissions.length === current.length ? Math.max(...submissions) : undefined,
    stoppedAt: stops.length ? Math.max(...stops) : undefined, updatedAt }
}

export function dispatchNode(card, args, room, actor, assignment) {
  const plan = card.plans.at(-1)
  if (args.version !== plan.version) throw taskInputError('Read the current plan version before dispatch.')
  const views = nodeViews(card, plan)
  const node = views.find(n => n.no === args.node)
  if (!node || node.reuseRound) throw taskInputError('Choose an executable node in the current plan.')
  if (node.round) {
    if (card.rounds[node.round - 1].planNode.block) throw taskInputError('Inspect the blocked node and choose a recovery decision before dispatch.')
    return node.round
  }
  if (node.status !== 'ready') throw taskInputError('Dispatch requires all direct predecessor artifacts to be approved and the context gap to be resolved.')
  checkOwner(room, actor, node.ownerId, { card, node })
  const inputs = node.dependsOn.map(no => ({ node: no, round: views[no - 1].round }))
  if (node.independentReview && isInputProducer(card, { planNode: { inputs } }, node.ownerId)) throw taskInputError('The review must be independent of upstream producers. Revise the plan before dispatch.')
  if (node.mergeToDev && !node.candidateCommit && inputs.filter(i => card.rounds[i.round - 1].mainReview?.commit).length !== 1)
    throw taskInputError('Test and merge requires one approved code candidate.')
  const round = assignment(node.ownerId, node.instructions)
  const workspace = taskWorkspaceFor(card, plan.nodes[node.no - 1])
  if (workspace) round.workspace = workspace
  round.planNode = { version: plan.version, node: node.no, inputs }
  card.rounds.push(round)
  return card.rounds.length
}

export function approveRound(card, args, actor) {
  const round = card.rounds[args.round - 1]
  const binding = round?.planNode
  const plan = card.plans.at(-1)
  const selected = nodeViews(card, plan).find(node => node.no === args.node && node.round === args.round)
  if (!binding || binding.supersededBy || binding.block || args.version !== plan.version || !selected || !round.result) throw taskInputError('Approve a submitted round of this node in the current plan.')
  const artifact = field(args.artifact, 'the verified artifact reference', 2000)
  if (binding.acceptedAt) {
    if (binding.artifact !== artifact) throw taskInputError('That round already has a different approved artifact.')
    return
  }
  Object.assign(binding, { acceptedAt: Date.now(), acceptedBy: actor, artifact })
}

export function nodeHandoff(card, round) {
  const binding = round.planNode
  const node = { ...executionNode(card, round), ...round.workspace }
  const old = card.rounds[binding.previousRound - 1]
  const decision = old?.planNode?.block?.decisions.at(-1)
  return [
    ...(card.lifecycle ? [taskRoleEventContext({ card, node, round: { ...round, number: card.rounds.indexOf(round) + 1 }, role: taskRoleForNode(node), returnTo: 'The appointed task assistant via the formal result API' })] : []),
    ...(decision ? ['Resume from round ' + binding.previousRound, 'Reviewed artifact: ' + decision.artifact,
      'Completed checks: ' + (old.planNode.completed || 'No checks recorded'), 'Remaining checks: ' + decision.remaining,
      'Verified working folder: ' + decision.targetTree.dir, 'Worktree review: ' + decision.worktreeReview,
      ...(decision.targetTree.commit ? ['Expected commit: ' + decision.targetTree.commit] : [])] : []),
    ...(card.rounds.some(r => r.ownershipTransfer?.version === binding.version && r.ownershipTransfer.node === node.no && r.ownershipTransfer.retainedChanges)
      ? ['Continue with the existing uncommitted changes in this checkout. Inspect the diff against the revised requirement and preserve the previous work.'] : []),
    ...(node.independentReview && !node.mergeToDev && node.writePaths?.length === 0 && developmentProducerRounds(card, round).some(input => input.mainReview?.commit)
      ? ['Validate the approved feature candidate against the acceptance criteria. Choose only checks needed to answer them; label extra coverage as a test method. Use project_task checkpoint with checking when a check begins and passedCheck plus evidence when it passes. Reuse existing results and artifact paths. Set checksComplete on the final passing check. After cleanup is verified, submit with cleanupEvidence only. The host creates the receipt; no separate report file or code commit is required.'] : []),
    'Plan v' + card.plans.at(-1).version + ' · Node ' + node.no + ': ' + node.title,
    'Deliverable: ' + node.deliverable, 'Node acceptance: ' + node.acceptance,
    ...contextFields.filter(k => node[k] && !(decision && ['workDir', 'workRef'].includes(k))).map(k => k + ': ' + node[k]),
    ...((node.workspaceMode !== 'none' && node.writePaths) || round.workspace ? ['Before starting, use working_directory to enter the assigned working folder above. Confirm the branch and run project_task start before editing.'] : []),
    ...(node.writePaths ? [node.writePaths.length ? 'Edit only these files or subtrees (including generated output): ' + node.writePaths.join(', ') + '. Stage and commit only your own paths. Supply the full delivery commit on submit. The host verifies it on your assigned branch. Keep the candidate on the feature branch for independent testing.' : node.mergeToDev ? 'Keep the candidate checkout read-only.' : 'Read-only assignment. Do not edit files.'] : []),
    ...(node.mergeToDev ? ['Test the exact candidate ' + (node.candidateCommit ?? binding.inputs.map(i => card.rounds[i.round - 1].mainReview?.commit).filter(Boolean).join(', ')) +
      ' using the assigned checkout. After passing, merge that immutable commit into local dev in its verified checkout, preserve other work, and immediately call record_merge with commit and mergeCommit. Then verify the integrated result. The candidate checkout remains read-only. Submit the test report, candidate commit and exact testedCommit on dev. Later changes to dev do not invalidate that snapshot. If tests fail, call return_for_changes with evidence and concrete feedback for the developer. Use block for an environment impediment.'] : []),
    ...binding.inputs.map(input => {
      const prev = card.rounds[input.round - 1]
      return 'Approved input from node ' + input.node + ', round ' + input.round + ': ' + prev.planNode.artifact + '\n' + prev.result
    }),
  ].join('\n')
}

export function finishSubmittedPlan(card) {
  if (card.lifecycle) return false
  const plan = card.plans?.at(-1)
  if (!plan || card.completedWithTaskId || card.clarification || card.humanReview?.version === plan.version) return false
  const views = nodeViews(card, plan)
  if (views.some(n => !['verified', 'review', 'omitted'].includes(n.status))) return
  const pending = views.filter(n => n.status === 'review')
  if (pending.some(node => {
    const round = card.rounds[node.round - 1]
    return !round?.result || (codeDelivery(card, round, node) && !round.mainReview) || (node.mergeToDev && !round.integration)
  })) return false
  for (const node of pending) {
    const round = card.rounds[node.round - 1]
    const delivery = { version: plan.version, node: node.no, round: node.round,
      artifact: round.mainReview?.commit ?? (round.result.length <= 2000 ? round.result : 'Task ' + card.id + ', plan v' + plan.version + ', round ' + node.round) }
    if (node === pending.at(-1) && card.humanAcceptanceRequired) requestAcceptance(card, delivery)
    else approveRound(card, delivery, 'system')
  }
  return pending.length > 0
}

export function requestAcceptance(card, args) {
  const plan = card.plans.at(-1)
  const nodes = nodeViews(card, plan)
  const node = nodes.find(n => n.no === args.node)
  if (plan.version !== args.version || !node || node.round !== args.round || node.status !== 'review' ||
      nodes.some(n => n !== node && !['verified', 'omitted'].includes(n.status))) throw taskInputError('Request human acceptance for the final submitted node.')
  const artifact = field(args.artifact, 'the artifact to review', 2000)
  const current = card.humanReview
  if (current?.version === args.version && current.round === args.round) {
    if (current.artifact === artifact && current.status === 'pending') return
    throw taskInputError('Revise the plan before requesting acceptance of a different delivery.')
  }
  if (current) (card.previousReviews ??= []).push(current)
  card.humanReview = { id: randomUUID(), version: args.version, node: args.node, round: args.round,
    artifact, requestedAt: Date.now(), status: 'pending' }
}
