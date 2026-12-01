import { performEuclideanHit } from './euclideanPerformance'
export { performEuclideanHit, macroRepeats } from './euclideanPerformance'
import { compareRotations, type InterlockGoal } from './interlock'
export type { InterlockGoal } from './interlock'
import { defaultEuclidean, mutatePhrase, resolveEuclideanHit, makeEuclideanCycle, retainEuclideanSourceSteps, updateEuclidean } from './euclidean'
import type { EuclideanParams, SequenceMode } from './euclidean'
import { DrumAudio } from './audio'
import { beatClockForAudio, nextBarBeat } from './beatClock'
import type { BeatClock } from './beatClock'
import { bassParameters, breakBanks, breakParameters } from './arrangement'
import { decodeBreak } from './instruments'
import { makeBreakLine } from './bbgen'
import { generateLine, mutateLine, newBassSeed, rearrangeLine } from './tb3po'
import { blankTrack, convertStep, createProject, defaultBassTone, defaultTone, describeTracks, inRange, kits, lengths, makeTrack, parameters, parseProject, patternIds, readBassGenerator, readBreakGenerator, readBreakMarkers, readDrumTiming, readSample, readStep, trackVoices } from './project'
import type { BassParameterId, BassRandom, BassStep, BreakBank, BreakSample, BreakStep } from './arrangement'
import type { DrumStep, DrumTiming, InstrumentId, KitId, Mix, ParameterId, PatternId, PatternLength, Project, Step, Track, TrackConfig, TrackId } from './project'

export { defaultEuclidean, makeEuclideanCycle, maxCluster, maxEuclideanSteps } from './euclidean'
export type { EuclideanParams, SequenceMode } from './euclidean'
export { createProject, describeTracks, kits, lengths, patternIds, trackVoices, voices } from './project'
export { bassNotes, bassVoices, breakBanks, breakPhraseLengths, breakRhythms, maxBassSeed, maxBreakBytes, noteName, noteNames, scales } from './arrangement'
export type { BassGenerator, BassId, BassParameterId, BassStep, BreakBank, BreakGenerator, BreakSample, BreakStep } from './arrangement'
export type { DrumStep, DrumTiming, InstrumentId, KitId, Mix, ParameterId, PatternId, PatternLength, Project, Step, TrackConfig, TrackId, VoiceId, Pattern } from './project'

export type { BeatClock, BeatClockAnchor } from './beatClock'

type RotationPreviewScope = Readonly<{ pattern: PatternId; voice: TrackId; rotation: number }>

export type Snapshot = Readonly<{
  status: 'idle' | 'ready' | 'playing' | 'interrupted'
  pattern: PatternId
  queued: PatternId | null
  step: number | null
  sequenceStep: number | null
  revision: number
  breakError: string | null
  rotationPreview: RotationPreviewScope | null
  bassPreview: RotationPreviewScope | null
}>

type ScheduledStep = {
  pattern: PatternId
  step: number
  time: number
  sequenceStep: number
  duration?: number
  beat?: number
  boundary?: { pattern: PatternId; sequenceStep: number }
}

const interval = 25
const lookahead = 0.10
const startDelay = 0.025

export class DrumMachine {
  private project: Project
  private audio?: DrumAudio
  private trackNumber = 0
  private bassPreview?: { track: Track; steps: (BassStep | null)[]; scope: RotationPreviewScope }
  private bassUndo = new WeakMap<Track, { steps: Step[]; random?: BassRandom }>()
  private decodedSamples = new Map<TrackId, { sample: BreakSample; buffer: AudioBuffer | undefined }>()
  private sampleRequests = new Map<TrackId, symbol>()
  private preparing?: Promise<void>
  private timer?: ReturnType<typeof setInterval>
  private disposed = false
  private performanceSeed = 0
  private playRequest = 0
  private beatClock?: BeatClock
  private nextBeat: number | null = null
  private clockTempo: number
  private nextTime = 0
  private sequenceStep = 0
  private scheduledPattern: PatternId
  private upcoming: ScheduledStep[] = []
  private pending: PatternId | null = null
  private plannedSwitch: ScheduledStep | undefined
  private snapshot: Snapshot
  private listeners = new Set<() => void>()

  constructor(project: unknown = createProject()) {
    this.project = parseProject(project)
    this.clockTempo = this.project.tempo
    this.scheduledPattern = this.project.selectedPattern
    this.snapshot = Object.freeze({ status: 'idle', pattern: this.project.selectedPattern, queued: null, step: null, sequenceStep: null, revision: 0, breakError: null, bassPreview: null, rotationPreview: null })
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  exportProject = () => structuredClone(this.project)

  loadProject(value: unknown) {
    const project = parseProject(value)
    this.stop()
    this.project = project
    this.sampleRequests.clear()
    this.decodedSamples.clear()
    this.audio?.clearBreakBuffers()
    this.scheduledPattern = project.selectedPattern
    this.audio?.mix(project)
    this.publish({ pattern: project.selectedPattern, breakError: null }, true)
  }

  listVoices() { return describeTracks(this.project.tracks) }

  listParameters(voice: TrackId, kit?: KitId) {
    const track = this.checkVoice(voice)
    if (track.kind === 'break') return breakParameters.map((param) => ({ ...param, default: 62 }))
    if (track.kind === 'bass') {
      const defaults = defaultBassTone(track.instrument)
      return bassParameters.map((param) => ({ ...param, default: defaults[param.id] }))
    }
    const selectedKit = kit ?? track.kit
    if (!kits.includes(selectedKit)) throw new Error('未知鼓组')
    const defaults = defaultTone(selectedKit, track.instrument)
    return parameters.map((param) => ({ ...param, default: defaults[param.id] }))
  }

  addTrack(instrument: InstrumentId, kit: KitId = '909'): TrackId {
    this.checkInstrument(instrument)
    if (!kits.includes(kit)) throw new Error('未知鼓组')
    let id: TrackId
    do { id = `track-${++this.trackNumber}` } while (this.project.tracks.some((track) => track.id === id))
    const track = makeTrack(id, instrument, kit)
    this.project.tracks.push(track)
    for (const pattern of Object.values(this.project.patterns)) pattern.tracks.push(blankTrack(track))
    this.audio?.mix(this.project)
    this.publish({}, true)
    return id
  }

  removeTrack(id: TrackId) {
    const index = this.trackIndex(id)
    if (this.bassPreview?.scope.voice === id) this.bassPreview = undefined
    this.project.tracks.splice(index, 1)
    for (const pattern of Object.values(this.project.patterns)) pattern.tracks.splice(index, 1)
    this.audio?.mix(this.project)
    this.forgetSample(id)
    this.publish({ breakError: this.breakFailure() }, true)
  }

  setInstrument(id: TrackId, instrument: InstrumentId) {
    this.checkInstrument(instrument)
    const index = this.trackIndex(id)
    const old = this.project.tracks[index]
    if (old.instrument === instrument) return
    if (this.bassPreview?.scope.voice === id) this.bassPreview = undefined
    const replacement = makeTrack(id, instrument, old.kind === 'drum' ? old.kit : '909')
    replacement.mix = old.mix
    this.project.tracks[index] = replacement
    for (const pattern of Object.values(this.project.patterns)) {
      const track = pattern.tracks[index]
      this.bassUndo.delete(track)
      delete track.bassRandom
      if (old.kind !== replacement.kind) {
        track.kind = replacement.kind
        if (replacement.kind !== 'drum') delete track.mode
        track.steps = track.steps.map((step, index) => convertStep(step, replacement.kind, index))
      }
    }
    this.forgetSample(id)
    this.refreshTrack(index)
    this.publish({ breakError: this.breakFailure() }, true)
  }

  async setBreakSample(value: BreakSample | null, id = this.defaultBreak(), bank: BreakBank = 'A') {
    if (this.disposed) throw new Error('音乐引擎已关闭')
    const track = this.checkBreak(id)
    const key = this.breakKey(id, bank)
    const field = bank === 'A' ? 'sample' : 'sampleB'
    const sample = readSample(value)
    const request = Symbol(key)
    this.sampleRequests.set(key, request)
    let buffer: AudioBuffer | undefined
    try {
      if (sample) {
        const decoder = this.audio?.context ?? new OfflineAudioContext(1, 1, 44100)
        buffer = await decodeBreak(decoder, sample)
      }
      if (this.sampleRequests.get(key) !== request || this.disposed) return
      track[field] = sample
      if (sample) this.decodedSamples.set(key, { sample, buffer })
      else this.decodedSamples.delete(key)
      this.audio?.setBreakBuffer(id, bank, buffer)
      this.publish({ breakError: this.breakFailure() }, true)
    } finally {
      if (this.sampleRequests.get(key) === request) this.sampleRequests.delete(key)
    }
  }

  setBreakMarkers(id: TrackId, bank: BreakBank, markers: number[] | null) {
    const track = this.checkBreak(id)
    this.breakKey(id, bank)
    track.markers[bank] = readBreakMarkers(markers)
    this.publish({}, true)
  }

  private breakKey(id: TrackId, bank: BreakBank) {
    if (!breakBanks.includes(bank)) throw new Error('未知循环素材库')
    return `${id}:${bank}`
  }

  private forgetSample(id: TrackId) {
    for (const bank of breakBanks) {
      const key = this.breakKey(id, bank)
      this.sampleRequests.delete(key)
      this.decodedSamples.delete(key)
    }
  }

  private breakFailure() {
    const names = this.listVoices().flatMap(({ id, name }) => breakBanks.flatMap((bank) => {
      const entry = this.decodedSamples.get(this.breakKey(id, bank))
      return entry && !entry.buffer ? [`${name} ${bank}`] : []
    }))
    return names.length ? `${names.join('、')} 的循环无法解码。暂用内置循环，可重新选择文件。` : null
  }

  private async prepareBreak(track: Extract<TrackConfig, { kind: 'break' }>, bank: BreakBank) {
    const audio = this.audio!
    const { id } = track
    const field = bank === 'A' ? 'sample' : 'sampleB'
    const sample = track[field]
    if (!sample) {
      audio.prepareDemoLoop(bank)
      return
    }
    const key = this.breakKey(id, bank)
    const cached = this.decodedSamples.get(key)
    if (cached?.sample === sample) {
      if (cached.buffer) audio.setBreakBuffer(id, bank, cached.buffer)
      else audio.prepareDemoLoop(bank)
      return
    }
    let buffer: AudioBuffer | undefined
    try { buffer = await decodeBreak(audio.context, sample) } catch { /* Use the built-in loop. */ }
    if (track[field] !== sample || !this.project.tracks.includes(track) || this.disposed) return
    this.decodedSamples.set(key, { sample, buffer })
    if (!buffer) audio.prepareDemoLoop(bank)
    audio.setBreakBuffer(id, bank, buffer)
    this.publish({ breakError: this.breakFailure() })
  }

  prepare(): Promise<void> {
    if (this.disposed) return Promise.reject(new Error('音乐引擎已关闭'))
    if (this.preparing) return this.preparing
    this.preparing = this.prepareAudio().finally(() => { this.preparing = undefined })
    return this.preparing
  }

  private async prepareAudio() {
    this.audio ??= new DrumAudio(this.project)
    const { context } = this.audio
    context.onstatechange = () => {
      if (context.state !== 'running' && this.snapshot.status === 'playing') {
        this.stop()
        this.publish({ status: 'interrupted' })
      }
    }
    await context.resume()
    await Promise.all(this.project.tracks.flatMap((track) => track.kind === 'break' ? breakBanks.map((bank) => this.prepareBreak(track, bank)) : []))
    if (context.state !== 'running' || this.disposed) throw new Error('无法启用音频，请再次点击播放')
    if (this.snapshot.status !== 'playing') this.publish({ status: 'ready' })
  }

  setBeatClock(clock?: BeatClock) {
    if (this.beatClock === clock) return
    if (clock && this.snapshot.status === 'playing') this.stop()
    this.beatClock = clock
    this.nextBeat = null
    if (!clock && this.audio && this.snapshot.status === 'playing' && this.snapshot.step === null && !this.upcoming.length) {
      this.clockTempo = this.project.tempo
      this.nextTime = this.audio.context.currentTime + startDelay
    }
  }

  async play() {
    if (this.snapshot.status === 'playing') return
    const request = ++this.playRequest
    await this.prepare()
    if (request !== this.playRequest || this.disposed) return
    const { context } = this.audio!
    this.nextBeat = null
    this.nextTime = context.currentTime + startDelay
    this.sequenceStep = 0
    this.scheduledPattern = this.project.selectedPattern
    this.clockTempo = this.project.tempo
    this.performanceSeed = Math.floor(Math.random() * 0x100000000)
    this.timer = setInterval(this.tick, interval)
    this.publish({ status: 'playing' })
    this.tick()
  }

  stop() {
    this.playRequest++
    this.bassPreview = undefined
    clearInterval(this.timer)
    this.timer = undefined
    if (this.audio) {
      this.publishPlayed(this.audio.context.currentTime)
      this.audio.stop()
    }
    this.upcoming = []
    this.pending = null
    this.plannedSwitch = undefined
    this.publish({
      rotationPreview: null, status: this.audio?.context.state === 'running' ? 'ready' : this.audio ? 'interrupted' : 'idle',
      queued: null, step: null, sequenceStep: null,
    })
  }

  async dispose() {
    if (this.disposed) return
    this.disposed = true
    this.stop()
    this.listeners.clear()
    if (this.audio) {
      this.audio.context.onstatechange = null
      await this.audio.context.close()
    }
  }

  private tick = () => {
    const audio = this.audio
    if (!audio || audio.context.state !== 'running') return
    const now = audio.context.currentTime
    this.publishPlayed(now)
    if (this.snapshot.status !== 'playing') return

    const anchor = this.beatClock?.read()
    if (this.beatClock && !anchor) return
    const timeline = anchor ? beatClockForAudio(audio.context, anchor) : undefined
    if (timeline && anchor) {
      const currentBeat = timeline.beatAtTime(now)
      this.clockTempo = anchor.bpm
      if (this.nextBeat === null || Math.abs(this.nextBeat - currentBeat) > 8) {
        if (this.nextBeat !== null) {
          audio.cancelSequence(now)
          this.upcoming = []
          this.pending = this.snapshot.queued
          this.plannedSwitch = undefined
          this.scheduledPattern = this.project.selectedPattern
          this.sequenceStep = 0
        }
        this.nextBeat = nextBarBeat(timeline.beatAtTime(now + lookahead))
      }
      const lastTime = this.upcoming.at(-1)?.time ?? -Infinity
      this.nextTime = Math.max(lastTime + 0.001, timeline.timeAtBeat(this.nextBeat))
    } else if (this.clockTempo !== this.project.tempo) {
      const oldStepDuration = 15 / this.clockTempo
      this.clockTempo = this.project.tempo
      this.nextTime = Math.max(now + 0.005, this.nextTime - oldStepDuration + 15 / this.clockTempo)
    }
    const duration = 15 / this.clockTempo
    // Advance elapsed steps after a stall without replaying them in a burst.
    while (this.nextTime < now + lookahead) {
      const time = this.nextTime
      const boundary = this.sequenceStep % 16 === 0
        ? { pattern: this.scheduledPattern, sequenceStep: this.sequenceStep }
        : undefined
      if (this.pending && boundary) {
        this.scheduledPattern = this.pending
        this.sequenceStep = 0
        this.pending = null
        this.plannedSwitch = { pattern: this.scheduledPattern, step: 0, sequenceStep: 0, time }
        if (time < now) this.upcoming.push(this.plannedSwitch)
      }
      const pattern = this.project.patterns[this.scheduledPattern]
      const step = this.sequenceStep % pattern.length
      if (time >= now) {
        for (const [index, track] of pattern.tracks.entries()) {
          this.scheduleTrack(audio, this.project.tracks[index], track, step, pattern.length, time, duration, this.sequenceStep, this.scheduledPattern)
        }
      }
      if (time >= now) this.upcoming.push({ pattern: this.scheduledPattern, step, time, boundary, duration, beat: this.nextBeat ?? undefined, sequenceStep: this.sequenceStep })
      this.sequenceStep++
      if (timeline && this.nextBeat !== null) {
        this.nextBeat += 0.25
        this.nextTime = Math.max(time + 0.001, timeline.timeAtBeat(this.nextBeat))
      } else this.nextTime += duration
    }
    this.publishPlayed(now)
  }

  private scheduleTrack(audio: DrumAudio, voice: TrackConfig, track: Track, step: number, length: number, time: number, duration: number, sequenceStep: number, pattern: PatternId) {
    const steps = this.bassPreview?.track === track ? this.bassPreview.steps : track.steps
    let hit = steps[step]
    if (voice.kind === 'drum' && track.mode === 'euclidean' && track.euclidean) {
      const slot = sequenceStep % track.euclidean.steps
      const preview = this.snapshot.rotationPreview
      const params = preview?.voice === voice.id && preview.pattern === pattern
        ? { ...track.euclidean, rotation: preview.rotation } : track.euclidean
      const written = this.euclideanDrumStep(track, slot, params)
      hit = written && performEuclideanHit(written, params, sequenceStep, this.performanceSeed, pattern, voice.id)
    }
    const next = steps[(step + 1) % length]
    if (voice.kind === 'drum' && hit?.kind === 'drum') {
      this.scheduleDrum(audio, voice, hit, time, duration, pattern)
    } else if (voice.kind === 'bass' && hit?.kind === 'bass') {
      const previous = sequenceStep > 0 ? steps[(step + length - 1) % length] : null
      audio.triggerBass(voice.id, voice.tone, hit, previous?.kind === 'bass' && previous.slide ? previous.note : undefined,
        time, duration, hit.slide && next?.kind === 'bass')
    } else if (voice.kind === 'break' && hit?.kind === 'break') {
      const limit = Math.min(hit.stretch?.slots ?? 2, 16 - step % 16)
      let span = 1
      while (span < limit && !track.steps[(step + span) % length]) span++
      audio.triggerBreak(voice, hit, time, duration * 2, duration * span)
    }
  }

  private scheduleDrum(audio: DrumAudio, voice: Extract<TrackConfig, { kind: 'drum' }>, step: DrumStep, time: number, duration: number, pattern?: PatternId) {
    const { id, kit, instrument, tones } = voice
    const offset = (step.timing?.offset ?? 0) / 4
    const repeats = step.timing?.repeats ?? 1
    const spacing = (1 - offset) * duration / repeats
    for (let hit = 0; hit < repeats; hit++) {
      audio.trigger({ track: id, kit, voice: instrument, velocity: step.velocity, tone: tones[kit] },
        time + offset * duration + hit * spacing, pattern === undefined, pattern)
    }
  }

  private euclideanDrumStep(track: Track, step: number, params: EuclideanParams): DrumStep | null {
    const hit = resolveEuclideanHit(step, params)
    if (!hit) return null
    const source = hit.sourceStep
    const accented = track.euclideanAccents?.includes(source) || (hit.accent && !track.euclideanWeak?.includes(source))
    const velocity = accented ? 1 : 0.72
    const timing = track.euclideanTimings?.[source]
    return timing ? { kind: 'drum', velocity, timing } : { kind: 'drum', velocity }
  }

  private refreshTrack(index: number) {
    const audio = this.audio
    if (!audio) return
    const config = this.project.tracks[index]
    audio.resetTrack(config.id)
    const earliest = audio.context.currentTime + 0.006
    for (const { pattern, step, time, duration, sequenceStep } of this.upcoming) {
      if (duration === undefined || time < earliest) continue
      const sequence = this.project.patterns[pattern]
      this.scheduleTrack(audio, config, sequence.tracks[index], step, sequence.length, time, duration, sequenceStep, pattern)
    }
  }

  private publishPlayed(now: number) {
    let played: ScheduledStep | undefined
    while (this.upcoming.length && this.upcoming[0].time <= now) played = this.upcoming.shift()
    if (!played) return
    if (this.plannedSwitch && this.plannedSwitch.time <= now) this.plannedSwitch = undefined
    const changed = played.pattern !== this.project.selectedPattern
    this.project.selectedPattern = played.pattern
    this.publish({ rotationPreview: this.snapshot.rotationPreview, pattern: played.pattern, step: played.step, sequenceStep: played.sequenceStep, queued: this.pending ?? this.plannedSwitch?.pattern ?? null }, changed)
  }

  queuePattern(pattern: PatternId) {
    this.checkPattern(pattern)
    if (this.snapshot.status === 'playing' && this.audio) {
      const now = this.audio.context.currentTime
      this.publishPlayed(now)
      if (pattern === this.snapshot.queued || (!this.snapshot.queued && pattern === this.snapshot.pattern)) return
      // Replace a bar start already in the lookahead buffer, up to the next render quantum.
      const index = this.upcoming.findIndex((step) => step.boundary && step.time > now + 0.006)
      if (index >= 0) {
        const { time, boundary, beat } = this.upcoming[index]
        this.audio.cancelSequence(time)
        this.upcoming.splice(index)
        this.nextTime = time
        if (this.beatClock) this.nextBeat = beat ?? null
        this.scheduledPattern = boundary!.pattern
        this.sequenceStep = boundary!.sequenceStep
        this.plannedSwitch = undefined
        this.clockTempo = this.project.tempo
      }
      this.pending = this.scheduledPattern === pattern ? null : pattern
      this.publish({ queued: this.pending ?? this.plannedSwitch?.pattern ?? null })
      if (index >= 0) this.tick()
      return
    }
    this.project.selectedPattern = pattern
    this.publish({ pattern, queued: null }, true)
  }

  setTempo(tempo: number) {
    if (!inRange(tempo, 40, 240)) throw new Error('速度须在 40–240 BPM 范围内')
    this.project.tempo = tempo
    this.publish({}, true)
  }

  setKit(id: TrackId, kit: KitId) {
    if (!kits.includes(kit)) throw new Error('未知鼓组')
    const index = this.trackIndex(id)
    const track = this.project.tracks[index]
    if (track.kind !== 'drum') throw new Error('请选择鼓声部')
    if (track.kit === kit) return
    track.kit = kit
    this.refreshTrack(index)
    this.publish({}, true)
  }

  setMaster(level: number) {
    if (!inRange(level, 0, 100)) throw new Error('主音量须在 0–100 范围内')
    this.project.master = level
    this.audio?.mix(this.project)
    this.publish({}, true)
  }

  setStep(pattern: PatternId, voice: TrackId, step: number, hit: Step) {
    const track = this.getTrack(pattern, voice)
    if (!Number.isInteger(step) || !inRange(step, 0, this.project.patterns[pattern].length - 1)) throw new Error('步号超出范围')
    track.steps[step] = readStep(hit, track.kind)
    this.discardBassPreview(track)
    this.bassUndo.delete(track)
    this.publish({}, true)
  }

  setTrackSequenceMode(pattern: PatternId, voice: TrackId, mode: SequenceMode) {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('欧几里得编排仅适用于鼓轨')
    if (mode !== 'step' && mode !== 'euclidean') throw new Error('未知编排模式')
    if ((track.mode ?? 'step') === mode) return
    if (mode === 'euclidean') {
      track.mode = mode
      track.euclidean ??= { ...defaultEuclidean }
    } else {
      delete track.mode
    }
    this.publish({}, true)
  }

  setEuclidean(pattern: PatternId, voice: TrackId, changes: Partial<EuclideanParams>) {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('欧几里得编排仅适用于鼓轨')
    const previous = track.euclidean ?? defaultEuclidean
    const next = updateEuclidean(previous, changes)
    if (next.steps === previous.steps && next.pulses === previous.pulses && next.rotation === previous.rotation &&
        next.cluster === previous.cluster && next.accentCount === previous.accentCount && next.accentRotation === previous.accentRotation &&
        next.fillEvery === previous.fillEvery && next.fillUnit === previous.fillUnit && next.fillRepeats === previous.fillRepeats &&
        next.weakChance === previous.weakChance && next.fillMacro === previous.fillMacro &&
        next.mutation?.length === previous.mutation?.length &&
        (next.mutation?.every((slot, i) => slot === previous.mutation?.[i]) ?? true)) return
    track.euclidean = next
    if (next.steps !== previous.steps || next.pulses !== previous.pulses) {
      for (const key of ['euclideanAccents', 'euclideanWeak'] as const) {
        if (!track[key]) continue
        const accents = retainEuclideanSourceSteps(track[key], next)
        if (accents.length) track[key] = accents
        else delete track[key]
      }
      if (track.euclideanTimings) {
        const timings = track.euclideanTimings
        const slots = retainEuclideanSourceSteps(Object.keys(timings).map(Number), next)
        if (slots.length) track.euclideanTimings = Object.fromEntries(slots.map((slot) => [slot, timings[slot]]))
        else delete track.euclideanTimings
      }
    }
    this.publish({}, true)
  }

  mutateEuclidean(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (track.mode !== 'euclidean' || !track.euclidean) throw new Error('请选择欧几里得鼓轨')
    const mutation = mutatePhrase(track.euclidean)
    if (!mutation) return false
    this.setEuclidean(pattern, voice, { mutation })
    return true
  }

  getEuclideanCycle(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('欧几里得编排仅适用于鼓轨')
    return makeEuclideanCycle(track.euclidean ?? defaultEuclidean)
  }

  compareTrackRotations(pattern: PatternId, voice: TrackId, reference: TrackId, goal: InterlockGoal) {
    const target = this.getTrack(pattern, voice)
    if (target.mode !== 'euclidean' || !target.euclidean) throw new Error('请选择欧几里得鼓轨')
    if (voice === reference) throw new Error('请选择另一条参照轨')
    const other = this.getTrack(pattern, reference)
    const cycle = other.mode === 'euclidean' && other.euclidean
      ? makeEuclideanCycle(other.euclidean)
      : other.steps.slice(0, this.project.patterns[pattern].length).map(Boolean)
    return compareRotations(target.euclidean, cycle, goal)
  }

  previewTrackRotation(pattern: PatternId, voice: TrackId, rotation: number) {
    const track = this.getTrack(pattern, voice)
    if (track.mode !== 'euclidean' || !track.euclidean || !Number.isInteger(rotation)
      || rotation < 0 || rotation >= track.euclidean.steps) throw new Error('无效的鼓轨旋转')
    this.publish({ rotationPreview: { pattern, voice, rotation } })
  }

  clearRotationPreview(pattern: PatternId, voice: TrackId) {
    const preview = this.snapshot.rotationPreview
    if (preview?.pattern === pattern && preview.voice === voice) this.publish({ rotationPreview: null })
  }

  getEuclideanAccents(pattern: PatternId, voice: TrackId): number[] {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('欧几里得编排仅适用于鼓轨')
    const params = track.euclidean ?? defaultEuclidean
    const accents: number[] = []
    for (let index = 0; index < params.steps; index++) {
      if (this.euclideanDrumStep(track, index, params)?.velocity === 1) accents.push(index)
    }
    return accents
  }

  getEuclideanAccentOverride(pattern: PatternId, voice: TrackId, step: number) {
    const { track, sourceStep } = this.getEuclideanTarget(pattern, voice, step)
    if (track.euclideanAccents?.includes(sourceStep)) return true
    if (track.euclideanWeak?.includes(sourceStep)) return false
    return null
  }

  setEuclideanAccent(pattern: PatternId, voice: TrackId, step: number, accented: boolean | null) {
    const { track, sourceStep } = this.getEuclideanTarget(pattern, voice, step)
    if (accented !== null && typeof accented !== 'boolean') throw new Error('无效的重音状态')
    if (this.getEuclideanAccentOverride(pattern, voice, step) === accented) return
    for (const key of ['euclideanAccents', 'euclideanWeak'] as const) {
      const slots = new Set(track[key])
      if (accented === (key === 'euclideanAccents')) slots.add(sourceStep)
      else slots.delete(sourceStep)
      if (slots.size) track[key] = [...slots]
      else delete track[key]
    }
    this.publish({}, true)
  }

  resetEuclideanAccents(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (!track.euclideanAccents && !track.euclideanWeak) return
    delete track.euclideanAccents
    delete track.euclideanWeak
    this.publish({}, true)
  }

  private getEuclideanTarget(pattern: PatternId, voice: TrackId, step: number) {
    const track = this.getTrack(pattern, voice)
    const params = track.euclidean
    if (track.kind !== 'drum' || track.mode !== 'euclidean' || !params) throw new Error('请选择欧几里得鼓轨')
    const hit = resolveEuclideanHit(step, params)
    if (!Number.isInteger(step) || step < 0 || step >= params.steps || !hit) {
      throw new Error('只有触发步可以编辑')
    }
    return { track, sourceStep: hit.sourceStep }
  }

  getDrumStep(pattern: PatternId, voice: TrackId, index: number): DrumStep | null {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('请选择鼓轨')
    const params = track.mode === 'euclidean' ? track.euclidean : undefined
    const length = params?.steps ?? this.project.patterns[pattern].length
    if (!Number.isInteger(index) || index < 0 || index >= length) throw new Error('步号超出范围')
    const step = params ? this.euclideanDrumStep(track, index, params) : track.steps[index]
    return step?.kind === 'drum' ? structuredClone(step) : null
  }

  setDrumTiming(pattern: PatternId, voice: TrackId, index: number, value: DrumTiming) {
    const step = this.getDrumStep(pattern, voice, index)
    if (!step) throw new Error('请先写入此步')
    const timing = readDrumTiming(value)
    if (timing?.offset === step.timing?.offset && timing?.repeats === step.timing?.repeats) return

    if (this.getTrack(pattern, voice).mode !== 'euclidean') {
      this.setStep(pattern, voice, index, { ...step, timing })
      return
    }
    const { track, sourceStep } = this.getEuclideanTarget(pattern, voice, index)
    if (timing) (track.euclideanTimings ??= {})[sourceStep] = timing
    else if (track.euclideanTimings) {
      delete track.euclideanTimings[sourceStep]
      if (!Object.keys(track.euclideanTimings).length) delete track.euclideanTimings
    }
    this.publish({}, true)
  }

  async previewDrumStep(pattern: PatternId, voice: TrackId, index: number) {
    const step = this.getDrumStep(pattern, voice, index)
    const track = this.checkVoice(voice)
    if (!step || track.kind !== 'drum') return
    await this.audition(track, (audio, time) => this.scheduleDrum(audio, track, step, time, 15 / this.project.tempo))
  }

  getTrackPlayhead(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (this.snapshot.pattern !== pattern || this.snapshot.sequenceStep === null) return null
    return track.mode === 'euclidean' && track.euclidean ? this.snapshot.sequenceStep % track.euclidean.steps : this.snapshot.step
  }

  clearTrackSteps(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (track.mode === 'euclidean' && track.euclidean) {
      if (!track.euclidean.pulses) return
      track.euclidean = updateEuclidean(track.euclidean, { pulses: 0 })
      delete track.euclideanWeak
      delete track.euclideanAccents
      delete track.euclideanTimings
    } else {
      if (!track.steps.some((step) => step !== null)) return
      if (track.kind === 'bass') {
        this.discardBassPreview(track)
        this.rememberBass(track)
      }
      track.steps.fill(null)
      delete track.bassRandom
    }

    const audio = this.audio
    if (audio && track.kind === 'drum') {
      audio.cancelSequence(audio.context.currentTime, { track: voice, pattern })
    } else if (audio) {
      const now = audio.context.currentTime
      const starts = new Set(this.upcoming.filter((step) => step.pattern === pattern && step.time > now).map(({ time }) => time))
      if (starts.size) audio.cancelSequence(now, { track: voice, starts })
    }
    this.publish({}, true)
  }

  generateBass(pattern: PatternId, voice: TrackId, settings?: unknown, { freshSeed = false } = {}) {
    const track = this.getTrack(pattern, voice)
    const config = this.checkBass(voice)
    const generator = readBassGenerator(settings ?? config.generator)
    if (freshSeed) generator.seed = newBassSeed(generator.seed)
    const { length } = this.project.patterns[pattern]
    const result = generateLine(length, generator)
    config.generator = generator
    return this.writeBassLine(track, result.steps, result.random)
  }

  mutateBass(pattern: PatternId, voice: TrackId, settings?: unknown) {
    const track = this.getTrack(pattern, voice)
    const config = this.checkBass(voice)
    const generator = readBassGenerator(settings ?? config.generator)
    const { length } = this.project.patterns[pattern]
    const line = track.steps.slice(0, length).map((step) => step?.kind === 'bass' ? step : null)
    const result = mutateLine(line, generator, track.bassRandom)
    config.generator = generator
    return this.writeBassLine(track, result.steps, result.random)
  }

  getEuclideanBassLine(pattern: PatternId, voice: TrackId, rotation = 0) {
    const track = this.getTrack(pattern, voice)
    this.checkBass(voice)
    const { length } = this.project.patterns[pattern]
    const line = track.steps.slice(0, length).map((step) => step?.kind === 'bass' ? step : null)
    return rearrangeLine(line, rotation)
  }

  setBassEuclideanPreview(pattern: PatternId, voice: TrackId, rotation = 0) {
    const steps = this.getEuclideanBassLine(pattern, voice, rotation)
    if (!steps.some(Boolean)) throw new Error('请先写入或生成贝斯线')
    const scope = Object.freeze({ pattern, voice, rotation: ((rotation % steps.length) + steps.length) % steps.length })
    this.bassPreview = { track: this.getTrack(pattern, voice), steps, scope }
    this.publish({})
  }

  clearBassEuclideanPreview(pattern: PatternId, voice: TrackId) {
    const preview = this.bassPreview?.scope
    if (preview?.pattern !== pattern || preview.voice !== voice) return
    this.bassPreview = undefined
    this.publish({})
  }

  private discardBassPreview(track: Track) {
    if (this.bassPreview?.track === track) this.bassPreview = undefined
  }

  rearrangeBassEuclidean(pattern: PatternId, voice: TrackId, rotation = 0) {
    const steps = this.getEuclideanBassLine(pattern, voice, rotation)
    const track = this.getTrack(pattern, voice)
    this.discardBassPreview(track)
    const changed = this.replaceBassSteps(track, steps)
    this.publish({}, Boolean(changed))
    return { changed, count: steps.filter(Boolean).length }
  }

  canUndoBass(pattern: PatternId, voice: TrackId) {
    return this.bassUndo.has(this.getTrack(pattern, voice))
  }

  undoBass(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    const previous = this.bassUndo.get(track)
    if (!previous) return false
    this.discardBassPreview(track)
    track.steps = previous.steps
    if (previous.random) track.bassRandom = previous.random
    else delete track.bassRandom
    this.bassUndo.delete(track)
    this.publish({}, true)
    return true
  }

  private writeBassLine(track: Track, steps: (BassStep | null)[], random: BassRandom) {
    this.discardBassPreview(track)
    const changed = this.replaceBassSteps(track, steps)
    track.bassRandom = random
    this.publish({}, true)
    return { changed, seed: random.seed, count: steps.filter(Boolean).length }
  }

  private replaceBassSteps(track: Track, steps: (BassStep | null)[]) {
    const changed = steps.filter((step, index) => {
      const current = track.steps[index]
      return step ? current?.kind !== 'bass' || step.note !== current.note
        || step.accent !== current.accent || step.slide !== current.slide : current !== null
    }).length
    if (changed) {
      this.rememberBass(track)
      track.steps.splice(0, steps.length, ...steps)
    }
    return changed
  }

  private rememberBass(track: Track) {
    this.bassUndo.set(track, { steps: [...track.steps], random: track.bassRandom })
  }

  generateBreak(pattern: PatternId, settings?: unknown, id = this.defaultBreak(), { varyIfUnchanged = false } = {}) {
    const track = this.getTrack(pattern, id)
    const config = this.checkBreak(id)
    let generator = readBreakGenerator(settings ?? config.generator)
    const { length } = this.project.patterns[pattern]
    const sameSettings = JSON.stringify(generator) === JSON.stringify(config.generator)
    const differs = (hits: ReturnType<typeof makeBreakLine>) => hits.some((hit, index) => {
      const current = track.steps[index]
      if (hit === null) return current !== null
      return current?.kind !== 'break' || hit.slice !== current.slice || hit.repeats !== current.repeats
        || hit.bank !== current.bank || hit.rhythm !== current.rhythm
        || hit.stretch?.rate !== current.stretch?.rate || hit.stretch?.slots !== current.stretch?.slots || hit.stretch?.pitch !== current.stretch?.pitch
    })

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
    if (changed || !sameSettings) {
      config.generator = generator
      track.steps.splice(0, length, ...hits)
      this.publish({}, true)
    }
    return { changed, seed: generator.seed, count: hits.filter(Boolean).length }
  }

  setPatternLength(pattern: PatternId, length: PatternLength) {
    this.checkPattern(pattern)
    if (!lengths.includes(length)) throw new Error('不支持此 Pattern 长度')
    if (this.bassPreview?.scope.pattern === pattern && this.project.patterns[pattern].length !== length) this.bassPreview = undefined
    this.project.patterns[pattern].length = length
    this.publish({}, true)
  }

  copyPattern(from: PatternId, to: PatternId) {
    this.checkPattern(from)
    this.checkPattern(to)
    if (this.bassPreview?.scope.pattern === to) this.bassPreview = undefined
    this.project.patterns[to] = structuredClone(this.project.patterns[from])
    this.publish({}, true)
  }

  setParameter(voice: TrackId, id: ParameterId | BassParameterId, value: number) {
    const metadata = this.listParameters(voice).find((item) => item.id === id)
    if (!metadata || !inRange(value, metadata.min, metadata.max)) throw new Error('音色参数或数值无效')
    const track = this.checkVoice(voice)
    if (track.kind === 'break') track.level = value
    else if (track.kind === 'bass') track.tone[id as BassParameterId] = value
    else track.tones[track.kit][id as ParameterId] = value
    this.publish({}, true)
  }

  setMix(voice: TrackId, mix: Partial<Mix>) {
    const track = this.checkVoice(voice)
    const { mute = track.mix.mute, solo = track.mix.solo } = mix
    if (typeof mute !== 'boolean' || typeof solo !== 'boolean') throw new Error('无效的混音状态')
    track.mix = { mute, solo }
    this.audio?.mix(this.project)
    this.publish({}, true)
  }

  async triggerVoice(voice: TrackId, velocity = 0.85) {
    const track = this.checkVoice(voice)
    if (!inRange(velocity, 0.01, 1)) throw new Error('无效的试听力度')
    if (track.kind === 'bass') return this.previewBass(voice, { kind: 'bass', note: 48, accent: velocity >= 0.9, slide: false })
    if (track.kind === 'break') return this.previewBreak({ kind: 'break', slice: 0, repeats: 1 }, voice)
    await this.audition(track, (audio, time) => {
      audio.trigger({ track: voice, kit: track.kit, voice: track.instrument, velocity, tone: track.tones[track.kit] }, time, true)
    })
  }

  async previewBass(voice: TrackId, note: BassStep) {
    const track = this.checkVoice(voice)
    if (track.kind !== 'bass') throw new Error('请选择 303 声部')
    const step = readStep(note, 'bass')
    if (step?.kind !== 'bass') throw new Error('请选择要试听的音符')
    await this.audition(track, (audio, time) => {
      audio.triggerBass(voice, track.tone, step, undefined, time, 0.23, false, true)
    })
  }

  async previewBreak(hit: BreakStep, id = this.defaultBreak()) {
    const track = this.checkBreak(id)
    const step = readStep(hit, 'break')
    if (step?.kind !== 'break') throw new Error('请选择要试听的切片')
    await this.audition(track, (audio, time) => {
      const duration = 30 / this.project.tempo
      audio.triggerBreak(track, step, time, duration, step.stretch ? duration * step.stretch.slots / 2 : duration, true)
    }, step.bank)
  }

  private async audition(track: TrackConfig, play: (audio: DrumAudio, time: number) => void, bank: BreakBank = 'A') {
    const request = this.playRequest
    if (this.audio?.context.state !== 'running') await this.prepare()
    else if (track.kind === 'break') await this.prepareBreak(track, bank)
    if (request !== this.playRequest || this.disposed || !this.audio || !this.project.tracks.includes(track)) return
    play(this.audio, this.audio.context.currentTime + 0.003)
  }

  private getTrack(pattern: PatternId, id: TrackId) {
    this.checkPattern(pattern)
    return this.project.patterns[pattern].tracks[this.trackIndex(id)]
  }

  private trackIndex(id: TrackId) {
    const index = this.project.tracks.findIndex((track) => track.id === id)
    if (index < 0) throw new Error('未知声部')
    return index
  }

  private checkInstrument(id: InstrumentId) {
    if (!trackVoices.some(({ id: instrument }) => id === instrument)) throw new Error('未知器乐')
  }

  private defaultBreak(): TrackId {
    return this.project.tracks.find((track) => track.kind === 'break')?.id ?? ''
  }

  private checkBass(id: TrackId) {
    const track = this.checkVoice(id)
    if (track.kind !== 'bass') throw new Error('请选择 303 声部')
    return track
  }

  private checkBreak(id: TrackId) {
    const track = this.checkVoice(id)
    if (track.kind !== 'break') throw new Error('请选择 Break 声部')
    return track
  }

  private checkPattern(pattern: PatternId) {
    if (!patternIds.includes(pattern)) throw new Error('未知 Pattern')
  }

  private checkVoice(voice: TrackId) {
    return this.project.tracks[this.trackIndex(voice)]
  }

  private publish(change: Partial<Snapshot>, edited = false) {
    const old = this.snapshot
    const next = { ...old, ...(edited && { rotationPreview: null }), ...change, revision: old.revision + Number(edited), bassPreview: this.bassPreview?.scope ?? null }
    if (next.revision === old.revision && next.status === old.status && next.pattern === old.pattern
      && next.step === old.step && next.sequenceStep === old.sequenceStep && next.queued === old.queued && next.breakError === old.breakError
      && next.bassPreview === old.bassPreview && next.rotationPreview === old.rotationPreview) return
    this.snapshot = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }
}
