import { Diamond } from 'lucide-react'
import type { CSSProperties } from 'react'
import { maxCluster, maxEuclideanSteps } from './engine'
import type { EuclideanParams } from './engine'
import { InspectorRange } from './inspector/controls'
import EditorCard from './inspector/EditorCard'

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
  onSelect: (step: number, trigger: HTMLButtonElement) => void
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
    style={style} onClick={(event) => {
      onSelect(step, event.currentTarget)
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

export default function EuclideanEditor({ params, cycle, playhead, accents, onAccent, selected, selectionMode, onSelect, onChange, overrideCount, onReset }: Preview & {
  overrideCount: number
  onReset: () => void
  onChange: (params: Partial<EuclideanParams>) => void
}) {
  const fields = [
    { key: 'steps', label: '循环步数', min: 1, max: maxEuclideanSteps },
    { key: 'pulses', label: '触发数', min: 0, max: params.steps },
    { key: 'rotation', label: '旋转', min: 0, max: params.steps - 1 },
  ] as const

  return <>
    <EditorCard title="循环预览" detail={`E(${params.pulses}, ${params.steps})`}>
      <CyclePreview cycle={cycle} playhead={playhead} params={params} accents={accents} onAccent={onAccent}
        selected={selected} selectionMode={selectionMode} onSelect={onSelect} />
      <p className="inspector-note">{selectionMode ? '点按触发步进行单步编辑。' : '点按触发步切换重音。'}</p>
    </EditorCard>
    <EditorCard title="节奏骨架" actions={<div className="inspector-actions" role="group" aria-label="欧几里得预设">
      {presets.map(({ label, steps, pulses }) => (
        <button className="button mode" key={label} aria-label={`${label} ${pulses}/${steps}`}
          onClick={() => onChange({ steps, pulses, rotation: 0 })}>{label}</button>
      ))}
    </div>}>
      {fields.map(({ key, label, min, max }) => (
        <InspectorRange key={key} label={label} min={min} max={max} value={params[key]}
          display={`${key === 'rotation' ? '+' : ''}${params[key]}`} onChange={(value) => onChange({ [key]: value })} />
      ))}
      <InspectorRange label="句尾聚集" min={0} max={maxCluster(params.steps, params.pulses)}
        value={params.cluster ?? 0} display={params.cluster ? `让出 ${params.cluster} 格` : '均匀'}
        onChange={(cluster) => onChange({ cluster })} />
    </EditorCard>
    <EditorCard title="重音" detail={`实际 ${accents.length} / ${params.pulses} 击`}
      actions={<button className="button" type="button" disabled={!overrideCount} onClick={onReset}>
        恢复全部自动{overrideCount > 0 && `（${overrideCount}）`}
      </button>}>
      <InspectorRange label="自动重音数" min={0} max={params.pulses} value={params.accentCount ?? 0}
        display={`${params.accentCount ?? 0} 击`} onChange={(accentCount) => onChange({ accentCount })} />
      <InspectorRange label="重音偏移" min={0} max={Math.max(0, params.pulses - 1)} value={params.accentRotation ?? 0}
        display={`+${params.accentRotation ?? 0} 击`} onChange={(accentRotation) => onChange({ accentRotation })} />
      <p className="inspector-note">偏移一击会将重音移到下一次敲击。手工指定的轻重优先。</p>
    </EditorCard>
  </>
}
