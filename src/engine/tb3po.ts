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
      const hit = roll.hit(step?.note ?? roll.pitch())
      if (step?.accentOverride === undefined) return hit
      return { ...hit, accent: step.accentOverride, accentOverride: step.accentOverride }
    }
    const note = roll.pitch()
    return step ? { ...step, note } : null
  })
  return { steps: connectSlides(steps), random: roll.state() }
}

export type BassRearrangement = { mode: 'notes' | 'groups' | 'original'; rotation: number; shift: number
  mutation?: { shape: string; order: number[] }
  accents?: { count: number; rotation: number }
  overrides?: Record<number, boolean | null>
}

function groupedLine(source: Line): Line {
  const line = connectSlides(source)
  const length = line.length
  // Start at the head of the group crossing step zero, if there is one.
  let start = 0
  while (start > -length && line[(start - 1 + length) % length]?.slide) start--
  if (start === -length) return line
  const groups: BassStep[][] = []
  for (let i = 0; i < length; i++) {
    const slot = (start + i + length) % length
    const note = line[slot]
    if (!note) continue
    if (i === 0 || !line[(slot + length - 1) % length]?.slide) groups.push([])
    groups[groups.length - 1].push(note)
  }
  const result: Line = Array(length).fill(null)
  let remaining = groups.reduce((sum, group) => sum + group.length, 0)
  let cursor = 0
  groups.forEach((group, index) => {
    const ideal = Math.ceil(index * length / groups.length)
    cursor = Math.min(length - remaining, Math.max(cursor, ideal))
    for (const note of group) result[(start + cursor++ + length) % length] = note
    remaining -= group.length
  })
  return result
}

function rhythmShape(base: Line) {
  return base.map(note => note ? note.slide ? 's' : 'n' : '.').join('')
}

function mutationOrder(base: Line, mutation?: BassRearrangement['mutation']) {
  if (!mutation || mutation.shape !== rhythmShape(base)) return base.map((_, i) => i)
  const { order } = mutation
  if (order.length !== base.length || new Set(order).size !== base.length ||
      order.some(slot => !Number.isInteger(slot) || slot < 0 || slot >= base.length)) throw new Error('无效的贝斯变异落点')
  return order
}

export function moveBassGroup(base: Line, mutation?: BassRearrangement['mutation'],
  allowed?: (candidate: NonNullable<BassRearrangement['mutation']>) => boolean) {
  base = connectSlides(base)
  const order = mutationOrder(base, mutation).slice()
  const length = base.length
  const line = order.map(slot => base[slot])
  const moves: { head: number; size: number; direction: number }[] = []
  line.forEach((note, head) => {
    const previous = (head + length - 1) % length
    if (!note || line[previous]?.slide) return
    let size = 1
    while (size < length && line[(head + size - 1) % length]?.slide && line[(head + size) % length]) size++
    if (!line[previous]) moves.push({ head, size, direction: -1 })
    if (!line[(head + size) % length]) moves.push({ head, size, direction: 1 })
  })
  const shape = rhythmShape(base)
  while (moves.length) {
    const [{ head, size, direction }] = moves.splice(Math.floor(Math.random() * moves.length), 1)
    const next = order.slice()
    for (let i = 0; i < size; i++) {
      const from = (head + (direction === 1 ? size - i - 1 : i)) % length
      const to = (from + direction + length) % length
      const displaced = next[to]
      next[to] = next[from]
      next[from] = displaced
    }
    const candidate = { shape, order: next }
    if (!allowed || allowed(candidate)) return candidate
  }
  return undefined
}

function applyNestedAccents(base: Line, settings: NonNullable<BassRearrangement['accents']>) {
  const onsets = base.map((note, i) => Boolean(note && !base[(i + base.length - 1) % base.length]?.slide))
  const steps = onsets.filter(Boolean).length
  if (!Number.isSafeInteger(settings.count) || settings.count < 0 || !Number.isSafeInteger(settings.rotation)) throw new Error('无效的嵌套重音')
  const accents = steps ? makeEuclideanCycle({ steps, pulses: Math.min(steps, settings.count), rotation: settings.rotation }) : []
  let ordinal = 0
  return base.map((note, i) => {
    if (!note) return null
    const automatic = onsets[i] ? accents[ordinal++] : false
    return { ...note, accent: note.accentOverride ?? automatic }
  })
}

export function rearrangeLine(line: Line, settings: number | BassRearrangement) {
  const { mode, rotation, shift } = typeof settings === 'number'
    ? { mode: 'notes', rotation: settings, shift: 0 } : settings
  if (!Number.isSafeInteger(rotation) || !Number.isSafeInteger(shift)) throw new Error('偏移须为整数')
  const options = typeof settings === 'number' ? undefined : settings
  if (options?.overrides) {
    const overrides = options.overrides
    line = line.map((note, i) => {
      const value = overrides[i]
      if (!note || value === undefined) return note
      if (value === null) {
        const copy = { ...note }
        delete copy.accentOverride
        return copy
      }
      if (typeof value !== 'boolean') throw new Error('无效的手工重音')
      return { ...note, accent: value, accentOverride: value }
    })
  }
  let base: Line
  if (mode === 'notes') base = rearrangeNotes(line, rotation)
  else if (mode === 'groups') base = groupedLine(line)
  else if (mode === 'original') base = line
  else throw new Error('未知贝斯重排方式')
  if (options?.accents) base = applyNestedAccents(base, options.accents)
  if (options?.mutation) {
    base = connectSlides(base)
    base = mutationOrder(base, options.mutation).map(index => base[index])
  }
  const offset = ((shift % line.length) + line.length) % line.length
  return base.map((_, index) => {
    const note = base[(index + line.length - offset) % line.length]
    return note && { ...note }
  })
}

function rearrangeNotes(line: Line, rotation: number) {
  const notes = line.filter((step): step is BassStep => step !== null)
  const cycle = makeEuclideanCycle({ steps: line.length, pulses: notes.length, rotation })
  let note = 0
  return connectSlides(cycle.map((hit) => hit ? { ...notes[note++] } : null))
}
