import type { BreakStep } from './arrangement'
import type { DrumStep, TrackId } from './project'
import { macroRepeats } from './euclideanPerformance'
import { resolveEuclideanHit, type EuclideanParams } from './euclidean'
import { landingConflicts } from './protection'

export type VoiceControl = { amount: number; offset: number; bypass: boolean }
export type Performance = {
  x: number; y: number; swing: number
  macroBypass: boolean; grooveBypass: boolean
  depth: number; period: 4 | 8 | 16 | 32; modulationBypass: boolean
  voices: Record<TrackId, VoiceControl>
}
export type Expression = { shift: number; span: number; cutoff?: number }
export type Motion = { x: number; y: number; swing: number; offset: number }
export const neutral: Motion = { x: 0, y: 0, swing: 0, offset: 0 }
export const initialVoice: VoiceControl = Object.freeze({ amount: 0, offset: 0, bypass: false })
export const initialPerformance: Performance = Object.freeze({
  x: 0, y: 0, swing: 0, depth: 0, period: 16, voices: Object.freeze({}),
  macroBypass: false, grooveBypass: false, modulationBypass: false,
})

export function clamp(n: number, min: number, max: number) {
  if (!Number.isFinite(n)) throw new Error('演奏参数须为有限数值')
  return Math.min(max, Math.max(min, n))
}

export function normalizePerformance(value: Performance): Performance {
  if (![4,8,16,32].includes(value.period)) throw new Error('无效的调制周期')
  const voices = Object.fromEntries(Object.entries(value.voices).map(([id, voice]) =>
    [id, { amount: clamp(voice.amount, -100, 100), offset: clamp(voice.offset, -20, 20), bypass: !!voice.bypass }]))
  return { ...value, voices, x: clamp(value.x, 0, 100), y: clamp(value.y, 0, 100),
    depth: clamp(value.depth, 0, 100), swing: clamp(value.swing, 0, 33) }
}

// Sample a beat-synchronous envelope at each sixteenth, independent of UI frames.
export function motionAt(live: Performance, id: TrackId, position: number): Motion {
  const control = live.voices[id] ?? initialVoice
  if (control.bypass) return neutral
  const phase = position % live.period / live.period
  const envelope = live.modulationBypass ? 1 : 1 - live.depth / 200 * (1 + Math.cos(2 * Math.PI * phase))
  const scale = live.macroBypass ? 0 : control.amount * envelope / 100
  return { x: live.x * scale, y: live.y * scale,
    swing: live.grooveBypass ? 0 : live.swing / 100, offset: live.grooveBypass ? 0 : control.offset / 100 }
}

export function groove(position: number, motion: Motion, saved?: Expression) {
  // Anchor bar starts so a negative offset cannot leak into a preceding pattern.
  const offset = (i: number) => i % 16 ? motion.offset + (i % 2 ? motion.swing : 0) : Math.max(0, motion.offset)
  const shift = clamp((saved?.shift ?? 0) + offset(position), position % 16 ? -0.2 : 0, 0.53)
  const span = clamp((saved?.span ?? 1) + offset(position + 1) - offset(position), 0.4, 1.6)
  return { shift, span }
}

export function livePhrase(params: EuclideanParams, motion: Motion, locks?: number[]) {
  if (!motion.x) return params
  const base = params.fillMacro ?? 0
  const move = Math.round(motion.x * (motion.x > 0 ? 100 - base : base) / 100)
  const next = { ...params, fillMacro: base + move }
  return landingConflicts(next, locks).length ? params : next
}

export function liveDrum(hit: DrumStep, params: EuclideanParams, slot: number, motion: Motion): DrumStep {
  if (!motion.y) return hit
  for (let i = slot + 1; i < params.steps; i++) if (resolveEuclideanHit(i, params)) return hit
  const base = hit.timing?.repeats ?? 1
  const repeats = motion.y < 0 ? Math.max(1, base - macroRepeats(-motion.y) + 1) : Math.max(base, macroRepeats(motion.y))
  return repeats === base ? hit : { ...hit, timing: { offset: hit.timing?.offset ?? 0, repeats } }
}

export function liveBreak(hit: BreakStep, motion: Motion): BreakStep {
  if (!motion.y || hit.stretch) return hit
  const levels = [1, 2, 3, 4, 8, 16, 32]
  const index = levels.indexOf(hit.repeats) + Math.round(motion.y / 25)
  const repeats = levels[clamp(index, 0, levels.length - 1)]
  if (repeats === hit.repeats) return hit
  const next = { ...hit, repeats }
  delete next.rhythm
  return next
}
