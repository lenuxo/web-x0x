import { Shuffle, Undo2, WandSparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { maxBassSeed, noteNames, scales } from '../engine'
import type { DrumMachine, PatternId, TrackConfig } from '../engine'
import { InspectorFeedback } from './controls'
import { useToolForm } from './toolDraft'
import GeneratorAudition from './GeneratorAudition'
import EditorCard from './EditorCard'

const scaleNames = {
  minor: '小调', major: '大调', pentatonic: '小调五声', phrygian: '弗里几亚',
  harmonicMinor: '和声小调', dorian: '多利亚',
}
type NumberField = [name: string, label: string, min: number, max: number, value: number]

export default function BassGenerator({ previewCard, active, engine, pattern, track }: {
  track: Extract<TrackConfig, { kind: 'bass' }>
  previewCard: React.ReactNode
  active: boolean
  engine: DrumMachine
  pattern: PatternId
}) {
  const { form, saveDraft } = useToolForm()
  const preview = engine.getSnapshot().generatorPreview
  const auditioning = preview?.pattern === pattern && preview.voice === track.id
  const seedInput = useRef<HTMLInputElement>(null)
  const [result, setResult] = useState({ message: '', error: false })
  const bass = track.generator
  const articulation: NumberField[] = [
    ['density', '密度 %', 0, 100, bass.density], ['accent', '重音 %', 0, 100, bass.accent],
    ['slide', '滑音 %', 0, 100, bass.slide],
  ]

  return (
    <form ref={form} onInput={(event) => {
      if (!(event.target instanceof HTMLElement && event.target.hasAttribute('name'))) return
      engine.clearGeneratorPreview(pattern, track.id)
      setResult({ message: '', error: false })
      saveDraft(event.currentTarget)
    }} className="editor-cards" onSubmit={async (event) => {
      event.preventDefault()
      const entries = new FormData(event.currentTarget)
      const options = Object.fromEntries(Array.from(entries, ([key, value]) => [key, key === 'scale' ? value : Number(value)]))
      try {
        const submitter = (event.nativeEvent as SubmitEvent).submitter
        const action = submitter?.getAttribute('value')
        if (action === 'preview-new' || action === 'preview' || action === 'preview-mutation') {
          const candidate = engine.previewGenerator(pattern, track.id, options,
            action === 'preview-new' ? 'new' : action === 'preview' ? 'seeded' : 'mutate')
          if (seedInput.current) seedInput.current.value = String(candidate.seed)
          saveDraft(event.currentTarget)
          setResult({ message: '', error: false })
          await engine.play()
          return
        }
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
        engine.clearGeneratorPreview(pattern, track.id)
        setResult({ message: error instanceof Error ? error.message : '生成失败', error: true })
      }
    }}>
      {/* Enter in a number field must never trigger a direct write. */}
      <button hidden type="submit" value="preview" />
      {previewCard}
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
      <EditorCard title="生成贝斯线" size="wide" dock="actions" actions={<>
        {!auditioning && <div className="inspector-actions">
          <button className="button confirm" type="submit" value="preview-new">试听新句</button>
          <button className="button" type="submit" value="preview">按种子试听</button>
          <button className="button" type="submit" value="preview-mutation">试听变异</button>
        </div>}
        <GeneratorAudition engine={engine} pattern={pattern} voice={track.id} active={active}
          applied={count => setResult({ message: `已写入 ${count} 个落点`, error: false })} />
        <InspectorFeedback {...result} />
      </>}>
        <label className="inspector-field">种子
          <input ref={seedInput} name="seed" type="number" min={0} max={maxBassSeed} defaultValue={bass.seed} required />
        </label>
        {!auditioning && <details className="direct-generation">
          <summary>直接写入</summary>
          <div className="inspector-actions">
            <button className="button" type="submit" value="new"><WandSparkles aria-hidden="true" />新贝斯线</button>
            <button className="button" type="submit" value="seeded">按种子生成</button>
            <button className="button" type="submit" value="mutate"><Shuffle aria-hidden="true" />变异序列</button>
            <button className="button" type="button" aria-label="撤销贝斯线" disabled={!engine.canUndoBass(pattern, track.id)} onClick={() => {
              engine.undoBass(pattern, track.id)
              setResult({ message: '已恢复上次操作前的步进', error: false })
            }}><Undo2 aria-hidden="true" />撤销</button>
          </div>
        </details>}
        <p className="inspector-note">变异会尝试调整约四分之一的步进。</p>
      </EditorCard>
    </form>
  )
}
