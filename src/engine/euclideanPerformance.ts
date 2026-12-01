import { resolveEuclideanHit, type EuclideanParams } from './euclidean'
import type { DrumStep, PatternId, TrackId } from './project'

// Address each decision by transport position so scheduling the same event again
// (lookahead, track refresh, or Link clock correction) cannot reroll it.
function draw(seed: number, pattern: PatternId, voice: TrackId, position: number) {
  let hash = seed ^ pattern.charCodeAt(0)
  for (let i = 0; i < voice.length; i++) hash = Math.imul(hash ^ voice.charCodeAt(i), 16777619)
  hash = Math.imul(hash ^ position, 0x85ebca6b)
  hash = Math.imul(hash ^ (hash >>> 13), 0xc2b2ae35)
  return ((hash ^ (hash >>> 16)) >>> 0) / 0x100000000
}

// Input is a written hit after application of both automatic and manual accents.
export function performEuclideanHit(hit: DrumStep, params: EuclideanParams, position: number,
  seed: number, pattern: PatternId, voice: TrackId): DrumStep | null {
  const chance = params.weakChance ?? 100
  if (hit.velocity < 1 && chance < 100 && (chance === 0 || draw(seed, pattern, voice, position) >= chance / 100)) return null
  const every = params.fillEvery ?? 0
  const macro = params.fillMacro ?? 0
  if (!every && !macro) return hit
  const unit = params.fillUnit === 'bar' ? 16 : params.steps
  const count = Math.floor(position / unit) + 1
  let repeats = hit.timing?.repeats ?? 1
  if (every && count % every === 0 && isLastHit(params, position, unit)) repeats = params.fillRepeats ?? 3
  if (macro && isLastHit(params, position, params.steps)) {
    repeats = Math.max(repeats, macroRepeats(macro))
  }
  if (repeats === (hit.timing?.repeats ?? 1)) return hit
  return { ...hit, timing: { offset: hit.timing?.offset ?? 0, repeats } }
}

export function macroRepeats(amount: number) {
  return 1 + Math.ceil(amount * 3 / 100)
}

function isLastHit(params: EuclideanParams, position: number, unit: number) {
  const end = position - position % unit + unit
  for (let next = position + 1; next < end; next++) {
    if (resolveEuclideanHit(next % params.steps, params)) return false
  }
  return true
}
