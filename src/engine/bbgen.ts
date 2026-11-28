// Behaviour references: mestela/schwung-breakbeat and the FM1 X0X Break part.
// Web X0X writes an editable sequence to a bounded Pattern.
import { breakRhythms } from './arrangement'
import type { BreakGenerator, BreakRhythm, BreakStep } from './arrangement'

function makeRandom(seed: number) {
  let word = (seed >>> 0) || 1
  return () => {
    word ^= word << 13
    word ^= word >>> 17
    word = (word ^ (word << 5)) >>> 0
    return word / 4294967296
  }
}

export function makeBreakLine(length: number, options: BreakGenerator): (BreakStep | null)[] {
  const draw = makeRandom(options.seed)
  const pick = (from: number, to: number) => from + Math.floor(draw() * (to - from + 1))
  const grid = options.grid
  const bars = Math.ceil(length / 16)
  const triggersPerBar = 16 / grid
  const phaseOffset = options.phase === 'end' ? Math.max(0, options.phrase - bars) : 0
  const perTriggerChance = (chance: number) => 1 - Math.pow(1 - chance / 100, 1 / triggersPerBar)
  const repeatChances = breakRhythms.map((rhythm) => [rhythm, perTriggerChance(options.retriggers[rhythm])] as const)
  const steps: (BreakStep | null)[] = Array(length).fill(null)
  let previous = 0
  for (let bar = 0; bar < bars; bar++) {
    const fill = options.phrase > 0 && (bar + phaseOffset) % options.phrase === options.phrase - 1
    const bank = fill && draw() < options.bChance / 100 ? 'B' : 'A'
    const replacement = (options.complexity + (100 - options.complexity) * (fill ? options.fill : 0) / 100) / 100
    const end = Math.min(16, length - 16 * bar)

    for (let index = 0; index < end;) {
      const position = (index / grid) % 8
      let slice = position
      if (options.anchors[position] < 100 && draw() >= options.anchors[position] / 100 && draw() < replacement) {
        if (draw() < options.roll / 100) {
          slice = (previous + pick(-1, 1) + 8) % 8
          if (slice === position) slice = (position + pick(1, 7)) % 8
        } else {
          const candidate = pick(0, 6)
          slice = candidate >= position ? candidate + 1 : candidate
        }
      }
      previous = slice

      const hit: BreakStep = { kind: 'break', slice, repeats: 1 }
      if (bank === 'B') hit.bank = bank
      let advance = grid
      const available = Math.floor((end - index) / grid)
      const maxSlots = Math.min(options.stretch.maxSlots, available)
      if (maxSlots >= options.stretch.minSlots && options.stretch.chance > 0 && draw() < options.stretch.chance / 100) {
        const slots = pick(options.stretch.minSlots, maxSlots)
        hit.stretch = { rate: pick(options.stretch.minRate, options.stretch.maxRate), slots: slots * grid, pitch: pick(options.stretch.minPitch, options.stretch.maxPitch) }
        advance = slots * grid
      } else {
        const winners: BreakRhythm[] = repeatChances.filter(([, chance]) => chance > 0 && draw() < chance).map(([rhythm]) => rhythm)
        if (options.retrigger > 0 && draw() < options.retrigger / 100) winners.push(draw() < 0.7 ? '2' : '4')
        if (winners.length) {
          const rhythm = winners[pick(0, winners.length - 1)]
          if (rhythm === 'push' || rhythm === 'drag') {
            hit.repeats = 2
            hit.rhythm = rhythm
          } else hit.repeats = Number(rhythm)
        }
      }
      steps[bar * 16 + index] = hit
      index += advance
    }
  }
  return steps
}

export function breakPulseOffsets(step: BreakStep): number[] {
  if (step.rhythm === 'push') return [0, 0.25]
  if (step.rhythm === 'drag') return [0, 0.75]
  return Array.from({ length: step.repeats }, (_, index) => index / step.repeats)
}
