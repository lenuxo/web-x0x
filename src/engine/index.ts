import { nextCursor, emptySong, type Cursor } from './song'
import { renderSong } from './render'
import { recordOutput } from './wav'
import type { Scene, Song } from './project'
export { emptySong, songSteps } from './song'
export { encodeWav } from './wav'
import { Capture, type CaptureState, type PlayedEvent } from './capture'
import { initialPerformance, motionAt, neutral, normalizePerformance, type Performance } from './live'
export { initialPerformance, initialVoice } from './live'
export type { Performance, VoiceControl } from './live'
export type { CaptureState } from './capture'
import { PreviewSession, type PreviewSnapshot } from './preview'
import { euclideanDrumStep, scheduleDrum, scheduleTrack } from './scheduling'
import { assertAvailable, landingConflicts, protectBass, readLocks, type LockKind } from './protection'
export type { LockKind, StepLocks } from './protection'
export { generatedStepChanged } from './generation'
import { copyProject, ProjectHistory } from './history'
import { performEuclideanHit } from './euclideanPerformance'
export { performEuclideanHit, macroRepeats } from './euclideanPerformance'
import { compareOnsets, compareRotations, type InterlockGoal } from './interlock'
export type { InterlockGoal } from './interlock'
import { defaultEuclidean, mutatePhrase, resolveEuclideanHit, makeEuclideanCycle, retainEuclideanSourceSteps, updateEuclidean } from './euclidean'
import type { EuclideanParams, SequenceMode } from './euclidean'
import { DrumAudio } from './audio'
import { beatClockForAudio, nextBarBeat } from './beatClock'
import type { BeatClock } from './beatClock'
import { bassParameters, breakBanks, breakParameters } from './arrangement'
import { decodeBreak } from './instruments'
import { buildBassLine, buildBreakLine, generatedStepChanged } from './generation'
export type { BassRearrangement } from './tb3po'
import { type BassRearrangement, moveBassGroup, rearrangeLine } from './tb3po'
import { blankTrack, convertStep, createProject, defaultBassTone, defaultTone, describeTracks, inRange, kits, lengths, makeTrack, parameters, parseProject, patternIds, readMix, readSong, readBreakMarkers, readDrumTiming, readSample, readStep, trackVoices } from './project'
import type { BassParameterId, BassRandom, BassStep, BreakBank, BreakSample, BreakStep } from './arrangement'
import type { DrumStep, DrumTiming, InstrumentId, KitId, Mix, ParameterId, PatternId, PatternLength, Project, Step, Track, TrackConfig, TrackId } from './project'

export { defaultEuclidean, makeEuclideanCycle, maxCluster, maxEuclideanSteps } from './euclidean'
export type { EuclideanParams, SequenceMode } from './euclidean'
export { createProject, describeTracks, kits, lengths, patternIds, trackVoices, voices } from './project'
export { bassNotes, bassVoices, breakBanks, breakPhraseLengths, breakRhythms, maxBassSeed, maxBreakBytes, noteName, noteNames, scales } from './arrangement'
export type { BassGenerator, BassId, BassParameterId, BassStep, BreakBank, BreakGenerator, BreakSample, BreakStep } from './arrangement'
export type { Song, Section, Scene, DrumStep, DrumTiming, InstrumentId, KitId, Mix, ParameterId, PatternId, PatternLength, Project, Step, TrackConfig, TrackId, VoiceId, Pattern } from './project'

export type { BeatClock, BeatClockAnchor } from './beatClock'

export type Snapshot = Readonly<PreviewSnapshot & {
  songRow: number | null
  jump: number | null
  capture: CaptureState
  status: 'idle' | 'ready' | 'playing' | 'interrupted'
  pattern: PatternId
  queued: PatternId | null
  step: number | null
  sequenceStep: number | null
  revision: number
  breakError: string | null
}>

type ScheduledStep = {
  pattern: PatternId
  step: number
  time: number
  sequenceStep: number
  cursor?: Cursor
  resume?: Cursor
  jumped?: boolean
  events?: PlayedEvent[]
  duration?: number
  beat?: number
  boundary?: { pattern: PatternId; sequenceStep: number }
}

function clearExpression(track: Track, length: number) {
  if (!track.expression) return
  for (let i = 0; i < length; i++) delete track.expression[i]
  if (!Object.keys(track.expression).length) delete track.expression
}

const interval = 25
const lookahead = 0.10
const startDelay = 0.025

// Validate external files before replacing any playing project or history.
export async function validateImport(value: unknown): Promise<Project> {
  const project = parseProject(value)
  const checked = new Set<string>()
  let decoder: OfflineAudioContext | undefined
  for (const track of project.tracks) {
    if (track.kind !== 'break') continue
    for (const sample of [track.sample, track.sampleB]) {
      if (!sample || checked.has(sample.base64)) continue
      decoder ??= new OfflineAudioContext(1, 1, 44100)
      await decodeBreak(decoder, sample)
      checked.add(sample.base64)
    }
  }
  return project
}

export class DrumMachine {
  private history: ProjectHistory
  private project: Project
  private audio?: DrumAudio
  private trackNumber = 0
  private preview = new PreviewSession()
  private bassUndo = new WeakMap<Track, { steps: Step[]; expression?: Track['expression']; locks?: Track['locks']; random?: BassRandom }>()
  private decodedSamples = new Map<TrackId, { sample: BreakSample; buffer: AudioBuffer | undefined }>()
  private sampleRequests = new Map<TrackId, symbol>()
  private preparing?: Promise<void>
  private timer?: ReturnType<typeof setInterval>
  private disposed = false
  private songCursor?: Cursor
  private jump?: number
  private ending?: number
  private live = initialPerformance
  private capture = new Capture()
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
    this.history = new ProjectHistory(this.project)
    this.clockTempo = this.project.tempo
    this.scheduledPattern = this.project.selectedPattern
    this.snapshot = Object.freeze({ songRow: null, jump: null, capture: this.capture.state, status: 'idle', pattern: this.project.selectedPattern, queued: null, step: null, sequenceStep: null, revision: 0, breakError: null, ...this.preview.snapshot() })
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  exportProject = () => copyProject(this.project)

  get canUndo() { return this.history.canUndo }
  get canRedo() { return this.history.canRedo }

  groupEdits(active: boolean) { this.history.group(active) }

  restoreEdit(direction: 'undo' | 'redo') {
    if (this.songCursor) this.stop()
    const project = this.history.move(direction)
    if (!project) return false
    project.selectedPattern = this.project.selectedPattern
    const sameSources = project.tracks.length === this.project.tracks.length && project.tracks.every((track, i) => {
      const old = this.project.tracks[i]
      if (track.id !== old.id || track.instrument !== old.instrument) return false
      return track.kind !== 'break' || (old.kind === 'break' && track.sample?.base64 === old.sample?.base64
        && track.sampleB?.base64 === old.sampleB?.base64)
    })
    if (sameSources && this.snapshot.status === 'playing' && !this.sampleRequests.size) {
      this.project = project
      this.audio?.mix(project)
      this.publish({}, true, false)
    } else this.replaceProject(project)
    return true
  }

  loadProject(value: unknown) {
    const project = parseProject(value)
    this.resetPerformance()
    this.capture.clear()
    this.history = new ProjectHistory(project)
    this.replaceProject(project)
  }

  private replaceProject(project: Project) {
    this.stop()
    this.project = project
    this.sampleRequests.clear()
    this.decodedSamples.clear()
    this.audio?.clearBreakBuffers()
    this.scheduledPattern = project.selectedPattern
    this.audio?.mix(project)
    this.publish({ pattern: project.selectedPattern, breakError: null }, true, false)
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
    this.project.tracks.splice(index, 1)
    for (const pattern of Object.values(this.project.patterns)) pattern.tracks.splice(index, 1)
    this.audio?.mix(this.project)
    for (const { scene } of this.project.song?.sections ?? []) {
      if (!scene) continue
      delete scene.mixes[id]
      delete scene.live.voices[id]
    }
    this.forgetSample(id)
    this.publish({ breakError: this.breakFailure() }, true)
  }

  setInstrument(id: TrackId, instrument: InstrumentId) {
    this.checkInstrument(instrument)
    const index = this.trackIndex(id)
    const old = this.project.tracks[index]
    if (old.instrument === instrument) return
    const replacement = makeTrack(id, instrument, old.kind === 'drum' ? old.kit : '909')
    replacement.mix = old.mix
    this.project.tracks[index] = replacement
    for (const pattern of Object.values(this.project.patterns)) {
      const track = pattern.tracks[index]
      this.bassUndo.delete(track)
      delete track.bassRandom
      if (old.kind !== replacement.kind) {
        delete track.expression
        delete track.locks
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
    this.audio ??= new DrumAudio(this.project, new AudioContext({ latencyHint: 'interactive' }))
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

  rename(title: string) {
    const name = title.trim()
    if (!name || name.length > 80) throw new Error('工程名须为 1–80 个字符')
    this.project.title = name
    this.publish({}, 'controls')
  }

  setSong(value: Song) {
    const song = readSong(value)
    if (this.songCursor) this.stop()
    this.project.song = song
    this.publish({}, 'controls')
  }

  snapshotScene(): Scene {
    const mixes = Object.fromEntries(this.project.tracks.map(t => [t.id, { ...t.mix }]))
    return { mixes, live: structuredClone(this.live) }
  }

  appendScene(pattern: PatternId) {
    const song = this.project.song ?? emptySong
    this.setSong({ ...song, sections: [...song.sections, { pattern, repeats: 1, scene: this.snapshotScene() }] })
  }

  async playSong(row = 0) {
    const song = this.project.song
    if (!song || !Number.isInteger(row) || !song.sections[row]) throw new Error('请先添加段落')
    this.stop()
    this.songCursor = { row, position: 0 }
    this.publish({ songRow: row })
    try { await this.play() } catch (error) {
      this.stop()
      throw error
    }
  }

  queueSection(row: number | null) {
    if (!this.songCursor || !this.audio || !this.project.song) return
    if (row !== null && (!Number.isInteger(row) || !this.project.song.sections[row])) throw new Error('未知段落')
    const now = this.audio.context.currentTime
    this.publishPlayed(now)
    const index = this.snapshot.step === null ? -1 : this.upcoming.findIndex(s => s.resume && s.time > now + 0.006)
    if (index >= 0) {
      const frame = this.upcoming[index]
      this.audio.cancelSequence(frame.time)
      this.upcoming.splice(index)
      this.songCursor = frame.resume!
      if (this.songCursor.position) {
        this.audio.mix(this.project, false, frame.time, this.project.song.sections[this.songCursor.row].scene)
      }
      this.nextTime = frame.time
      this.nextBeat = frame.beat ?? null
      this.ending = undefined
    }
    if (row !== null) this.ending = undefined
    this.jump = row ?? undefined
    this.publish({ jump: row })
    if (index >= 0) this.tick()
  }

  peak(id?: TrackId) { return this.audio?.peak(id) ?? 0 }

  async record(onLimit: () => void) {
    await this.prepare()
    return recordOutput(this.audio!.context, this.audio!.output, onLimit)
  }

  renderSong(rate: 44100 | 48000 = 44100, tail = 1, signal?: AbortSignal) {
    return renderSong(this.exportProject(), rate, tail, signal)
  }

  setPerformance(value: Performance) {
    this.live = normalizePerformance(value)
  }

  resetPerformance() { this.live = initialPerformance }

  async captureBars(bars: 1 | 2 | 4) {
    if (this.capture.state.status !== 'idle') throw new Error('请先处理当前片段')
    if (this.songCursor) throw new Error('请先停止编曲播放')
    if (this.preview.current || this.snapshot.queued) throw new Error('请先结束试听或等待换段')
    this.capture.arm(bars, this.project.tracks)
    this.publish({})
    try { await this.play() } catch (error) {
      this.discardCapture()
      throw error
    }
  }

  getCapture() { return this.capture.result() }

  discardCapture() {
    if (this.capture.preview) this.stop()
    this.capture.clear()
    this.publish({})
  }

  async previewCapture() {
    if (this.capture.state.status !== 'ready') throw new Error('请先完成捕获')
    this.stop()
    this.capture.audition(true)
    this.publish({})
    try { await this.play() } catch (error) {
      this.stop()
      throw error
    }
  }

  writeCapture(target: PatternId) {
    this.checkPattern(target)
    const result = this.capture.result()
    if (this.capture.preview) this.stop()
    this.resetPerformance()
    this.project.patterns[target] = result
    this.capture.clear()
    this.publish({}, true)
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
    this.performanceSeed = this.songCursor ? this.project.song!.seed : Math.floor(Math.random() * 0x100000000)
    this.timer = setInterval(this.tick, interval)
    this.publish({ status: 'playing' })
    this.tick()
  }

  stop() { this.finishPlayback(false) }

  private finishPlayback(natural: boolean) {
    this.preview.current = undefined
    this.playRequest++
    clearInterval(this.timer)
    this.timer = undefined
    if (this.audio) {
      this.publishPlayed(this.audio.context.currentTime)
      if (!natural) this.audio.stop()
    }
    if (this.songCursor) this.audio?.mix(this.project)
    this.songCursor = undefined
    this.ending = undefined
    this.jump = undefined
    if (this.capture.preview) this.capture.audition(false)
    if (this.capture.recording) this.capture.clear('已停止，未保留不完整的小节。')
    this.upcoming = []
    this.pending = null
    this.plannedSwitch = undefined
    this.publish({
      songRow: null, jump: null, pattern: this.project.selectedPattern,
      status: this.audio?.context.state === 'running' ? 'ready' : this.audio ? 'interrupted' : 'idle',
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

    if (this.ending !== undefined) {
      if (now >= this.ending) this.finishPlayback(true)
      return
    }
    const anchor = this.beatClock?.read()
    if (this.beatClock && !anchor) return
    const timeline = anchor ? beatClockForAudio(audio.context, anchor) : undefined
    if (timeline && anchor) {
      const currentBeat = timeline.beatAtTime(now)
      this.clockTempo = anchor.bpm
      if (this.nextBeat === null || Math.abs(this.nextBeat - currentBeat) > 8) {
        if (this.nextBeat !== null) {
          if (this.capture.recording) this.capture.clear('Link 拍点跳变，已取消捕获。')
          audio.cancelSequence(now)
          this.upcoming = []
          this.pending = this.snapshot.queued
          this.plannedSwitch = undefined
          this.scheduledPattern = this.project.selectedPattern
          if (this.songCursor) this.songCursor = { row: this.snapshot.songRow ?? 0, position: 0 }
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
    const advance = !!this.songCursor || this.project.tracks.some(v => this.live.voices[v.id]?.offset < 0) ||
      (this.capture.preview ?? this.project.patterns[this.scheduledPattern]).tracks.some(t => t.expression)
    while (this.nextTime < now + lookahead + (advance ? duration * 0.2 : 0)) {
      const time = this.nextTime
      const song = this.project.song
      const resume = this.songCursor && this.songCursor.position % 16 === 0 ? this.songCursor : undefined
      const jumped = !!resume && this.jump !== undefined
      if (jumped) {
        this.songCursor = { row: this.jump!, position: 0 }
        this.jump = undefined
      }
      const cursor = this.songCursor
      if (cursor && song) {
        const section = song.sections[cursor.row]
        // Keep the end boundary available to a jump queued during the final bar.
        if (cursor.position >= section.repeats * this.project.patterns[section.pattern].length) {
          this.ending = time
          break
        }
        this.scheduledPattern = section.pattern
        this.sequenceStep = cursor.position
        if (!cursor.position) audio.mix(this.project, false, Math.max(now, time), section.scene)
      }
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
      const pattern = this.capture.preview ?? this.project.patterns[this.scheduledPattern]
      const step = this.sequenceStep % pattern.length
      if (time >= now) {
        const events = pattern.tracks.map((track, index) =>
          this.scheduleTrack(audio, this.project.tracks[index], track, step, pattern.length, time, duration, this.sequenceStep, this.scheduledPattern))
        this.upcoming.push({ pattern: this.scheduledPattern, step, time, boundary, duration, events, cursor, resume, jumped, beat: this.nextBeat ?? undefined, sequenceStep: this.sequenceStep })
      }
      this.sequenceStep++
      if (timeline && this.nextBeat !== null) {
        this.nextBeat += 0.25
        this.nextTime = Math.max(time + 0.001, timeline.timeAtBeat(this.nextBeat))
      } else this.nextTime += duration
      if (cursor && song) {
        this.songCursor = nextCursor(this.project, cursor, song.loop) ?? { ...cursor, position: cursor.position + 1 }
      }
    }
    this.publishPlayed(now)
  }

  private scheduleTrack(audio: DrumAudio, voice: TrackConfig, track: Track, step: number, length: number, time: number, duration: number, sequenceStep: number, pattern: PatternId) {
    const scene = this.songCursor && this.project.song?.sections[this.songCursor.row].scene
    const motion = this.capture.preview ? neutral : motionAt(scene?.live ?? (this.songCursor ? initialPerformance : this.live), voice.id, sequenceStep)
    return scheduleTrack({ ...this.preview.playback(track, this.performanceSeed), motion }, audio, voice, track, step, length, time, duration, sequenceStep, pattern)
  }

  getDrumLayers(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    const params = track.euclidean
    if (!params || track.mode !== 'euclidean') throw new Error('请选择欧几里得鼓轨')
    const base = makeEuclideanCycle({ ...params, mutation: undefined, fillMacro: 0 })
    const mutated = makeEuclideanCycle({ ...params, fillMacro: 0 })
    const position = this.snapshot.pattern === pattern ? this.snapshot.sequenceStep : null
    const start = Math.floor((position ?? 0) / params.steps) * params.steps
    return base.map((landing, i) => {
      const written = euclideanDrumStep(track, i, params)
      const source = resolveEuclideanHit(i, params)?.sourceStep
      const manual = source !== undefined && Boolean(track.euclideanTimings?.[source] ||
        track.euclideanAccents?.includes(source) || track.euclideanWeak?.includes(source))
      const event = written && performEuclideanHit(written, params, start + i, this.performanceSeed, pattern, voice)
      return { base: landing, mutated: mutated[i], manual, written: structuredClone(written), event: structuredClone(event) }
    })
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
    while (this.upcoming.length && this.upcoming[0].time <= now) {
      played = this.upcoming.shift()!
      this.capture.advance(played.pattern, played.sequenceStep, played.events)
    }
    if (!played) return
    if (this.plannedSwitch && this.plannedSwitch.time <= now) this.plannedSwitch = undefined
    if (played.cursor) {
      this.publish({ pattern: played.pattern, step: played.step, sequenceStep: played.sequenceStep, songRow: played.cursor.row,
        jump: this.jump ?? (this.upcoming.some(s => s.jumped) ? this.snapshot.jump : null) })
      return
    }
    const changed = played.pattern !== this.project.selectedPattern
    this.project.selectedPattern = played.pattern
    this.publish({ pattern: played.pattern, step: played.step, sequenceStep: played.sequenceStep, queued: this.pending ?? this.plannedSwitch?.pattern ?? null }, changed && 'controls', false)
  }

  queuePattern(pattern: PatternId) {
    if (this.songCursor || this.capture.preview || this.capture.recording) return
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
    this.publish({ pattern, queued: null }, true, false)
  }

  setTempo(tempo: number) {
    if (!inRange(tempo, 40, 240)) throw new Error('速度须在 40–240 BPM 范围内')
    this.project.tempo = tempo
    this.publish({}, 'controls')
  }

  setKit(id: TrackId, kit: KitId) {
    if (!kits.includes(kit)) throw new Error('未知鼓组')
    const index = this.trackIndex(id)
    const track = this.project.tracks[index]
    if (track.kind !== 'drum') throw new Error('请选择鼓声部')
    if (track.kit === kit) return
    track.kit = kit
    this.refreshTrack(index)
    this.publish({}, 'controls')
  }

  private refreshMix() {
    if (!this.audio) return
    const now = this.audio.context.currentTime
    this.publishPlayed(now)
    const row = this.snapshot.songRow
    const sections = this.project.song?.sections
    this.audio.mix(this.project, false, now, row === null ? undefined : sections?.[row].scene)
    for (const { time, cursor } of this.upcoming) {
      if (cursor?.position === 0) this.audio.mix(this.project, false, time, sections?.[cursor.row].scene)
    }
  }

  setMaster(level: number) {
    if (!inRange(level, 0, 100)) throw new Error('主音量须在 0–100 范围内')
    this.project.master = level
    this.refreshMix()
    this.publish({}, 'controls')
  }

  setStep(pattern: PatternId, voice: TrackId, step: number, hit: Step) {
    const track = this.getTrack(pattern, voice)
    if (!Number.isInteger(step) || !inRange(step, 0, this.project.patterns[pattern].length - 1)) throw new Error('步号超出范围')
    track.steps[step] = readStep(hit, track.kind)
    if (!hit && track.expression) {
      delete track.expression[step]
      if (!Object.keys(track.expression).length) delete track.expression
    }
    if (!hit && track.kind === 'bass' && track.locks) {
      const remaining = Object.entries(track.locks).map(([key, slots]) => [key, slots.filter(i => i !== step)] as const)
      track.locks = Object.fromEntries(remaining.filter(([, slots]) => slots.length))
      if (!Object.keys(track.locks).length) delete track.locks
    }
    this.bassUndo.delete(track)
    this.publish({}, true)
  }

  setStepLock(pattern: PatternId, voice: TrackId, slot: number, kind: LockKind, enabled: boolean) {
    const track = this.getTrack(pattern, voice)
    const slots = new Set(track.locks?.[kind])
    if (slots.has(slot) === enabled) return
    if (enabled) slots.add(slot)
    else slots.delete(slot)
    const locks = { ...track.locks, [kind]: [...slots] }
    if (!slots.size) delete locks[kind]
    if (Object.keys(locks).length) track.locks = readLocks(locks, track)
    else delete track.locks
    this.bassUndo.delete(track)
    this.publish({}, true)
  }

  clearStepLocks(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (!track.locks) return
    delete track.locks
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
    assertAvailable(landingConflicts(next, track.locks?.landing))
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
    const params = track.euclidean
    const mutation = mutatePhrase(params, track.locks?.landing && (positions =>
      !landingConflicts({ ...params, mutation: positions }, track.locks?.landing).length))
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
    return compareRotations(target.euclidean, this.referenceCycle(pattern, reference), goal, target.locks?.landing)
  }

  private referenceCycle(pattern: PatternId, reference: TrackId) {
    const other = this.getTrack(pattern, reference)
    return other.mode === 'euclidean' && other.euclidean
      ? makeEuclideanCycle(other.euclidean)
      : other.steps.slice(0, this.project.patterns[pattern].length).map(Boolean)
  }

  previewTrackRotation(pattern: PatternId, voice: TrackId, rotation: number) {
    const track = this.getTrack(pattern, voice)
    if (track.mode !== 'euclidean' || !track.euclidean || !Number.isInteger(rotation)
      || rotation < 0 || rotation >= track.euclidean.steps) throw new Error('无效的鼓轨旋转')
    assertAvailable(landingConflicts({ ...track.euclidean, rotation }, track.locks?.landing))
    this.preview.current = { kind: 'rotation', track, scope: Object.freeze({ pattern, voice, rotation }) }
    this.publish({})
  }

  clearRotationPreview(pattern: PatternId, voice: TrackId) {
    if (this.preview.current?.kind === 'rotation') this.cancelPreview(pattern, voice)
  }

  getEuclideanAccents(pattern: PatternId, voice: TrackId): number[] {
    const track = this.getTrack(pattern, voice)
    if (track.kind !== 'drum') throw new Error('欧几里得编排仅适用于鼓轨')
    const params = track.euclidean ?? defaultEuclidean
    const accents: number[] = []
    for (let index = 0; index < params.steps; index++) {
      if (euclideanDrumStep(track, index, params)?.velocity === 1) accents.push(index)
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
    const step = params ? euclideanDrumStep(track, index, params) : track.steps[index]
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
    await this.audition(track, (audio, time) => scheduleDrum(audio, track, step, time, 15 / this.project.tempo))
  }

  getTrackPlayhead(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (this.snapshot.pattern !== pattern || this.snapshot.sequenceStep === null) return null
    return track.mode === 'euclidean' && track.euclidean ? this.snapshot.sequenceStep % track.euclidean.steps : this.snapshot.step
  }

  freezeDrumPattern(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    const params = track.euclidean
    if (track.mode !== 'euclidean' || !params || track.kind !== 'drum') throw new Error('请选择欧几里得鼓轨')
    const length = this.project.patterns[pattern].length
    const written = Array.from({ length }, (_, index) =>
      euclideanDrumStep(track, index % params.steps, params))
    track.steps.splice(0, length, ...written)
    clearExpression(track, length)
    delete track.mode
    this.publish({}, true)
  }

  clearTrackSteps(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    if (track.mode === 'euclidean' && track.euclidean) {
      if (!track.euclidean.pulses) return
      delete track.locks
      track.euclidean = updateEuclidean(track.euclidean, { pulses: 0 })
      delete track.euclideanWeak
      delete track.euclideanAccents
      delete track.euclideanTimings
    } else {
      if (!track.steps.some((step) => step !== null)) return
      if (track.kind === 'bass') {
        this.rememberBass(track)
      }
      if (track.kind === 'bass') delete track.locks
      delete track.expression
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
    const result = buildBassLine(track, this.project.patterns[pattern].length, settings ?? config.generator, freshSeed ? 'new' : 'seeded')
    config.generator = result.generator
    return this.writeBassLine(track, result.steps, result.random)
  }

  mutateBass(pattern: PatternId, voice: TrackId, settings?: unknown) {
    const track = this.getTrack(pattern, voice)
    const config = this.checkBass(voice)
    const result = buildBassLine(track, this.project.patterns[pattern].length, settings ?? config.generator, 'mutate')
    config.generator = result.generator
    return this.writeBassLine(track, result.steps, result.random)
  }

  getEuclideanBassLine(pattern: PatternId, voice: TrackId, settings: number | BassRearrangement = 0) {
    const result = this.inspectBassLine(pattern, voice, settings)
    assertAvailable(result.conflicts)
    return result.line
  }

  private bassSource(pattern: PatternId, voice: TrackId) {
    const track = this.getTrack(pattern, voice)
    this.checkBass(voice)
    const { length } = this.project.patterns[pattern]
    const line = track.steps.slice(0, length).map(step => step?.kind === 'bass' ? step : null)
    return { track, line }
  }

  inspectBassLine(pattern: PatternId, voice: TrackId, settings: number | BassRearrangement = 0) {
    const { track, line } = this.bassSource(pattern, voice)
    return protectBass(track, rearrangeLine(line, settings), true)
  }

  mutateBassRhythm(pattern: PatternId, voice: TrackId, settings: BassRearrangement) {
    if (settings.mode === 'notes') throw new Error('请先选择保护滑音组或保留原句节奏')
    const { track, line } = this.bassSource(pattern, voice)
    const base = rearrangeLine(line, { ...settings, shift: 0, mutation: undefined })
    return moveBassGroup(base, settings.mutation, track.locks && (mutation =>
      !protectBass(track, rearrangeLine(line, { ...settings, mutation }), true).conflicts.length))
  }

  compareBassKick(pattern: PatternId, voice: TrackId, kick: TrackId, settings: BassRearrangement, goal: InterlockGoal) {
    if (this.checkVoice(kick).instrument !== 'kick') throw new Error('请选择底鼓声部')
    const { track, line: source } = this.bassSource(pattern, voice)
    const line = rearrangeLine(source, { ...settings, shift: 0 })
    const onsets = line.map((note, index) => Boolean(note && !line[(index + line.length - 1) % line.length]?.slide))
    const shift = ((settings.shift % line.length) + line.length) % line.length
    return compareOnsets(onsets, this.referenceCycle(pattern, kick), shift, goal, track.locks && (offset => {
      const shifted = line.slice(line.length - offset).concat(line.slice(0, line.length - offset))
      return !protectBass(track, shifted, true).conflicts.length
    }))
  }

  setBassEuclideanPreview(pattern: PatternId, voice: TrackId, settings: number | BassRearrangement = 0) {
    const steps = this.getEuclideanBassLine(pattern, voice, settings)
    if (!steps.some(Boolean)) throw new Error('请先写入或生成贝斯线')
    const rotation = typeof settings === 'number' ? settings : settings.rotation
    const scope = Object.freeze({ pattern, voice, rotation: ((rotation % steps.length) + steps.length) % steps.length })
    this.preview.current = { kind: 'rearrange', track: this.getTrack(pattern, voice), steps, scope }
    this.publish({})
  }

  clearBassEuclideanPreview(pattern: PatternId, voice: TrackId) {
    if (this.preview.current?.kind === 'rearrange') this.cancelPreview(pattern, voice)
  }

  applyBassPreview(pattern: PatternId, voice: TrackId) {
    const candidate = this.preview.current
    if (candidate?.kind !== 'rearrange' || !this.preview.matches(pattern, voice)) throw new Error('请重新试听候选')
    return this.commitRearrangement(candidate.track, candidate.steps)
  }

  rearrangeBassEuclidean(pattern: PatternId, voice: TrackId, settings: number | BassRearrangement = 0) {
    const steps = this.getEuclideanBassLine(pattern, voice, settings)
    return this.commitRearrangement(this.getTrack(pattern, voice), steps)
  }

  private commitRearrangement(track: Track, steps: (BassStep | null)[]) {
    this.preview.current = undefined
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
    track.steps = previous.steps
    if (previous.expression) track.expression = previous.expression
    else delete track.expression
    if (previous.locks) track.locks = previous.locks
    else delete track.locks
    if (previous.random) track.bassRandom = previous.random
    else delete track.bassRandom
    this.bassUndo.delete(track)
    this.publish({}, true)
    return true
  }

  private writeBassLine(track: Track, steps: (BassStep | null)[], random: BassRandom) {
    const changed = this.replaceBassSteps(track, steps)
    track.bassRandom = random
    this.publish({}, true)
    return { changed, seed: random.seed, count: steps.filter(Boolean).length }
  }

  private replaceBassSteps(track: Track, steps: (BassStep | null)[]) {
    const changed = steps.filter((step, index) => track.expression?.[index] || generatedStepChanged(step, track.steps[index])).length
    if (changed) {
      this.rememberBass(track)
      track.steps.splice(0, steps.length, ...steps)
      clearExpression(track, steps.length)
    }
    return changed
  }

  private rememberBass(track: Track) {
    this.bassUndo.set(track, { steps: [...track.steps], expression: track.expression && { ...track.expression }, locks: track.locks, random: track.bassRandom })
  }

  previewGenerator(pattern: PatternId, voice: TrackId, settings: unknown, action: 'seeded' | 'new' | 'mutate' = 'seeded') {
    const track = this.getTrack(pattern, voice)
    const { length } = this.project.patterns[pattern]
    const scope = (seed: number, steps: Step[]) => Object.freeze({
      pattern, voice, seed, original: false, count: steps.filter(Boolean).length,
      changed: steps.filter((step, i) => generatedStepChanged(step, track.steps[i])).length,
    })
    if (track.kind === 'bass') {
      const result = buildBassLine(track, length, settings ?? this.checkBass(voice).generator, action)
      this.preview.current = { kind: 'bass', track, ...result, scope: scope(result.generator.seed, result.steps) }
    } else if (track.kind === 'break') {
      const { hits, generator } = this.buildBreak(pattern, settings, voice, true)
      this.preview.current = { kind: 'break', track, generator, steps: hits, scope: scope(generator.seed, hits) }
    } else throw new Error('请选择 303 或 Break 声部')
    this.publish({})
    return this.preview.current.scope
  }

  getGeneratorSteps(pattern: PatternId, voice: TrackId) {
    const candidate = this.preview.generator
    if (candidate?.scope.pattern !== pattern || candidate.scope.voice !== voice) return null
    return structuredClone(candidate.steps)
  }

  comparePreview(pattern: PatternId, voice: TrackId, original: boolean) {
    this.preview.compare(pattern, voice, original)
    this.publish({})
  }

  compareGeneratorPreview(pattern: PatternId, voice: TrackId, original: boolean) {
    if (this.preview.generator) this.comparePreview(pattern, voice, original)
  }

  cancelPreview(pattern: PatternId, voice: TrackId) {
    if (!this.preview.matches(pattern, voice)) return
    this.preview.current = undefined
    this.publish({})
  }

  clearGeneratorPreview(pattern: PatternId, voice: TrackId) {
    if (this.preview.generator) this.cancelPreview(pattern, voice)
  }

  applyGeneratorPreview(pattern: PatternId, voice: TrackId) {
    const candidate = this.preview.generator
    if (!candidate || candidate.scope.pattern !== pattern || candidate.scope.voice !== voice) throw new Error('请重新试听候选')
    this.preview.current = undefined
    if (candidate.kind === 'bass') {
      this.checkBass(voice).generator = candidate.generator
      this.writeBassLine(candidate.track, candidate.steps, candidate.random)
    } else {
      this.checkBreak(voice).generator = candidate.generator
      candidate.track.steps.splice(0, candidate.steps.length, ...candidate.steps)
      clearExpression(candidate.track, candidate.steps.length)
      this.publish({}, true)
    }
  }

  private buildBreak(pattern: PatternId, settings: unknown, id: TrackId, varyIfUnchanged: boolean) {
    const track = this.getTrack(pattern, id)
    const config = this.checkBreak(id)
    const { length } = this.project.patterns[pattern]
    const result = buildBreakLine(track, length, config.generator, settings, varyIfUnchanged)
    return { ...result, track, config, length }
  }

  generateBreak(pattern: PatternId, settings?: unknown, id = this.defaultBreak(), { varyIfUnchanged = false } = {}) {
    const { changed, sameSettings, generator, hits, track, config, length } = this.buildBreak(pattern, settings, id, varyIfUnchanged)
    if (changed || !sameSettings || track.expression) {
      config.generator = generator
      track.steps.splice(0, length, ...hits)
      clearExpression(track, length)
      this.publish({}, true)
    }
    return { changed, seed: generator.seed, count: hits.filter(Boolean).length }
  }

  setPatternLength(pattern: PatternId, length: PatternLength) {
    this.checkPattern(pattern)
    if (!lengths.includes(length)) throw new Error('不支持此 Pattern 长度')
    this.project.patterns[pattern].length = length
    this.publish({}, true)
  }

  copyPattern(from: PatternId, to: PatternId) {
    this.checkPattern(from)
    this.checkPattern(to)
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
    this.publish({}, 'controls')
  }

  setMix(voice: TrackId, mix: Partial<Mix>) {
    const track = this.checkVoice(voice)
    track.mix = readMix({ ...track.mix, ...mix }, voice)
    this.refreshMix()
    this.publish({}, 'controls')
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

  private publish(change: Partial<Snapshot>, edited: boolean | 'controls' = false, record = Boolean(edited)) {
    if (edited === true) {
      if (this.songCursor) this.stop()
      this.preview.current = undefined
      if (this.capture.state.status !== 'idle') this.capture.clear('工程已更改，之前的演奏片段已失效。')
    }
    if (record) this.history.record(this.project)
    const old = this.snapshot
    const next = { ...old, ...change, capture: this.capture.state, ...this.preview.snapshot(), revision: old.revision + (edited ? 1 : 0) }
    if (next.songRow === old.songRow && next.jump === old.jump && next.capture === old.capture && next.revision === old.revision && next.status === old.status && next.pattern === old.pattern
      && next.step === old.step && next.sequenceStep === old.sequenceStep && next.queued === old.queued && next.breakError === old.breakError
      && next.generatorPreview === old.generatorPreview && next.bassPreview === old.bassPreview && next.rotationPreview === old.rotationPreview) return
    this.snapshot = Object.freeze(next)
    for (const listener of this.listeners) listener()
  }
}
