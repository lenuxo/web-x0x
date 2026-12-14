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

test('protected bass groups keep slide destinations, accents and cyclic phrases through preview, write and undo', () => {
  const engine = new DrumMachine()
  engine.clearTrackSteps('A', 'bassA')
  for (const [slot, note, slide] of [[15, 36, true], [0, 42, true], [1, 48, false], [5, 40, false], [7, 50, true], [8, 55, false]]) {
    engine.setStep('A', 'bassA', slot, { kind: 'bass', note, slide, accent: note === 48 })
  }
  const before = engine.exportProject()
  const settings = { mode: 'groups', rotation: 0, shift: 0 }
  const grouped = engine.getEuclideanBassLine('A', 'bassA', settings)
  assert.equal(grouped[15].note, 36)
  const links = grouped.flatMap((hit, i) => hit?.slide ? [[hit.note, grouped[(i + 1) % 16].note]] : [])
  assert.deepEqual(links, [[42, 48], [50, 55], [36, 42]])
  assert.equal(grouped[1].accent, true)
  settings.shift = 5
  const preview = engine.getEuclideanBassLine('A', 'bassA', settings)
  assert.deepEqual(preview, [...grouped.slice(-5), ...grouped.slice(0, -5)])
  engine.setBassEuclideanPreview('A', 'bassA', settings)
  assert.deepEqual(engine.exportProject(), before)
  engine.rearrangeBassEuclidean('A', 'bassA', settings)
  assert.deepEqual(sequence(engine).steps.slice(0, 16), preview)
  assert.equal(engine.getSnapshot().bassPreview, null)
  engine.undoBass('A', 'bassA')
  assert.deepEqual(engine.exportProject(), before)
})

test('kick matching counts independent attacks over the joint cycle and a full sliding loop can shift intact', () => {
  const engine = new DrumMachine()
  engine.clearTrackSteps('A', 'bassA')
  const settings = { mode: 'original', rotation: 0, shift: 0 }
  engine.setTrackSequenceMode('A', 'kick', 'euclidean')
  engine.setEuclidean('A', 'kick', { steps: 12, pulses: 3 })
  for (const [slot, slide] of [[3, true], [4, false], [8, false]]) {
    engine.setStep('A', 'bassA', slot, { kind: 'bass', note: 36 + slot, accent: false, slide })
  }
  const align = engine.compareBassKick('A', 'bassA', 'kick', settings, 'align')
  assert.equal(align.period, 48)
  assert.equal(align.current, 3)
  assert.equal(align.base[4], false)
  assert.equal(engine.compareBassKick('A', 'bassA', 'kick', settings, 'avoid').best, 0)
  for (let i = 0; i < 16; i++) {
    engine.setStep('A', 'bassA', i, { kind: 'bass', note: 36 + i, accent: false, slide: true })
  }
  const full = { mode: 'groups', rotation: 0, shift: 1 }
  const line = engine.getEuclideanBassLine('A', 'bassA', full)
  assert.equal(line[0].note, 51)
  assert.ok(line.every(hit => hit.slide))
  assert.equal(engine.compareBassKick('A', 'bassA', 'kick', full, 'align').base.some(Boolean), false)
})

test('rhythm mutation moves an entire wraparound slide group into an adjacent rest, solely in the preview', () => {
  const engine = new DrumMachine()
  engine.clearTrackSteps('A', 'bassA')
  for (const [slot, note, slide] of [[15, 38, true], [0, 40, true], [1, 43, false]]) {
    engine.setStep('A', 'bassA', slot, { kind: 'bass', note, slide, accent: note === 40, ...(note === 40 && { accentOverride: true }) })
  }
  const before = engine.exportProject()
  const draft = { mode: 'original', rotation: 0, shift: 0, accents: { count: 0, rotation: 0 } }
  let head = 15
  for (let i = 0; i < 32; i++) {
    draft.mutation = engine.mutateBassRhythm('A', 'bassA', draft)
    const line = engine.getEuclideanBassLine('A', 'bassA', draft)
    const moved = line.findIndex(n => n?.note === 38)
    assert.ok([(head + 1) % 16, (head + 15) % 16].includes(moved))
    assert.deepEqual([0, 1, 2].map(j => line[(moved + j) % 16].note), [38, 40, 43])
    assert.deepEqual([0, 1, 2].map(j => line[(moved + j) % 16].slide), [true, true, false])
    assert.equal(line[(moved + 1) % 16].accent, true)
    head = moved
  }
  const candidate = engine.getEuclideanBassLine('A', 'bassA', draft)
  engine.setBassEuclideanPreview('A', 'bassA', draft)
  assert.deepEqual(engine.exportProject(), before)
  engine.rearrangeBassEuclidean('A', 'bassA', draft)
  assert.deepEqual(sequence(new DrumMachine(engine.exportProject())).steps.slice(0, 16), candidate)
  engine.undoBass('A', 'bassA')
  assert.deepEqual(engine.exportProject(), before)
})

test('nested accents rotate across independent attacks, with persistent strong and weak overrides', () => {
  const engine = new DrumMachine()
  engine.clearTrackSteps('A', 'bassA')
  for (const slot of [0, 1, 4, 8, 12]) {
    engine.setStep('A', 'bassA', slot, { kind: 'bass', note: 36 + slot, accent: false, slide: slot === 0 })
  }
  const draft = { mode: 'original', rotation: 0, shift: 0, accents: { count: 2, rotation: 0 } }
  const accents = () => engine.getEuclideanBassLine('A', 'bassA', draft).flatMap((note, i) => note?.accent ? [i] : [])
  assert.deepEqual(accents(), [0, 8])
  draft.accents.rotation = 1
  assert.deepEqual(accents(), [4, 12])
  draft.overrides = { 1: true, 4: false }
  assert.deepEqual(accents(), [1, 12])
  engine.rearrangeBassEuclidean('A', 'bassA', draft)
  delete draft.overrides
  assert.deepEqual(accents(), [1, 12])
  draft.overrides = { 1: null, 4: null }
  assert.deepEqual(accents(), [4, 12])
  for (let i = 0; i < 16; i++) engine.setStep('A', 'bassA', i, { kind: 'bass', note: 36, accent: true, slide: true })
  assert.deepEqual(accents(), [])
  assert.equal(engine.mutateBassRhythm('A', 'bassA', draft), undefined)
})
