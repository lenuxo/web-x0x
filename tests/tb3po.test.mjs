import assert from 'node:assert/strict'
import test from 'node:test'
import { DrumMachine, scales } from '../dist/engine/drum-machine.js'

const settings = { seed: 48879, root: 9, scale: 'minor', baseOctave: 1, octaves: 2, density: 70, accent: 40, slide: 25 }
const sequence = (machine, id = 'bassA', pattern = 'A') => (
  machine.exportProject().patterns[pattern].tracks.find((track) => track.id === id)
)

test('seeded TB-3PO generation matches the FM1 X0X reference for the default musical settings', () => {
  const engine = new DrumMachine()
  const result = engine.generateBass('A', 'bassA', settings)
  const signature = sequence(engine).steps.slice(0, 16)
    .map((step) => step ? String(step.note) + (step.slide ? 'S' : step.accent ? 'A' : '') : '-').join(' ')
  assert.equal(signature, '35S 36S 50S 53A 45 - 35 33 - 38S 55 48A 45 53 55 -')
  assert.equal(result.count, 13)
})

test('six scales support 64 steps; slides connect sounding steps and exclude accents', () => {
  const engine = new DrumMachine()
  engine.setPatternLength('A', 64)
  for (const scale of scales) {
    engine.generateBass('A', 'bassA', { ...settings, scale, root: 11, baseOctave: 3, octaves: 3, slide: 100 })
    const { steps } = sequence(engine)
    for (const [i, step] of steps.entries()) {
      if (!step) continue
      assert(step.note >= 59 && step.note <= 95)
      if (step.slide) {
        assert(!step.accent)
        assert(steps[(i + 1) % steps.length])
      }
    }
  }
  engine.generateBass('A', 'bassA', { ...settings, density: 0 })
  assert.equal(sequence(engine).steps.filter(Boolean).length, 1)
})

test('mutation continues after reload and undo restores the prior line on that track only', () => {
  const engine = new DrumMachine()
  engine.generateBass('A', 'bassA', settings)
  engine.generateBass('B', 'bassA', settings)
  const before = sequence(engine)
  const otherPattern = sequence(engine, 'bassA', 'B')
  const reopened = new DrumMachine(engine.exportProject())
  const changed = engine.mutateBass('A', 'bassA', settings).changed
  assert(changed > 0 && changed < 16)
  assert.deepEqual(reopened.mutateBass('A', 'bassA', settings), { changed, seed: settings.seed, count: sequence(engine).steps.filter(Boolean).length })
  assert.deepEqual(sequence(reopened), sequence(engine))
  assert.deepEqual(sequence(engine, 'bassA', 'B'), otherPattern)
  assert(engine.undoBass('A', 'bassA'))
  assert.deepEqual(sequence(engine), before)
  assert(!engine.canUndoBass('A', 'bassA'))
  engine.clearTrackSteps('A', 'bassA')
  assert(engine.undoBass('A', 'bassA'))
  assert.deepEqual(sequence(engine), before)
})

test('new seed is different and the resulting line can be regenerated from it', () => {
  const engine = new DrumMachine()
  const { seed } = engine.generateBass('A', 'bassA', settings, { freshSeed: true })
  assert.notEqual(seed, settings.seed)
  const generated = sequence(engine)
  engine.generateBass('B', 'bassA', { ...settings, seed })
  assert.deepEqual(sequence(engine, 'bassA', 'B').steps, generated.steps)
})

test('Euclidean rearrangement preserves note order and accents through rotation, and leaves hidden steps intact', () => {
  const engine = new DrumMachine()
  const notes = [33, 33, 36, 33, 31].map((note, index) => ({ kind: 'bass', note, accent: index === 2, slide: index === 1 }))
  engine.setPatternLength('A', 32)
  engine.setStep('A', 'bassA', 20, notes[2])
  engine.setPatternLength('A', 16)
  for (const [index, position] of [1, 3, 4, 12, 15].entries()) engine.setStep('A', 'bassA', position, notes[index])
  engine.copyPattern('A', 'B')
  const before = engine.exportProject()
  const preview = engine.getEuclideanBassLine('A', 'bassA', 5)
  const hits = preview.flatMap((hit, index) => hit ? [index + 1] : [])
  assert.deepEqual(hits, [3, 6, 10, 13, 16])
  assert.deepEqual(preview.filter(Boolean), notes.map((note) => ({ ...note, slide: false })))
  assert.deepEqual(engine.getEuclideanBassLine('A', 'bassA', 21), preview)
  assert.deepEqual(engine.exportProject(), before)

  assert(engine.rearrangeBassEuclidean('A', 'bassA', 5).changed > 0)
  const after = sequence(engine)
  assert.deepEqual(after.steps.slice(0, 16), preview)
  assert.deepEqual(after.steps[20], notes[2])
  assert.deepEqual(engine.exportProject().patterns.B, before.patterns.B)
  const { revision } = engine.getSnapshot()
  assert.deepEqual(engine.rearrangeBassEuclidean('A', 'bassA', 5), { changed: 0, count: 5 })
  assert.equal(engine.getSnapshot().revision, revision)
  assert(engine.undoBass('A', 'bassA'))
  assert.deepEqual(engine.exportProject(), before)
})

test('rearrangement retains connected slides and random state; preview is transient and scoped', () => {
  const engine = new DrumMachine()
  engine.generateBass('A', 'bassA', { ...settings, density: 100, slide: 100 })
  const before = engine.exportProject()
  assert(engine.getEuclideanBassLine('A', 'bassA').every((note) => note?.slide))
  assert.equal(engine.rearrangeBassEuclidean('A', 'bassA', 2).changed, 0)

  engine.setBassEuclideanPreview('A', 'bassA', -1)
  assert.deepEqual(engine.getSnapshot().bassPreview, { pattern: 'A', voice: 'bassA', rotation: 15 })
  engine.clearBassEuclideanPreview('B', 'bassA')
  assert(engine.getSnapshot().bassPreview)
  assert.deepEqual(engine.exportProject(), before)
  engine.stop()
  assert.equal(engine.getSnapshot().bassPreview, null)
  assert.deepEqual(sequence(engine).bassRandom, before.patterns.A.tracks.find(({ id }) => id === 'bassA').bassRandom)
  assert.equal(engine.getEuclideanBassLine('B', 'bassA').filter(Boolean).length, 0)
  assert.throws(() => engine.setBassEuclideanPreview('B', 'bassA'))
  assert.throws(() => engine.rearrangeBassEuclidean('A', 'kick'))
  assert.throws(() => engine.rearrangeBassEuclidean('A', 'bassA', 0.5))
})
