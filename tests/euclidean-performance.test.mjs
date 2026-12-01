import assert from 'node:assert/strict'
import test from 'node:test'
import { DrumMachine, makeEuclideanCycle, performEuclideanHit } from '../dist/engine/drum-machine.js'

const hit = { kind: 'drum', velocity: 0.72, timing: { offset: 2, repeats: 2 } }
const params = { steps: 12, pulses: 3, rotation: 1, fillEvery: 4 }
const render = (position, changes = {}, step = hit) =>
  performEuclideanHit(step, { ...params, ...changes }, position, 73, 'A', 'closedHat')

test('fills change only the last written hit of the matching cycle or bar', () => {
  const cycle = makeEuclideanCycle(params)
  function fillPositions(fillUnit) {
    return Array.from({ length: 128 }, (_, i) => i)
      .filter(i => cycle[i % cycle.length] && render(i, { fillUnit }).timing.repeats === 3)
  }
  assert.deepEqual(fillPositions('cycle'), [45, 93])
  assert.deepEqual(fillPositions('bar'), [61, 125])
  assert.deepEqual(render(45).timing, { offset: 2, repeats: 3 })
  assert.equal(render(45, { fillEvery: 0 }), hit)
  assert.equal(render(45, { fillRepeats: 4 }).timing.repeats, 4)
})

test('probability gates the whole weak hit and preserves resolved manual accents', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'kick', 'euclidean')
  machine.setEuclidean('A', 'kick', { ...params, weakChance: 0, accentCount: 3 })
  machine.setEuclideanAccent('A', 'kick', 9, false)
  assert.equal(render(45, { weakChance: 0 }, machine.getDrumStep('A', 'kick', 9)), null)
  machine.setEuclideanAccent('A', 'kick', 9, null)
  assert.equal(render(45, { weakChance: 0 }, machine.getDrumStep('A', 'kick', 9)).timing.repeats, 3)
  const run = () => Array.from({ length: 128 }, (_, i) => render(1 + i * 12, { weakChance: 65 }) !== null)
  const played = run()
  assert.ok(played.includes(true) && played.includes(false))
  assert.deepEqual(run(), played)
})

test('performance settings are validated, copied, persisted and reset to legacy defaults', () => {
  const machine = new DrumMachine()
  machine.setTrackSequenceMode('A', 'snare', 'euclidean')
  const options = { ...params, fillUnit: 'bar', fillRepeats: 4, weakChance: 35 }
  machine.setEuclidean('A', 'snare', options)
  for (const change of [{ weakChance: -1 }, { fillEvery: 17 }, { fillUnit: 'beat' }, { fillRepeats: 1 }]) {
    assert.throws(() => machine.setEuclidean('A', 'snare', change))
  }
  machine.copyPattern('A', 'B')
  machine.setEuclidean('A', 'snare', { fillUnit: 'cycle', fillEvery: 0, fillRepeats: 3, weakChance: 100 })
  const saved = new DrumMachine(machine.exportProject()).exportProject()
  const settings = id => saved.patterns[id].tracks.find(t => t.id === 'snare').euclidean
  assert.deepEqual(settings('A'), { steps: 12, pulses: 3, rotation: 1 })
  assert.deepEqual(settings('B'), options)
})

test('successive drum mutations move one hit one slot and preserve the edits on each ordinal', () => {
  const machine = new DrumMachine()
  const key = ['A', 'kick']
  machine.setTrackSequenceMode(...key, 'euclidean')
  machine.setEuclidean(...key, { steps: 12, pulses: 4, cluster: 2 })
  const slots = () => machine.getEuclideanCycle(...key).flatMap((hit, slot) => hit ? [slot] : [])
  const original = slots()
  original.forEach((slot, i) => {
    machine.setDrumTiming(...key, slot, { offset: i, repeats: 4 })
    machine.setEuclideanAccent(...key, slot, i % 2 === 1)
  })
  for (let i = 0; i < 40; i++) {
    const before = slots()
    assert.equal(machine.mutateEuclidean(...key), true)
    const after = slots()
    assert.equal(after.length, 4)
    assert.equal(after.reduce((sum, slot, i) => sum + Math.abs(slot - before[i]), 0), 1)
    after.forEach((slot, i) => {
      assert.deepEqual(machine.getDrumStep(...key, slot), { kind: 'drum', velocity: i % 2 ? 1 : 0.72, timing: { offset: i, repeats: 4 } })
    })
  }
  const variant = slots()
  for (let amount = 0; amount <= 100; amount++) {
    machine.setEuclidean(...key, { fillMacro: amount })
    assert.equal(slots().length, 4)
  }
  assert.deepEqual(slots(), [8, 9, 10, 11])
  machine.copyPattern('A', 'B')
  const restored = new DrumMachine(machine.exportProject())
  assert.deepEqual(restored.exportProject(), machine.exportProject())
  machine.setEuclidean(...key, { fillMacro: 0 })
  assert.deepEqual(slots(), variant)
  machine.setEuclidean(...key, { mutation: undefined })
  assert.deepEqual(slots(), original)
  machine.setEuclidean(...key, { pulses: 12 })
  assert.equal(machine.mutateEuclidean(...key), false)
  machine.clearTrackSteps(...key)
  assert.equal(machine.mutateEuclidean(...key), false)
})

test('macro roll combines with conditional fills, manual timing and weak probability', () => {
  const params = { steps: 8, pulses: 3, rotation: 0, mutation: [0, 2, 6], fillEvery: 2, fillRepeats: 4, fillMacro: 25 }
  const cycle = makeEuclideanCycle(params)
  const last = cycle.lastIndexOf(true)
  const render = (t, extra = {}) => performEuclideanHit(hit, { ...params, ...extra }, t, 42, 'A', 'kick')
  assert.deepEqual(render(last + 8).timing, { offset: 2, repeats: 4 })
  assert.deepEqual(render(last).timing, { offset: 2, repeats: 2 })
  assert.deepEqual(render(7, { fillMacro: 100 }).timing, { offset: 2, repeats: 4 })
  assert.equal(render(last, { weakChance: 0 }), null)
  assert.throws(() => makeEuclideanCycle({ ...params, mutation: [0, 2, 2] }))
  assert.throws(() => makeEuclideanCycle({ ...params, fillMacro: 101 }))
})
