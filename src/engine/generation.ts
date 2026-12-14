import { protectBass } from './protection'
import type { BreakGenerator } from './arrangement'
import { makeBreakLine } from './bbgen'
import { readBassGenerator, readBreakGenerator, type Track, type Step, type PatternLength } from './project'
import { generateLine, mutateLine, newBassSeed } from './tb3po'

export function buildBassLine(track: Track, length: PatternLength, settings: unknown, action: 'seeded' | 'new' | 'mutate') {
  const generator = readBassGenerator(settings)
  if (action === 'new') generator.seed = newBassSeed(generator.seed)
  const source = track.steps.slice(0, length).map(step => step?.kind === 'bass' ? step : null)
  const result = action === 'mutate' ? mutateLine(source, generator, track.bassRandom) : generateLine(length, generator)
  return { generator, random: result.random, steps: protectBass(track, result.steps).line }
}

export function buildBreakLine(track: Track, length: PatternLength, previous: BreakGenerator, settings: unknown, varyIfUnchanged: boolean) {
  let generator = readBreakGenerator(settings ?? previous)
  const sameSettings = JSON.stringify(generator) === JSON.stringify(previous)
  const differs = (hits: ReturnType<typeof makeBreakLine>) =>
    hits.some((hit, index) => generatedStepChanged(hit, track.steps[index]))

  let hits = makeBreakLine(length, generator)
  let changed = differs(hits)
  const canVary = generator.complexity > 0 || generator.retrigger > 0 || generator.stretch.chance > 0
    || Object.values(generator.retriggers).some(Boolean) || (generator.phrase > 0 && (generator.fill > 0 || generator.bChance > 0))
  if (!changed && varyIfUnchanged && sameSettings && canVary) {
    for (let attempt = 1; attempt <= 64; attempt++) {
      const candidate = { ...generator, seed: (generator.seed + attempt * 7919) % 1_000_000 }
      const variation = makeBreakLine(length, candidate)
      if (!differs(variation)) continue
      generator = candidate
      hits = variation
      changed = true
      break
    }
  }
  return { changed, sameSettings, generator, hits }
}

export function generatedStepChanged(hit: Step, current: Step) {
  if (hit === null) return current !== null
  if (hit.kind === 'bass') return current?.kind !== 'bass' || hit.note !== current.note ||
    hit.accent !== current.accent || hit.accentOverride !== current.accentOverride || hit.slide !== current.slide
  if (hit.kind !== 'break') throw new Error('请选择 303 或 Break 声部')
  return current?.kind !== 'break' || hit.slice !== current.slice || hit.repeats !== current.repeats
    || hit.bank !== current.bank || hit.rhythm !== current.rhythm
    || hit.stretch?.rate !== current.stretch?.rate || hit.stretch?.slots !== current.stretch?.slots || hit.stretch?.pitch !== current.stretch?.pitch
}
