// Behaviour reference: schwung-tb3po (Charles Vestal), from djphazer and
// Phazerville Hemisphere Suite contributors. Web X0X stores rests as null.
import { makeEuclideanCycle } from './euclidean'
import type { BassGenerator, BassRandom, BassStep } from './arrangement'

const intervals: Record<BassGenerator['scale'], readonly number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  harmonicMinor: [0, 2, 3, 5, 7, 8, 11],
  pentatonic: [0, 3, 5, 7, 10],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
}

type Line = (BassStep | null)[]

export function newBassSeed(previous: number) {
  const [seed] = crypto.getRandomValues(new Uint32Array(1))
  if (seed === previous || seed === 0) return previous === 1 ? 2 : 1
  return seed
}

function roller(options: BassGenerator, previous?: BassRandom) {
  let state = (previous?.seed === options.seed ? previous.state : options.seed) || 1
  const draw = () => {
    state ^= state << 13
    state ^= state >>> 17
    state = (state ^ (state << 5)) >>> 0
    return (state & 0xffffff) / 0x1000000
  }
  const degrees = intervals[options.scale]
  const root = (options.baseOctave + 1) * 12 + options.root
  return {
    draw,
    root,
    pitch(atBeat = false) {
      const degree = atBeat && draw() < 0.35 ? 0 : degrees[Math.floor(draw() * degrees.length)]
      return root + degree + 12 * Math.floor(draw() * options.octaves)
    },
    hit(note: number): BassStep {
      const accent = draw() < options.accent / 100
      const slide = draw() < options.slide / 100
      return { kind: 'bass', note, accent: accent && !slide, slide }
    },
    state(): BassRandom { return { seed: options.seed, state } },
  }
}

function connectSlides(steps: Line) {
  return steps.map((note, index) => (
    note?.slide && !steps[(index + 1) % steps.length] ? { ...note, slide: false } : note
  ))
}

export function generateLine(length: number, options: BassGenerator) {
  const roll = roller(options)
  const steps = Array.from({ length }, (_, step) =>
    roll.draw() > options.density / 100 ? null : roll.hit(roll.pitch(step % 4 === 0)),
  )
  if (!steps.some(Boolean)) steps[0] = { kind: 'bass', note: roll.root, accent: false, slide: false }
  return { steps: connectSlides(steps), random: roll.state() }
}

export function mutateLine(line: Line, options: BassGenerator, random?: BassRandom) {
  const roll = roller(options, random)
  const steps = line.map((step) => {
    if (roll.draw() >= 0.25) return step
    if (roll.draw() < 0.5) {
      if (roll.draw() > options.density / 100) return null
      return roll.hit(step?.note ?? roll.pitch())
    }
    const note = roll.pitch()
    return step ? { ...step, note } : null
  })
  return { steps: connectSlides(steps), random: roll.state() }
}

export function rearrangeLine(line: Line, rotation: number) {
  const notes = line.filter((step): step is BassStep => step !== null)
  const cycle = makeEuclideanCycle({ steps: line.length, pulses: notes.length, rotation })
  let note = 0
  return connectSlides(cycle.map((hit) => hit ? { ...notes[note++] } : null))
}
