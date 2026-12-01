import { makeEuclideanCycle, type EuclideanParams } from './euclidean'

export type InterlockGoal = 'avoid' | 'align'

export function compareRotations(params: EuclideanParams, reference: boolean[], goal: InterlockGoal) {
  if (goal !== 'avoid' && goal !== 'align') throw new Error('未知配合方式')
  let gcd = params.steps
  let remainder = reference.length
  while (remainder) [gcd, remainder] = [remainder, gcd % remainder]
  const period = params.steps / gcd * reference.length
  const base = makeEuclideanCycle({ ...params, rotation: 0 })
  // Over one joint cycle each pair of slots meets once iff their residues match.
  const referenceCounts = Array<number>(gcd).fill(0)
  reference.forEach((hit, slot) => { if (hit) referenceCounts[slot % gcd]++ })
  const scores = Array.from({ length: params.steps }, (_, offset) => {
    const rotation = (params.rotation + offset) % params.steps
    const overlaps = base.reduce((sum, hit, slot) => sum + (hit ? referenceCounts[(slot + rotation) % gcd] : 0), 0)
    return { rotation, overlaps }
  })
  const counts = scores.map(({ overlaps }) => overlaps)
  const best = goal === 'avoid' ? Math.min(...counts) : Math.max(...counts)
  return { period, reference, base, current: scores[0].overlaps, best,
    rotations: scores.filter(({ overlaps }) => overlaps === best).map(({ rotation }) => rotation) }
}
