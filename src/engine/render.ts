import { DrumAudio } from './audio'
import { breakBanks } from './arrangement'
import { decodeBreak } from './instruments'
import { motionAt, neutral } from './live'
import type { Project } from './project'
import { scheduleTrack } from './scheduling'
import { nextCursor, songSteps, type Cursor } from './song'
import { encodeWav } from './wav'

export async function renderSong(project: Project, rate: 44100 | 48000, tail: number, signal?: AbortSignal) {
  const duration = 15 / project.tempo
  const steps = songSteps(project)
  if (!steps || !project.song) throw new Error('请先添加编曲段落')
  if (![44100, 48000].includes(rate) || !Number.isFinite(tail) || tail < 0 || tail > 5) throw new Error('导出参数无效')
  if (steps * duration > 300 || steps * project.tracks.length > 80000) throw new Error('请分段导出，单次最多 5 分钟、8 万个声部步进')
  signal?.throwIfAborted()
  const context = new OfflineAudioContext(2, Math.ceil((steps * duration + tail) * rate), rate)
  const audio = new DrumAudio(project, context)
  for (const track of project.tracks) {
    if (track.kind !== 'break') continue
    for (const bank of breakBanks) {
      const sample = bank === 'A' ? track.sample : track.sampleB
      if (sample) audio.setBreakBuffer(track.id, bank, await decodeBreak(context, sample))
      signal?.throwIfAborted()
    }
  }
  let cursor: Cursor | null = { row: 0, position: 0 }
  for (let i = 0; cursor; i++) {
    if (i && i % 128 === 0) await new Promise(resolve => setTimeout(resolve, 0))
    signal?.throwIfAborted()
    const { row, position } = cursor
    const section = project.song.sections[row]
    const pattern = project.patterns[section.pattern]
    const scene = section.scene
    if (!position) audio.mix(project, !i, i * duration, scene)
    for (const [index, track] of pattern.tracks.entries()) {
      const motion = scene ? motionAt(scene.live, track.id, position) : neutral
      scheduleTrack({ steps: track.steps, seed: project.song.seed, motion }, audio, project.tracks[index],
        track, position % pattern.length, pattern.length, i * duration, duration, position, section.pattern)
    }
    cursor = nextCursor(project, cursor, false)
  }
  const result = await context.startRendering()
  signal?.throwIfAborted()
  return encodeWav([[result.getChannelData(0), result.getChannelData(1)]], rate)
}
