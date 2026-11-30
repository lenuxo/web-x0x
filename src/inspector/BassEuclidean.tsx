import { ArrowUpRight, Diamond, Play, Shuffle, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import { noteName } from '../engine'
import type { DrumMachine, Pattern, PatternId, TrackId } from '../engine'
import { InspectorFeedback, InspectorRange } from './controls'
import { useToolNumber } from './toolDraft'
import EditorCard from './EditorCard'

export default function BassEuclidean({ active, engine, pattern, voice, sequence }: {
  active: boolean
  engine: DrumMachine
  pattern: PatternId
  voice: TrackId
  sequence: Pattern['tracks'][number]
}) {
  const [rotation, setRotation] = useToolNumber('rotation', 0)
  const [feedback, setFeedback] = useState({ message: '', error: false })
  const unrotated = engine.getEuclideanBassLine(pattern, voice)
  const length = unrotated.length
  const offset = rotation % length
  const line = offset === 0 ? unrotated : engine.getEuclideanBassLine(pattern, voice, offset)
  const notes = line.flatMap((step, index) => step ? [{ step, index }] : [])
  const sourceSlides = sequence.steps.slice(0, length).filter((step) => step?.kind === 'bass' && step.slide).length
  const dropped = sourceSlides - notes.filter(({ step }) => step.slide).length
  const { bassPreview, status, pattern: playingPattern, step: playhead } = engine.getSnapshot()
  const previewing = bassPreview?.pattern === pattern && bassPreview.voice === voice
  const heard = previewing && playingPattern === pattern && status === 'playing' ? playhead : null

  useEffect(() => {
    if (!active) return
    return () => engine.clearBassEuclideanPreview(pattern, voice)
  }, [active, engine, pattern, voice])

  async function togglePreview() {
    setFeedback({ message: '', error: false })
    if (previewing) {
      engine.clearBassEuclideanPreview(pattern, voice)
      return
    }
    try {
      engine.setBassEuclideanPreview(pattern, voice, offset)
      if (status !== 'playing') await engine.play()
    } catch (error) {
      engine.clearBassEuclideanPreview(pattern, voice)
      setFeedback({ message: error instanceof Error ? error.message : '无法试听', error: true })
    }
  }

  return <div className="editor-cards">
    <EditorCard title="重排预览" size="wide" detail={notes.length ? `E(${notes.length}, ${length})` : undefined}>
      {notes.length ? <>
        <ul className="bass-euclidean-notes" aria-label="重排后的音符和步号" tabIndex={notes.length > 16 ? 0 : undefined}>
          {notes.map(({ step, index }) => <li key={index} data-current={heard === index}>
            <span className="bass-euclidean-step">{String(index + 1).padStart(2, '0')}</span>
            <strong>{noteName(step.note)}</strong>
            {step.accent && <Diamond size={9} aria-label="重音" />}
            {step.slide && <ArrowUpRight size={10} aria-label="滑音" />}
          </li>)}
        </ul>
        {dropped > 0 && <p className="inspector-note">{dropped} 个滑音在重排后缺少相邻音，写入时会取消。</p>}
      </> : <p className="inspector-note">当前 Pattern 还没有贝斯音符。先在「编排」写入音符，或用 TB-3PO 生成一条贝斯线。</p>}
    </EditorCard>
    {notes.length > 0 && <EditorCard title="旋转与应用" actions={<>
      <div className="inspector-actions">
        <button className="button" type="button" onClick={() => void togglePreview()}>
          {previewing ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
          {previewing ? '结束试听' : '随鼓试听'}
        </button>
        <button className="button confirm" type="button" onClick={() => {
          const { changed } = engine.rearrangeBassEuclidean(pattern, voice, offset)
          setFeedback({ message: changed ? `已重排 Pattern ${pattern} 的 ${notes.length} 个音符` : '当前贝斯线已是此排布', error: false })
        }}><Shuffle aria-hidden="true" />写入重排</button>
      </div>
      <InspectorFeedback {...feedback} />
    </>}>
      <InspectorRange label="旋转" min={0} max={length - 1} value={offset} display={`+${offset}`}
        onChange={(value) => {
          setRotation(value)
          setFeedback({ message: '', error: false })
          if (previewing) engine.setBassEuclideanPreview(pattern, voice, value)
        }} />
      {previewing && playingPattern !== pattern && <p className="inspector-note">随 Pattern {pattern} 播放时试听。</p>}
    </EditorCard>}
  </div>
}
