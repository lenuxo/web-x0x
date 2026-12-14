import { normalizePerformance, type Expression, type Performance } from './live'
import { readLocks, type StepLocks } from './protection'
import { defaultEuclidean, readEuclidean, retainEuclideanSourceSteps } from './euclidean'
import type { EuclideanParams, SequenceMode } from './euclidean'
import { bassParameters, bassVoices, breakBanks, breakPhraseLengths, breakRhythms, breakVoice, defaultBassGenerator, defaultBreakGenerator, maxBassNote, maxBassSeed, maxBreakBytes, minBassNote, scales } from './arrangement'
import type { BassGenerator, BassId, BassRandom, BassStep, BassTone, BreakBank, BreakGenerator, BreakSample, BreakStep } from './arrangement'

export const voices = [
  { id: 'kick', label: 'Kick', short: 'BD', name: '底鼓' },
  { id: 'snare', label: 'Snare', short: 'SD', name: '军鼓' },
  { id: 'clap', label: 'Clap', short: 'CP', name: '拍手' },
  { id: 'closedHat', label: 'Closed Hat', short: 'CH', name: '闭镲' },
  { id: 'openHat', label: 'Open Hat', short: 'OH', name: '开镲' },
  { id: 'tom', label: 'Tom', short: 'TM', name: '通鼓' },
] as const
export const kits = ['808', '909'] as const
export const patternIds = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const
export const lengths = [16, 32, 64] as const

export const trackVoices = [
  ...voices.map((voice) => ({ ...voice, kind: 'drum' as const })),
  ...bassVoices,
  breakVoice,
]
export type InstrumentId = typeof trackVoices[number]['id']
export type TrackId = string

export type VoiceId = typeof voices[number]['id']
export type KitId = typeof kits[number]
export type PatternId = typeof patternIds[number]
export type PatternLength = typeof lengths[number]
export type DrumTiming = { offset: number; repeats: number }
export type DrumStep = { kind: 'drum'; velocity: number; timing?: DrumTiming }
export type Step = DrumStep | BassStep | BreakStep | null
export type Track = { expression?: Record<number, Expression>; locks?: StepLocks; id: TrackId; kind: 'drum' | 'bass' | 'break'; steps: Step[]; bassRandom?: BassRandom; mode?: SequenceMode; euclidean?: EuclideanParams; euclideanAccents?: number[]; euclideanWeak?: number[]; euclideanTimings?: Record<number, DrumTiming> }
export type Pattern = { length: PatternLength; tracks: Track[] }

export const parameters = [
  { id: 'level', name: '音量', unit: '%', min: 0, max: 100, step: 1 },
  { id: 'tune', name: '音高', unit: 'st', min: -12, max: 12, step: 1 },
  { id: 'decay', name: '衰减', unit: 'ms', min: 25, max: 850, step: 5 },
] as const
export type ParameterId = typeof parameters[number]['id']
export type Tone = Record<ParameterId, number>
export type Mix = { mute: boolean; solo: boolean; level?: number; pan?: number; send?: number }
export type Scene = { mixes: Record<string, Mix>; live: Performance }
export type Section = { pattern: PatternId; repeats: number; scene?: Scene }
export type Song = { sections: Section[]; loop: boolean; seed: number }
export type TrackConfig = { id: TrackId; mix: Mix } & (
  | { kind: 'drum'; instrument: VoiceId; kit: KitId; tones: Record<KitId, Tone> }
  | { kind: 'bass'; instrument: BassId; tone: BassTone; generator: BassGenerator }
  | { kind: 'break'; instrument: 'break'; level: number; sample: BreakSample | null; sampleB: BreakSample | null; markers: Record<BreakBank, number[] | null>; generator: BreakGenerator }
)
export type Project = {
  title?: string
  song?: Song
  version: 4
  tempo: number
  master: number
  selectedPattern: PatternId
  tracks: TrackConfig[]
  patterns: Record<PatternId, Pattern>
}

export function makeTrack(id: TrackId, instrument: InstrumentId, kit: KitId = '909'): TrackConfig {
  const mix = defaultMix()
  if (instrument === 'break') return { id, mix, kind: 'break', instrument, level: 62, sample: null, sampleB: null, markers: { A: null, B: null }, generator: defaultBreakGenerator() }
  if (instrument === 'bassA' || instrument === 'bassB') {
    return { id, mix, kind: 'bass', instrument, tone: defaultBassTone(instrument), generator: defaultBassGenerator(instrument) }
  }
  return { id, mix, kind: 'drum', instrument, kit, tones: { '808': defaultTone('808', instrument), '909': defaultTone('909', instrument) } }
}

export function describeTracks(tracks: TrackConfig[]) {
  const counts = new Map<InstrumentId, number>()
  return tracks.map((track) => {
    const instrument = trackVoices.find(({ id }) => id === track.instrument)!
    const order = (counts.get(track.instrument) ?? 0) + 1
    counts.set(track.instrument, order)
    const suffix = order > 1 ? ` ${order}` : ''
    return { ...instrument, id: track.id, instrument: track.instrument, label: instrument.label + suffix, name: instrument.name + suffix,
      short: instrument.short + (order > 1 ? order : ''), kit: track.kind === 'drum' ? track.kit : undefined }
  })
}

export function defaultBassTone(voice: BassId): BassTone {
  return { level: 55, cutoff: voice === 'bassA' ? 480 : 810, resonance: 66, envelope: 59, decay: 155 }
}

export const blankTrack = ({ id, kind }: Pick<Track, 'id' | 'kind'>): Track => ({ id, kind, steps: Array(64).fill(null) })
const defaultMix = (): Mix => ({ mute: false, solo: false })

export function defaultTone(kit: KitId, voice: VoiceId): Tone {
  const index = voices.findIndex(({ id }) => id === voice)
  if (index < 0) throw new Error('未知鼓声')
  return {
    level: [90, 78, 66, 56, 56, 75][index],
    tune: 0,
    decay: (kit === '808' ? [570, 200, 175, 60, 330, 290] : [285, 145, 130, 45, 240, 200])[index],
  }
}

export function createProject(): Project {
  const patterns = Object.fromEntries(patternIds.map((id) => [id, {
    length: 16,
    tracks: trackVoices.map(blankTrack),
  }])) as Project['patterns']
  const demo = [[0, 4, 8, 10, 12], [4, 12], [], [2, 6, 10, 14], [7, 15], [11]]
  for (const [index, track] of patterns.A.tracks.entries()) {
    for (const step of demo[index] ?? []) {
      track.steps[step] = { kind: 'drum', velocity: (step === 0 || track.id === 'snare') ? 1 : 0.72 }
    }
  }
  return {
    version: 4,
    tempo: 120,
    master: 75,
    selectedPattern: 'A',
    tracks: trackVoices.map(({ id }) => makeTrack(id, id)),
    patterns,
  }
}

export function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

function requireValue(valid: unknown, field: string): asserts valid {
  if (!valid) throw new Error(`工程字段无效：${field}`)
}

function record(value: unknown, field: string): Record<string, unknown> {
  requireValue(value && typeof value === 'object' && !Array.isArray(value), field)
  return value as Record<string, unknown>
}

function number(value: unknown, min: number, max: number, field: string, integer = true): number {
  requireValue(inRange(value, min, max) && (!integer || Number.isInteger(value)), field)
  return value
}

export function readDrumTiming(value: unknown): DrumTiming | undefined {
  if (value === undefined) return undefined
  const timing = record(value, '鼓步起音与连击')
  const offset = number(timing.offset, 0, 3, '鼓步起音偏移')
  const repeats = number(timing.repeats, 1, 4, '鼓步连击次数')
  return offset || repeats > 1 ? { offset, repeats } : undefined
}

export function readStep(value: unknown, kind: Track['kind']): Step {
  if (value === null) return null
  const step = record(value, '步进')
  requireValue(step.kind === kind, '步进类型')
  switch (kind) {
    case 'drum': {
      const velocity = number(step.velocity, 0.01, 1, '步进力度', false)
      const timing = readDrumTiming(step.timing)
      return timing ? { kind, velocity, timing } : { kind, velocity }
    }
    case 'bass': {
      const { accent, slide } = step
      requireValue(typeof accent === 'boolean' && typeof slide === 'boolean', '303 重音或滑音')
      const override = step.accentOverride
      requireValue(override === undefined || typeof override === 'boolean' && override === accent, '303 手工重音')
      return { kind, note: number(step.note, minBassNote, maxBassNote, '303 音高'), accent, slide,
        ...(override !== undefined && { accentOverride: override }) }
    }
    case 'break': {
      requireValue(oneOf([1, 2, 3, 4, 8, 16, 32], step.repeats), '切片重复次数')
      const hit: BreakStep = { kind, slice: number(step.slice, 0, 7, '切片编号'), repeats: step.repeats }
      if (step.bank !== undefined) {
        requireValue(oneOf(breakBanks, step.bank), '循环素材库')
        if (step.bank === 'B') hit.bank = step.bank
      }
      if (step.rhythm !== undefined) {
        requireValue(step.repeats === 2 && oneOf(['push', 'drag'], step.rhythm), '切片重触发律动')
        hit.rhythm = step.rhythm
      }
      if (step.stretch !== undefined) {
        requireValue(step.repeats === 1, '拉伸与重触发不可同时使用')
        const stretch = record(step.stretch, '切片拉伸')
        hit.stretch = { rate: number(stretch.rate, 2, 16, '拉伸倍率'),
          slots: number(stretch.slots, 1, 16, '拉伸步数'), pitch: number(stretch.pitch, -12, 12, '拉伸移调') }
      }
      return hit
    }
  }
}

export function readSample(value: unknown): BreakSample | null {
  if (value === null) return null
  const { name, base64 } = record(value, 'Break 素材')
  requireValue(typeof name === 'string' && name.length > 0 && name.length <= 200, '素材名称')
  requireValue(typeof base64 === 'string' && base64.length > 0 && base64.length <= Math.ceil(maxBreakBytes / 3) * 4
    && base64.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(base64), '素材编码或体积')
  return { name, base64 }
}

export function readBassGenerator(value: unknown): BassGenerator {
  const data = record(value, '303 生成设置')
  requireValue(oneOf(scales, data.scale), '303 音阶')
  return {
    seed: number(data.seed, 0, maxBassSeed, '种子'), scale: data.scale,
    baseOctave: number(data.baseOctave ?? 2, 1, 3, '基础八度'),
    root: number(data.root, 0, 11, '根音'), octaves: number(data.octaves, 1, 3, '八度范围'),
    density: number(data.density, 0, 100, '音符密度'), accent: number(data.accent, 0, 100, '重音概率'),
    slide: number(data.slide, 0, 100, '滑音概率'),
  }
}

export function readBreakMarkers(value: unknown): number[] | null {
  if (value === null) return null
  const raw = readArray(value, '切片起点')
  requireValue(raw.length === 8, '需要八个切片起点')
  const markers = Array.from(raw, (marker) => number(marker, 0, 99.9, '切片起点（%）', false))
  requireValue(markers.every((marker, index) => index === 0 || marker - markers[index - 1] >= 0.099999), '切片起点须递增且至少相隔 0.1%')
  return markers
}

export function readBreakGenerator(value: unknown): BreakGenerator {
  const data = record(value, 'Break 生成设置')
  const defaults = defaultBreakGenerator()
  const percent = (value: unknown, label: string) => number(value, 0, 100, label)
  const grid = data.grid ?? defaults.grid
  const phrase = data.phrase ?? defaults.phrase
  const phase = data.phase ?? defaults.phase
  requireValue(oneOf([1, 2] as const, grid), '切片网格')
  requireValue(oneOf(breakPhraseLengths, phrase), '乐句长度')
  requireValue(oneOf(['start', 'end'], phase), '乐句位置')
  const anchors = Array.from(readArray(data.anchors ?? defaults.anchors, '切片锚点'), (anchor) => percent(anchor, '切片锚点'))
  requireValue(anchors.length === 8, '需要八个切片锚点')
  const retriggers = record(data.retriggers ?? defaults.retriggers, '重触发')
  const rawStretch = record(data.stretch ?? defaults.stretch, '拉伸')
  const stretch = {
    chance: percent(rawStretch.chance, '拉伸概率'), minRate: number(rawStretch.minRate, 2, 16, '最小拉伸倍率'),
    maxRate: number(rawStretch.maxRate, 2, 16, '最大拉伸倍率'), minSlots: number(rawStretch.minSlots, 1, 8, '最短拉伸长度'),
    maxSlots: number(rawStretch.maxSlots, 1, 8, '最长拉伸长度'), minPitch: number(rawStretch.minPitch, -12, 12, '最低移调'),
    maxPitch: number(rawStretch.maxPitch, -12, 12, '最高移调'),
  }
  requireValue(stretch.minRate <= stretch.maxRate && stretch.minSlots <= stretch.maxSlots && stretch.minPitch <= stretch.maxPitch, '拉伸范围的下限不能超过上限')
  return {
    seed: number(data.seed, 0, 999999, '种子'), complexity: percent(data.complexity, '重排概率'),
    retrigger: percent(data.retrigger ?? 0, '重复概率'), roll: percent(data.roll ?? defaults.roll, '滚奏概率'), anchors, grid, phrase, phase,
    fill: percent(data.fill ?? defaults.fill, '过门强度'), bChance: percent(data.bChance ?? defaults.bChance, 'B 素材概率'),
    attack: number(data.attack ?? defaults.attack, 0, 250, '切片淡入'),
    decay: number(data.decay ?? defaults.decay, 0, 250, '切片淡出'),
    retriggers: Object.fromEntries(breakRhythms.map((rhythm) => [rhythm, percent(retriggers[rhythm] ?? 0, `重触发 ${rhythm}`)])) as BreakGenerator['retriggers'],
    stretch,
  }
}

function oneOf<const T>(items: readonly T[], value: unknown): value is T {
  return items.includes(value as T)
}

export function readMix(value: unknown, id: string): Mix {
  const { mute, solo, level, pan, send } = record(value, id)
  requireValue(typeof mute === 'boolean' && typeof solo === 'boolean', id)
  return { mute, solo,
    ...(level !== undefined && { level: number(level, 0, 150, '推子') }),
    ...(pan !== undefined && { pan: number(pan, -100, 100, '声像') }),
    ...(send !== undefined && { send: number(send, 0, 100, '发送') }) }
}

export function readSong(value: unknown): Song {
  const song = record(value, '编曲')
  const sections = readArray(song.sections, '段落')
  requireValue(sections.length <= 128 && typeof song.loop === 'boolean', '编曲长度或循环')
  return { loop: song.loop, seed: number(song.seed, 0, 0xffffffff, '编曲种子'), sections: sections.map(raw => {
    const data = record(raw, '段落')
    requireValue(oneOf(patternIds, data.pattern), '段落 Pattern')
    const row: Section = { pattern: data.pattern, repeats: number(data.repeats, 1, 32, '重复次数') }
    if (data.scene !== undefined) {
      const scene = record(data.scene, '场景')
      const mixes = Object.fromEntries(Object.entries(record(scene.mixes, '场景混音')).map(([id, v]) => [id, readMix(v, id)]))
      const live = record(scene.live, '场景演奏')
      for (const key of ['macroBypass','modulationBypass','grooveBypass']) requireValue(typeof live[key] === 'boolean', '场景旁路')
      for (const control of Object.values(record(live.voices, '场景声部'))) {
        requireValue(typeof record(control, '演奏控制').bypass === 'boolean', '声部旁路')
      }
      row.scene = { mixes, live: normalizePerformance(live as Performance) }
    }
    return row
  }) }

}

function readTone<T extends string>(value: unknown, fields: readonly { id: T; min: number; max: number }[]) {
  const tone = record(value, '音色')
  return Object.fromEntries(fields.map(({ id, min, max }) => [id, number(tone[id], min, max, id, false)])) as Record<T, number>
}

function readTrack(value: unknown): TrackConfig {
  const data = record(value, '声部')
  const { id, instrument } = data
  requireValue(typeof id === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(id), '声部编号')
  const choice = trackVoices.find((item) => item.id === instrument)
  requireValue(choice && data.kind === choice.kind, '器乐类型')
  const mix = readMix(data.mix, id)
  if (choice.kind === 'drum') {
    const { kit } = data
    requireValue(oneOf(kits, kit), '鼓组')
    const tones = record(data.tones, '鼓组音色')
    return { id, instrument: choice.id, kind: 'drum', mix, kit,
      tones: { '808': readTone(tones['808'], parameters), '909': readTone(tones['909'], parameters) } }
  }
  if (choice.kind === 'bass') {
    return { id, instrument: choice.id, kind: 'bass', mix,
      tone: readTone(data.tone, bassParameters), generator: readBassGenerator(data.generator) }
  }
  const markers = record(data.markers ?? { A: null, B: null }, '切片起点')
  return { id, instrument: 'break', kind: 'break', mix, level: number(data.level, 0, 100, 'Break 音量', false),
    sample: readSample(data.sample), sampleB: readSample(data.sampleB ?? null),
    markers: { A: readBreakMarkers(markers.A ?? null), B: readBreakMarkers(markers.B ?? null) }, generator: readBreakGenerator(data.generator) }
}

function migrateTracks(project: Record<string, unknown>, drumOnly: boolean): TrackConfig[] {
  const { kit } = project
  requireValue(oneOf(kits, kit), '鼓组')
  const mixer = record(project.mixer, '混音')
  const tones = record(project.tones, '鼓组音色')
  const deep = record(tones['808'], '808')
  const punch = record(tones['909'], '909')
  return trackVoices.map(({ id }) => {
    const track = makeTrack(id, id, kit)
    if (drumOnly && track.kind !== 'drum') return track
    track.mix = readMix(mixer[id], id)
    if (track.kind === 'drum') {
      track.tones = { '808': readTone(deep[id], parameters), '909': readTone(punch[id], parameters) }
    } else if (track.kind === 'bass') {
      track.tone = readTone(record(project.bassTones, '303 音色')[id], bassParameters)
      track.generator = readBassGenerator(record(project.bassGenerators, '303 生成设置')[id])
    } else {
      const data = record(project.break, 'Break')
      track.level = number(data.level, 0, 100, 'Break 音量', false)
      track.sample = readSample(data.sample)
      track.generator = readBreakGenerator(data.generator)
    }
    return track
  })
}

export function parseProject(value: unknown): Project {
  const project = record(value, '工程')
  const { version, tempo, master, selectedPattern } = project
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4) throw new Error('不支持此工程版本')
  requireValue(inRange(tempo, 40, 240), 'BPM')
  requireValue(inRange(master, 0, 100), '主音量')
  requireValue(oneOf(patternIds, selectedPattern), '当前 Pattern')
  const tracks = version >= 3 ? Array.from(readArray(project.tracks, '声部列表'), readTrack) : migrateTracks(project, version === 1)
  requireValue(new Set(tracks.map(({ id }) => id)).size === tracks.length, '声部编号重复')
  const patternData = record(project.patterns, 'Pattern')
  const patterns = Object.fromEntries(patternIds.map((id) => {
    const pattern = record(patternData[id], id)
    requireValue(oneOf(lengths, pattern.length), `Pattern ${id} 长度`)
    const raw = readArray(pattern.tracks, `Pattern ${id} 的轨道`)
    requireValue(raw.length === (version === 1 ? voices.length : tracks.length), `Pattern ${id} 的轨道`)
    const byId = new Map(raw.map((item) => {
      const stepTrack = record(item, id)
      return [stepTrack.id, stepTrack]
    }))
    const sequences = tracks.map(({ id: trackId, kind }): Track => {
      if (version === 1 && kind !== 'drum') return blankTrack({ id: trackId, kind })
      const track = byId.get(trackId)
      requireValue(track && track.kind === kind, trackId)
      const steps = readArray(track.steps, `${id}/${trackId}`)
      requireValue(steps.length === 64, `Pattern ${id}/${trackId} 的步进`)
      const sequence: Track = { id: trackId, kind, steps: Array.from(steps, (step) => readStep(step, kind)) }
      if (version === 4) {
        if (track.expression !== undefined) {
          for (const [key, raw] of Object.entries(record(track.expression, '演奏参数'))) {
            const slot = number(Number(key), 0, 63, '演奏步号')
            requireValue(String(slot) === key && sequence.steps[slot], '演奏参数须对应有效步进')
            const entry = record(raw, '演奏事件')
            const shift = number(entry.shift, slot % 16 ? -0.2 : 0, 0.53, '演奏偏移', false)
            const span = number(entry.span, 0.4, 1.6, '演奏时长', false)
            const expression: Expression = { shift, span }
            if (entry.cutoff !== undefined) {
              requireValue(kind === 'bass', '滤波调制须对应贝斯')
              expression.cutoff = number(entry.cutoff, 100, 4000, '演奏截止频率')
            }
            ;(sequence.expression ??= {})[slot] = expression
          }
        }
        if (track.euclidean !== undefined) sequence.euclidean = readEuclidean(track.euclidean)
        if (track.mode === 'euclidean') {
          requireValue(kind === 'drum', '欧几里得模式仅适用于鼓轨')
          sequence.mode = 'euclidean'
          sequence.euclidean ??= { ...defaultEuclidean }
        } else requireValue(track.mode === undefined || track.mode === 'step', '编排模式')
        for (const key of ['euclideanAccents', 'euclideanWeak'] as const) {
          if (track[key] === undefined) continue
          const params = sequence.euclidean
          requireValue(params, '欧几里得重音须有编排参数')
          const values = readArray(track[key], '欧几里得重音')
          requireValue(values.length <= params.steps, '欧几里得重音数量')
          const accents = Array.from(values, (value) => number(value, 0, params.steps - 1, '欧几里得重音步号'))
          requireValue(new Set(accents).size === accents.length && retainEuclideanSourceSteps(accents, params).length === accents.length, '欧几里得重音须对应有效触发')
          if (key === 'euclideanWeak') requireValue(!accents.some((slot) => sequence.euclideanAccents?.includes(slot)), '重音与轻音覆盖冲突')
          if (accents.length) sequence[key] = accents
        }
        if (track.euclideanTimings !== undefined) {
          const params = sequence.euclidean
          requireValue(params, '欧几里得起音须有编排参数')
          const entries = Object.entries(record(track.euclideanTimings, '欧几里得起音与连击'))
          const timings: Record<number, DrumTiming> = {}
          for (const [key, rawTiming] of entries) {
            const slot = number(Number(key), 0, params.steps - 1, '欧几里得起音步号')
            requireValue(String(slot) === key && retainEuclideanSourceSteps([slot], params).length === 1, '欧几里得起音须对应有效触发')
            const timing = readDrumTiming(rawTiming)
            if (timing) timings[slot] = timing
          }
          if (Object.keys(timings).length) sequence.euclideanTimings = timings
        }
      }
      if (kind === 'bass' && track.bassRandom !== undefined) {
        const { seed, state } = record(track.bassRandom, '303 随机状态')
        sequence.bassRandom = { seed: number(seed, 0, maxBassSeed, '种子'), state: number(state, 1, maxBassSeed, '随机状态') }
      }
      if (version === 4 && track.locks !== undefined) sequence.locks = readLocks(track.locks, sequence)
      return sequence
    })
    return [id, { length: pattern.length, tracks: sequences }]
  })) as Project['patterns']
  const result: Project = { version: 4, tempo, master, selectedPattern, tracks, patterns }
  if (project.title !== undefined) {
    requireValue(typeof project.title === 'string' && project.title.trim().length && project.title.length <= 80, '工程名')
    result.title = project.title.trim()
  }
  if (project.song !== undefined) result.song = readSong(project.song)
  return result
}

function readArray(value: unknown, field: string): unknown[] {
  requireValue(Array.isArray(value), field)
  return value
}

export function convertStep(step: Step, kind: Track['kind'], index: number): Step {
  if (step === null || step.kind === kind) return step
  const accent = step.kind === 'drum' ? step.velocity >= 0.9 : step.kind === 'bass' && step.accent
  if (kind === 'drum') return { kind, velocity: accent ? 1 : 0.72 }
  if (kind === 'bass') return { kind, note: 36, accent, slide: false }
  return { kind, slice: Math.floor(index / 2) % 8, repeats: 1 }
}
