import { Shuffle, Undo2, WandSparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { maxBassSeed, noteNames, scales } from '../engine'
import type { DrumMachine, PatternId, TrackConfig } from '../engine'
import { InspectorFeedback } from './controls'
import { useToolForm } from './toolDraft'
import EditorCard from './EditorCard'

const scaleNames = {
  minor: '小调', major: '大调', pentatonic: '小调五声', phrygian: '弗里几亚',
  harmonicMinor: '和声小调', dorian: '多利亚',
}
type NumberField = [name: string, label: string, min: number, max: number, value: number]

export default function BassGenerator({ engine, pattern, track }: {
  track: Extract<TrackConfig, { kind: 'bass' }>
  engine: DrumMachine
  pattern: PatternId
}) {
  const { form, saveDraft } = useToolForm()
  const seedInput = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState({ message: '', error: false })
  const bass = track.generator
  const articulation: NumberField[] = [
    ['density', '密度 %', 0, 100, bass.density], ['accent', '重音 %', 0, 100, bass.accent],
    ['slide', '滑音 %', 0, 100, bass.slide],
  ]

  return (
    <form ref={form} onInput={(event) => saveDraft(event.currentTarget)} className="editor-cards" onSubmit={(event) => {
      event.preventDefault()
      const entries = new FormData(event.currentTarget)
      const options = Object.fromEntries(Array.from(entries, ([key, value]) => [key, key === 'scale' ? value : Number(value)]))
      try {
        const submitter = (event.nativeEvent as SubmitEvent).submitter
        const action = submitter?.getAttribute('value')
        const output = action === 'mutate'
          ? engine.mutateBass(pattern, track.id, options)
          : engine.generateBass(pattern, track.id, options, { freshSeed: action === 'new' })
        if (seedInput.current) seedInput.current.value = String(output.seed)
        saveDraft(event.currentTarget)
        const message = action === 'mutate'
          ? (output.changed ? `已变异 ${output.changed} 步` : '本次变异未改动步进，可再试一次')
          : `已写入 ${output.count} 个音符（种子 ${output.seed}）`
        setResult({ message, error: false })
      } catch (error) {
        setResult({ message: error instanceof Error ? error.message : '生成失败', error: true })
      }
    }}>
      <EditorCard title="音高与音阶">
        <div className="editor-fields">
          <label>根音<select aria-label="根音" name="root" defaultValue={bass.root}>
            {noteNames.map((name, index) => <option key={name} value={index}>{name}</option>)}
          </select></label>
          <label>音阶<select aria-label="音阶" name="scale" defaultValue={bass.scale}>
            {scales.map((scale) => <option key={scale} value={scale}>{scaleNames[scale]}</option>)}
          </select></label>
          <label>基础八度<input type="number" name="baseOctave" min={1} max={3} defaultValue={bass.baseOctave} required /></label>
          <label>跨度（八度）<input type="number" name="octaves" min={1} max={3} defaultValue={bass.octaves} required /></label>
        </div>
      </EditorCard>
      <EditorCard title="节奏与发音" size="compact">
        {articulation.map(([name, label, min, max, value]) => (
          <label className="inspector-field" key={name}>{label}
            <input type="number" name={name} min={min} max={max} defaultValue={value} step="1" required />
          </label>
        ))}
      </EditorCard>
      <EditorCard title="生成贝斯线" size="wide" actions={<>
        <div className="inspector-actions">
          <button className="button confirm" type="submit" value="new"><WandSparkles aria-hidden="true" />新贝斯线</button>
          <button className="button" type="submit" value="seeded">按种子生成</button>
          <button className="button" type="submit" value="mutate"><Shuffle aria-hidden="true" />变异序列</button>
          <button className="button" type="button" disabled={!engine.canUndoBass(pattern, track.id)} onClick={() => {
            engine.undoBass(pattern, track.id)
            setResult({ message: '已恢复上次操作前的步进', error: false })
          }}><Undo2 aria-hidden="true" />撤销</button>
        </div>
        <InspectorFeedback {...result} />
      </>}>
        <label className="inspector-field">种子
          <input ref={seedInput} name="seed" type="number" min={0} max={maxBassSeed} defaultValue={bass.seed} required />
        </label>
        <p className="inspector-note">变异会尝试调整约四分之一的步进。</p>
      </EditorCard>
    </form>
  )
}
