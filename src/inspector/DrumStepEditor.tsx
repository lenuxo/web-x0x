import { Diamond, Play, Plus, X } from 'lucide-react'
import { useState } from 'react'
import type { DrumMachine, PatternId, TrackId } from '../engine'
import { InspectorFeedback } from './controls'

const offsets = ['格首', '延后 ¼ 格', '延后 ½ 格', '延后 ¾ 格']

export default function DrumStepEditor({ engine, pattern, voice, index, positions, euclidean, onSelect }: {
  engine: DrumMachine
  pattern: PatternId
  voice: TrackId
  index: number | null
  positions: number[]
  euclidean: boolean
  onSelect: (step: number) => void
}) {
  const [error, setError] = useState<{ index: number; message: string }>()
  const step = index === null ? null : engine.getDrumStep(pattern, voice, index)
  const accented = (step?.velocity ?? 0) >= 0.9
  const override = euclidean && index !== null && step ? engine.getEuclideanAccentOverride(pattern, voice, index) : null
  const timing = step?.timing ?? { offset: 0, repeats: 1 }
  return <>
    {positions.length ? <>
      <label className="inspector-field">当前步进
        <select aria-label="当前步进" value={index ?? ''} onChange={(event) => onSelect(Number(event.currentTarget.value))}>
          <option value="" disabled>{euclidean ? '选择触发步' : '选择步进'}</option>
          {positions.map((position) => <option value={position} key={position}>第 {position + 1} 步</option>)}
        </select>
      </label>
      {index === null ? <p className="inspector-note">{euclidean ? '选择触发步后可调整重音和切分。' : '选择步进后可编辑鼓步。'}</p> : step ? <>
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
          }}><Diamond aria-hidden="true" />{euclidean ? `${override === null ? '自动' : '手工'} · ${accented ? '重音' : '轻音'}` : '重音'}</button>
          {euclidean && override !== null && <button className="button" type="button"
            onClick={() => engine.setEuclideanAccent(pattern, voice, index, null)}>此步恢复自动</button>}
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
  </>
}
