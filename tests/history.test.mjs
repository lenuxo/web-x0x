import assert from 'node:assert/strict'
import test from 'node:test'
import { DrumMachine } from '../dist/engine/drum-machine.js'

test('history groups drags, excludes transport and previews, branches on a new edit', () => {
  const m = new DrumMachine()
  const before = m.exportProject()
  m.groupEdits(true)
  for (let i = 1; i <= 12; i++) m.setMaster(i)
  m.groupEdits(false)
  m.queuePattern('B')
  assert.ok(m.restoreEdit('undo'))
  assert.equal(m.exportProject().master, before.master)
  assert.equal(m.getSnapshot().pattern, 'B')
  assert.equal(m.canUndo, false)
  assert.ok(m.restoreEdit('redo'))
  assert.equal(m.exportProject().master, 12)
  m.restoreEdit('undo')
  m.addTrack('kick')
  assert.equal(m.canRedo, false)
  m.loadProject(before)
  assert.equal(m.canUndo, false)
})

test('undo restores deleted voices and pattern edits with isolated sample data', () => {
  const m = new DrumMachine()
  const saved = m.exportProject()
  saved.tracks.find(t => t.id === 'break').sample = { name: 'test.wav', base64: 'YWJj' }
  m.loadProject(saved)
  m.copyPattern('A', 'B')
  m.removeTrack('break')
  m.restoreEdit('undo')
  m.restoreEdit('undo')
  assert.deepEqual(m.exportProject(), saved)
  const clone = m.exportProject()
  clone.tracks.find(t => t.id === 'break').sample.name = 'changed'
  assert.deepEqual(m.exportProject(), saved)
})

test('mix and transport controls keep the current rotation audition alive', () => {
  const m = new DrumMachine()
  m.setTrackSequenceMode('A', 'kick', 'euclidean')
  m.previewTrackRotation('A', 'kick', 2)
  m.setTempo(140)
  m.setMaster(60)
  m.setMix('kick', { solo: true })
  m.setParameter('kick', 'level', 75)
  assert.equal(m.getSnapshot().rotationPreview.rotation, 2)
  m.setEuclidean('A', 'kick', { pulses: 5 })
  assert.equal(m.getSnapshot().rotationPreview, null)
})

test('TB-3PO retains explicit accent choices when rerolling the same note', () => {
  const m = new DrumMachine()
  m.clearTrackSteps('A', 'bassA')
  m.setStep('A', 'bassA', 0, { kind: 'bass', note: 36, accent: true, accentOverride: true, slide: false })
  m.mutateBass('A', 'bassA', { seed: 1, root: 9, scale: 'minor', baseOctave: 1, octaves: 2, density: 100, accent: 0, slide: 0 })
  const note = m.exportProject().patterns.A.tracks.find(t => t.id === 'bassA').steps[0]
  assert.equal(note.accentOverride, true)
  assert.equal(note.accent, true)
})

test('freezing repeats the written cycle, retains hidden steps and undoes atomically', () => {
  const m = new DrumMachine()
  m.setPatternLength('A', 32)
  m.setStep('A', 'kick', 20, { kind: 'drum', velocity: 1 })
  m.setPatternLength('A', 16)
  m.setTrackSequenceMode('A', 'kick', 'euclidean')
  m.setEuclidean('A', 'kick', { steps: 7, pulses: 3, weakChance: 0, fillEvery: 1 })
  m.setDrumTiming('A', 'kick', 0, { repeats: 2, offset: 1 })
  m.setEuclideanAccent('A', 'kick', 3, true)
  const before = m.exportProject()
  const expected = Array.from({ length: 16 }, (_, i) => m.getDrumStep('A', 'kick', i % 7))
  m.freezeDrumPattern('A', 'kick')
  const track = m.exportProject().patterns.A.tracks.find(t => t.id === 'kick')
  assert.equal(track.mode, undefined)
  assert.deepEqual(track.steps.slice(0, 16), expected)
  assert.equal(track.steps[20].velocity, 1)
  m.restoreEdit('undo')
  assert.deepEqual(m.exportProject(), before)
})

// Use the same engine entry point as the browser, with a controllable audio
// clock and an event sink so scheduling can be checked without a sound device.
test('queued pattern switches at a bar boundary and missed steps never burst after a stall', async () => {
  const m = new DrumMachine()
  const times = []
  const context = { currentTime: 0, state: 'running', resume: async () => {} }
  m.audio = {
    context, prepareDemoLoop() {}, stop() {}, cancelSequence() {},
    trigger(_hit, time) { times.push(time) }, triggerBass() {}, triggerBreak() {},
  }
  try {
    await m.play()
    context.currentTime = 0.05
    m.tick()
    m.queuePattern('B')
    assert.equal(m.getSnapshot().queued, 'B')
    context.currentTime = 1.99
    m.tick()
    assert.equal(m.getSnapshot().pattern, 'A')
    context.currentTime = 2.04
    m.tick()
    assert.equal(m.getSnapshot().pattern, 'B')
    assert.equal(m.getSnapshot().sequenceStep, 0)
    m.queuePattern('A')
    times.length = 0
    context.currentTime = 8.01
    m.tick()
    assert.ok(times.length > 0)
    assert.ok(times.every(time => time >= context.currentTime))
    assert.equal(m.canUndo, false)
  } finally {
    m.stop()
  }
})

test('a discontinuous Link beat cancels pending events and realigns playback', async () => {
  const m = new DrumMachine()
  let beat = 3
  let cancellations = 0
  const context = { currentTime: 0, state: 'running', resume: async () => {},
    getOutputTimestamp: () => ({ contextTime: context.currentTime, performanceTime: 1000 }) }
  m.audio = {
    context, prepareDemoLoop() {}, stop() {}, cancelSequence() { cancellations++ },
    trigger() {}, triggerBass() {}, triggerBreak() {},
  }
  m.setBeatClock({ read: () => ({ beat, bpm: 120, performanceTime: 1000 }) })
  try {
    await m.play()
    beat = 23
    m.tick()
    assert.equal(cancellations, 1)
    context.currentTime = 0.45
    beat = 23.9
    m.tick()
    context.currentTime = 0.51
    beat = 24.02
    m.tick()
    assert.equal(m.getSnapshot().sequenceStep, 0)
  } finally {
    m.stop()
  }
})

for (const [voice, action] of [['bassA', 'seeded'], ['bassA', 'mutate'], ['break', 'seeded']]) {
  test(`${voice} ${action} audition is transient and applies exactly once`, () => {
    const m = new DrumMachine()
    const original = m.exportProject()
    const settings = { ...original.tracks.find(t => t.id === voice).generator, seed: 321 }
    m.previewGenerator('A', voice, settings, action)
    m.clearGeneratorPreview('A', voice)
    assert.equal(m.canUndo, false)
    assert.deepEqual(m.exportProject(), original)
    const candidate = m.previewGenerator('A', voice, settings, action)
    m.setMaster(58)
    assert.deepEqual(m.getSnapshot().generatorPreview, candidate)
    const before = m.exportProject()
    const direct = new DrumMachine(before)
    if (voice === 'break') direct.generateBreak('A', settings, voice, { varyIfUnchanged: true })
    else if (action === 'mutate') direct.mutateBass('A', voice, settings)
    else direct.generateBass('A', voice, settings)
    m.applyGeneratorPreview('A', voice)
    assert.equal(m.getSnapshot().generatorPreview, null)
    assert.deepEqual(m.exportProject(), direct.exportProject())
    m.restoreEdit('undo')
    assert.deepEqual(m.exportProject(), before)
  })
}

test('A/B comparison changes scheduled notes without changing the project or rerolling', async () => {
  const m = new DrumMachine()
  m.clearTrackSteps('A', 'bassA')
  const before = m.exportProject()
  const options = { ...before.tracks.find(t => t.id === 'bassA').generator, seed: 321, density: 100 }
  const events = []
  const context = { currentTime: 0, state: 'running', resume: async () => {} }
  m.audio = {
    context, prepareDemoLoop() {}, stop() {}, cancelSequence() {}, trigger() {}, triggerBreak() {},
    triggerBass(id, _tone, hit) { if (id === 'bassA') events.push(hit) },
  }
  try {
    const candidate = m.previewGenerator('A', 'bassA', options)
    assert.equal(candidate.changed, 16)
    await m.play()
    assert.equal(events.length, 1)
    m.compareGeneratorPreview('A', 'bassA', true)
    context.currentTime = 0.125
    m.tick()
    assert.equal(events.length, 1)
    m.compareGeneratorPreview('A', 'bassA', false)
    context.currentTime = 0.25
    m.tick()
    assert.equal(events.length, 2)
    assert.deepEqual(m.exportProject(), before)
    m.applyGeneratorPreview('A', 'bassA')
    const written = m.exportProject().patterns.A.tracks.find(t => t.id === 'bassA').steps
    assert.deepEqual(events, [written[0], written[2]])
  } finally {
    m.stop()
  }
})
