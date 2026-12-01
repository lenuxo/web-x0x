import type { EuclideanParams } from '../engine'
import EditorCard from './EditorCard'
import { InspectorRange } from './controls'

export default function EuclideanPerformanceCard({ params, position, onChange }: {
  params: EuclideanParams
  position: number | null
  onChange: (changes: Partial<EuclideanParams>) => void
}) {
  const { fillEvery = 0, fillUnit = 'cycle', fillRepeats = 3, weakChance = 100 } = params
  const unit = fillUnit === 'cycle' ? '圈' : '小节'
  const span = fillUnit === 'cycle' ? params.steps : 16
  const count = position === null || !fillEvery ? null : Math.floor(position / span) % fillEvery + 1
  return <EditorCard title="乐句变化" detail={count === null ? undefined : `第 ${count} / ${fillEvery} ${unit}`}>
    <label className="inspector-field">条件过门
      <select value={fillEvery} onChange={event => onChange({ fillEvery: Number(event.currentTarget.value) })}>
        <option value={0}>关闭</option>
        {Array.from({ length: 16 }, (_, i) => i + 1).map(n => <option key={n} value={n}>每 {n} {unit}</option>)}
      </select>
    </label>
    {fillEvery > 0 && <div className="drum-step-fields">
      <label className="inspector-field">计数单位
        <select value={fillUnit} onChange={event => onChange({ fillUnit: event.currentTarget.value === 'bar' ? 'bar' : 'cycle' })}>
          <option value="cycle">本轨循环</option><option value="bar">小节（16 步）</option>
        </select>
      </label>
      <label className="inspector-field">末击连击
        <select value={fillRepeats} onChange={event => onChange({ fillRepeats: Number(event.currentTarget.value) })}>
          {[2, 3, 4].map(n => <option key={n} value={n}>{n} 次</option>)}
        </select>
      </label>
    </div>}
    <InspectorRange label="弱音触发概率" min={0} max={100} value={weakChance} display={`${weakChance}%`}
      onChange={weakChance => onChange({ weakChance })} />
    <p className="inspector-note">重音始终触发。弱音及其连击整组按概率播放。</p>
  </EditorCard>
}
