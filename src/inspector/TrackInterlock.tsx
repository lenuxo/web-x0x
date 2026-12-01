import { ChevronLeft, ChevronRight, Play, Square } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { InterlockGoal } from '../engine'
import EditorCard from './EditorCard'
import type { ToolContext } from './tools'

export default function TrackInterlock({ engine, track, pattern, sequence, visible }: ToolContext) {
  const others = engine.listVoices().filter(({ id }) => id !== track.id)
  const [choice, setChoice] = useState('')
  const [goal, setGoal] = useState<InterlockGoal>('avoid')
  const [candidate, setCandidate] = useState(0)
  const [page, setPage] = useState(0)
  const [message, setMessage] = useState('')
  const reference = others.find(({ id }) => id === choice) ?? others[0]
  const referenceId = reference?.id
  const { rotationPreview, pattern: playing } = engine.getSnapshot()
  const result = referenceId ? engine.compareTrackRotations(pattern, track.id, referenceId, goal) : null
  const previewing = rotationPreview?.pattern === pattern && rotationPreview.voice === track.id
  const cancel = () => engine.clearRotationPreview(pattern, track.id)
  useEffect(() => {
    if (visible) return () => engine.clearRotationPreview(pattern, track.id)
  }, [visible, engine, pattern, track.id])

  if (!result || !sequence.euclidean) return <div className="editor-cards"><EditorCard title="轨道配合">
    <p className="inspector-note">添加另一声部后即可比较落点。</p>
  </EditorCard></div>
  const { rotations, period, base } = result
  const index = candidate % rotations.length
  const rotation = rotations[index]
  const start = Math.min(page, Math.floor((period - 1) / 16)) * 16
  const slots = Array.from({ length: Math.min(16, period - start) }, (_, i) => start + i)
  const ready = base.some(Boolean) && result.reference.some(Boolean)
  const targetHit = (slot: number) => base[(slot + base.length - rotation) % base.length]
  const referenceHit = (slot: number) => result.reference[slot % result.reference.length]
  function changeSource() {
    cancel()
    setMessage('')
    setCandidate(0)
    setPage(0)
  }
  function move(direction: number) {
    const next = (index + direction + rotations.length) % rotations.length
    setCandidate(next)
    setMessage('')
    if (previewing) engine.previewTrackRotation(pattern, track.id, rotations[next])
  }
  async function audition() {
    setMessage('')
    if (previewing) return cancel()
    try {
      engine.previewTrackRotation(pattern, track.id, rotation)
      await engine.play()
    } catch (error) {
      cancel()
      setMessage(error instanceof Error ? error.message : '无法试听')
    }
  }
  return <div className="editor-cards">
    <EditorCard title="轨道配合">
      <label className="inspector-field">参照声部
        <select value={referenceId} onChange={event => { changeSource(); setChoice(event.currentTarget.value) }}>
          {others.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
        </select>
      </label>
      <div className="inspector-actions">{(['avoid', 'align'] as const).map(value =>
        <button key={value} className="button" aria-pressed={goal === value} onClick={() => {
          if (value !== goal) { changeSource(); setGoal(value) }
        }}>{value === 'avoid' ? '错开' : '贴合'}</button>)}</div>
      <p className="inspector-note">{ready ? `在 ${period} 步共同周期内，寻找同格触发${goal === 'avoid' ? '最少' : '最多'}的旋转。`
        : base.some(Boolean) ? '参照声部没有触发，请选择其他声部。' : '先在步进编排中增加触发数。'}</p>
    </EditorCard>
    {ready && <EditorCard title="双轨落点" size="wide" detail={`重合 ${result.current} → ${result.best} 次`}>
      {[{ label: '参照', hit: referenceHit }, { label: '候选', hit: targetHit }].map(({ label, hit }) =>
        <div className="interlock-row" key={label}><span>{label}</span><div className="interlock-strip" role="img"
          aria-label={`${label}触发步：${slots.filter(hit).map(slot => slot + 1).join('、') || '无'}`}>
          {slots.map(slot => <i key={slot} data-hit={hit(slot)} data-both={referenceHit(slot) && targetHit(slot)} />)}
        </div></div>)}
      <div className="inspector-actions">
        <button className="button" aria-label="上一段落点" disabled={!start} onClick={() => setPage(start / 16 - 1)}><ChevronLeft /></button>
        <span>第 {start + 1}–{start + slots.length} 步 / {period}</span>
        <button className="button" aria-label="下一段落点" disabled={start + slots.length >= period} onClick={() => setPage(start / 16 + 1)}><ChevronRight /></button>
      </div>
    </EditorCard>}
    {ready && <EditorCard title="候选旋转" detail={`+${rotation} 步`} actions={<div className="inspector-actions">
      <button className="button" onClick={() => void audition()}>{previewing ? <Square /> : <Play />}{previewing ? '结束试听' : '随鼓试听'}</button>
      <button className="button confirm" disabled={sequence.euclidean.rotation === rotation} onClick={() => {
        engine.setEuclidean(pattern, track.id, { rotation })
        setCandidate(0)
        setMessage(`已写入 Pattern ${pattern} · 旋转 +${rotation}`)
      }}>应用旋转</button>
    </div>}>
      <div className="inspector-actions">
        <button className="button" aria-label="上一候选" disabled={rotations.length < 2} onClick={() => move(-1)}><ChevronLeft /></button>
        <span>候选 {index + 1} / {rotations.length}</span>
        <button className="button" aria-label="下一候选" disabled={rotations.length < 2} onClick={() => move(1)}><ChevronRight /></button>
      </div>
      <p className="inspector-note" role="status">{message || (previewing && playing !== pattern ? `等待 Pattern ${pattern} 播放` :
        rotation === sequence.euclidean.rotation ? '当前旋转已达到所选目标。' : `当前旋转 +${sequence.euclidean.rotation} 步`)}</p>
    </EditorCard>}
  </div>
}
