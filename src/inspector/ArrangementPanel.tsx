import { DrumLayers, LockControls } from './SequencePreview'
import { Eraser } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { defaultEuclidean, makeEuclideanCycle } from '../engine'
import type { EuclideanParams, SequenceMode } from '../engine'
import EuclideanEditor from '../EuclideanEditor'
import DrumVariationCards from './DrumVariationCards'
import EuclideanPerformanceCard from './EuclideanPerformanceCard'
import StepEditor from './StepEditor'
import DrumStepEditor from './DrumStepEditor'
import { InspectorFeedback } from './controls'
import type { ToolContext } from './tools'
import EditorCard from './EditorCard'

export default function ArrangementPanel(context: ToolContext) {
  const { engine, track, sequence, name, pattern, index, length, selectionMode, onSelectStep, onClearStep } = context
  const [conflict, setConflict] = useState('')
  function change(changes: Partial<EuclideanParams>) {
    setClearedMode(undefined)
    try {
      engine.setEuclidean(pattern, track.id, changes)
      setConflict('')
    } catch (error) {
      setConflict(error instanceof Error ? error.message : '无法调整节奏')
    }
  }
  const freezeDialog = useRef<HTMLDialogElement>(null)
  const clearDialog = useRef<HTMLDialogElement>(null)
  const clearId = useId()
  const [clearedMode, setClearedMode] = useState<SequenceMode>()
  const mode = sequence.mode ?? 'step'
  const isEuclidean = mode === 'euclidean'
  const params = sequence.euclidean ?? defaultEuclidean
  const cycle = isEuclidean ? makeEuclideanCycle(params) : []
  const positions = isEuclidean ? cycle.flatMap((pulse, index) => pulse ? [index] : []) : Array.from({ length }, (_, index) => index)
  const drumIndex = index !== null && positions.includes(index) ? index : null
  const hasSteps = isEuclidean ? params.pulses > 0 : sequence.steps.some((step) => step !== null)
  const action = isEuclidean ? '清空触发' : '清空步进'
  const cleared = !hasSteps && clearedMode === mode
  const clearActions = <>
    <div className="inspector-actions">
      <button className="button" disabled={!hasSteps} aria-haspopup="dialog" title={`${action} · Pattern ${pattern}`} onClick={(event) => {
        event.currentTarget.focus({ preventScroll: true })
        clearDialog.current?.showModal()
      }}><Eraser aria-hidden="true" />{action}</button>
      {cleared && track.kind === 'bass' && engine.canUndoBass(pattern, track.id) &&
        <button className="button" onClick={() => {
          engine.undoBass(pattern, track.id)
          setClearedMode(undefined)
        }}>撤销清空</button>}
    </div>
    <InspectorFeedback message={cleared ? `已${action} · Pattern ${pattern}` : ''} />
  </>

  return <div className="editor-cards">
    {conflict && sequence.locks && <div className="lock-conflict" role="alert">
      {conflict}<button type="button" className="button" onClick={() => setConflict('')}>保留原句</button>
      <button type="button" className="button" onClick={() => { engine.clearStepLocks(pattern, track.id); setConflict('') }}>解除保护</button>
    </div>}
    {track.kind === 'drum' ? <>
      <EditorCard title="编排模式" size="compact" actions={clearActions}>
        <div className="inspector-actions" role="group" aria-label="编排模式">
          {(['step', 'euclidean'] as const).map((value) => <button type="button" key={value} className="button"
            aria-pressed={value === mode} onClick={() => {
              if (value === mode) return
              onClearStep()
              setClearedMode(undefined)
              engine.setTrackSequenceMode(pattern, track.id, value)
            }}>{value === 'step' ? '手写' : '欧几里得'}</button>)}
        </div>
        {isEuclidean && <button className="button" disabled={!hasSteps} aria-haspopup="dialog"
          onClick={() => freezeDialog.current?.showModal()}>固化为步进</button>}
      </EditorCard>
      {isEuclidean && <EuclideanEditor params={params} cycle={cycle}
        playhead={engine.getTrackPlayhead(pattern, track.id)}
        overrideCount={(sequence.euclideanAccents?.length ?? 0) + (sequence.euclideanWeak?.length ?? 0)}
        onReset={() => engine.resetEuclideanAccents(pattern, track.id)}
        accents={engine.getEuclideanAccents(pattern, track.id)}
        selected={drumIndex ?? undefined} selectionMode={selectionMode} onSelect={onSelectStep}
        onAccent={(step, accented) => engine.setEuclideanAccent(pattern, track.id, step, accented)}
        onChange={change} />}
      {isEuclidean && <DrumLayers context={context} />}
      {isEuclidean && <EuclideanPerformanceCard params={params}
        position={engine.getSnapshot().pattern === pattern ? engine.getSnapshot().sequenceStep : null}
        onChange={change} />}
      {isEuclidean && <DrumVariationCards params={params} mutate={() => {
        setConflict(engine.mutateEuclidean(pattern, track.id) ? '' :
          '没有可移动的落点，已锁定第 ' + sequence.locks?.landing?.map(i => i + 1).join('、') + ' 步')
      }}
        onChange={change} />}
      <EditorCard title="单步编辑" size="wide" stepTarget detail={drumIndex === null ? undefined : `第 ${drumIndex + 1} 步`}>
        <DrumStepEditor engine={engine} pattern={pattern} voice={track.id}
          index={drumIndex} positions={positions} euclidean={isEuclidean} onSelect={onSelectStep} />
      </EditorCard>
    </> : <>
      <EditorCard title="单步编辑" size="wide" stepTarget detail={index === null ? undefined : `第 ${index + 1} 步`}>
        <label className="inspector-field">当前步进
          <select aria-label="当前步进" value={index ?? ''} onChange={(event) => onSelectStep(Number(event.currentTarget.value))}>
            <option value="" disabled>选择步进</option>
            {positions.map((step) => <option key={step} value={step}>第 {step + 1} 步</option>)}
          </select>
        </label>
        {track.kind === 'bass' && <LockControls context={context} slot={index} />}
        {index !== null && <StepEditor key={index} engine={engine} pattern={pattern} index={index} voice={track.id}
          kind={track.kind} step={sequence.steps[index]} />}
      </EditorCard>
      <EditorCard title="序列操作" size="compact" actions={clearActions} />
    </>}
    {isEuclidean && <dialog ref={freezeDialog} className="copy-dialog" aria-label="固化为步进">
      <form onSubmit={event => {
        event.preventDefault()
        freezeDialog.current?.close()
        onClearStep()
        engine.freezeDrumPattern(pattern, track.id)
      }}>
        <h2>固化「{name}」到 Pattern {pattern}？</h2>
        <p>从第 1 步展开 {length} 步，替换这一段手写内容。保留重音、切分和逐步连击，排除随机跳过和临时过门。</p>
        {length % params.steps !== 0 && <p>本轨每 {params.steps} 步循环，最后一圈只取前 {length % params.steps} 步。</p>}
        <div className="inspector-actions">
          <button className="button" type="button" onClick={() => freezeDialog.current?.close()}>取消</button>
          <button className="button confirm" type="submit">确认固化</button>
        </div>
      </form>
    </dialog>}
    <dialog key={mode} ref={clearDialog} className="copy-dialog" aria-labelledby={`${clearId}-title`} aria-describedby={`${clearId}-description`}>
      <form onSubmit={(event) => {
        event.preventDefault()
        clearDialog.current?.close()
        if (!hasSteps) return
        engine.clearTrackSteps(pattern, track.id)
        setClearedMode(mode)
      }}>
        <h2 id={`${clearId}-title`}>{action}？</h2>
        <p id={`${clearId}-description`}>将清空 Pattern {pattern} 中「{name}」的
          {isEuclidean ? '全部欧几里得触发及其重音和单步设置。' : '全部步进。'}</p>
        {sequence.locks && <p>同时清除本段的保护设置。</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="button" onClick={() => clearDialog.current?.close()}>取消</button>
          <button type="submit" className="button confirm-clear" disabled={!hasSteps}>确认清空</button>
        </div>
      </form>
    </dialog>
  </div>
}
