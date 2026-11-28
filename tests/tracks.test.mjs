import assert from 'node:assert/strict'
import test from 'node:test'
import { createProject, DrumMachine } from '../dist/engine/drum-machine.js'

test('duplicate percussion tracks have independent kit selection, parameters and mix', () => {
  const machine = new DrumMachine()
  const second = machine.addTrack('kick', '808')
  const third = machine.addTrack('kick')
  machine.setParameter(second, 'tune', -5)
  machine.setParameter(third, 'tune', 4)
  machine.setKit('kick', '808')
  machine.setMix(second, { mute: true })
  const track = (id) => machine.exportProject().tracks.find((entry) => entry.id === id)

  assert.equal(track('snare').kit, '909')
  assert.equal(track(second).tones['808'].tune, -5)
  assert.equal(track(third).tones['909'].tune, 4)
  assert.equal(track(third).mix.mute, false)
  assert.equal(machine.listVoices().filter(({ instrument }) => instrument === 'kick').length, 3)
})

test('reassigning a track preserves its steps across patterns and deletion removes only that track', () => {
  const machine = new DrumMachine()
  const id = machine.addTrack('kick')
  machine.setStep('A', id, 0, { kind: 'drum', velocity: 1 })
  machine.copyPattern('A', 'B')
  machine.setInstrument(id, 'snare')
  assert.equal(machine.exportProject().patterns.B.tracks.at(-1).steps[0].velocity, 1)

  machine.setInstrument(id, 'bassA')
  assert.deepEqual(machine.exportProject().patterns.B.tracks.at(-1).steps[0], { kind: 'bass', note: 36, accent: true, slide: false })
  const saved = machine.exportProject()
  assert.deepEqual(new DrumMachine(saved).exportProject(), saved)

  machine.removeTrack(id)
  for (const pattern of Object.values(machine.exportProject().patterns)) {
    assert.equal(pattern.tracks.some((track) => track.id === id), false)
  }
  const expected = createProject()
  expected.patterns.B = structuredClone(expected.patterns.A)
  assert.deepEqual(machine.exportProject(), expected)
})

test('v1/v2 retain drum selection and tuning, with v2 loops and sequencing migrated to their tracks', () => {
  const source = createProject()
  const legacy = {
    version: 2, tempo: source.tempo, master: source.master, selectedPattern: source.selectedPattern,
    kit: '808', patterns: source.patterns, mixer: {}, tones: { '808': {}, '909': {} }, bassTones: {}, bassGenerators: {},
  }
  for (const track of source.tracks) {
    legacy.mixer[track.id] = track.mix
    if (track.kind === 'drum') {
      legacy.tones['808'][track.id] = track.tones['808']
      legacy.tones['909'][track.id] = track.tones['909']
    } else if (track.kind === 'bass') {
      legacy.bassTones[track.id] = track.tone
      legacy.bassGenerators[track.id] = track.generator
    } else {
      legacy.break = { level: track.level, sample: { name: 'loop.wav', base64: 'UklGRg==' }, generator: track.generator }
    }
  }
  legacy.tones['808'].kick.tune = -4
  legacy.patterns.B.tracks.at(-1).steps[5] = { kind: 'break', slice: 3, repeats: 2 }
  const migrated = new DrumMachine(legacy).exportProject()
  assert.equal(migrated.version, 4)
  assert(migrated.tracks.filter(({ kind }) => kind === 'drum').every(({ kit }) => kit === '808'))
  assert.equal(migrated.tracks[0].tones['808'].tune, -4)
  assert.deepEqual(migrated.tracks.at(-1).sample, legacy.break.sample)
  assert.deepEqual(migrated.patterns, legacy.patterns)

  legacy.version = 1
  for (const pattern of Object.values(legacy.patterns)) pattern.tracks = pattern.tracks.slice(0, 6)
  const drumOnly = new DrumMachine(legacy).exportProject()
  assert.deepEqual(drumOnly.patterns.A.tracks.slice(0, 6), legacy.patterns.A.tracks)
  assert(drumOnly.patterns.B.tracks.slice(6).every(({ steps }) => steps.every((step) => step === null)))
})

test('a project can be saved and restored with no tracks', () => {
  const machine = new DrumMachine()
  for (const { id } of machine.listVoices()) machine.removeTrack(id)
  const restored = new DrumMachine(machine.exportProject())
  assert.deepEqual(restored.listVoices(), [])
  const id = restored.addTrack('break')
  assert.equal(restored.listVoices()[0].id, id)
})

test('replacing a Break sequence can vary identical results while explicit seeds remain reproducible', () => {
  const machine = new DrumMachine()
  const id = machine.addTrack('break')
  const steps = () => machine.exportProject().patterns.A.tracks.find((track) => track.id === id).steps
  const options = { seed: 101, complexity: 35, retrigger: 20 }
  const first = machine.generateBreak('A', options, id, { varyIfUnchanged: true })
  assert.equal(first.changed, true)
  assert.equal(first.count, 8)
  assert.equal(first.seed, options.seed)
  const original = steps()

  const second = machine.generateBreak('A', options, id, { varyIfUnchanged: true })
  assert.equal(second.changed, true)
  assert.notEqual(second.seed, first.seed)
  assert.notDeepEqual(steps(), original)
  assert.equal(machine.exportProject().tracks.find((track) => track.id === id).generator.seed, second.seed)
  assert(machine.exportProject().patterns.A.tracks.find((track) => track.id === 'break').steps.every((step) => step === null))

  machine.generateBreak('A', options, id, { varyIfUnchanged: true })
  assert.deepEqual(steps(), original)
  assert.equal(machine.generateBreak('A', options, id).changed, false)

  const fixed = { seed: 1, complexity: 0, retrigger: 0 }
  machine.generateBreak('A', fixed, id, { varyIfUnchanged: true })
  assert.deepEqual(machine.generateBreak('A', fixed, id, { varyIfUnchanged: true }), { changed: false, seed: 1, count: 8 })
})

test('clearing a track erases all its steps in one pattern only', () => {
  const machine = new DrumMachine()
  machine.setPatternLength('A', 64)
  machine.setStep('A', 'bassA', 2, { kind: 'bass', note: 36, accent: true, slide: false })
  machine.setStep('A', 'bassA', 42, { kind: 'bass', note: 48, accent: false, slide: false })
  machine.copyPattern('A', 'B')
  machine.setPatternLength('A', 16)
  const expected = machine.exportProject()
  expected.patterns.A.tracks.find(({ id }) => id === 'bassA').steps.fill(null)

  machine.clearTrackSteps('A', 'bassA')
  assert.deepEqual(machine.exportProject(), expected)
  const { revision } = machine.getSnapshot()
  machine.clearTrackSteps('A', 'bassA')
  assert.equal(machine.getSnapshot().revision, revision)
})
