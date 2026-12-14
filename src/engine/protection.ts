import type { BassStep } from './arrangement'
import type { Step, Track } from './project'
import { resolveEuclideanHit, type EuclideanParams } from './euclidean'

export const lockKinds = ['landing', 'pitch', 'accent', 'group'] as const
export type LockKind = typeof lockKinds[number]
export type StepLocks = Partial<Record<LockKind, number[]>>

export function readLocks(value: unknown, track: Track): StepLocks {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('无效的保护设置')
  const locks: StepLocks = {}
  for (const [key, slots] of Object.entries(value)) {
    const kind = key as LockKind
    if (!lockKinds.includes(kind) || !Array.isArray(slots) || !slots.length || slots.length > 64 ||
      new Set(slots).size !== slots.length || slots.some(i => !Number.isInteger(i) || i < 0 || i >= 64 ||
        (kind === 'landing' ? track.kind !== 'drum' || !track.euclidean || i >= track.euclidean.steps ||
          !resolveEuclideanHit(i, track.euclidean) : track.kind !== 'bass' || !track.steps[i]))) {
      throw new Error('保护项须对应有效的音符或触发步')
    }
    locks[kind] = [...slots].sort((a, b) => a - b)
  }
  return locks
}

export function landingConflicts(params: EuclideanParams, locked: number[] = []) {
  return locked.filter(i => i >= params.steps || !resolveEuclideanHit(i, params))
}

export function assertAvailable(conflicts: number[]) {
  if (conflicts.length) throw new Error('第 ' + conflicts.map(i => i + 1).join('、') + ' 步受保护，请恢复原句或解除保护')
}

// Walk both directions so a lock on a slide destination protects its head,
// including groups that cross the last step or form a continuous loop.
export function groupSlots(source: Step[], roots: number[]) {
  const result = new Set<number>()
  const pending = roots.filter(i => i < source.length)
  while (pending.length) {
    const i = pending.pop()!
    const note = source[i]
    if (result.has(i) || note?.kind !== 'bass') continue
    result.add(i)
    const prev = (i + source.length - 1) % source.length
    const before = source[prev]
    if (before?.kind === 'bass' && before.slide) pending.push(prev)
    if (note.slide) pending.push((i + 1) % source.length)
  }
  return result
}

export function protectBass(track: Track, line: (BassStep | null)[], rearranging = false) {
  const locks = track.locks
  const conflicts = new Set<number>()
  if (!locks) return { line, conflicts: [] }
  const source = track.steps.slice(0, line.length)
  const groups = groupSlots(source, locks.group ?? [])
  const result = line.map((hit, i) => {
    const original = source[i]
    if (original?.kind !== 'bass') return hit
    const group = groups.has(i)
    const pitch = group || locks.pitch?.includes(i)
    const accent = group || locks.accent?.includes(i)
    if (!pitch && !accent) return hit
    if (rearranging && (!hit || (group && (hit.note !== original.note || hit.slide !== original.slide)))) {
      conflicts.add(i)
      return hit
    }
    const next = { ...(hit ?? original) }
    if (pitch) next.note = original.note
    if (accent) {
      next.accent = original.accent
      if (original.accentOverride === undefined) delete next.accentOverride
      else next.accentOverride = original.accentOverride
    }
    if (group) next.slide = original.slide
    return next
  })
  for (const i of groups) {
    const prev = (i + line.length - 1) % line.length
    if (!groups.has(prev) && result[prev]?.slide) result[prev] = { ...result[prev]!, slide: false }
  }
  return { line: result, conflicts: [...conflicts] }
}
