import { Diamond } from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'
import { maxEuclideanSteps } from './engine'
import type { EuclideanParams, SequenceMode } from './engine'
import { InspectorRange } from './inspector/controls'

const presets = [
  { label: '四拍底鼓', steps: 16, pulses: 4 },
  { label: '三击打击乐', steps: 8, pulses: 3 },
  { label: '错位闭镲', steps: 13, pulses: 5 },
]

type Preview = {
  cycle: boolean[]
  playhead: number | null
  params: EuclideanParams
  accents: number[]
  selected?: number
  selectionMode: boolean
  onSelect: (step: number) => void
  onAccent: (step: number, accented: boolean) => void
}
type StepProps = Pick<Preview, 'playhead' | 'accents' | 'onAccent' | 'selected' | 'selectionMode' | 'onSelect'>

function EuclideanStep({ step, pulse, playhead, accents, onAccent, selected, selectionMode, onSelect, name, numbered, style }: StepProps & {
  step: number
  pulse: boolean
  name?: string
  numbered?: boolean
  style?: CSSProperties
}) {
  const number = String(step + 1).padStart(2, '0')
  const current = step === playhead
  if (!pulse) return <span className="euclidean-step" data-current={current} aria-hidden="true" style={style}>
    {numbered && number}
  </span>

  const accented = accents.includes(step)
  const action = selectionMode ? '选步' : '重音'
  const label = `${name ? `${name} ` : ''}第 ${step + 1} 步${action}`
  return <button className="euclidean-step" type="button" data-pulse="true" data-accent={accented} data-current={current}
    aria-label={label} aria-pressed={selectionMode ? selected === step : accented} data-cursor={selected === step || undefined}
    title={`第 ${step + 1} 步 · ${selectionMode ? '选步' : accented ? '取消重音' : '设置重音'}`}
    style={style} onClick={() => {
      onSelect(step)
      if (!selectionMode) onAccent(step, !accented)
    }}>
    {numbered && number}
    {accented && <Diamond size={8} fill="currentColor" aria-hidden="true" />}
  </button>
}

export function EuclideanTrackRow({ cycle, params, name, ...stepProps }: Preview & { name: string }) {
  return (
    <div className="euclidean-track-row" role="group" aria-label={`${name}欧几里得循环`}
      style={{ '--euclidean-steps': cycle.length } as CSSProperties}>
      <div className="euclidean-strip">
        {cycle.map((pulse, step) => <EuclideanStep key={step} pulse={pulse} step={step} name={name} {...stepProps} />)}
      </div>
      <span className="euclidean-track-value">{params.pulses}/{params.steps} <span>+{params.rotation}</span></span>
      <LinearCycle cycle={cycle} name={name} {...stepProps} />
    </div>
  )
}

function LinearCycle({ cycle, name, ...stepProps }: StepProps & { cycle: boolean[]; name?: string }) {
  return <div className="euclidean-linear">
    {cycle.map((pulse, step) => <EuclideanStep key={step} pulse={pulse} step={step} name={name} numbered {...stepProps} />)}
  </div>
}

function CyclePreview({ cycle, params, ...stepProps }: Preview) {
  return (
    <div className="euclidean-preview" data-short={cycle.length <= 16} role="group" aria-label="欧几里得预览">
      <div className="euclidean-ring">
        <div className="euclidean-center" aria-hidden="true">
          <strong>{params.pulses}/{params.steps}</strong>
          <small>{stepProps.playhead === null ? `旋转 +${params.rotation}` : `第 ${stepProps.playhead + 1} 步`}</small>
        </div>
        {cycle.map((pulse, step) => <EuclideanStep key={step} pulse={pulse} step={step} {...stepProps}
          style={{ '--angle': `${step * 360 / cycle.length}deg` } as CSSProperties} />)}
      </div>
      <LinearCycle cycle={cycle} {...stepProps} />
    </div>
  )
}

export default function EuclideanEditor({ mode, params, cycle, playhead, accents, onAccent, selected, selectionMode, onSelect, stepEditor, onMode, onChange }: Preview & {
  mode: SequenceMode
  stepEditor: ReactNode
  onMode: (mode: SequenceMode) => void
  onChange: (params: Partial<EuclideanParams>) => void
}) {
  const fields = [
    { key: 'steps', label: '循环步数', min: 1, max: maxEuclideanSteps },
    { key: 'pulses', label: '触发数', min: 0, max: params.steps },
    { key: 'rotation', label: '旋转', min: 0, max: params.steps - 1 },
  ] as const

  return (
    <div className="euclidean-editor">
      <div className="euclidean-modes" role="group" aria-label="编排模式">
        <button className="button" aria-pressed={mode === 'step'} onClick={() => onMode('step')}>手写</button>
        <button className="button" aria-pressed={mode === 'euclidean'} onClick={() => onMode('euclidean')}>欧几里得</button>
      </div>
      {stepEditor}
      {mode === 'euclidean' && (
        <>
          <CyclePreview cycle={cycle} playhead={playhead} params={params} accents={accents} onAccent={onAccent}
            selected={selected} selectionMode={selectionMode} onSelect={onSelect} />
          <p className="inspector-note">{selectionMode ? '点按触发步进行单步编辑。' : '点按触发步切换重音。'}</p>
          <div className="euclidean-parameters">
            {fields.map(({ key, label, min, max }) => (
              <InspectorRange key={key} label={label} min={min} max={max} value={params[key]}
                display={`${key === 'rotation' ? '+' : ''}${params[key]}`} onChange={(value) => onChange({ [key]: value })} />
            ))}
          </div>
          <div className="euclidean-presets" role="group" aria-label="欧几里得预设">
            {presets.map(({ label, steps, pulses }) => (
              <button className="button" key={label} aria-label={`${label} ${pulses}/${steps}`}
                onClick={() => onChange({ steps, pulses, rotation: 0 })}>{label}</button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
