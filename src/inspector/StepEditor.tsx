import { ArrowUpRight, CircleMinus, Diamond, Play, Plus } from 'lucide-react'
import { useState } from 'react'
import { bassNotes, breakBanks, noteName } from '../engine'
import type { BassStep, BreakBank, BreakStep, DrumMachine, PatternId, Step, TrackId } from '../engine'
import { InspectorFeedback } from './controls'

const repeats = [1, 2, 3, 4, 8, 16, 32]
const range = (length: number) => Array.from({ length }, (_, index) => index)

type StepEditorProps = {
  engine: DrumMachine
  pattern: PatternId
  voice: TrackId
  kind: 'bass' | 'break'
  index: number
  step: Step
}

function ToggleStep({ active, onClick }: { active: boolean; onClick: () => void }) {
  return <button className="button" onClick={onClick}>
    {active ? <CircleMinus aria-hidden="true" /> : <Plus aria-hidden="true" />}
    {active ? '设为休止' : '写入此步'}
  </button>
}

function BassFields({ bass, active, set, preview }: {
  bass: BassStep
  active: boolean
  set: (step: BassStep | null) => void
  preview: () => void
}) {
  return <>
    <label className="inspector-field">音符
      <select aria-label="音符" value={active ? bass.note : ''} onChange={(event) => set({ ...bass, note: Number(event.currentTarget.value) })}>
        <option value="" disabled>休止</option>
        {bassNotes.map((note) => <option key={note} value={note}>{noteName(note)}</option>)}
      </select>
    </label>
    <div className="inspector-actions">
      <button className="button" aria-pressed={bass.accent} onClick={() => set({ ...bass, accent: !bass.accent, accentOverride: !bass.accent })}>
        <Diamond aria-hidden="true" />重音
      </button>
      {bass.accentOverride !== undefined && <button className="button"
        onClick={() => set({ ...bass, accentOverride: undefined })}>解除重音覆盖</button>}
      <button className="button" aria-pressed={bass.slide} title="滑向相邻下一步的音符"
        onClick={() => set({ ...bass, slide: !bass.slide })}><ArrowUpRight aria-hidden="true" />滑音</button>
    </div>
    <div className="inspector-actions">
      <button className="button" onClick={preview}><Play aria-hidden="true" />试听音符</button>
      <ToggleStep active={active} onClick={() => set(active ? null : bass)} />
    </div>
  </>
}

function BreakFields({ chop, active, set, preview }: {
  chop: BreakStep
  active: boolean
  set: (step: BreakStep | null) => void
  preview: () => void
}) {
  const { stretch } = chop
  return <>
    <div className="step-fields">
      <label className="inspector-field">素材
        <select aria-label="步进素材" value={chop.bank ?? 'A'}
          onChange={(event) => set({ ...chop, bank: event.currentTarget.value as BreakBank })}>
          {breakBanks.map((item) => <option key={item}>{item}</option>)}
        </select>
      </label>
      <label className="inspector-field">切片
        <select aria-label="切片" value={active ? chop.slice : ''} onChange={(event) => set({ ...chop, slice: Number(event.currentTarget.value) })}>
          <option value="" disabled>休止</option>
          {range(8).map((slice) => <option key={slice} value={slice}>{slice + 1}</option>)}
        </select>
      </label>
      <label className="inspector-field">重复
        <select aria-label="重复" value={stretch ? 'stretch' : chop.rhythm ?? chop.repeats} onChange={(event) => {
          const value = event.currentTarget.value
          if (value === 'stretch') {
            set({ ...chop, repeats: 1, rhythm: undefined, stretch: { rate: 2, slots: 2, pitch: 0 } })
            return
          }
          const rhythm = value === 'push' || value === 'drag' ? value : undefined
          set({ ...chop, repeats: rhythm ? 2 : Number(value), rhythm, stretch: undefined })
        }}>
          <option value="stretch">拉伸</option>
          {repeats.map((count) => <option key={count} value={count}>{count} 次</option>)}
          <option value="push">Push 2×</option><option value="drag">Drag 2×</option>
        </select>
      </label>
    </div>
    {stretch && <div className="step-fields" role="group" aria-label="此步拉伸参数">
      {([['rate', '倍率', 2, 16], ['slots', '步数', 1, 16], ['pitch', '移调', -12, 12]] as const).map(([key, name, min, max]) => (
        <label className="inspector-field" key={key}>{name}
          <select aria-label={`拉伸${name}`} value={stretch[key]}
            onChange={(event) => set({ ...chop, stretch: { ...stretch, [key]: Number(event.currentTarget.value) } })}>
            {range(max - min + 1).map((offset) => <option key={offset} value={min + offset}>{min + offset}</option>)}
          </select>
        </label>
      ))}
    </div>}
    <div className="inspector-actions">
      <button className="button" onClick={preview}><Play aria-hidden="true" />试听此步</button>
      <ToggleStep active={active} onClick={() => set(active ? null : chop)} />
    </div>
  </>
}

export default function StepEditor({ engine, pattern, voice, kind, index, step }: StepEditorProps) {
  const [error, setError] = useState('')
  const bass = step?.kind === 'bass' ? step : { kind: 'bass', note: 36, accent: false, slide: false } as const
  const chop: BreakStep = step?.kind === 'break' ? step : { kind: 'break', slice: Math.floor(index / 2) % 8, repeats: 1 }
  const set = (value: BassStep | BreakStep | null) => engine.setStep(pattern, voice, index, value)

  async function preview(action: () => Promise<void>) {
    setError('')
    try {
      await action()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '无法试听')
    }
  }

  return <>
    {kind === 'break'
      ? <BreakFields chop={chop} active={step !== null} set={set} preview={() => void preview(() => engine.previewBreak(chop, voice))} />
      : <BassFields bass={bass} active={step !== null} set={set} preview={() => void preview(() => engine.previewBass(voice, bass))} />}
    <InspectorFeedback message={error} error />
  </>
}
