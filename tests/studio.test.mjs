import test from 'node:test'
import assert from 'node:assert/strict'
import { DrumMachine, emptySong, songSteps, encodeWav, initialPerformance, initialVoice } from '../dist/engine/drum-machine.js'

function createStudio(loop = false) {
  const m = new DrumMachine()
  m.setTempo(120)
  m.rename('现场')
  m.setMix('kick', { pan: -50, send: 40, level: 90 })
  m.setPerformance({ ...initialPerformance, x: 75, voices: { kick: { ...initialVoice, amount: 25 } } })
  const scene = m.snapshotScene()
  m.setMix('kick', { pan: 20 })
  m.resetPerformance()
  m.setSong({ ...emptySong, loop, sections: [{ pattern: 'A', repeats: 2, scene }, { pattern: 'B', repeats: 1 }] })
  const context = { currentTime: 0, state: 'running', resume: async () => {} }
  const mixes = []
  m.audio = {
    context, prepareDemoLoop(){}, stop(){}, cancelSequence(){}, clearBreakBuffers(){},
    trigger(){}, triggerBass(){}, triggerBreak(){},
    mix(project, initial, at, scene){ mixes.push([at, scene?.mixes.kick?.pan]) },
  }
  function until(end) {
    while (context.currentTime < end) {
      context.currentTime = Math.min(end, context.currentTime + 0.011)
      m.tick()
    }
    return m.getSnapshot()
  }
  return { m, until, mixes }
}

test('song scenes round-trip without aliasing controls and invalid files fail atomically', () => {
  const { m } = createStudio()
  const project = m.exportProject()
  assert.equal(songSteps(project), 48)
  const scene = project.song.sections[0].scene
  assert.equal(scene.live.x, 75)
  assert.equal(scene.mixes.kick.pan, -50)
  assert.equal(m.snapshotScene().mixes.kick.pan, 20)
  const host = new DrumMachine()
  host.loadProject(JSON.parse(JSON.stringify(project)))
  assert.deepEqual(host.exportProject(), project)
  for (const mutate of [
    p => p.song.sections[0].repeats = 0,
    p => p.song.sections[1].pattern = 'unknown',
    p => p.song.sections[0].scene.mixes.kick.send = 101,
    p => p.song.sections[0].scene.live.voices.kick.bypass = 'no',
    p => p.tracks[0].mix.pan = -101,
  ]) {
    const invalid = structuredClone(project)
    mutate(invalid)
    assert.throws(() => host.loadProject(invalid))
    assert.deepEqual(host.exportProject(), project)
  }
  host.removeTrack('kick')
  const saved = host.exportProject().song.sections[0].scene
  assert.equal(saved.mixes.kick, undefined)
  assert.equal(saved.live.voices.kick, undefined)
})

test('repeats preserve sequence phase, stop restores selection and playback never edits the song', async t => {
  const { m, until } = createStudio()
  t.after(() => m.stop())
  const before = m.exportProject()
  const revision = m.getSnapshot().revision
  await m.playSong()
  assert.equal(until(2.04).sequenceStep, 16)
  assert.equal(until(4.04).pattern, 'B')
  assert.equal(until(6.01).songRow, 1)
  assert.equal(until(6.05).songRow, null)
  assert.equal(m.getSnapshot().pattern, 'A')
  assert.equal(m.getSnapshot().revision, revision)
  assert.deepEqual(m.exportProject(), before)
})

test('cancel a buffered jump, restore scene mix and keep scheduled transitions across master changes', async t => {
  const { m, until, mixes } = createStudio()
  t.after(() => m.stop())
  await m.playSong()
  until(1.96)
  m.queueSection(1)
  assert.deepEqual(mixes.at(-1), [2.025, undefined])
  m.queueSection(null)
  assert.deepEqual(mixes.at(-1), [2.025, -50])
  assert.equal(until(2.05).songRow, 0)
  until(3.96)
  m.setMaster(72)
  assert.equal(mixes.at(-2)[1], -50)
  assert.deepEqual(mixes.at(-1), [4.025, undefined])
  assert.equal(until(4.06).songRow, 1)
  until(5.98)
  m.queueSection(0)
  assert.equal(until(6.05).songRow, 0)
  assert.equal(m.getSnapshot().jump, null)
})

test('loop plays from row zero after final section, queued jumps land on bar boundaries', async t => {
  const { m, until } = createStudio(true)
  t.after(() => m.stop())
  await m.playSong()
  until(0.5)
  m.queueSection(1)
  assert.equal(until(2).songRow, 0)
  assert.equal(until(2.05).songRow, 1)
  assert.equal(until(4.05).songRow, 0)
})

test('WAV header, stereo interleave and saturation across blocks', async () => {
  const f = (...values) => Float32Array.from(values)
  const { blob, frames, peak } = encodeWav([[f(-2, 0), f(1, .5)], [f(0), f(-.5)]], 48000)
  const wav = Buffer.from(await blob.arrayBuffer())
  assert.equal(frames, 3)
  assert.equal(peak, 1)
  assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wav.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(wav.readUInt32LE(4), wav.length - 8)
  assert.equal(wav.readUInt16LE(22), 2)
  assert.equal(wav.readUInt32LE(24), 48000)
  assert.equal(wav.readUInt32LE(40), frames * 4)
  assert.deepEqual(Array.from({ length: 6 }, (_, i) => wav.readInt16LE(44 + i*2)), [-32768,32767,0,16384,0,-16384])
  assert.throws(() => encodeWav([], 44100))
  assert.throws(() => encodeWav([[f(1), f()]], 44100))
})

test('offline rendering rejects empty, cancelled or oversized arrangements before allocating audio', async () => {
  const { m } = createStudio()
  await assert.rejects(m.renderSong(44100, 0, AbortSignal.abort()), { name: 'AbortError' })
  m.setSong({ ...emptySong, sections: Array(10).fill({ pattern: 'A', repeats: 32 }) })
  await assert.rejects(m.renderSong(48000, 1), /分段/)
  m.setSong(emptySong)
  await assert.rejects(m.renderSong(44100, 0), /段落/)
})
