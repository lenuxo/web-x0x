import { Play, Shuffle, Square } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { ToolContext } from './tools'
import SequencePreview from './SequencePreview'
import type { BassRearrangement } from '../engine'
import { InspectorFeedback, InspectorRange } from './controls'
import { useToolValue } from './toolDraft'
import BassPhraseCards from './BassPhraseCards'
import EditorCard from './EditorCard'

export default function BassEuclidean({ context }: { context: ToolContext }) {
  const { visible: active, engine, pattern, sequence, length } = context
  const voice = sequence.id
  const [saved, setDraft] = useToolValue<BassRearrangement & { sourceKey?: string }>('rearrangement', { mode: 'notes', rotation: 0, shift: 0 })
  const [kickChoice, setKickChoice] = useToolValue('kick', '')
  const [goal, setGoal] = useToolValue<'align' | 'avoid'>('goal', 'align')
  const [feedback, setFeedback] = useState({ message: '', error: false })
  const sourceKey = JSON.stringify(sequence.steps.slice(0, length))
  const draft = useMemo(() => saved.sourceKey && saved.sourceKey !== sourceKey
    ? { mode: saved.mode, rotation: saved.rotation, shift: saved.shift } as BassRearrangement : saved, [saved, sourceKey])
  const { line, conflicts } = engine.inspectBassLine(pattern, voice, draft)
  const kicks = engine.listVoices().filter(item => item.instrument === 'kick')
  const kick = kicks.find(item => item.id === kickChoice) ?? kicks[0]
  const comparison = kick && engine.compareBassKick(pattern, voice, kick.id, draft, goal)
  const comparable = comparison?.base.some(Boolean) && comparison.reference.some(Boolean)
  const notes = line.flatMap((step, index) => step ? [{ step, index }] : [])
  const sourceSlides = sequence.steps.slice(0, length).filter((step) => step?.kind === 'bass' && step.slide).length
  const dropped = sourceSlides - notes.filter(({ step }) => step.slide).length
  const { bassPreview, status, pattern: playingPattern } = engine.getSnapshot()
  const previewing = bassPreview?.pattern === pattern && bassPreview.voice === voice
  const blocked = conflicts.length > 0
  const reset = () => {
    engine.clearBassEuclideanPreview(pattern, voice)
    setDraft({ mode: 'original', shift: 0, rotation: 0 })
    setFeedback({ message: '', error: false })
  }

  useEffect(() => {
    if (!active) return
    return () => engine.clearBassEuclideanPreview(pattern, voice)
  }, [active, engine, pattern, voice])

  function update(changes: Partial<BassRearrangement>) {
    const next = { ...draft, ...changes, sourceKey }
    if (changes.mode !== undefined || changes.rotation !== undefined) delete next.mutation
    setDraft(next)
    setFeedback({ message: '', error: false })
    if (previewing) {
      if (engine.inspectBassLine(pattern, voice, next).conflicts.length) engine.clearBassEuclideanPreview(pattern, voice)
      else engine.setBassEuclideanPreview(pattern, voice, next)
    }
  }

  async function togglePreview() {
    setFeedback({ message: '', error: false })
    if (previewing) {
      engine.clearBassEuclideanPreview(pattern, voice)
      return
    }
    try {
      engine.setBassEuclideanPreview(pattern, voice, draft)
      if (status !== 'playing') await engine.play()
    } catch (error) {
      engine.clearBassEuclideanPreview(pattern, voice)
      setFeedback({ message: error instanceof Error ? error.message : '无法试听', error: true })
    }
  }

  return <div className="editor-cards">
    <SequencePreview title="重排预览" context={context} candidate={line}>
      {notes.length ? <>
        {comparison && comparable && <p className="inspector-note">与底鼓重合 {comparison.current} 次 / {comparison.period} 步</p>}
        {dropped > 0 && <p className="inspector-note">{dropped} 个滑音在重排后缺少相邻音，写入时会取消。</p>}
      </> : <p className="inspector-note">当前 Pattern 还没有贝斯音符。先在「编排」写入音符，或用 TB-3PO 生成一条贝斯线。</p>}
    </SequencePreview>
    {notes.length > 0 && <>
      <EditorCard title="节奏重排">
        <label className="inspector-field">重排方式
          <select value={draft.mode} onChange={event => update({ mode: event.currentTarget.value as BassRearrangement['mode'] })}>
            <option value="notes">按音符重排</option><option value="groups">保护滑音组</option><option value="original">保留原句节奏</option>
          </select>
        </label>
        {draft.mode === 'notes' && <InspectorRange label="落点旋转" min={0} max={length - 1} value={draft.rotation % length}
          display={`+${draft.rotation % length}`} onChange={rotation => update({ rotation })} />}
        {draft.mode === 'groups' && <p className="inspector-note">{notes.length === length
          ? '整圈已满，可用整句平移改变旋律起点。' : '相连的滑音一起移动，保留组内音高、重音与相邻关系。'}</p>}
        <InspectorRange label="整句平移" min={0} max={length - 1} value={draft.shift % length}
          display={`+${draft.shift % length} 步`} onChange={shift => update({ shift })} />
      </EditorCard>
      <BassPhraseCards draft={draft} source={sequence.steps.slice(0, length)} line={line} update={update}
        mutate={() => {
          const mutation = engine.mutateBassRhythm(pattern, voice, draft)
          if (mutation) update({ mutation })
          else setFeedback({ message: '没有可移动的滑音组，请恢复原句或解除保护', error: true })
        }} />
      <EditorCard title="底鼓配合">
        {kick && comparison ? <>
          <label className="inspector-field">参照底鼓
            <select value={kick.id} onChange={event => setKickChoice(event.currentTarget.value)}>
              {kicks.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
          {comparable ? <>
            <div className="inspector-actions">{(['align', 'avoid'] as const).map(value =>
              <button key={value} className="button" disabled={!comparison.rotations.length} aria-pressed={goal === value && comparison.current === comparison.best}
                onClick={() => {
                  setGoal(value)
                  const match = engine.compareBassKick(pattern, voice, kick.id, draft, value)
                  update({ shift: match.rotations[0] })
                }}>{value === 'align' ? '贴合' : '错开'}</button>)}
              <button className="button" disabled={comparison.rotations.length < 2}
                onClick={() => update({ shift: comparison.rotations.find(s => s !== draft.shift % length) ?? 0 })}>下一同分候选</button>
            </div>
            <p className="inspector-note">{comparison.period} 步内，独立起音与底鼓重合 {comparison.current} 次。</p>
          </> : <p className="inspector-note">{comparison.reference.some(Boolean) ? '整圈连续滑音，没有独立起音可比较。' : '这条底鼓在当前 Pattern 没有触发。'}</p>}
        </> : <p className="inspector-note">添加底鼓声部后可比较起音。</p>}
      </EditorCard>
      <EditorCard title="试听与写入" dock="actions" actions={<>
        <div className="inspector-actions">
          <button className="button" type="button" disabled={blocked} onClick={() => void togglePreview()}>
            {previewing ? <Square aria-hidden="true" /> : <Play aria-hidden="true" />}
            {previewing ? '结束试听' : '随鼓试听'}
          </button>
          {previewing && <button type="button" className="button" onClick={() => engine.comparePreview(pattern, voice, !bassPreview.original)}>
            {bassPreview.original ? '听候选' : '听原句'}
          </button>}
          <button className="button confirm" type="button" disabled={blocked} onClick={() => {
            const { changed } = previewing ? engine.applyBassPreview(pattern, voice)
              : engine.rearrangeBassEuclidean(pattern, voice, draft)
            setDraft({ mode: 'original', rotation: 0, shift: 0 })
            setFeedback({ message: changed ? `已重排 Pattern ${pattern} 的 ${notes.length} 个音符` : '当前贝斯线已是此排布', error: false })
          }}><Shuffle aria-hidden="true" />写入重排</button>
        </div>
        {blocked && <p className="inspector-feedback" data-error="true" role="alert">
          第 {conflicts.map(i => i + 1).join('、')} 步与保护冲突 <button type="button" className="button" onClick={reset}>恢复原句</button>
        </p>}
        <InspectorFeedback {...feedback} />
      </>}>
        {engine.canUndoBass(pattern, voice) && <button className="button" onClick={() => {
          engine.undoBass(pattern, voice)
          setDraft({ mode: 'original', rotation: 0, shift: 0 })
          setFeedback({ message: '已撤销上次贝斯线编辑', error: false })
        }}>撤销上次贝斯线编辑</button>}
        {previewing && playingPattern !== pattern && <p className="inspector-note">随 Pattern {pattern} 播放时试听。</p>}
      </EditorCard>
    </>}
  </div>
}
