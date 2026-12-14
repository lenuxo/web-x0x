import { Maximize2, WandSparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { breakPhraseLengths, breakRhythms } from '../engine'
import type { BreakGenerator as Options, DrumMachine, PatternId, TrackConfig } from '../engine'

import { InspectorFeedback } from './controls'
import GeneratorAudition from './GeneratorAudition'
import EditorCard from './EditorCard'
import { useToolForm } from './toolDraft'

const rhythmLabels = { '2': '2×', push: 'Push 2×', drag: 'Drag 2×', '3': '3×', '4': '4×', '8': '8×', '16': '16×', '32': '32×' }

function NumberInput({ name, label, value, min = 0, max = 100 }: { name: string; label: string; value: number; min?: number; max?: number }) {
  return (
    <label>{label}
      <input name={name} type="number" defaultValue={value} min={min} max={max} required />
    </label>
  )
}

export default function BreakGenerator({ previewCard, active, engine, track, pattern, requestExpand }: {
  previewCard: React.ReactNode
  active: boolean
  engine: DrumMachine
  track: Extract<TrackConfig, { kind: 'break' }>
  pattern: PatternId
  requestExpand?: () => void
}) {
  const [result, setResult] = useState({ message: '', error: false })
  const { form, saveDraft } = useToolForm()
  const preview = engine.getSnapshot().generatorPreview
  const auditioning = preview?.pattern === pattern && preview.voice === track.id
  const seedInput = useRef<HTMLInputElement>(null)
  const config = track.generator
  const stretchFields = [
    ['chance', '概率 %', 0, 100], ['minRate', '最小倍率', 2, 16], ['maxRate', '最大倍率', 2, 16],
    ['minSlots', '最短（切片格）', 1, 8], ['maxSlots', '最长（切片格）', 1, 8], ['minPitch', '最低移调', -12, 12], ['maxPitch', '最高移调', -12, 12],
  ] as const

  return (
    <form ref={form} onInput={(event) => {
      if (!(event.target instanceof HTMLElement && event.target.hasAttribute('name'))) return
      engine.clearGeneratorPreview(pattern, track.id)
      setResult({ message: '', error: false })
      saveDraft(event.currentTarget)
    }} className="editor-cards" noValidate onSubmit={async (event) => {
      event.preventDefault()
      const form = new FormData(event.currentTarget)
      const value = (key: string) => {
        const entry = form.get(key)
        if (typeof entry !== 'string' || !entry.trim()) throw new Error('请补齐生成参数')
        return Number(entry)
      }
      try {
        const settings: Options = {
          seed: value('seed'), complexity: value('complexity'), retrigger: value('retrigger'), roll: value('roll'),
          grid: value('grid') as Options['grid'],
          phrase: value('phrase') as Options['phrase'], phase: String(form.get('phase')) as Options['phase'],
          fill: value('fill'), bChance: value('bChance'), attack: value('attack'), decay: value('decay'),
          anchors: config.anchors.map((_, index) => value(`anchor-${index}`)),
          retriggers: Object.fromEntries(breakRhythms.map((mode) => [mode, value(`rhythm-${mode}`)])) as Options['retriggers'],
          stretch: Object.fromEntries(stretchFields.map(([name]) => [name, value(name)])) as Options['stretch'],
        }
        if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'preview') {
          const preview = engine.previewGenerator(pattern, track.id, settings)
          if (seedInput.current) seedInput.current.value = String(preview.seed)
          saveDraft(event.currentTarget)
          setResult({ message: '', error: false })
          await engine.play()
          return
        }
        const { changed, seed, count } = engine.generateBreak(pattern, settings, track.id, { varyIfUnchanged: true })
        if (seedInput.current) seedInput.current.value = String(seed)
        saveDraft(event.currentTarget)
        const message = changed ? `已写入 ${count} 个切片步进（种子 ${seed}）` : `切片序列无变化（种子 ${seed}）`
        setResult({ message, error: false })
      } catch (error) {
        engine.clearGeneratorPreview(pattern, track.id)
        setResult({ message: error instanceof Error ? error.message : '生成失败', error: true })
      }
    }}>
      {previewCard}
      <EditorCard title="切片重排">
        <div className="editor-fields">
          <NumberInput name="complexity" label="重排 %" value={config.complexity} />
          <NumberInput name="roll" label="滚奏 %" value={config.roll} />
          <label>触发网格<select aria-label="触发网格" name="grid" defaultValue={config.grid}>
            <option value={2}>八分音符</option><option value={1}>十六分音符</option>
          </select></label>
          <NumberInput name="retrigger" label="重复 %" value={config.retrigger} />
        </div>
      </EditorCard>
      <EditorCard title="乐句与过门">
        <div className="editor-fields">
          <label>乐句长度<select aria-label="乐句长度" name="phrase" defaultValue={config.phrase}>
            {breakPhraseLengths.map((length) => <option key={length} value={length}>{length ? `${length} 小节` : '关闭'}</option>)}
          </select></label>
          <label>取段位置<select aria-label="取段位置" name="phase" defaultValue={config.phase}>
            <option value="start">乐句开头</option><option value="end">乐句末段</option>
          </select></label>
          <NumberInput name="fill" label="过门强度 %" value={config.fill} />
          <NumberInput name="bChance" label="B 素材 %" value={config.bChance} />
        </div>
        <p className="inspector-note">过门发生在乐句最后一小节。「乐句末段」可把长乐句的过门放进当前 Pattern。</p>
      </EditorCard>
      <EditorCard title="锚点" size="wide">
        <div className="editor-fields editor-fields-quad">
          {config.anchors.map((anchor, index) => (
            <NumberInput key={index} name={`anchor-${index}`} label={`位置 ${index + 1} %`} value={anchor} />
          ))}
        </div>
        <p className="inspector-note">100% 锁定该位置的原切片。</p>
      </EditorCard>
      <EditorCard title="分速重触发" size="wide">
        <div className="editor-fields editor-fields-quad">
          {breakRhythms.map((mode) => (
            <NumberInput key={mode} name={`rhythm-${mode}`} label={`${rhythmLabels[mode]} %`} value={config.retriggers[mode]} />
          ))}
        </div>
        <p className="inspector-note">每小节概率。Push 在切片 1/4 处重触发，Drag 在 3/4 处重触发。</p>
      </EditorCard>
      <EditorCard title="拉伸与移调" size="wide">
        <div className="editor-fields">
          {stretchFields.map(([name, label, min, max]) => (
            <NumberInput key={name} name={name} label={label} value={config.stretch[name]} min={min} max={max} />
          ))}
        </div>
        <p className="inspector-note">拉伸会占用后续切片格，同一步可使用一种效果。</p>
      </EditorCard>
      <EditorCard title="淡入与淡出" size="compact">
        <label className="inspector-field">淡入（ms）<input type="number" name="attack" min={0} max={250} defaultValue={config.attack} required /></label>
        <label className="inspector-field">淡出（ms）<input type="number" name="decay" min={0} max={250} defaultValue={config.decay} required /></label>
      </EditorCard>
      <EditorCard title="生成切片" dock="actions" actions={<>
        {!auditioning && <div className="inspector-actions">
          <button className="button" type="submit" value="preview">试听切片</button>
          <button className="button confirm" type="submit"><WandSparkles aria-hidden="true" />生成并替换切片序列</button>
        </div>}
        <GeneratorAudition engine={engine} pattern={pattern} voice={track.id} active={active}
          applied={count => setResult({ message: `已写入 ${count} 个落点`, error: false })} />
        <InspectorFeedback {...result} />
      </>}>
        <label className="inspector-field">种子
          <input ref={seedInput} name="seed" type="number" min="0" max="999999" defaultValue={config.seed} required />
        </label>
        {requestExpand && <button className="button mode card-inline-action" type="button" onClick={requestExpand}>
          <Maximize2 aria-hidden="true" />展开参数
        </button>}
      </EditorCard>
    </form>
  )
}
