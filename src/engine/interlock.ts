import { landingConflicts } from './protection'
import { makeEuclideanCycle, type EuclideanParams } from './euclidean'

export type InterlockGoal = 'avoid' | 'align'

export function compareRotations(params: EuclideanParams, reference: boolean[], goal: InterlockGoal, locks?: number[]) {
  return compareOnsets(makeEuclideanCycle({ ...params, rotation: 0 }), reference, params.rotation, goal, locks && (rotation => !landingConflicts({ ...params, rotation }, locks).length))
}

export function compareOnsets(base: boolean[], reference: boolean[], current: number, goal: InterlockGoal, allowed?: (rotation: number) => boolean) {
  if (goal !== 'avoid' && goal !== 'align') throw new Error('未知配合方式')
  let gcd = base.length
  let remainder = reference.length
  while (remainder) [gcd, remainder] = [remainder, gcd % remainder]
  const period = base.length / gcd * reference.length
  // Over one joint cycle each pair of slots meets once iff their residues match.
  const referenceCounts = Array<number>(gcd).fill(0)
  reference.forEach((hit, slot) => { if (hit) referenceCounts[slot % gcd]++ })
  const scores = Array.from({ length: base.length }, (_, offset) => {
    const rotation = (current + offset) % base.length
    const overlaps = base.reduce((sum, hit, slot) => sum + (hit ? referenceCounts[(slot + rotation) % gcd] : 0), 0)
    return { rotation, overlaps }
  })
  const valid = allowed ? scores.filter(s => allowed(s.rotation)) : scores
  const counts = valid.map(({ overlaps }) => overlaps)
  const best = !counts.length ? scores[0].overlaps : goal === 'avoid' ? Math.min(...counts) : Math.max(...counts)
  return { period, reference, base, current: scores[0].overlaps, best,
    rotations: valid.filter(({ overlaps }) => overlaps === best).map(({ rotation }) => rotation) }
}
