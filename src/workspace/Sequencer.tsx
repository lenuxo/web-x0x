import { ArrowUpRight, Diamond, Headphones, MousePointer2, Play, SlidersHorizontal, VolumeX, ZoomIn, ZoomOut } from 'lucide-react'
import { useState } from 'react'
import type { CSSProperties, KeyboardEvent, RefObject } from 'react'
import { makeEuclideanCycle, noteName } from '../engine'
import type { describeTracks, DrumMachine, Pattern, PatternId, TrackConfig, TrackId } from '../engine'
import { EuclideanTrackRow } from '../EuclideanEditor'

const padIndices = Array.from({ length: 16 }, (_, index) => index)
const formatStep = (step: number) => String(step + 1).padStart(2, '0')

function StepRow({ track, name, offset, playingStep, cursor, selectionMode, accentMode, onChange }: {
  track: Pattern['tracks'][number]
  name: string
  offset: number
  playingStep: number | null
  cursor: number | null
  accentMode: boolean
  selectionMode: boolean
  onChange: (step: number, trigger: HTMLButtonElement) => void
}) {
  const [focusIndex, setFocusIndex] = useState(0)
  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown'
    const direction = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -1, ArrowDown: 1 }[event.key]
    if (!direction) return
    event.preventDefault()
    const grid = event.currentTarget.closest('.sequence-table')
    const columns = grid && getComputedStyle(grid).getPropertyValue('--pad-columns').trim()
    const nextIndex = columns === '16' && vertical ? index : index + direction * (vertical ? Number(columns) : 1)
    const rows = Array.from(grid?.querySelectorAll('.track-row .step-grid') ?? [])
    const row = event.currentTarget.closest('.step-grid')
    const nextRow = columns === '16' && vertical ? rows[rows.findIndex((item) => item === row) + direction] : row
    nextRow?.querySelector<HTMLButtonElement>(`[data-pad="${nextIndex}"]`)?.focus()
  }

  return (
    <div className="step-grid" data-voice={track.id} role="group" aria-label={`${name}步进`}>
      {padIndices.map((index) => {
        const step = offset + index
        const hit = track.steps[step]
        const accented = hit?.kind === 'drum' ? hit.velocity >= 0.9 : hit?.kind === 'bass' && hit.accent
        const description = hit?.kind === 'bass' ? noteName(hit.note) : hit?.kind === 'break' ? `${hit.bank === 'B' ? 'B' : ''}${hit.slice + 1}` : ''
        const repeat = hit?.kind === 'drum' && hit.timing ? (hit.timing.repeats > 1 ? `×${hit.timing.repeats}` : '↦') : hit?.kind === 'break' ? (hit.stretch ? `S${hit.stretch.rate}`
          : hit.rhythm ? (hit.rhythm === 'push' ? 'P2' : 'D2') : hit.repeats > 1 ? `×${hit.repeats}` : '') : ''
        const slide = hit?.kind === 'bass' && hit.slide ? '↗' : ''
        const isDrum = track.kind === 'drum'
        return (
          <button key={index} type="button" className="pad" data-pad={index}
            data-hit={accented ? 'accent' : hit ? 'on' : 'off'}
            data-playing={playingStep === step ? 'true' : undefined}
            data-kind={track.kind} data-timing={hit?.kind === 'drum' && Boolean(hit.timing) || undefined} data-cursor={cursor === step || undefined}
            aria-label={`${name}第 ${step + 1} 步${description ? ` · ${description}` : ''}${accented ? '（重音）' : ''}${slide ? '（滑音）' : ''}${repeat ? `（${repeat}）` : ''}`}
            aria-pressed={isDrum && !selectionMode ? (accentMode ? accented : !!hit) : cursor === step}
            tabIndex={focusIndex === index ? 0 : -1} onFocus={() => setFocusIndex(index)}
            onKeyDown={(event) => navigate(event, index)}
            onClick={(event) => onChange(step, event.currentTarget)}>
            <span className="pad-number" aria-hidden="true">{formatStep(step)}</span>
            {description && <span className="pad-value" aria-hidden="true">{description}</span>}
            <span className="pad-indicator" aria-hidden="true">
              {accented && <Diamond size={8} fill="currentColor" />}{slide && <ArrowUpRight size={10} />}{repeat}
            </span>
          </button>
        )
      })}
    </div>
  )
}

type Props = {
  engine: DrumMachine
  grid: RefObject<HTMLDivElement | null>
  compact: boolean
  pattern: Pattern
  editing: PatternId
  page: number
  tracks: ReturnType<typeof describeTracks>
  configs: TrackConfig[]
  voice?: TrackId
  selectedStep: number | null
  selectedCycle: boolean[]
  playingStep: number | null
  selectionMode: boolean
  accentMode: boolean
  gridEnlarged: boolean
  onPageChange: (page: number) => void
  onToggleSelection: () => void
  onToggleAccent: () => void
  onToggleZoom: () => void
  onAudition: (track: TrackId) => void
  onOpenTrack: (track: TrackId, trigger: HTMLElement) => void
  onEuclideanStep: (track: Pattern['tracks'][number], step: number, edit: boolean, trigger?: HTMLElement) => void
  onStep: (track: Pattern['tracks'][number], step: number, trigger: HTMLElement) => void
}

export default function Sequencer({
  engine, grid, compact, pattern, editing, page, tracks, configs, voice,
  selectedStep, selectedCycle, playingStep, selectionMode, accentMode, gridEnlarged, onPageChange,
  onToggleSelection, onToggleAccent, onToggleZoom, onAudition, onOpenTrack, onEuclideanStep, onStep,
}: Props) {
  const pageCount = pattern.length / 16
  const offset = page * 16
  const hasDrums = pattern.tracks.some(({ kind }) => kind === 'drum')
  const hasManualDrums = pattern.tracks.some(({ kind, mode }) => kind === 'drum' && mode !== 'euclidean')
  const gridLength = Math.max(16, ...pattern.tracks.map((track) => track.mode === 'euclidean' ? track.euclidean?.steps ?? 0 : 0))

  return (
    <section className="sequencer" aria-label="步进编排">
      <div className="edit-bar flex flex-wrap items-center justify-between gap-2">
        <div className="pages flex items-center gap-1.5" role="group" aria-label="小节">
          {Array.from({ length: pageCount }, (_, index) => (
            <button key={index} className="button page" aria-label={`第 ${index + 1} 小节`} aria-pressed={page === index}
              onClick={() => onPageChange(index)}>{index + 1}</button>
          ))}
          <span className="page-caption">小节 · {formatStep(offset)}–{formatStep(offset + 15)}</span>
        </div>
        <div className="grid-controls flex items-center gap-2.5">
          {hasDrums && <button className="button mode" aria-pressed={selectionMode}
            onClick={onToggleSelection}>
            <MousePointer2 size={12} aria-hidden="true" />选步
          </button>}
          {hasManualDrums && <button className="button mode" aria-pressed={accentMode} onClick={onToggleAccent}>
            <Diamond size={12} aria-hidden="true" /> 重音
          </button>}
          {compact && <button className="button mode grid-zoom" type="button" aria-label="放大网格" aria-pressed={gridEnlarged}
            title={gridEnlarged ? '缩回完整 16 步' : '放大网格'} onClick={onToggleZoom}>
            {gridEnlarged ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}
          </button>}
        </div>
      </div>
      {compact && (gridLength > 16 || gridEnlarged) && <p className="grid-hint">横滑查看后续步进</p>}
      <div className="sequence-table" ref={grid} role="region" aria-label="全声部网格" tabIndex={0} data-enlarged={gridEnlarged}
        style={{ '--table-steps': gridLength } as CSSProperties}>
        <div className="sequence-row columns" aria-hidden="true">
          <span>声部</span>
          <div className="step-grid">
            {padIndices.map((index) => (
              <span key={index} className="step-heading"><span data-beat-start={index % 4 === 0}>{formatStep(offset + index)}</span></span>
            ))}
          </div>
        </div>
        {pattern.tracks.map((track, index) => {
          const item = tracks[index]
          const mix = configs[index].mix
          const euclidean = track.mode === 'euclidean' ? track.euclidean : undefined
          return (
            <div key={item.id} className="sequence-row track-row" data-track-kind={track.kind} data-selected={voice === item.id}>
              <div className="track-controls">
                <button className="button preview" aria-label={`试听${item.name}`} title={`试听${item.name}`} onClick={() => onAudition(item.id)}>
                  <Play size={12} aria-hidden="true" />
                </button>
                <button className="track-name" aria-pressed={voice === item.id}
                  aria-label={`${item.label} 声部设置`} onClick={(event) => onOpenTrack(item.id, event.currentTarget)}>
                  <span>{item.label}</span>
                  {compact ? <>
                    {euclidean && <small className="compact-cycle">E {euclidean.pulses}/{euclidean.steps}</small>}
                    <SlidersHorizontal className="track-open-icon" aria-hidden="true" />
                  </> : item.kit && <small className="track-kit">{item.kit}</small>}
                </button>
                <button className="button mix" aria-label={`${item.name}静音`} title="静音" aria-pressed={mix.mute}
                  onClick={() => engine.setMix(item.id, { mute: !mix.mute })}><VolumeX size={13} aria-hidden="true" /></button>
                <button className="button mix" aria-label={`${item.name}独奏`} title="独奏" aria-pressed={mix.solo}
                  onClick={() => engine.setMix(item.id, { solo: !mix.solo })}><Headphones size={13} aria-hidden="true" /></button>
              </div>
              {euclidean ? (
                <EuclideanTrackRow cycle={track.id === voice ? selectedCycle : makeEuclideanCycle(euclidean)} name={item.name} params={euclidean}
                  playhead={engine.getTrackPlayhead(editing, track.id)} accents={engine.getEuclideanAccents(editing, track.id)}
                  selected={voice === track.id ? selectedStep ?? undefined : undefined} selectionMode={selectionMode}
                  onSelect={(step, trigger) => onEuclideanStep(track, step, selectionMode, trigger)}
                  onAccent={(step, accented) => engine.setEuclideanAccent(editing, track.id, step, accented)} />
              ) : <StepRow track={track} name={item.name} offset={offset} playingStep={playingStep}
                cursor={track.id === voice ? selectedStep : null} selectionMode={selectionMode} accentMode={accentMode}
                onChange={(step, trigger) => onStep(track, step, trigger)} />}
            </div>
          )
        })}
      </div>
      {!tracks.length && <p className="empty-tracks">还没有声部。添加器乐后即可编写步进。</p>}
      <div className="legend">
        <span><i className="legend-hit" />触发</span>
        <span><Diamond size={10} aria-hidden="true" />重音</span>
        <span><i className="legend-playhead" />播放位置</span>
        <span className="key-hint"><kbd>空格</kbd> 播放 / 停止</span>
      </div>
    </section>
  )
}
