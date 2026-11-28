import { WandSparkles } from 'lucide-react'
import { useRef, useState } from 'react'
import { breakPhraseLengths, breakRhythms } from '../engine'
import type { BreakGenerator as Options, DrumMachine, PatternId, TrackConfig } from '../engine'

import { InspectorDisclosure, InspectorFeedback, InspectorHeading } from './controls'

const rhythmLabels = { '2': '2×', push: 'Push 2×', drag: 'Drag 2×', '3': '3×', '4': '4×', '8': '8×', '16': '16×', '32': '32×' }

function NumberInput({ name, label, value, min = 0, max = 100 }: { name: string; label: string; value: number; min?: number; max?: number }) {
  return (
    <label>{label}
      <input name={name} type="number" defaultValue={value} min={min} max={max} required />
    </label>
  )
}

export default function BreakGenerator({ engine, track, pattern }: {
  engine: DrumMachine
  track: Extract<TrackConfig, { kind: 'break' }>
  pattern: PatternId
}) {
  const [result, setResult] = useState({ message: '', error: false })
  const seedInput = useRef<HTMLInputElement>(null)
  const config = track.generator
  const stretchFields = [
    ['chance', '概率 %', 0, 100], ['minRate', '最小倍率', 2, 16], ['maxRate', '最大倍率', 2, 16],
    ['minSlots', '最短（切片格）', 1, 8], ['maxSlots', '最长（切片格）', 1, 8], ['minPitch', '最低移调', -12, 12], ['maxPitch', '最高移调', -12, 12],
  ] as const

  return (
    <section className="generator-panel">
      <InspectorHeading scope={`写入 Pattern ${pattern}`}>BB Gen 切片</InspectorHeading>
      <form className="generator-form" noValidate onSubmit={(event) => {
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
          const { changed, seed, count } = engine.generateBreak(pattern, settings, track.id, { varyIfUnchanged: true })
          if (seedInput.current) seedInput.current.value = String(seed)
          const message = changed ? `已写入 ${count} 个切片步进（种子 ${seed}）` : `切片序列无变化（种子 ${seed}）`
          setResult({ message, error: false })
        } catch (error) {
          setResult({ message: error instanceof Error ? error.message : '生成失败', error: true })
        }
      }}>
        <NumberInput name="complexity" label="重排 %" value={config.complexity} />
        <NumberInput name="roll" label="滚奏 %" value={config.roll} />
        <label>触发网格<select aria-label="触发网格" name="grid" defaultValue={config.grid}>
          <option value={2}>八分音符</option><option value={1}>十六分音符</option>
        </select></label>
        <NumberInput name="retrigger" label="重复 %" value={config.retrigger} />
        <label className="full-field">种子
          <input ref={seedInput} name="seed" type="number" min="0" max="999999" defaultValue={config.seed} required />
        </label>

        <div className="generator-action">
          <button className="button confirm" type="submit"><WandSparkles aria-hidden="true" />生成并替换切片序列</button>
          <InspectorFeedback {...result} />
        </div>
        <div className="generator-options full-field">
          <h4>高级参数</h4>
          <InspectorDisclosure title="锚点">
            <div className="generator-form">
              {config.anchors.map((anchor, index) => (
                <NumberInput key={index} name={`anchor-${index}`} label={`位置 ${index + 1} %`} value={anchor} />
              ))}
            </div>
            <p>100% 锁定该位置的原切片。</p>
          </InspectorDisclosure>
          <InspectorDisclosure title="乐句与过门">
            <div className="generator-form">
              <label>乐句长度<select aria-label="乐句长度" name="phrase" defaultValue={config.phrase}>
                {breakPhraseLengths.map((length) => <option key={length} value={length}>{length ? `${length} 小节` : '关闭'}</option>)}
              </select></label>
              <label>取段位置<select aria-label="取段位置" name="phase" defaultValue={config.phase}>
                <option value="start">乐句开头</option><option value="end">乐句末段</option>
              </select></label>
              <NumberInput name="fill" label="过门强度 %" value={config.fill} />
              <NumberInput name="bChance" label="B 素材 %" value={config.bChance} />
            </div>
            <p>过门发生在乐句最后一小节。「乐句末段」可把长乐句的过门放进当前 Pattern。</p>
          </InspectorDisclosure>
          <InspectorDisclosure title="分速重触发">
            <div className="generator-form">
              {breakRhythms.map((mode) => (
                <NumberInput key={mode} name={`rhythm-${mode}`} label={`${rhythmLabels[mode]} %`} value={config.retriggers[mode]} />
              ))}
            </div>
            <p>每小节概率。Push 在切片 1/4 处重触发，Drag 在 3/4 处重触发。</p>
          </InspectorDisclosure>
          <InspectorDisclosure title="拉伸与移调">
            <div className="generator-form">
              {stretchFields.map(([name, label, min, max]) => (
                <NumberInput key={name} name={name} label={label} value={config.stretch[name]} min={min} max={max} />
              ))}
            </div>
            <p>拉伸会占用后续切片格；同一步最多使用一种效果。</p>
          </InspectorDisclosure>
          <InspectorDisclosure title="淡入与淡出">
            <div className="generator-form">
              <NumberInput name="attack" label="淡入（ms）" value={config.attack} max={250} />
              <NumberInput name="decay" label="淡出（ms）" value={config.decay} max={250} />
            </div>
          </InspectorDisclosure>
        </div>
      </form>
    </section>
  )
}
