import { clamp, groove, liveBreak, liveDrum, livePhrase, type Motion } from './live'
import type { PlayedEvent } from './capture'
import type { BreakGenerator } from './arrangement'
import type { DrumAudio } from './audio'
import type { DrumStep, PatternId, Track, TrackConfig, Step } from './project'
import { resolveEuclideanHit, type EuclideanParams } from './euclidean'
import { performEuclideanHit } from './euclideanPerformance'

export function scheduleTrack(playback: {
  motion: Motion
  steps: Step[]
  rotation?: number
  generator?: BreakGenerator
  seed: number
}, audio: DrumAudio<BaseAudioContext>, voice: TrackConfig, track: Track, step: number, length: number, time: number, duration: number, sequenceStep: number, pattern: PatternId): PlayedEvent {
  const { steps, rotation, generator, seed } = playback
  const { motion } = playback
  const saved = track.mode !== 'euclidean' && track.steps === steps ? track.expression?.[step] : undefined
  const { shift, span: ratio } = groove(sequenceStep, motion, saved)
  const nominal = duration
  time = Math.max(audio.context.currentTime, time + shift * duration)
  duration *= ratio
  let hit = steps[step]
  let cutoff: number | undefined
  let from: number | undefined
  let to: number | undefined
  if (voice.kind === 'drum' && track.mode === 'euclidean' && track.euclidean) {
    const slot = sequenceStep % track.euclidean.steps
    const params = livePhrase(rotation === undefined ? track.euclidean : { ...track.euclidean, rotation }, motion, track.locks?.landing)
    const written = euclideanDrumStep(track, slot, params)
    hit = written && performEuclideanHit(written, params, sequenceStep, seed, pattern, voice.id, track.euclidean.fillMacro ?? 0)
    if (hit) hit = liveDrum(hit, params, slot, motion)
  }
  const next = steps[(step + 1) % length]
  if (voice.kind === 'drum' && hit?.kind === 'drum') {
    scheduleDrum(audio, voice, hit, time, duration, pattern)
  } else if (voice.kind === 'bass' && hit?.kind === 'bass') {
    const previous = sequenceStep > 0 ? steps[(step + length - 1) % length] : null
    if (motion.x || saved?.cutoff !== undefined) {
      cutoff = Math.round(clamp((saved?.cutoff ?? voice.tone.cutoff) * 2 ** (motion.x * 0.03), 100, 4000))
    }
    from = previous?.kind === 'bass' && previous.slide ? previous.note : undefined
    to = hit.slide && next?.kind === 'bass' ? next.note : undefined
    audio.triggerBass(voice.id, cutoff === undefined ? voice.tone : { ...voice.tone, cutoff }, hit, from, time, duration, to !== undefined)
  } else if (voice.kind === 'break' && hit?.kind === 'break') {
    hit = liveBreak(hit, motion)
    const limit = Math.min(hit.stretch?.slots ?? 2, 16 - step % 16)
    let span = 1
    while (span < limit && !steps[(step + span) % length]) span++
    const sound = generator ? { ...voice, generator } : voice
    audio.triggerBreak(sound, hit, time, nominal * 2, nominal * (span - 1) + duration)
  }
  const expression = shift || ratio !== 1 || cutoff !== undefined
    ? { shift, span: ratio, ...(cutoff !== undefined && { cutoff }) } : undefined
  return { hit, expression, from, to }
}

export function scheduleDrum(audio: DrumAudio<BaseAudioContext>, voice: Extract<TrackConfig, { kind: 'drum' }>, step: DrumStep, time: number, duration: number, pattern?: PatternId) {
  const { id, kit, instrument, tones } = voice
  const offset = (step.timing?.offset ?? 0) / 4
  const repeats = step.timing?.repeats ?? 1
  const spacing = (1 - offset) * duration / repeats
  for (let hit = 0; hit < repeats; hit++) {
    audio.trigger({ track: id, kit, voice: instrument, velocity: step.velocity, tone: tones[kit] },
      time + offset * duration + hit * spacing, pattern === undefined, pattern)
  }
}

export function euclideanDrumStep(track: Track, step: number, params: EuclideanParams): DrumStep | null {
  const hit = resolveEuclideanHit(step, params)
  if (!hit) return null
  const source = hit.sourceStep
  const accented = track.euclideanAccents?.includes(source) || (hit.accent && !track.euclideanWeak?.includes(source))
  const velocity = accented ? 1 : 0.72
  const timing = track.euclideanTimings?.[source]
  return timing ? { kind: 'drum', velocity, timing } : { kind: 'drum', velocity }
}
