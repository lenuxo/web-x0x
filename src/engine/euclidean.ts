export type SequenceMode = 'step' | 'euclidean'
export type EuclideanParams = {
  steps: number
  pulses: number
  rotation: number
  cluster?: number
  accentCount?: number
  accentRotation?: number
  fillEvery?: number
  fillUnit?: 'cycle' | 'bar'
  fillRepeats?: number
  mutation?: number[]
  fillMacro?: number
  weakChance?: number
}

export const maxEuclideanSteps = 64
export const defaultEuclidean: Readonly<EuclideanParams> = Object.freeze({ steps: 16, pulses: 4, rotation: 0 })

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function readEuclidean(value: unknown): EuclideanParams {
  if (!value || typeof value !== 'object') throw new Error('无效的欧几里得参数')
  const { steps, pulses, rotation, cluster = 0, accentCount = 0, accentRotation = 0 } = value as Record<string, unknown>
  if (!isInteger(steps, 1, maxEuclideanSteps)) throw new Error('循环步数须为 1–64 的整数')
  if (!isInteger(pulses, 0, steps)) throw new Error('触发数须为 0 至循环步数之间的整数')
  if (!isInteger(rotation, 0, steps - 1)) throw new Error('旋转须为 0 至循环步数减 1 之间的整数')
  if (!isInteger(cluster, 0, maxCluster(steps, pulses))) throw new Error('聚集档位超出范围')
  if (!isInteger(accentCount, 0, pulses)) throw new Error('重音数超出范围')
  if (!isInteger(accentRotation, 0, Math.max(0, pulses - 1))) throw new Error('重音偏移超出范围')
  const { fillEvery = 0, fillUnit = 'cycle', fillRepeats = 3, weakChance = 100 } = value as Record<string, unknown>
  if (!isInteger(fillEvery, 0, 16)) throw new Error('过门间隔须为 0–16 的整数')
  if (fillUnit !== 'cycle' && fillUnit !== 'bar') throw new Error('未知过门计数单位')
  if (!isInteger(fillRepeats, 2, 4)) throw new Error('过门连击须为 2–4 次')
  if (!isInteger(weakChance, 0, 100)) throw new Error('弱音概率须为 0–100 的整数')
  const { mutation, fillMacro = 0 } = value as Record<string, unknown>
  if (!isInteger(fillMacro, 0, 100)) throw new Error('过门宏须为 0–100 的整数')
  let positions: number[] | undefined
  if (mutation !== undefined) {
    if (!Array.isArray(mutation) || mutation.length !== pulses) throw new Error('变异落点数须等于触发数')
    positions = Array.from(mutation, (step, i) => {
      if (!isInteger(step, 0, steps - 1) || (i > 0 && step <= mutation[i - 1])) throw new Error('变异落点须有序且唯一')
      return step
    })
  }
  return { steps, pulses, rotation,
    ...(positions && positions.length > 0 && { mutation: positions }), ...(fillMacro > 0 && { fillMacro }),
    ...(fillEvery > 0 && { fillEvery }), ...(fillUnit === 'bar' && { fillUnit }),
    ...(fillRepeats !== 3 && { fillRepeats }), ...(weakChance !== 100 && { weakChance }), ...(cluster > 0 && { cluster }), ...(accentCount > 0 && { accentCount }),
    ...(accentRotation > 0 && { accentRotation }) }

}

export function updateEuclidean(previous: EuclideanParams, changes: Partial<EuclideanParams>) {
  const steps = changes.steps ?? previous.steps
  const rotation = changes.rotation ?? previous.rotation
  const pulses = changes.pulses ?? Math.min(previous.pulses, steps)
  return readEuclidean({
    ...previous,
    ...changes,
    mutation: 'mutation' in changes ? changes.mutation :
      steps !== previous.steps || pulses !== previous.pulses ||
      (changes.cluster !== undefined && changes.cluster !== (previous.cluster ?? 0)) ? undefined : previous.mutation,
    steps,
    pulses,
    cluster: changes.cluster ?? Math.min(previous.cluster ?? 0, maxCluster(steps, pulses)),
    accentCount: changes.accentCount ?? Math.min(previous.accentCount ?? 0, pulses),
    accentRotation: changes.accentRotation ?? (previous.accentRotation ?? 0) % Math.max(1, pulses),
    rotation: Number.isSafeInteger(rotation) && isInteger(steps, 1, maxEuclideanSteps)
      ? ((rotation % steps) + steps) % steps
      : rotation,
  })
}

export function maxCluster(steps: number, pulses: number) {
  return pulses > 1 ? steps - pulses : 0
}

function phraseSlot(params: EuclideanParams, ordinal: number) {
  const { cluster = 0, steps, pulses, fillMacro = 0 } = params
  const written = params.mutation?.[ordinal] ?? cluster + Math.ceil(ordinal * (steps - cluster) / pulses)
  return written + Math.round((steps - pulses + ordinal - written) * fillMacro / 100)
}

function phraseSlots(params: EuclideanParams) {
  return Array.from({ length: params.pulses }, (_, ordinal) => phraseSlot(params, ordinal))
}

// Move one hit without changing its ordinal (the identity for accents and timing).
export function mutatePhrase(params: EuclideanParams, allowed?: (positions: number[]) => boolean): number[] | undefined {
  const slots = phraseSlots({ ...params, fillMacro: 0 })
  const moves: { ordinal: number; to: number }[] = []
  slots.forEach((slot, ordinal) => {
    if (slot - 1 > (slots[ordinal - 1] ?? -1)) moves.push({ ordinal, to: slot - 1 })
    if (slot + 1 < (slots[ordinal + 1] ?? params.steps)) moves.push({ ordinal, to: slot + 1 })
  })
  const valid = allowed ? moves.filter(({ ordinal, to }) => {
    const next = slots.slice()
    next[ordinal] = to
    return allowed(next)
  }) : moves
  if (!valid.length) return undefined
  const { ordinal, to } = valid[Math.floor(Math.random() * valid.length)]
  slots[ordinal] = to
  return slots
}

export function resolveEuclideanHit(index: number, params: EuclideanParams) {
  const { steps, pulses, rotation, cluster = 0, accentCount = 0, accentRotation = 0 } = params
  const slot = (index + steps - rotation) % steps
  let ordinal: number
  if (params.mutation || params.fillMacro) {
    // Binary search the ordered landing positions without allocating a cycle per audio event.
    let low = 0
    let high = pulses
    while (low < high) {
      const mid = (low + high) >>> 1
      if (phraseSlot(params, mid) < slot) low = mid + 1
      else high = mid
    }
    ordinal = low
    if (ordinal === pulses || phraseSlot(params, ordinal) !== slot) return null
  } else {
    const span = steps - cluster
    ordinal = Math.floor((slot - cluster) * pulses / span)
    if (!pulses || slot < cluster || slot - cluster !== Math.ceil(ordinal * span / pulses)) return null
  }
  const accentSlot = (ordinal + pulses - accentRotation) % pulses
  const accent = Math.floor(accentSlot * accentCount / pulses) > Math.floor((accentSlot - 1) * accentCount / pulses)
  return { sourceStep: Math.ceil(ordinal * steps / pulses), accent }
}

export function makeEuclideanCycle(value: EuclideanParams): boolean[] {
  const params = updateEuclidean(defaultEuclidean, value)
  return Array.from({ length: params.steps }, (_, i) => resolveEuclideanHit(i, params) !== null)
}


export function retainEuclideanSourceSteps(accents: readonly number[], params: EuclideanParams) {
  const unrotated = { ...params, rotation: 0, cluster: 0, fillMacro: 0, mutation: undefined }
  return accents.filter((step) => step < params.steps && resolveEuclideanHit(step, unrotated) !== null)
}
