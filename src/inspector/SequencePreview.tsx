import { ChevronLeft, ChevronRight, LockKeyhole } from 'lucide-react'
import { useMemo, useState } from 'react'
import { generatedStepChanged, noteName, type LockKind, type Step } from '../engine'
import type { ToolContext } from './tools'
import EditorCard from './EditorCard'

type PreviewContext = Pick<ToolContext, 'engine' | 'pattern' | 'sequence' | 'length' | 'index' | 'onSelectStep'>
type Row = { label: string; cells: string[] }
const labels = { landing: '落点', pitch: '音高', accent: '重音', group: '滑音组' }

function describe(step: Step): string {
  if (!step) return ''
  if (step.kind === 'bass') return noteName(step.note) + (step.accent ? '◆' : '') + (step.slide ? '↗' : '')
  const repeats = step.kind === 'break' ? step.repeats : step.timing?.repeats ?? 1
  const hit = step.kind === 'break' ? (step.bank ?? 'A') + (step.slice + 1) : step.velocity === 1 ? '◆' : '●'
  const delay = step.kind === 'drum' && step.timing?.offset ? ['','¼','½','¾'][step.timing.offset] : ''
  return hit + delay + (repeats > 1 ? '×' + repeats : '')
}

export function LockControls({ context, slot }: { context: PreviewContext; slot: number | null }) {
  const { engine, sequence, pattern } = context
  const kinds: LockKind[] = sequence.kind === 'drum' ? ['landing'] : ['pitch', 'accent', 'group']
  const available = slot !== null && (sequence.kind === 'drum'
    ? !!engine.getDrumStep(pattern, sequence.id, slot) : !!sequence.steps[slot])
  return <div className="inspector-actions lock-controls">
    {kinds.map(kind => {
      const locked = slot !== null && !!sequence.locks?.[kind]?.includes(slot)
      return <button key={kind} type="button" className="button mode" disabled={!available} aria-pressed={locked}
        onClick={() => slot !== null && engine.setStepLock(pattern, sequence.id, slot, kind, !locked)}>
        <LockKeyhole aria-hidden="true" />{labels[kind]}</button>
    })}
    {sequence.locks && <button type="button" className="button mode" onClick={() => engine.clearStepLocks(pattern, sequence.id)}>全部解锁</button>}
  </div>
}

export function StepMatrix({ rows, current, selected, changed = [], locked = [], onSelect }: {
  rows: Row[]
  current: number | null
  selected: number | null
  changed?: number[]
  locked?: number[]
  onSelect: (index: number) => void
}) {
  const length = rows[0].cells.length
  const [page, setPage] = useState<number>()
  const pages = useMemo(() => length > 16 && Array.from({ length: Math.ceil(length / 8) }, (_, i) =>
    <option key={i} value={i}>{i * 8 + 1}–{Math.min(length, i * 8 + 8)} / {length}</option>), [length])
  const start = Math.max(0, Math.min(page ?? Math.floor((selected ?? current ?? 0) / 8), Math.floor((length - 1) / 8))) * 8
  const slots = Array.from({ length: Math.min(8, length - start) }, (_, n) => n + start)
  return <>
    <div className="step-matrix">
      <div className="matrix-labels"><span>步</span>{rows.map(row => <span key={row.label}>{row.label}</span>)}</div>
      {slots.map(i => {
        const title = '第 ' + (i + 1) + ' 步 · ' + rows.map(row => row.label + ' ' + (row.cells[i] || '休止')).join(' · ')
          + (locked.includes(i) ? ' · 已锁定' : '') + (changed.includes(i) ? ' · 已变化' : '')
        return <button type="button" key={i} aria-pressed={i === selected} title={title} aria-label={title}
          data-current={current === i} data-changed={changed.includes(i)} data-locked={locked.includes(i)}
          onClick={() => onSelect(i)}>
          <span>{i + 1}</span>
          {rows.map(row => <span key={row.label} data-hit={!!row.cells[i]}>{row.cells[i] || '·'}</span>)}
        </button>
      })}
    </div>
    {length > 8 && <div className="matrix-nav">
      <button className="button" type="button" aria-label="上一段落点" disabled={!start} onClick={() => setPage(start / 8 - 1)}><ChevronLeft /></button>
      {length > 16 ? <select aria-label="预览步段" value={start / 8} onChange={e => setPage(Number(e.target.value))}>
        {pages}
      </select> : <span>{start + 1}–{start + slots.length} / {length}</span>}
      <button className="button" type="button" aria-label="下一段落点" disabled={start + 8 >= length} onClick={() => setPage(start / 8 + 1)}><ChevronRight /></button>
    </div>}
  </>
}

export default function SequencePreview({ context, candidate, children, title = '乐句对比' }: {
  context: PreviewContext
  candidate?: Step[] | null
  children?: React.ReactNode
  title?: string
}) {
  const { engine, sequence, pattern, length, index, onSelectStep } = context
  const original = sequence.steps.slice(0, length)
  const next = candidate ?? engine.getGeneratorSteps(pattern, sequence.id)
  const changed = next?.flatMap((hit, i) => generatedStepChanged(hit, original[i]) ? [i] : []) ?? []
  const shared = next?.filter((hit, i) => hit && original[i]).length
  const slides = (line: Step[]) => line.filter((s, i) => s?.kind === 'bass' && s.slide && line[(i + 1) % length]).length
  const rows = [{ label: '原句', cells: original.map(describe) }]
  if (next) rows.push({ label: '候选', cells: next.map(describe) })
  const detail = (hit: Step) => {
    if (hit?.kind !== 'break') return describe(hit) || '休止'
    const stretch = hit.stretch
    return describe(hit) + (hit.rhythm === 'push' ? ' 前推' : hit.rhythm === 'drag' ? ' 后拖' : '') +
      (stretch ? ` 拉伸 ${stretch.slots} 格 / ${stretch.rate}× / ${stretch.pitch} 半音` : '')
  }
  const locked = Object.values(sequence.locks ?? {}).flat()
  return <EditorCard title={title} dock="preview" size="wide" detail={next ? `变化 ${changed.length} 步 · 重合 ${shared}` : `Pattern ${pattern} · ${length} 步`}>
    <StepMatrix rows={rows} current={engine.getTrackPlayhead(pattern, sequence.id)} selected={index}
      onSelect={onSelectStep} changed={changed} locked={locked} />
    {index !== null && <p className="inspector-note">第 {index + 1} 步 · {detail(original[index])}{next && ' → ' + detail(next[index])}</p>}
    {sequence.kind === 'bass' && <>
      <LockControls context={context} slot={index} />
      <p className="inspector-note">{index === null ? '点原句音符锁定对应步。' : '锁定项在生成和重排时保留。'}{next && ` 滑音 ${slides(original)} → ${slides(next)} 条`}</p>
    </>}
    {sequence.kind === 'break' && <p className="inspector-note">A / B 表示素材库，数字为切片号。锚点控制原位保留概率。</p>}
    {children}
  </EditorCard>
}

export function DrumLayers({ context }: { context: PreviewContext }) {
  const { engine, pattern, sequence, index, onSelectStep } = context
  const layers = engine.getDrumLayers(pattern, sequence.id)
  const rows = [
    { label: '骨架', cells: layers.map(x => x.base ? '●' : '') },
    { label: '变异', cells: layers.map(x => x.mutated ? '●' : '') },
    { label: '手工', cells: layers.map(x => x.manual ? describe(x.written) : '') },
    { label: '编排', cells: layers.map(x => describe(x.written)) },
    { label: '播放', cells: layers.map(x => describe(x.event) || (x.written ? '×' : '')) },
  ]
  const current = engine.getTrackPlayhead(pattern, sequence.id)
  return <EditorCard title="节奏分层" size="wide" detail={current === null ? '首圈预估' : '当前循环'}>
    <StepMatrix rows={rows} current={current} selected={index} onSelect={onSelectStep}
      changed={layers.flatMap((x, i) => x.base !== x.mutated ? [i] : [])} locked={sequence.locks?.landing} />
    {index !== null && <p className="inspector-note">第 {index + 1} 步 · {describe(layers[index].written)} → {describe(layers[index].event) || '跳过'}</p>}
    <LockControls context={context} slot={index} />
    <p className="inspector-note">点按编排中的触发步锁定落点。◆ 重音 · × 跳过 · ×N 连击</p>
  </EditorCard>
}
