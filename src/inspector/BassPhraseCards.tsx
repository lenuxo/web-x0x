import { Dices, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import { noteName, type BassRearrangement, type BassStep, type Step } from '../engine'
import EditorCard from './EditorCard'
import { InspectorRange } from './controls'

export default function BassPhraseCards({ draft, source, line, update, mutate }: {
  draft: BassRearrangement
  source: Step[]
  line: (BassStep | null)[]
  update: (changes: Partial<BassRearrangement>) => void
  mutate: () => void
}) {
  const [selected, setSelected] = useState(0)
  const notes = source.flatMap((note, slot) => note?.kind === 'bass' ? [{ note, slot }] : [])
  const target = notes.find(item => item.slot === selected) ?? notes[0]
  const heads = line.filter((note, i) => note && !line[(i + line.length - 1) % line.length]?.slide).length
  const accents = draft.accents
  const movable = notes.length > 0 && notes.length < line.length
  const manual = target && (draft.overrides?.[target.slot] === undefined
    ? target.note.accentOverride : draft.overrides[target.slot])
  return <>
    <EditorCard title="局部节奏变异" actions={<div className="inspector-actions">
      <button className="button" disabled={!movable || draft.mode === 'notes'} onClick={mutate}><Dices />移动一组</button>
      <button className="button" disabled={!draft.mutation} onClick={() => update({ mutation: undefined })}><RotateCcw />恢复落点</button>
    </div>}>
      <p className="inspector-note">{!movable ? '需要至少一个空格才能移动。' : draft.mode === 'notes'
        ? '选择「保护滑音组」或「保留原句节奏」后可移动一组。' : '将一个独立音或整组滑音移到相邻空格，可连续变异。'}</p>
    </EditorCard>
    <EditorCard title="嵌套重音" detail={`${heads} 个独立起音`}>
      <label className="inspector-field">重音方式<select aria-label="重音方式" value={accents ? 'nested' : 'source'} onChange={event =>
        update({ accents: event.currentTarget.value === 'nested' ? { count: Math.min(1, heads), rotation: 0 } : undefined })}>
        <option value="source">保留原句重音</option><option value="nested">按独立起音分配</option>
      </select></label>
      {accents && <>
        <InspectorRange label="自动重音数" min={0} max={heads} value={Math.min(heads, accents.count)}
          display={`${Math.min(heads, accents.count)} 击`} onChange={count => update({ accents: { ...accents, count } })} />
        <InspectorRange label="重音偏移" min={0} max={Math.max(0, heads - 1)} value={accents.rotation % (heads || 1)}
          display={`+${accents.rotation % (heads || 1)} 击`} onChange={rotation => update({ accents: { ...accents, rotation } })} />
        {!heads && <p className="inspector-note">整圈连续滑音，只使用手工重音。</p>}
      </>}
    </EditorCard>
    {target && <EditorCard title="手工重音">
      <label className="inspector-field">原句音符<select aria-label="原句音符" value={target.slot} onChange={event => setSelected(Number(event.currentTarget.value))}>
        {notes.map(({ note, slot }) => <option key={slot} value={slot}>第 {slot + 1} 步 · {noteName(note.note)}</option>)}
      </select></label>
      <label className="inspector-field">重音覆盖<select aria-label="重音覆盖" value={manual == null ? 'auto' : manual ? 'strong' : 'weak'}
        onChange={event => {
          const choice = event.currentTarget.value
          update({ overrides: { ...draft.overrides, [target.slot]: choice === 'auto' ? null : choice === 'strong' } })
        }}>
        <option value="auto">跟随重音方式</option><option value="strong">强制重音</option><option value="weak">强制轻音</option>
      </select></label>
      <p className="inspector-note">覆盖跟随音符移动，也可以强调滑入的目标音。</p>
    </EditorCard>}
  </>
}
