import { Dices, RotateCcw } from 'lucide-react'
import { macroRepeats, type EuclideanParams } from '../engine'
import EditorCard from './EditorCard'
import { InspectorRange } from './controls'

export default function DrumVariationCards({ params, mutate, onChange }: {
  params: EuclideanParams
  mutate: () => void
  onChange: (changes: Partial<EuclideanParams>) => void
}) {
  const amount = params.fillMacro ?? 0
  const movable = params.pulses > 0 && params.pulses < params.steps
  return <>
    <EditorCard title="局部变异" actions={<div className="inspector-actions">
      <button className="button" disabled={!movable} onClick={mutate}><Dices />移动一击</button>
      <button className="button" disabled={!params.mutation} onClick={() => onChange({ mutation: undefined })}>
        <RotateCcw />恢复骨架
      </button>
    </div>}>
      <p className="inspector-note">{movable
        ? '随机将一击移到相邻空格。再次点击会从当前变体继续。'
        : '至少需要一次触发和一个空格。'}</p>
      {params.mutation && <p className="inspector-note">调整步数、触发数或句尾聚集会重建骨架。</p>}
    </EditorCard>
    <EditorCard title="演奏宏" actions={<button className="button" disabled={!amount} onClick={() => onChange({ fillMacro: 0 })}>
      <RotateCcw />宏归零
    </button>}>
      <InspectorRange label="过门强度" min={0} max={100} value={amount} display={`${amount}%`}
        onChange={fillMacro => onChange({ fillMacro })} />
      <p className="inspector-note">{amount
        ? `向句尾聚集，每圈末击至少 ${macroRepeats(amount)} 连击。归零可回到当前乐句。`
        : '提高强度，使敲击向句尾聚集并加强末击连击。'}</p>
    </EditorCard>
  </>
}
