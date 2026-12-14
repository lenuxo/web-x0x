import { breakBanks } from './arrangement'
import { breakPulseOffsets } from './bbgen'
import { makeBassVoice, makeDemoLoop } from './instruments'
import type { BassStep, BassTone, BreakBank, BreakStep } from './arrangement'
import type { KitId, PatternId, Scene, Project, Tone, TrackConfig, TrackId, VoiceId } from './project'

export type Hit = { track: TrackId; kit: KitId; voice: VoiceId; velocity: number; tone: Tone }

type Gate = {
  track: TrackId
  kit?: KitId
  start: number
  pattern?: PatternId
  audition: boolean
  gain: GainNode
  sources: AudioScheduledSourceNode[]
  chokeAt: number
}

type Bus = { input: GainNode; pan: StereoPannerNode; send: GainNode; meter: AnalyserNode }

export class DrumAudio<C extends BaseAudioContext = AudioContext> {
  readonly context: C
  readonly output: DynamicsCompressorNode
  private readonly master: GainNode
  private readonly meter: AnalyserNode
  private readonly echo: DelayNode
  private readonly tracks = new Map<TrackId, Bus>()
  private readonly samples = new Float32Array(1024)
  private readonly demoLoops = new Map<BreakBank, AudioBuffer>()
  private readonly breakBuffers = new Map<string, AudioBuffer>()
  private readonly noise: AudioBuffer
  private readonly hits = new Set<Gate>()
  private readonly openHats = new Set<Gate>()
  private readonly closedHats = new Set<Gate>()

  constructor(project: Project, context: C) {
    this.context = context
    this.master = context.createGain()
    this.meter = context.createAnalyser()
    this.meter.fftSize = 1024
    this.noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    this.echo = context.createDelay(1)
    this.echo.delayTime.value = 0.25
    const feedback = context.createGain()
    feedback.gain.value = 0.32
    this.echo.connect(feedback).connect(this.echo)
    this.echo.connect(this.master)
    const samples = this.noise.getChannelData(0)
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1

    const limiter = this.context.createDynamicsCompressor()
    limiter.threshold.value = -8
    limiter.knee.value = 6
    limiter.ratio.value = 6
    limiter.attack.value = 0.003
    this.output = limiter
    this.master.connect(limiter).connect(this.meter).connect(context.destination)
    this.mix(project, true)
  }

  peak(id?: TrackId) {
    const meter = id ? this.tracks.get(id)?.meter : this.meter
    if (!meter) return 0
    meter.getFloatTimeDomainData(this.samples)
    let peak = 0
    for (const value of this.samples) peak = Math.max(peak, Math.abs(value))
    return peak
  }

  mix(project: Project, initial = false, at = this.context.currentTime, scene?: Scene) {
    const mixes = project.tracks.map(t => scene && Object.hasOwn(scene.mixes, t.id) ? scene.mixes[t.id] : t.mix)
    const hasSolo = mixes.some(m => m.solo)
    const set = (param: AudioParam, value: number) => {
      if (initial) { param.value = value; return }
      param.cancelScheduledValues(at)
      param.setTargetAtTime(value, at, 0.004)
      param.setValueAtTime(value, at + 0.022)
    }
    set(this.master.gain, project.master / 100 * 0.77)
    const nextIds = new Set(project.tracks.map(({ id }) => id))
    for (const [id, bus] of this.tracks) {
      if (nextIds.has(id)) continue
      this.resetTrack(id)
      for (const node of Object.values(bus)) node.disconnect()
      this.tracks.delete(id)
    }
    project.tracks.forEach(({ id }, i) => {
      const mix = mixes[i]
      let bus = this.tracks.get(id)
      if (!bus) {
        const input = this.context.createGain()
        const pan = this.context.createStereoPanner()
        const send = this.context.createGain()
        const meter = this.context.createAnalyser()
        meter.fftSize = 1024
        send.gain.value = 0
        input.connect(pan).connect(meter).connect(this.master)
        pan.connect(send).connect(this.echo)
        bus = { input, pan, send, meter }
        this.tracks.set(id, bus)
      }
      set(bus.input.gain, mix.mute || (hasSolo && !mix.solo) ? 0 : (mix.level ?? 100) / 100)
      set(bus.pan.pan, (mix.pan ?? 0) / 100)
      set(bus.send.gain, (mix.send ?? 0) / 100)
    })
  }

  trigger({ track, kit, voice, velocity, tone }: Hit, time: number, audition = false, pattern?: PatternId) {
    const ctx = this.context
    const gate = this.makeGate(track, time, audition, velocity * tone.level / 100, kit, pattern)
    const tuning = 2 ** (tone.tune / 12)
    const duration = tone.decay / 1000
    const deep = kit === '808'

    const attach = (source: AudioScheduledSourceNode, input: AudioNode, level: number, start: number, length: number) => {
      const envelope = ctx.createGain()
      envelope.gain.setValueAtTime(level, start)
      envelope.gain.exponentialRampToValueAtTime(0.0001, start + length)
      input.connect(envelope).connect(gate.gain)
      this.attachSource(gate, source, input, envelope)
      if (source instanceof AudioBufferSourceNode) source.start(start, Math.random() * 0.9)
      else source.start(start)
      source.stop(start + length + 0.005)
    }
    const osc = (type: OscillatorType, from: number, to: number, drop: number, level: number, length: number, start = time) => {
      const source = ctx.createOscillator()
      source.type = type
      source.frequency.setValueAtTime(from * tuning, start)
      source.frequency.exponentialRampToValueAtTime(to * tuning, start + Math.min(drop, length))
      attach(source, source, level, start, length)
    }
    const noise = (type: BiquadFilterType, hz: number, q: number, level: number, length: number, start = time) => {
      const source = ctx.createBufferSource()
      source.buffer = this.noise
      const filter = ctx.createBiquadFilter()
      filter.type = type
      filter.frequency.value = Math.min(ctx.sampleRate * 0.44, hz * tuning)
      filter.Q.value = q
      source.connect(filter)
      attach(source, filter, level, start, length)
    }

    switch (voice) {
      case 'kick':
        osc('sine', deep ? 123 : 190, deep ? 46 : 53, deep ? 0.048 : 0.031, 0.95, duration)
        noise('lowpass', deep ? 850 : 2300, 0.7, deep ? 0.12 : 0.36, 0.019)
        break
      case 'snare':
        osc('triangle', deep ? 212 : 276, deep ? 172 : 185, 0.036, 0.36, duration * 0.64)
        noise('highpass', deep ? 760 : 1350, 0.66, 0.74, duration)
        break
      case 'clap': {
        const interval = deep ? 0.011 : 0.008
        for (let count = 0; count < 3; count++) {
          noise('bandpass', deep ? 1080 : 1470, 0.85, 0.44, 0.015, time + count * interval)
        }
        noise('bandpass', deep ? 1180 : 1760, 0.78, 0.63, duration, time + 3 * interval)
        break
      }
      case 'closedHat':
      case 'openHat': {
        noise('highpass', deep ? 6200 : 8100, 0.72, deep ? 0.3 : 0.53, duration)
        noise('bandpass', deep ? 8700 : 10400, deep ? 2.2 : 1.4, 0.46, duration * 0.8)
        // Inharmonic partials give the 808 hats a more metallic attack.
        if (deep) for (const hz of [5147, 6221, 7523, 9311]) osc('sine', hz, hz, 0.01, 0.038, duration * 0.65)
        if (voice === 'closedHat') {
          this.closedHats.add(gate)
          for (const open of this.openHats) if (open.kit === kit && open.start <= time) this.choke(open, time)
        } else {
          this.openHats.add(gate)
          this.scheduleChoke(gate)
        }
        break
      }
      case 'tom':
        osc('sine', deep ? 174 : 267, deep ? 98 : 126, 0.062, 0.77, duration)
        osc('triangle', deep ? 261 : 370, deep ? 142 : 196, 0.043, 0.19, duration * 0.65)
        noise('lowpass', 840, 0.7, 0.12, 0.025)
        break
    }
  }

  prepareDemoLoop(bank: BreakBank) {
    if (!this.demoLoops.has(bank)) this.demoLoops.set(bank, makeDemoLoop(this.context, bank === 'B'))
  }

  setBreakBuffer(track: TrackId, bank: BreakBank, buffer?: AudioBuffer) {
    const key = `${track}:${bank}`
    if (buffer) this.breakBuffers.set(key, buffer)
    else this.breakBuffers.delete(key)
  }

  clearBreakBuffers() {
    this.breakBuffers.clear()
  }

  triggerBass(voice: TrackId, tone: BassTone, step: BassStep, from: number | undefined, time: number, duration: number, tied: boolean, audition = false) {
    const gate = this.makeGate(voice, time, audition, 1)
    const { source, filter, end, level } = makeBassVoice(this.context, tone, step, from, time, duration, tied)
    const envelope = this.context.createGain()
    envelope.gain.setValueAtTime(0, time)
    envelope.gain.linearRampToValueAtTime(level, time + 0.004)
    envelope.gain.setValueAtTime(level * (tied ? 0.86 : 0.64), Math.max(time + 0.005, end - 0.008))
    envelope.gain.linearRampToValueAtTime(0, end)
    filter.connect(envelope).connect(gate.gain)
    this.attachSource(gate, source, filter, envelope)
    source.start(time)
    source.stop(end)
  }

  triggerBreak(track: Extract<TrackConfig, { kind: 'break' }>, step: BreakStep, time: number, sliceDuration: number, gateDuration: number, audition = false) {
    const bank = step.bank ?? 'A'
    const loaded = this.breakBuffers.get(`${track.id}:${bank}`)
    if (!loaded) this.prepareDemoLoop(bank)
    const buffer = loaded ?? this.demoLoops.get(bank)!
    const gate = this.makeGate(track.id, time, audition, track.level * 0.72 / 100)
    const markers = track.markers[bank]
    const offset = buffer.duration * (markers ? markers[step.slice] / 100 : step.slice / 8)
    const limit = buffer.duration * (markers ? (markers[step.slice + 1] ?? 100) / 100 : (step.slice + 1) / 8)
    const size = limit - offset
    // Keep nominal loop speed when markers move; only the source boundaries change.
    const rate = buffer.duration / 8 / sliceDuration * (step.stretch ? 2 ** (step.stretch.pitch / 12) / step.stretch.rate : 1)
    const pulses = breakPulseOffsets(step)
    for (const [index, pulse] of pulses.entries()) {
      const start = time + pulse * gateDuration
      const span = ((pulses[index + 1] ?? 1) - pulse) * gateDuration
      const length = Math.min(span, size / rate)
      const end = start + length
      const source = this.context.createBufferSource()
      source.buffer = buffer
      source.playbackRate.value = rate
      const envelope = this.context.createGain()
      const attack = Math.min(length * 0.45, track.generator.attack / 1000 || 0.002)
      const decay = Math.min(length * 0.45, track.generator.decay / 1000 || 0.003)
      envelope.gain.setValueAtTime(0, start)
      envelope.gain.linearRampToValueAtTime(1, start + attack)
      envelope.gain.setValueAtTime(1, end - decay)
      envelope.gain.linearRampToValueAtTime(0, end)
      source.connect(envelope).connect(gate.gain)
      this.attachSource(gate, source, source, envelope)
      source.start(start, offset, Math.min(size, length * rate))
      source.stop(end)
    }
  }

  private makeGate(track: TrackId, time: number, audition: boolean, level: number, kit?: KitId, pattern?: PatternId): Gate {
    const gate: Gate = { track, kit, start: time, audition, pattern, gain: this.context.createGain(), sources: [], chokeAt: Infinity }
    gate.gain.gain.value = level
    gate.gain.connect(audition ? this.master : this.tracks.get(track)!.input)
    this.hits.add(gate)
    return gate
  }

  private attachSource(gate: Gate, source: AudioScheduledSourceNode, input: AudioNode, envelope: GainNode) {
    gate.sources.push(source)
    source.onended = () => {
      source.disconnect()
      if (source !== input) input.disconnect()
      envelope.disconnect()
      gate.sources = gate.sources.filter((node) => node !== source)
      if (gate.sources.length === 0) {
        gate.gain.disconnect()
        this.hits.delete(gate)
        this.openHats.delete(gate)
        this.closedHats.delete(gate)
      }
    }
  }

  private choke(gate: Gate, when: number) {
    if (when >= gate.chokeAt) return
    gate.chokeAt = when
    gate.gain.gain.cancelScheduledValues(when)
    gate.gain.gain.setTargetAtTime(0, when, 0.0025)
  }

  private scheduleChoke(open: Gate) {
    for (const closed of this.closedHats) if (closed.kit === open.kit && closed.start >= open.start) this.choke(open, closed.start)
  }

  cancelSequence(from: number, scope?: { track: TrackId; starts?: ReadonlySet<number>; pattern?: PatternId }) {
    const now = this.context.currentTime
    for (const gate of this.hits) {
      if (gate.audition || gate.start < from) continue
      if (scope && (gate.track !== scope.track ||
        (scope.pattern !== undefined ? scope.pattern !== gate.pattern : !scope.starts?.has(gate.start)))) continue
      for (const source of gate.sources) source.stop(now)
      this.hits.delete(gate)
      this.openHats.delete(gate)
      this.closedHats.delete(gate)
    }
    this.rebuildChokes(from)
  }

  resetTrack(track: TrackId) {
    const now = this.context.currentTime
    for (const bank of breakBanks) this.setBreakBuffer(track, bank)
    for (const gate of this.hits) {
      if (gate.track !== track) continue
      this.choke(gate, now)
      for (const source of gate.sources) source.stop(gate.start >= now ? now : now + 0.012)
      this.hits.delete(gate)
      this.openHats.delete(gate)
      this.closedHats.delete(gate)
    }
    this.rebuildChokes(now)
  }

  private rebuildChokes(from: number) {
    for (const open of this.openHats) {
      if (open.chokeAt < from) continue
      open.gain.gain.cancelScheduledValues(from)
      open.chokeAt = Infinity
      this.scheduleChoke(open)
    }
  }

  stop() {
    const now = this.context.currentTime
    for (const gate of this.hits) {
      const scheduled = gate.start >= now
      this.choke(gate, now)
      for (const source of gate.sources) source.stop(scheduled ? now : now + 0.012)
    }
    this.closedHats.clear()
    this.openHats.clear()
  }
}
