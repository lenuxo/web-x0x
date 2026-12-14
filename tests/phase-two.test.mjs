import assert from 'node:assert/strict'
import test from 'node:test'
import { DrumMachine } from '../dist/engine/drum-machine.js'

const sequence = (m, id = 'bassA', pattern = 'A') => m.exportProject().patterns[pattern].tracks.find(t => t.id === id)
const note = (pitch, slide = false, accent = false) => ({ kind: 'bass', note: pitch, slide, accent })
const original = { mode: 'original', rotation: 0, shift: 0 }

function phrase() {
  const m = new DrumMachine()
  m.clearTrackSteps('A', 'bassA')
  m.setStep('A', 'bassA', 15, note(36, true))
  m.setStep('A', 'bassA', 0, note(39, true, true))
  m.setStep('A', 'bassA', 1, note(41))
  m.setStep('A', 'bassA', 6, note(53))
  return m
}

test('drum locks restrict rotations, adjacent moves and parameter changes without partial edits', () => {
  const m = new DrumMachine()
  m.setTrackSequenceMode('A', 'kick', 'euclidean')
  m.setStepLock('A', 'kick', 4, 'landing', true)
  const before = m.exportProject()
  assert.throws(() => m.setStepLock('A', 'kick', 1, 'landing', true))
  assert.throws(() => m.setEuclidean('A', 'kick', { steps: 4 }), /第 5 步/)
  assert.throws(() => m.previewTrackRotation('A', 'kick', 1), /第 5 步/)
  assert.deepEqual(m.exportProject(), before)
  for (let i = 0; i < 20; i++) {
    assert.equal(m.mutateEuclidean('A', 'kick'), true)
    assert.ok(m.getEuclideanCycle('A', 'kick')[4])
    const match = m.compareTrackRotations('A', 'kick', 'snare', 'avoid')
    assert.ok(match.rotations.every(r => match.base[(20 - r) % 16]))
  }
  m.clearTrackSteps('A', 'kick')
  assert.equal(sequence(m, 'kick').locks, undefined)
  m.restoreEdit('undo')
  assert.deepEqual(sequence(m, 'kick').locks.landing, [4])
  m.clearStepLocks('A', 'kick')
  m.setEuclidean('A', 'kick', { steps: 1 })
  assert.equal(m.getDrumLayers('A', 'kick').length, 1)
})

test('layer preview uses the same written hits, manual timing and performance rules as scheduling', () => {
  const m = new DrumMachine()
  m.setTrackSequenceMode('A', 'kick', 'euclidean')
  m.setEuclidean('A', 'kick', { steps: 64, pulses: 2, mutation: [0,63], weakChance: 0, fillEvery: 1, fillRepeats: 4 })
  m.setEuclideanAccent('A', 'kick', 63, true)
  m.setDrumTiming('A', 'kick', 63, { offset: 2, repeats: 2 })
  const layers = m.getDrumLayers('A', 'kick')
  assert.ok(layers[32].base && !layers[32].mutated && layers[63].mutated && layers[63].manual)
  assert.equal(layers[0].event, null)
  assert.equal(layers[63].event.timing.repeats, 4)
  layers[63].event.timing.offset = 0
  m.setPatternLength('A',64)
  m.freezeDrumPattern('A', 'kick')
  assert.deepEqual(sequence(m,'kick').steps[63].timing, { offset: 2, repeats: 2 })
})

test('a locked slide destination preserves the wraparound group during generation and rejects blocked shifts', () => {
  const m = phrase()
  m.setStepLock('A', 'bassA', 0, 'group', true)
  const before = m.exportProject()
  const shift = { ...original, shift: 2 }
  assert.deepEqual(m.inspectBassLine('A', 'bassA', shift).conflicts, [0,1,15])
  assert.throws(() => m.setBassEuclideanPreview('A', 'bassA', shift), /保护/)
  assert.throws(() => m.rearrangeBassEuclidean('A', 'bassA', shift), /保护/)
  assert.deepEqual(m.compareBassKick('A','bassA','kick',original,'align').rotations, [0])
  const mutation = m.mutateBassRhythm('A','bassA',original)
  assert.ok(mutation)
  assert.ok(m.getEuclideanBassLine('A','bassA',{ ...original, mutation })[6] === null)
  const settings = { ...before.tracks.find(t => t.id === 'bassA').generator, density: 100, slide: 100 }
  m.previewGenerator('A','bassA',settings)
  const candidate = m.getGeneratorSteps('A','bassA')
  for (const i of [15,0,1]) assert.deepEqual(candidate[i], sequence(m).steps[i])
  assert.equal(candidate[14].slide, false)
  candidate[0].note = 80
  assert.deepEqual(m.exportProject(), before)
  m.applyGeneratorPreview('A','bassA')
  assert.equal(sequence(m).steps[0].note, 39)
  m.restoreEdit('undo')
  assert.deepEqual(m.exportProject(), before)
})

test('pitch and accent locks are independent, scoped, validated and survive export, copy and clear undo', () => {
  const m = phrase()
  m.setStepLock('A', 'bassA', 0, 'accent', true)
  m.setStepLock('A', 'bassA', 6, 'pitch', true)
  const before = m.exportProject()
  const settings = { ...before.tracks.find(t => t.id === 'bassA').generator, density: 100, accent: 0, slide: 0 }
  m.generateBass('A','bassA',settings)
  assert.equal(sequence(m).steps[0].accent, true)
  assert.equal(sequence(m).steps[6].note, 53)
  m.copyPattern('A','B')
  m.clearTrackSteps('A','bassA')
  assert.equal(sequence(m).locks, undefined)
  m.undoBass('A','bassA')
  assert.deepEqual(sequence(m).locks, sequence(m,'bassA','B').locks)
  m.setStep('A','bassA',6,null)
  assert.equal(sequence(m).locks.pitch, undefined)
  const saved = m.exportProject()
  assert.deepEqual(new DrumMachine(saved).exportProject(), saved)
  saved.patterns.A.tracks.find(t => t.id === 'bassA').locks.pitch = [6]
  assert.throws(() => new DrumMachine(saved), /保护/)
})

test('preview ownership, A/B switching and invalidation apply to all generation tools', () => {
  const m = phrase()
  m.setTrackSequenceMode('A','kick','euclidean')
  const before = m.exportProject()
  m.previewGenerator('A','break')
  m.previewTrackRotation('A','kick',1)
  assert.equal(m.getGeneratorSteps('A','break'),null)
  m.comparePreview('A','kick',true)
  assert.equal(m.getSnapshot().rotationPreview.original,true)
  m.setBassEuclideanPreview('A','bassA',{...original,shift:4})
  assert.equal(m.getSnapshot().rotationPreview,null)
  m.comparePreview('A','bassA',true)
  assert.equal(m.getSnapshot().bassPreview.original,true)
  assert.deepEqual(m.exportProject(),before)
  m.applyBassPreview('A','bassA')
  assert.equal(sequence(m).steps[4].note,39)
  m.restoreEdit('undo')
  assert.deepEqual(m.exportProject(),before)
  m.previewGenerator('A','bassA')
  m.setStepLock('A','bassA',0,'pitch',true)
  assert.throws(() => m.applyGeneratorPreview('A','bassA'),/重新试听/)
  m.setBassEuclideanPreview('A','bassA',original)
  m.setStep('A','bassA',0,note(50))
  assert.throws(() => m.applyBassPreview('A','bassA'),/重新试听/)
})

test('shortening a pattern preserves hidden notes and locks across generator commits', () => {
  const m = phrase()
  m.setPatternLength('A',64)
  m.setStep('A','bassA',63,note(43))
  m.setStepLock('A','bassA',63,'pitch',true)
  m.setPatternLength('A',32)
  m.previewGenerator('A','bassA')
  assert.equal(m.getGeneratorSteps('A','bassA').length,32)
  m.applyGeneratorPreview('A','bassA')
  m.setPatternLength('A',64)
  assert.deepEqual(sequence(m).steps[63],note(43))
  assert.deepEqual(sequence(m).locks.pitch,[63])
})
