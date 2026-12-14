import type { BassGenerator, BassRandom, BassStep, BreakGenerator, BreakStep } from './arrangement'
import type { PatternId, Track, TrackId } from './project'

type Scope = Readonly<{ pattern: PatternId; voice: TrackId }>
type GeneratorScope = Scope & Readonly<{ seed: number; count: number; original: boolean; changed: number }>
type RotationScope = Scope & Readonly<{ rotation: number; original?: boolean }>
type Candidate = { track: Track } & (
  | { kind: 'bass'; scope: GeneratorScope; generator: BassGenerator; steps: (BassStep | null)[]; random: BassRandom }
  | { kind: 'break'; scope: GeneratorScope; generator: BreakGenerator; steps: (BreakStep | null)[] }
  | { kind: 'rotation'; scope: RotationScope }
  | { kind: 'rearrange'; scope: RotationScope; steps: (BassStep | null)[] }
)

export type PreviewSnapshot = {
  generatorPreview: GeneratorScope | null
  rotationPreview: RotationScope | null
  bassPreview: RotationScope | null
}

// Only one tool owns playback. Scope checks keep a late cleanup from an old
// editor from cancelling a different tool or track.
export class PreviewSession {
  current?: Candidate

  get generator() {
    const c = this.current
    return c?.kind === 'bass' || c?.kind === 'break' ? c : undefined
  }

  snapshot(): PreviewSnapshot {
    const c = this.current
    return {
      generatorPreview: this.generator?.scope ?? null,
      rotationPreview: c?.kind === 'rotation' ? c.scope : null,
      bassPreview: c?.kind === 'rearrange' ? c.scope : null,
    }
  }

  matches(pattern: PatternId, voice: TrackId) {
    const scope = this.current?.scope
    return scope?.pattern === pattern && scope.voice === voice
  }

  compare(pattern: PatternId, voice: TrackId, original: boolean) {
    const c = this.current
    if (!c || !this.matches(pattern, voice)) return
    c.scope = Object.freeze({ ...c.scope, original })
  }

  playback(track: Track, seed: number) {
    const c = this.current
    if (!c || c.track !== track || c.scope.original) return { steps: track.steps, seed }
    if (c.kind === 'rotation') return { steps: track.steps, seed, rotation: c.scope.rotation }
    return { steps: c.steps, seed, generator: c.kind === 'break' ? c.generator : undefined }
  }
}
