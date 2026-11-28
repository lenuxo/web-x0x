import test from 'node:test'
import assert from 'node:assert/strict'
import { DrumMachine } from '../dist/engine/drum-machine.js'

const sequence = (engine, pattern = 'A', id = 'break') => engine.exportProject().patterns[pattern].tracks.find((track) => track.id === id).steps
const settings = (engine) => engine.exportProject().tracks.find((track) => track.id === 'break').generator

test('maximum complexity changes every unanchored slice; anchors hold and seeds reproduce', () => {
  const engine = new DrumMachine()
  const config = { ...settings(engine), complexity: 100, retrigger: 0 }
  config.anchors[2] = 100
  engine.generateBreak('A', config)
  const active = sequence(engine).slice(0, 16).filter(Boolean)
  assert.equal(active.length, 8)
  assert.equal(active[2].slice, 2)
  assert(active.every((step, i) => i === 2 || step.slice !== i))
  engine.generateBreak('B', config)
  assert.deepEqual(sequence(engine, 'B'), sequence(engine))
})

test('phrase switches to B on the fill bar and returns to A; a short pattern can render the tail', () => {
  const engine = new DrumMachine()
  const options = { ...settings(engine), grid: 1, complexity: 0, retrigger: 0, phrase: 2, bChance: 100 }
  engine.setPatternLength('A', 64)
  engine.generateBreak('A', options)
  assert.deepEqual([0, 16, 32, 48].map((index) => sequence(engine)[index].bank ?? 'A'), ['A', 'B', 'A', 'B'])
  engine.generateBreak('B', { ...options, phrase: 16, phase: 'end' })
  assert(sequence(engine, 'B').slice(0, 16).every((step) => step?.bank === 'B'))
})

test('stretch skips its occupied positions and excludes retriggers', () => {
  const engine = new DrumMachine()
  const options = settings(engine)
  options.retrigger = 0
  options.retriggers.push = 100
  options.stretch = { chance: 100, minRate: 4, maxRate: 4, minSlots: 3, maxSlots: 3, minPitch: -5, maxPitch: -5 }
  engine.generateBreak('A', options)
  const steps = sequence(engine)
  assert.deepEqual(steps[0].stretch, { rate: 4, slots: 6, pitch: -5 })
  assert(steps.slice(1, 6).every((step) => step === null))
  assert.equal(steps[0].repeats, 1)
  assert.equal(steps[14].rhythm, 'push')
  assert.equal(steps[14].repeats, 2)
  assert.deepEqual(new DrumMachine(engine.exportProject()).exportProject(), engine.exportProject())
})

test('manual slice points are stored independently and reject unordered positions atomically', () => {
  const engine = new DrumMachine()
  const markers = [0, 10, 25, 40, 49, 61, 74, 90]
  engine.setBreakMarkers('break', 'B', markers)
  assert.throws(() => engine.setBreakMarkers('break', 'B', [0, 10, 5, 40, 49, 61, 74, 90]), /须递增/)
  const track = engine.exportProject().tracks.find(({ id }) => id === 'break')
  assert.equal(track.markers.A, null)
  assert.deepEqual(track.markers.B, markers)
})
