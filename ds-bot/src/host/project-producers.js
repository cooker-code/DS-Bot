// The same dependency walk decides both candidate inputs and independent-review
// eligibility.  Identity is the concrete plan node / dispatched round, never a
// Bot ID: one author may legitimately produce more than one input.
export function nodeStage(node) {
  return node?.stage ?? (node?.independentReview ? 'testing' : 'development')
}

export function plannedDevelopmentProducers(nodes, node) {
  const byNo = new Map((nodes ?? []).map((item, index) => [item.no ?? index + 1, item]))
  const seen = new Set(), producers = []
  const visit = number => {
    if (!Number.isSafeInteger(number) || seen.has(number)) return
    seen.add(number)
    const input = byNo.get(number)
    if (!input) return
    if (nodeStage(input) === 'development') producers.push(input)
    for (const dependency of input.dependsOn ?? []) visit(dependency)
  }
  for (const dependency of node?.dependsOn ?? []) visit(dependency)
  return producers
}

function nodeForRound(card, round) {
  const binding = round?.planNode
  return binding && card?.plans?.find(plan => plan.version === binding.version)?.nodes?.[binding.node - 1]
}

// Returns only actual development producers, even when a test/document node
// stands between the validating round and a development artifact.
export function developmentProducerRounds(card, round) {
  const seen = new Set(), producers = []
  const visit = input => {
    const number = input?.round
    const key = `${input?.node ?? ''}:${number ?? ''}`
    if (!Number.isSafeInteger(number) || seen.has(key)) return
    seen.add(key)
    const source = card?.rounds?.[number - 1]
    if (!source) throw new Error('The test input round no longer exists.')
    const node = nodeForRound(card, source)
    if (nodeStage(node) === 'development') producers.push(source)
    for (const parent of source.planNode?.inputs ?? []) visit(parent)
  }
  for (const input of round?.planNode?.inputs ?? []) visit(input)
  return producers
}

export function isInputProducer(card, round, ownerId) {
  return developmentProducerRounds(card, round).some(source => source.ownerId === ownerId)
}
