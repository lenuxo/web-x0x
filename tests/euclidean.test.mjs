import assert from 'node:assert/strict'
import test from 'node:test'
import { createProject, DrumMachine, makeEuclideanCycle } from '../dist/engine/drum-machine.js'

const hitSteps = (cycle) => cycle.flatMap((hit, index) => hit ? [index + 1] : [])
const sequence = (machine, pattern, id) => machine.exportProject().patterns[pattern].tracks.find((track) => track.id === id)

test('Euclidean cycles distribute every supported pulse count across balanced circular gaps', () => {
  for (let steps = 1; steps <= 64; steps++) {
    for (let pulses = 0; pulses <= steps; pulses++) {
      const cycle = makeEuclideanCycle({ steps, pulses, rotation: 0 })
      const hits = hitSteps(cycle)
      assert.equal(cycle.length, steps)
      assert.equal(hits.length, pulses)
      if (!pulses) continue
      const gaps = hits.map((hit, index) => (hits[index + 1] ?? hits[0] + steps) - hit)
      assert(Math.max(...gaps) - Math.min(...gaps) <= 1)
    }
  }
  assert.deepEqual(hitSteps(makeEuclideanCycle({ steps: 16, pulses: 5, rotation: 0 })), [1, 5, 8, 11, 14])
  for (const [rotation, hits] of [[0, [1, 4, 7]], [1, [2, 5, 8]], [8, [1, 4, 7]], [-1, [3, 6, 8]]]) {
    assert.deepEqual(hitSteps(makeEuclideanCycle({ steps: 8, pulses: 3, rotation })), hits)
  }
  assert.throws(() => makeEuclideanCycle({ steps: 65, pulses: 1, rotation: 0 }))
  assert.throws(() => makeEuclideanCycle({ steps: 8, pulses: 9, rotation: 0 }))
})

test('mode, parameters and the manual draft survive copy, clear and a project round trip', () => {
  const machine = new DrumMachine()
  const draft = sequence(machine, 'A', 'kick').steps
  const snare = sequence(machine, 'A', 'snare')
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  assert.deepEqual(hitSteps(machine.getEuclideanCycle('A', 'kick')), [1, 5, 9, 13])
  machine.setEuclidean('A', 'kick', { steps: 13, pulses: 5, rotation: 12 })
  machine.copyPattern('A', 'B')

  machine.setEuclidean('A', 'kick', { steps: 3 })
  assert.deepEqual(sequence(machine, 'A', 'kick').euclidean, { steps: 3, pulses: 3, rotation: 0 })
  machine.clearTrackSteps('A', 'kick')
  assert.deepEqual(machine.getEuclideanCycle('A', 'kick'), [false, false, false])
  assert.deepEqual(sequence(machine, 'A', 'kick').steps, draft)
  assert.deepEqual(sequence(machine, 'A', 'snare'), snare)
  assert.deepEqual(sequence(machine, 'B', 'kick').euclidean, { steps: 13, pulses: 5, rotation: 12 })

  machine.setTrackSequenceMode('A', 'kick', 'step')
  assert.deepEqual(sequence(machine, 'A', 'kick').steps, draft)
  const saved = JSON.parse(JSON.stringify(machine.exportProject()))
  const restored = new DrumMachine(saved)
  assert.deepEqual(restored.exportProject(), saved)
  assert.equal(sequence(restored, 'B', 'kick').mode, 'euclidean')
  restored.setTrackSequenceMode('A', 'kick', 'euclidean')
  assert.deepEqual(restored.getEuclideanCycle('A', 'kick'), [false, false, false])
})

test('v3 projects keep their manual steps and drum reassignment keeps dormant parameters', () => {
  const previous = createProject()
  previous.version = 3
  const machine = new DrumMachine(previous)
  assert.deepEqual(machine.exportProject(), { ...previous, version: 4 })
  const params = { steps: 8, pulses: 3, rotation: 1 }
  machine.setEuclidean('A', 'kick', params)
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setInstrument('kick', 'snare')
  assert.equal(sequence(machine, 'A', 'kick').mode, 'euclidean')
  machine.setInstrument('kick', 'bassA')
  assert.equal(sequence(machine, 'A', 'kick').mode ?? 'step', 'step')
  assert.throws(() => machine.setTrackSequenceMode('A', 'kick', 'euclidean'))
  assert.throws(() => machine.setEuclidean('A', 'break', params))
  machine.setInstrument('kick', 'kick')
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  assert.deepEqual(sequence(machine, 'A', 'kick').euclidean, params)
})

test('manual accents move with rotation, survive copy and serialization, and leave the hand-written draft intact', () => {
  const machine = new DrumMachine()
  const draft = sequence(machine, 'A', 'kick').steps
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { steps: 8, pulses: 3, rotation: 1 })
  assert.throws(() => machine.setEuclideanAccent('A', 'kick', 0, true))
  assert.throws(() => machine.setEuclideanAccent('A', 'kick', 8, false))
  machine.setEuclideanAccent('A', 'kick', 7, true)
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [7])
  machine.setEuclidean('A', 'kick', { rotation: 2 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [0])
  assert.deepEqual(hitSteps(machine.getEuclideanCycle('A', 'kick')), [1, 3, 6])
  const { revision } = machine.getSnapshot()
  machine.setEuclideanAccent('A', 'kick', 0, true)
  assert.equal(machine.getSnapshot().revision, revision)

  machine.copyPattern('A', 'B')
  machine.setTrackSequenceMode('A', 'kick', 'step')
  const saved = JSON.parse(JSON.stringify(machine.exportProject()))
  const loaded = new DrumMachine(saved)
  assert.deepEqual(loaded.exportProject(), saved)
  assert.deepEqual(sequence(loaded, 'A', 'kick').steps, draft)
  loaded.setTrackSequenceMode('A', 'kick', 'euclidean')
  loaded.setEuclideanAccent('A', 'kick', 0, false)
  assert.deepEqual(loaded.getEuclideanAccents('A', 'kick'), [])
  assert.deepEqual(loaded.getEuclideanAccents('B', 'kick'), [0])
  assert.deepEqual(loaded.getEuclideanAccents('A', 'snare'), [])
})

test('changing the rhythm drops accents only when their unrotated hits disappear; clearing drops all', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { steps: 64, pulses: 64, rotation: 0 })
  machine.setEuclideanAccent('A', 'kick', 0, true)
  machine.setEuclideanAccent('A', 'kick', 63, true)
  machine.setEuclidean('A', 'kick', { steps: 8, pulses: 3 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [0])
  machine.setEuclideanAccent('A', 'kick', 3, true)
  machine.setEuclidean('A', 'kick', { pulses: 2 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [0])
  machine.clearTrackSteps('A', 'kick')
  machine.setEuclidean('A', 'kick', { pulses: 2 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [])
})

test('drum timing is per step, survives rotation and project reload, and clears with the Euclidean cycle', () => {
  const machine = new DrumMachine()
  const timing = { offset: 2, repeats: 3 }
  machine.setDrumTiming('A', 'kick', 0, timing)
  assert.deepEqual(machine.getDrumStep('A', 'kick', 0), { kind: 'drum', velocity: 1, timing })
  assert.throws(() => machine.setDrumTiming('A', 'kick', 0, { offset: 4, repeats: 1 }))
  assert.throws(() => machine.setDrumTiming('A', 'clap', 0, timing))
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { steps: 8, pulses: 3 })
  machine.setEuclideanAccent('A', 'kick', 6, true)
  machine.setDrumTiming('A', 'kick', 6, timing)
  machine.setEuclidean('A', 'kick', { rotation: 2 })
  assert.deepEqual(machine.getDrumStep('A', 'kick', 0), { kind: 'drum', velocity: 1, timing })
  assert.deepEqual(machine.getDrumStep('A', 'kick', 2), { kind: 'drum', velocity: 0.72 })
  machine.copyPattern('A', 'B')

  const persisted = JSON.parse(JSON.stringify(machine.exportProject()))
  const restored = new DrumMachine(persisted)
  assert.deepEqual(restored.exportProject(), persisted)
  restored.clearTrackSteps('A', 'kick')
  restored.setEuclidean('A', 'kick', { pulses: 3 })
  assert.equal(restored.getDrumStep('A', 'kick', 0).timing, undefined)
  assert.deepEqual(restored.getDrumStep('B', 'kick', 0).timing, timing)
  restored.setTrackSequenceMode('A', 'kick', 'step')
  assert.deepEqual(restored.getDrumStep('A', 'kick', 0).timing, timing)
  restored.setDrumTiming('A', 'kick', 0, { offset: 0, repeats: 1 })
  assert.equal(restored.getDrumStep('A', 'kick', 0).timing, undefined)
})

test('every cluster level preserves hit count and moves the first hit by one slot', () => {
  for (let steps = 2; steps <= 64; steps++) {
    for (let pulses = 2; pulses <= steps; pulses++) {
      for (let cluster = 0; cluster <= steps - pulses; cluster++) {
        const hits = hitSteps(makeEuclideanCycle({ steps, pulses, rotation: 0, cluster }))
        assert.equal(hits.length, pulses)
        assert.equal(hits[0], cluster + 1)
      }
    }
  }
})

test('nested accents rotate by hit and overrides and retriggers travel with the phrase', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { steps: 16, pulses: 7, accentCount: 3 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [0, 7, 12])
  machine.setEuclidean('A', 'kick', { accentRotation: 1 })
  assert.deepEqual(machine.getEuclideanAccents('A', 'kick'), [3, 10, 14])
  const timing = { offset: 1, repeats: 3 }
  machine.setDrumTiming('A', 'kick', 10, timing)
  machine.setEuclideanAccent('A', 'kick', 10, false)
  machine.setEuclideanAccent('A', 'kick', 0, true)
  machine.setEuclidean('A', 'kick', { cluster: 9, rotation: 3 })
  machine.copyPattern('A', 'B')
  const restored = new DrumMachine(JSON.parse(JSON.stringify(machine.exportProject())))
  assert.deepEqual(restored.getDrumStep('A', 'kick', 0), { kind: 'drum', velocity: 0.72, timing })
  assert.deepEqual(restored.getEuclideanAccents('A', 'kick'), [2, 12, 13])
  restored.setEuclideanAccent('A', 'kick', 0, null)
  assert.equal(restored.getDrumStep('A', 'kick', 0).velocity, 1)
  restored.resetEuclideanAccents('A', 'kick')
  assert.deepEqual(restored.getEuclideanAccents('A', 'kick'), [0, 2, 13])
  assert.deepEqual(restored.getEuclideanAccents('B', 'kick'), [2, 12, 13])
  restored.clearTrackSteps('B', 'kick')
  assert.deepEqual(new DrumMachine(restored.exportProject()).getEuclideanAccents('B', 'kick'), [])
})

test('interlock scores every rotation over the full joint period, including coprime lengths', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'snare', 'euclidean')
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { steps: 16, pulses: 4, rotation: 1 })
  for (const [steps, pulses, cluster, period] of [[12, 5, 2, 48], [13, 5, 0, 208], [63, 17, 11, 1008]]) {
    machine.setEuclidean('A', 'snare', { steps, pulses, cluster, rotation: 3 })
    for (const goal of ['align', 'avoid']) {
      const result = machine.compareTrackRotations('A', 'snare', 'kick', goal)
      assert.equal(result.period, period)
      const counts = Array.from({ length: steps }, (_, rotation) => {
        const cycle = makeEuclideanCycle({ steps, pulses, cluster, rotation })
        let count = 0
        for (let t = 0; t < period; t++) if (cycle[t % steps] && result.reference[t % 16]) count++
        return count
      })
      const best = goal === 'avoid' ? Math.min(...counts) : Math.max(...counts)
      assert.equal(result.current, counts[3])
      assert.equal(result.best, best)
      const ordered = Array.from({ length: steps }, (_, i) => (3 + i) % steps)
      assert.deepEqual(result.rotations, ordered.filter(rotation => counts[rotation] === best))
    }
  }
})

test('rotation audition is scoped and transient; applying only changes target rotation', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'snare', 'euclidean')
  const before = machine.exportProject()
  const revision = machine.getSnapshot().revision
  const result = machine.compareTrackRotations('A', 'snare', 'kick', 'avoid')
  const rotation = result.rotations[0]
  assert.notEqual(rotation, 0)
  machine.previewTrackRotation('A', 'snare', rotation)
  assert.deepEqual(machine.getSnapshot().rotationPreview, { pattern: 'A', voice: 'snare', rotation })
  assert.equal(machine.getSnapshot().revision, revision)
  assert.deepEqual(machine.exportProject(), before)
  machine.clearRotationPreview('B', 'snare')
  assert.ok(machine.getSnapshot().rotationPreview)
  machine.stop()
  assert.equal(machine.getSnapshot().rotationPreview, null)
  machine.previewTrackRotation('A', 'snare', rotation)
  machine.setEuclidean('A', 'snare', { rotation })
  before.patterns.A.tracks.find(t => t.id === 'snare').euclidean.rotation = rotation
  assert.deepEqual(machine.exportProject(), before)
  assert.equal(machine.getSnapshot().rotationPreview, null)
  assert.throws(() => machine.compareTrackRotations('A', 'snare', 'snare', 'align'))
})
