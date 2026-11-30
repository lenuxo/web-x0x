import { ArrowRightLeft, Drum, Ellipsis, Eraser, Headphones, Play, Scissors, Trash2, VolumeX, Waves, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import { defaultEuclidean, kits, makeEuclideanCycle } from '../engine'
import type { DrumMachine, Pattern, PatternId, SequenceMode, TrackConfig } from '../engine'
import EuclideanEditor from '../EuclideanEditor'
import BassGenerator from './BassGenerator'
import BreakGenerator from './BreakGenerator'
import BreakSamplePanel from './BreakSamplePanel'
import StepEditor from './StepEditor'
import DrumStepEditor from './DrumStepEditor'
import { InspectorFeedback, InspectorHeading, InspectorRange } from './controls'
import { availablePages, resolveInspectorPage } from './pages'
import type { InspectorPage } from './pages'

const trackIcons = { drum: Drum, bass: Waves, break: Scissors }

function TrackHeader({ track, label, titleId, onManage, onDismiss }: {
  track: TrackConfig
  label: string
  titleId: string
  onManage: (action: 'change' | 'remove') => void
  onDismiss?: () => void
}) {
  const [managing, setManaging] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const id = useId()
  const Icon = trackIcons[track.kind]
  return <header className="inspector-header" onKeyDown={(event) => {
    if (managing && event.key === 'Escape') {
      setManaging(false)
      toggle.current?.focus()
    }
  }}>
    <div className="inspector-identity">
      <Icon className="inspector-instrument" aria-hidden="true" />
      <h2 id={titleId}>{label}</h2>
      {track.kind === 'drum' && <span className="track-kit">{track.kit}</span>}
      <button ref={toggle} className="button inspector-manage" aria-expanded={managing} aria-controls={id}
        onClick={() => setManaging(!managing)}><Ellipsis aria-hidden="true" />管理</button>
      {onDismiss && <button className="button inspector-dismiss" aria-label="关闭声部配置" type="button" onClick={onDismiss}>
        <X aria-hidden="true" />
      </button>}
    </div>
    <div id={id} className="inspector-management inspector-actions" hidden={!managing}>
      <button className="button" onClick={() => { toggle.current?.focus(); setManaging(false); onManage('change') }}>
        <ArrowRightLeft aria-hidden="true" />换器乐
      </button>
      <button className="button remove-track" onClick={() => { toggle.current?.focus(); setManaging(false); onManage('remove') }}>
        <Trash2 aria-hidden="true" />删除声部
      </button>
    </div>
  </header>
}

function SoundPanel({ engine, track, name }: { engine: DrumMachine; track: TrackConfig; name: string }) {
  const tone: Record<string, number> = track.kind === 'drum' ? track.tones[track.kit] : track.kind === 'bass' ? track.tone : { level: track.level }
  return <section className="sound-panel">
    <InspectorHeading scope="所有 Pattern 共用">器乐音色</InspectorHeading>
    {track.kind === 'drum' && (
      <div className="kit-switch inspector-actions" role="group" aria-label="鼓组">
        {kits.map((kit) => <button key={kit} className="button" aria-label={`${kit} 鼓组`} aria-pressed={track.kit === kit}
          onClick={() => engine.setKit(track.id, kit)}>{kit}</button>)}
      </div>
    )}
    <div className="inspector-sliders">
      {engine.listParameters(track.id).map(({ id, name: label, unit, min, max, step }) =>
        <InspectorRange key={id} label={label} accessibleLabel={`${name}${label}`} min={min} max={max} step={step}
          value={tone[id]} display={`${tone[id]} ${unit}`} onChange={(value) => engine.setParameter(track.id, id, value)} />)}
    </div>
  </section>
}

type TrackInspectorProps = {
  engine: DrumMachine
  track: TrackConfig
  sequence: Pattern['tracks'][number]
  name: string
  label: string
  pattern: PatternId
  index: number
  length: number
  selectionMode: boolean
  onSelectStep: (step: number) => void
  page: InspectorPage
  visible: boolean
  onDismiss?: () => void
  onAudition: () => void
  onPageChange: (page: InspectorPage) => void
  onManage: (action: 'change' | 'remove') => void
}

function ArrangementPanel({ engine, track, sequence, name, pattern, index, length, selectionMode, onSelectStep }: Pick<TrackInspectorProps, 'engine' | 'track' | 'sequence' | 'name' | 'pattern' | 'index' | 'length' | 'selectionMode' | 'onSelectStep'>) {
  const clearDialog = useRef<HTMLDialogElement>(null)
  const clearId = useId()
  const [clearedMode, setClearedMode] = useState<SequenceMode>()
  const mode = sequence.mode ?? 'step'
  const isEuclidean = mode === 'euclidean'
  const params = sequence.euclidean ?? defaultEuclidean
  const cycle = isEuclidean ? makeEuclideanCycle(params) : []
  const positions = isEuclidean ? cycle.flatMap((pulse, index) => pulse ? [index] : []) : Array.from({ length }, (_, index) => index)
  const drumIndex = positions.includes(index) ? index : positions[0] ?? 0
  const hasSteps = isEuclidean ? params.pulses > 0 : sequence.steps.some((step) => step !== null)
  const action = isEuclidean ? '清空触发' : '清空步进'
  const cleared = !hasSteps && clearedMode === mode
  return <>
    {track.kind === 'drum' ? <section className="drum-arrangement">
      <InspectorHeading scope={`Pattern ${pattern}`}>鼓轨编排</InspectorHeading>
      <EuclideanEditor mode={mode} params={params} cycle={cycle}
        playhead={isEuclidean ? engine.getTrackPlayhead(pattern, track.id) : null}
        accents={isEuclidean ? engine.getEuclideanAccents(pattern, track.id) : []}
        selected={drumIndex} selectionMode={selectionMode} onSelect={onSelectStep}
        stepEditor={<DrumStepEditor engine={engine} pattern={pattern} voice={track.id}
          index={drumIndex} positions={positions} euclidean={isEuclidean} onSelect={onSelectStep} />}
        onAccent={(step, accented) => engine.setEuclideanAccent(pattern, track.id, step, accented)}
        onMode={(value) => { setClearedMode(undefined); engine.setTrackSequenceMode(pattern, track.id, value) }}
        onChange={(value) => { setClearedMode(undefined); engine.setEuclidean(pattern, track.id, value) }} />
    </section> : <StepEditor key={index} engine={engine} pattern={pattern} index={index} voice={track.id}
      kind={track.kind} step={sequence.steps[index]} />}
    <div className="inspector-clear">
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
          <div className="flex justify-end gap-2">
            <button type="button" className="button" onClick={() => clearDialog.current?.close()}>取消</button>
            <button type="submit" className="button confirm-clear" disabled={!hasSteps}>确认清空</button>
          </div>
        </form>
      </dialog>
    </div>
  </>
}

export default function TrackInspector({ engine, track, sequence, label, name, pattern, index, length, selectionMode, onSelectStep, page, visible, onDismiss, onAudition, onPageChange, onManage }: TrackInspectorProps) {
  const id = useId()
  const tabs = availablePages(track.kind)
  const active = resolveInspectorPage(track.kind, page)
  const tabButtons = useRef<Partial<Record<InspectorPage, HTMLButtonElement | null>>>({})
  const contents = {
    arrangement: <ArrangementPanel key={pattern} engine={engine} track={track} sequence={sequence} name={name} pattern={pattern} index={index}
      length={length} selectionMode={selectionMode} onSelectStep={onSelectStep} />,
    generator: track.kind === 'bass' ? <BassGenerator key={pattern} active={visible && active === 'generator'} engine={engine} track={track} pattern={pattern} sequence={sequence} />
      : track.kind === 'break' ? <BreakGenerator key={pattern} engine={engine} track={track} pattern={pattern} /> : null,
    sound: <SoundPanel engine={engine} track={track} name={name} />,
    sample: track.kind === 'break' ? <BreakSamplePanel engine={engine} track={track} /> : null,
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, position: number) {
    const { key } = event
    const last = tabs.length - 1
    const target = key === 'ArrowLeft' ? (position + last) % tabs.length
      : key === 'ArrowRight' ? (position + 1) % tabs.length
        : key === 'Home' ? 0 : key === 'End' ? last : null
    if (target === null) return
    event.preventDefault()
    const { id: page } = tabs[target]
    onPageChange(page)
    tabButtons.current[page]?.focus()
  }

  return <aside className="inspector" aria-labelledby={`${id}-title`} data-kind={track.kind}>
    <TrackHeader track={track} label={label} titleId={`${id}-title`} onManage={onManage} onDismiss={onDismiss} />
    {onDismiss && <div className="inspector-mobile-mix inspector-actions" role="group" aria-label="声部混音">
      <button className="button" type="button" onClick={onAudition}><Play aria-hidden="true" />试听</button>
      <button className="button mix" type="button" aria-pressed={track.mix.mute}
        onClick={() => engine.setMix(track.id, { mute: !track.mix.mute })}><VolumeX aria-hidden="true" />静音</button>
      <button className="button mix" type="button" aria-pressed={track.mix.solo}
        onClick={() => engine.setMix(track.id, { solo: !track.mix.solo })}><Headphones aria-hidden="true" />独奏</button>
    </div>}
    <div role="tablist" aria-label="声部配置" className="inspector-tabs">
      {tabs.map(({ id: page, label, Icon }, index) =>
        <button key={page} ref={(element) => { tabButtons.current[page] = element }} type="button" role="tab"
          id={`${id}-${page}-tab`} aria-selected={active === page} aria-controls={`${id}-${page}`}
          tabIndex={active === page ? 0 : -1} onKeyDown={(event) => navigate(event, index)} onClick={() => onPageChange(page)}>
          <Icon aria-hidden="true" />{label}
        </button>)}
    </div>
    {tabs.map(({ id: page }) =>
      <div key={page} className="inspector-page" id={`${id}-${page}`} role="tabpanel" tabIndex={0}
        aria-labelledby={`${id}-${page}-tab`} hidden={active !== page}>
        {contents[page]}
      </div>)}
  </aside>
}
