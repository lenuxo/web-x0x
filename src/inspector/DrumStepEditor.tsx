import { Diamond, Play, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { DrumMachine, PatternId, TrackId } from '../engine'
import { InspectorFeedback, InspectorHeading } from './controls'

const offsets = ['格首', '延后 ¼ 格', '延后 ½ 格', '延后 ¾ 格']

export default function DrumStepEditor({ engine, pattern, voice, index, positions, euclidean, onSelect }: {
  engine: DrumMachine
  pattern: PatternId
  voice: TrackId
  index: number
  positions: number[]
  euclidean: boolean
  onSelect: (step: number) => void
}) {
  const [error, setError] = useState<{ index: number; message: string }>()
  const step = positions.length ? engine.getDrumStep(pattern, voice, index) : null
  const accented = (step?.velocity ?? 0) >= 0.9
  const timing = step?.timing ?? { offset: 0, repeats: 1 }
  return <section className="step-editor drum-step-editor">
    <InspectorHeading scope={`Pattern ${pattern}`}>鼓步编辑</InspectorHeading>
    {positions.length ? <>
      <label className="inspector-field">当前步进
        <select aria-label="当前步进" value={index} onChange={(event) => onSelect(Number(event.currentTarget.value))}>
          {positions.map((position) => <option value={position} key={position}>第 {position + 1} 步</option>)}
        </select>
      </label>
      {step ? <>
        <div className="drum-step-fields">
          <label className="inspector-field">切分起音
            <select aria-label="切分起音" value={timing.offset} onChange={(event) =>
              engine.setDrumTiming(pattern, voice, index, { ...timing, offset: Number(event.currentTarget.value) })}>
              {offsets.map((label, offset) => <option value={offset} key={offset}>{label}</option>)}
            </select>
          </label>
          <label className="inspector-field">格内连击
            <select aria-label="格内连击" value={timing.repeats} onChange={(event) =>
              engine.setDrumTiming(pattern, voice, index, { ...timing, repeats: Number(event.currentTarget.value) })}>
              {[1, 2, 3, 4].map((repeats) => <option key={repeats} value={repeats}>{repeats} 次</option>)}
            </select>
          </label>
        </div>
        <div className="inspector-actions">
          <button className="button" type="button" aria-pressed={accented} onClick={() => {
            if (euclidean) engine.setEuclideanAccent(pattern, voice, index, !accented)
            else engine.setStep(pattern, voice, index, { ...step, velocity: accented ? 0.72 : 1 })
          }}><Diamond aria-hidden="true" />重音</button>
          <button className="button" type="button" onClick={async () => {
            setError(undefined)
            try { await engine.previewDrumStep(pattern, voice, index) }
            catch (reason) { setError({ index, message: reason instanceof Error ? reason.message : '无法试听此步' }) }
          }}><Play aria-hidden="true" />试听此步</button>
          {!euclidean && <button className="button" type="button" onClick={() => engine.setStep(pattern, voice, index, null)}>
            <X aria-hidden="true" />设为休止
          </button>}
        </div>
      </> : <div className="inspector-actions">
        <button className="button" type="button" onClick={() => engine.setStep(pattern, voice, index, { kind: 'drum', velocity: 0.72 })}>
          <Plus aria-hidden="true" />写入此步
        </button>
      </div>}
    </> : <p className="inspector-note">增加触发数后即可编辑鼓步。</p>}
    <InspectorFeedback message={error?.index === index ? error.message : ''} error />
  </section>
}
