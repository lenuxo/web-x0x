import { createProject, DrumMachine } from './engine'
import type { PatternId } from './engine'

export function createEuclideanDemo() {
  const project = createProject()
  for (const track of project.patterns.A.tracks) track.steps.fill(null)
  const engine = new DrumMachine(project)
  const rhythm = (pattern: PatternId, id: string, steps: number, pulses: number, rotation: number) => {
    engine.setEuclidean(pattern, id, { steps, pulses, rotation })
    engine.setTrackSequenceMode(pattern, id, 'euclidean')
  }

  rhythm('A', 'kick', 16, 4, 0)
  rhythm('A', 'closedHat', 13, 5, 1)
  for (const step of [4, 12]) engine.setStep('A', 'snare', step, { kind: 'drum', velocity: 0.85 })
  engine.setParameter('bassA', 'level', 48)
  engine.setParameter('break', 'level', 34)
  engine.generateBass('A', 'bassA', { seed: 48879, root: 9, scale: 'minor', baseOctave: 1, octaves: 2, density: 60, accent: 35, slide: 25 })
  engine.generateBreak('A', { seed: 101, complexity: 18, retrigger: 0 })
  engine.copyPattern('A', 'B')
  rhythm('B', 'closedHat', 13, 6, 2)
  engine.mutateBass('B', 'bassA')
  engine.generateBreak('B', { seed: 110, complexity: 38, retrigger: 25, phrase: 2, phase: 'end', bChance: 100 })
  return engine.exportProject()
}
