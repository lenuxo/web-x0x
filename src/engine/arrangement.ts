export const bassVoices = [
  { id: 'bassA', label: '303 A', short: 'A', name: '303 A', kind: 'bass' },
  { id: 'bassB', label: '303 B', short: 'B', name: '303 B', kind: 'bass' },
] as const
export const breakVoice = { id: 'break', label: 'Break', short: 'BRK', name: 'Break', kind: 'break' } as const
export type BassId = typeof bassVoices[number]['id']
export type BassStep = { kind: 'bass'; note: number; accent: boolean; slide: boolean; accentOverride?: boolean }
export type BreakBank = 'A' | 'B'
export const breakBanks = ['A', 'B'] as const
export const breakRhythms = ['2', 'push', 'drag', '3', '4', '8', '16', '32'] as const
export type BreakRhythm = typeof breakRhythms[number]
export const breakPhraseLengths = [0, 2, 4, 8, 16] as const
export type BreakStep = {
  kind: 'break'; slice: number; repeats: number
  bank?: BreakBank; rhythm?: 'push' | 'drag'; stretch?: { rate: number; slots: number; pitch: number }
}
export type BreakSample = { name: string; base64: string }
export const maxBreakBytes = 1_500_000

export const bassParameters = [
  { id: 'level', name: '音量', unit: '%', min: 0, max: 100, step: 1 },
  { id: 'cutoff', name: '截止频率', unit: 'Hz', min: 100, max: 4000, step: 10 },
  { id: 'resonance', name: '共振', unit: '%', min: 0, max: 100, step: 1 },
  { id: 'envelope', name: '包络', unit: '%', min: 0, max: 100, step: 1 },
  { id: 'decay', name: '衰减', unit: 'ms', min: 30, max: 400, step: 5 },
] as const
export type BassParameterId = typeof bassParameters[number]['id']
export type BassTone = Record<BassParameterId, number>
export const breakParameters = [{ id: 'level', name: '音量', unit: '%', min: 0, max: 100, step: 1 }] as const

export const noteNames = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'] as const
export const minBassNote = 24
export const maxBassNote = 95
export const maxBassSeed = 0xffffffff
export const bassNotes = Array.from({ length: maxBassNote - minBassNote + 1 }, (_, index) => index + minBassNote)
export const noteName = (midi: number) => `${noteNames[midi % 12]}${Math.floor(midi / 12) - 1}`
export const scales = ['minor', 'phrygian', 'harmonicMinor', 'pentatonic', 'dorian', 'major'] as const
export type BassGenerator = {
  seed: number; root: number; scale: typeof scales[number]; baseOctave: number
  octaves: number; density: number; accent: number; slide: number
}
export type BassRandom = { seed: number; state: number }
export type BreakGenerator = {
  seed: number; complexity: number; retrigger: number; roll: number; anchors: number[]; grid: 1 | 2
  phrase: typeof breakPhraseLengths[number]; phase: 'start' | 'end'; fill: number; bChance: number
  attack: number; decay: number
  retriggers: Record<BreakRhythm, number>
  stretch: { chance: number; minRate: number; maxRate: number; minSlots: number; maxSlots: number; minPitch: number; maxPitch: number }
}

export const defaultBassGenerator = (voice: BassId): BassGenerator => ({
  seed: voice === 'bassA' ? 303 : 304,
  root: 9, scale: 'minor', baseOctave: voice === 'bassA' ? 1 : 2, octaves: 2, density: 70, accent: 40, slide: 25,
})
export const defaultBreakGenerator = (): BreakGenerator => ({
  seed: 101, complexity: 35, retrigger: 20, roll: 0, anchors: Array(8).fill(0), grid: 2,
  phrase: 0, phase: 'start', fill: 0, bChance: 0, attack: 0, decay: 0,
  retriggers: { '2': 0, push: 0, drag: 0, '3': 0, '4': 0, '8': 0, '16': 0, '32': 0 },
  stretch: { chance: 0, minRate: 2, maxRate: 4, minSlots: 1, maxSlots: 2, minPitch: 0, maxPitch: 0 },
})
