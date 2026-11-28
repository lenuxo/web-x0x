export type SequenceMode = 'step' | 'euclidean'
export type EuclideanParams = { steps: number; pulses: number; rotation: number }

export const maxEuclideanSteps = 64
export const defaultEuclidean: Readonly<EuclideanParams> = Object.freeze({ steps: 16, pulses: 4, rotation: 0 })

function isInteger(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max
}

export function readEuclidean(value: unknown): EuclideanParams {
  if (!value || typeof value !== 'object') throw new Error('无效的欧几里得参数')
  const { steps, pulses, rotation } = value as Record<string, unknown>
  if (!isInteger(steps, 1, maxEuclideanSteps)) throw new Error('循环步数须为 1–64 的整数')
  if (!isInteger(pulses, 0, steps)) throw new Error('触发数须为 0 至循环步数之间的整数')
  if (!isInteger(rotation, 0, steps - 1)) throw new Error('旋转须为 0 至循环步数减 1 之间的整数')
  return { steps, pulses, rotation }
}

export function updateEuclidean(previous: EuclideanParams, changes: Partial<EuclideanParams>) {
  const steps = changes.steps ?? previous.steps
  const rotation = changes.rotation ?? previous.rotation
  return readEuclidean({
    steps,
    pulses: changes.pulses ?? Math.min(previous.pulses, steps),
    rotation: Number.isSafeInteger(rotation) && isInteger(steps, 1, maxEuclideanSteps)
      ? ((rotation % steps) + steps) % steps
      : rotation,
  })
}

export function euclideanSourceStep(index: number, { steps, rotation }: EuclideanParams) {
  return (index + steps - rotation) % steps
}

export function isEuclideanPulse(index: number, params: EuclideanParams) {
  const { steps, pulses } = params
  const slot = euclideanSourceStep(index, params)
  // An onset occurs where the integer count of pulses increases. At rotation 0,
  // the first onset is step 0 and E(3,8) has onsets at steps 0, 3 and 6.
  return Math.floor(slot * pulses / steps) > Math.floor((slot - 1) * pulses / steps)
}

export function makeEuclideanCycle(value: EuclideanParams): boolean[] {
  const params = updateEuclidean(defaultEuclidean, value)
  return Array.from({ length: params.steps }, (_, i) => isEuclideanPulse(i, params))
}


export function retainEuclideanSourceSteps(accents: readonly number[], params: EuclideanParams) {
  const unrotated = { ...params, rotation: 0 }
  return accents.filter((step) => step < params.steps && isEuclideanPulse(step, unrotated))
}
