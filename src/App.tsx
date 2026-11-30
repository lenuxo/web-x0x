import {
  ArrowLeft, ArrowUpRight, AudioLines, Copy, Diamond, MousePointer2,
  Download, FolderOpen, Headphones, Minus, Play, Plus, SlidersHorizontal, Square, VolumeX, ZoomIn, ZoomOut,
} from 'lucide-react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { CSSProperties, KeyboardEvent } from 'react'
import { Link } from 'react-router'
import { describeTracks, kits, lengths, makeEuclideanCycle, noteName, patternIds, trackVoices } from './engine'
import { EuclideanTrackRow } from './EuclideanEditor'
import TrackInspector from './inspector/TrackInspector'
import { resolveInspectorPage } from './inspector/pages'
import type { InspectorPage } from './inspector/pages'
import type { InstrumentId, KitId, Pattern, PatternId, PatternLength, TrackId } from './engine'
import type { Session } from './session'
import LinkPanel from './components/LinkPanel'
import MasterVolume from './components/MasterVolume'
import ProjectMore from './components/ProjectMore'
import TrackSettingsDialog from './components/TrackSettingsDialog'
import { readCompactWorkspace, subscribeCompactWorkspace } from './components/compactWorkspace'
import { LinkConnection } from './link'
import type { LinkStatus } from './link'

const padIndices = Array.from({ length: 16 }, (_, index) => index)
const formatStep = (step: number) => String(step + 1).padStart(2, '0')
const errorText = (error: unknown) => error instanceof Error ? error.message : String(error)

function Tempo({ tempo, min, max, onChange }: { tempo: number; min: number; max: number; onChange: (tempo: number) => void }) {
  return (
    <div className="tempo">
      <button className="button tempo-nudge" aria-label="减少 1 BPM" onClick={() => onChange(Math.max(min, tempo - 1))}><Minus aria-hidden="true" /></button>
      <label className="tempo-readout">
        <input key={tempo} type="number" min={min} max={max} step="any" inputMode="numeric" aria-label="速度 BPM" defaultValue={tempo}
          onBlur={(event) => {
            const next = event.currentTarget.valueAsNumber
            const value = Number.isFinite(next) ? Math.max(min, Math.min(max, next)) : tempo
            event.currentTarget.value = String(value)
            if (value !== tempo) onChange(value)
          }}
          onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur() }} />
        <span>BPM</span>
      </label>
      <button className="button tempo-nudge" aria-label="增加 1 BPM" onClick={() => onChange(Math.min(max, tempo + 1))}><Plus aria-hidden="true" /></button>
    </div>
  )
}

function StepRow({ track, name, offset, playingStep, cursor, selectionMode, accentMode, onChange }: {
  track: Pattern['tracks'][number]
  name: string
  offset: number
  playingStep: number | null
  cursor: number | null
  accentMode: boolean
  selectionMode: boolean
  onChange: (step: number) => void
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
            onClick={() => onChange(step)}>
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

export default function App({ session, example = false }: { session: Session; example?: boolean }) {
  const { engine, warning, saveWarning } = session
  const playback = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  const [projectCache, updateProject] = useState(() => ({ revision: playback.revision, data: engine.exportProject() }))
  const project = projectCache.revision === playback.revision ? projectCache.data : engine.exportProject()
  if (projectCache.revision !== playback.revision) {
    updateProject({ revision: playback.revision, data: project })
  }
  const [selectedId, setVoice] = useState<TrackId>('kick')
  const [trackAction, setTrackAction] = useState<{ kind: 'add' | 'change' | 'remove'; id?: TrackId }>({ kind: 'add' })
  const [instrument, setInstrument] = useState<InstrumentId>('kick')
  const [newKit, setNewKit] = useState<KitId>('909')
  const [pages, setPages] = useState<Partial<Record<PatternId, number>>>({})
  const [cursor, setCursor] = useState<{ pattern: PatternId; voice: TrackId; step: number }>()
  const [accentMode, setAccentMode] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const compact = useSyncExternalStore(subscribeCompactWorkspace, readCompactWorkspace)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [gridEnlarged, setGridEnlarged] = useState(false)
  const [inspectorPage, setInspectorPage] = useState<InspectorPage>('arrangement')
  const [projectEpoch, setProjectEpoch] = useState(0)
  const [starting, setStarting] = useState(false)
  const [linkState, setLinkState] = useState<LinkStatus>({ status: 'off' })
  const link = useRef<LinkConnection>(null)
  const linkConnected = linkState.status === 'connected'
  const [notice, setNotice] = useState('')
  const [copySource, setCopySource] = useState<PatternId>('A')
  const [copyTarget, setCopyTarget] = useState<PatternId>('B')
  const importRequest = useRef(0)
  const upload = useRef<HTMLInputElement>(null)
  const grid = useRef<HTMLDivElement>(null)
  const trackDialog = useRef<HTMLDialogElement>(null)
  const copyDialog = useRef<HTMLDialogElement>(null)

  const editing = playback.queued ?? playback.pattern
  const pattern = project.patterns[editing]
  const pageCount = pattern.length / 16
  const page = Math.min(pages[editing] ?? 0, pageCount - 1)
  const offset = page * 16
  const playingStep = playback.pattern === editing ? playback.step : null
  const playing = playback.status === 'playing'
  const awaitingLinkBeat = linkConnected && playing && playback.step === null
  const tracks = describeTracks(project.tracks)
  const selectedIndex = Math.max(0, project.tracks.findIndex(({ id }) => id === selectedId))
  const selectedVoice = tracks[selectedIndex]
  const config = project.tracks[selectedIndex]
  const voice = config?.id
  const selectedTrack = pattern.tracks[selectedIndex]
  const isEuclidean = selectedTrack?.mode === 'euclidean'
  const cursorStep = cursor?.pattern === editing && cursor.voice === voice ? cursor.step : -1
  const selectedCycle = isEuclidean ? engine.getEuclideanCycle(editing, selectedTrack.id) : []
  const selectedStep = isEuclidean
    ? (selectedCycle[cursorStep] ? cursorStep : Math.max(0, selectedCycle.indexOf(true)))
    : (cursorStep >= offset && cursorStep < offset + 16 ? cursorStep : offset)
  const isDrum = config?.kind === 'drum'
  const gridLength = Math.max(16, ...pattern.tracks.map((track) => track.mode === 'euclidean' ? track.euclidean?.steps ?? 0 : 0))

  function selectVoice(id: TrackId) {
    setVoice(id)
    const kind = tracks.find((track) => track.id === id)?.kind
    setInspectorPage((page) => resolveInspectorPage(kind, page))
  }

  const actionIndex = tracks.findIndex(({ id }) => id === trackAction.id)
  const actionTrack = tracks[actionIndex]
  const actionConfig = project.tracks[actionIndex]
  const chosenInstrument = trackVoices.find(({ id }) => id === instrument)!

  function toggleLink() {
    if (linkState.status === 'connected' || linkState.status === 'connecting') {
      link.current?.disconnect()
      return
    }
    let attached = false
    const connection = new LinkConnection((state) => {
      setLinkState(state)
      if (state.status === 'connected' && !attached) {
        attached = true
        const resume = engine.getSnapshot().status === 'playing'
        engine.setBeatClock(connection)
        if (resume) void engine.play().catch((error: unknown) => setNotice(errorText(error)))
      } else if (state.status !== 'connected') {
        attached = false
        engine.setBeatClock()
      }
    })
    link.current = connection
    connection.connect()
  }

  useEffect(() => () => {
    importRequest.current++
    link.current?.disconnect()
    engine.stop()
  }, [engine])

  async function togglePlayback() {
    if (starting) return
    if (playing) {
      engine.stop()
      return
    }
    setNotice('')
    setStarting(true)
    try { await engine.play() } catch (error) { setNotice(errorText(error)) }
    finally { setStarting(false) }
  }

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.code !== 'Space' || event.repeat || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return
      if (event.target instanceof Element && event.target.closest('input, button, select, textarea, a, [contenteditable]')) return
      event.preventDefault()
      void togglePlayback()
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  })

  function audition(id: TrackId) {
    selectVoice(id)
    void engine.triggerVoice(id).catch((error: unknown) => setNotice(errorText(error)))
  }

  function selectStep(track: Pattern['tracks'][number], step: number, edit = false) {
    setVoice(track.id)
    setInspectorPage('arrangement')
    setCursor({ pattern: editing, voice: track.id, step })
    if (compact && edit) setSettingsOpen(true)
    if (track.mode !== 'euclidean' && (step < offset || step >= offset + 16)) {
      setPages((old) => ({ ...old, [editing]: Math.floor(step / 16) }))
    }
  }

  function changeStep(track: Pattern['tracks'][number], step: number) {
    selectStep(track, step, track.kind !== 'drum' || selectionMode)
    if (track.kind !== 'drum' || selectionMode) return
    const hit = track.steps[step]
    if (accentMode && isDrum && !isEuclidean) {
      engine.setStep(editing, track.id, step, { kind: 'drum', timing: hit?.kind === 'drum' ? hit.timing : undefined,
        velocity: hit?.kind === 'drum' && hit.velocity >= 0.9 ? 0.72 : 1 })
    } else {
      engine.setStep(editing, track.id, step, hit ? null : { kind: 'drum', velocity: 0.72 })
    }
  }

  async function importProject(file?: File) {
    if (!file) return
    const request = ++importRequest.current
    try {
      const contents = await file.text()
      if (request !== importRequest.current) return
      engine.loadProject(JSON.parse(contents))
      setPages({})
      setCursor(undefined)
      setInspectorPage('arrangement')
      setSettingsOpen(false)
      setProjectEpoch((epoch) => epoch + 1)
      setNotice('已导入工程')
    } catch (error) {
      if (request === importRequest.current) setNotice(`导入失败 · ${errorText(error)}`)
    }
  }

  function exportProject() {
    const blob = new Blob([JSON.stringify(engine.exportProject(), null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'web-x0x.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  }

  function showCopy() {
    const remaining = patternIds.filter((id) => id !== editing)
    setCopySource(editing)
    setCopyTarget(remaining.find((id) => !project.patterns[id].tracks.some((track) => track.steps.some(Boolean) || (track.mode === 'euclidean' && track.euclidean?.pulses))) ?? remaining[0])
    copyDialog.current?.showModal()
  }

  function manageTrack(kind: 'add' | 'change' | 'remove') {
    setTrackAction({ kind, id: kind === 'add' ? undefined : voice })
    setInstrument(kind === 'add' ? 'kick' : config!.instrument)
    setNewKit('909')
    trackDialog.current?.showModal()
  }

  const inspector = config && <TrackInspector key={`${projectEpoch}-${config.id}-${config.instrument}`} engine={engine} track={config}
    sequence={selectedTrack} name={selectedVoice.name} label={selectedVoice.label} pattern={editing} index={selectedStep} length={pattern.length}
    selectionMode={selectionMode} onSelectStep={(step) => selectStep(selectedTrack, step)} page={inspectorPage}
    visible={!compact || settingsOpen} onDismiss={compact ? () => setSettingsOpen(false) : undefined}
    onAudition={() => audition(config.id)} onPageChange={setInspectorPage} onManage={manageTrack} />

  return (
    <div className="shell">
      <header className="masthead">
        <div className="brand">
          <AudioLines size={22} aria-hidden="true" />
          <h1>Web X0X</h1>
          <span className="subtitle">步进鼓机</span>
        </div>
        <div className="project-actions">
          <button className="button" aria-label="导入工程" onClick={() => upload.current?.click()}>
            <FolderOpen aria-hidden="true" /><span>导入工程</span>
          </button>
          <button className="button" aria-label="导出 JSON" onClick={exportProject}>
            <Download aria-hidden="true" /><span>导出 JSON</span>
          </button>
          <input ref={upload} type="file" accept=".json,application/json" hidden
            onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void importProject(file) }} />
          <ProjectMore example={example} saveWarning={saveWarning} />
        </div>
      </header>

      <main>
        {example && <div className="demo-banner">
          <span>欧几里得示例</span>
          <Link to="/" className="button"><ArrowLeft size={14} aria-hidden="true" />返回工程</Link>
        </div>}
        <section className="transport" aria-label="播放控制">
          <div className="play-group">
            <button className="button play-button" data-playing={playing} onClick={() => void togglePlayback()} disabled={starting}
              title={awaitingLinkBeat ? '等待 Link 小节入拍，点击取消播放' : undefined}>
              {playing ? <Square fill="currentColor" aria-hidden="true" /> : <Play fill="currentColor" aria-hidden="true" />}
              {starting ? '启动中' : playing
                ? (awaitingLinkBeat ? '等待入拍' : '停止')
                : playback.status === 'interrupted' ? '重新播放' : '播放'}
            </button>
            <Tempo tempo={linkConnected ? Math.round(linkState.bpm * 100) / 100 : project.tempo} min={linkConnected ? 20 : 40} max={linkConnected ? 999 : 240}
              onChange={(tempo) => linkConnected ? link.current?.setTempo(tempo) : engine.setTempo(tempo)} />
            <LinkPanel state={linkState} awaitingBeat={awaitingLinkBeat} onToggle={toggleLink} />
          </div>
          <div className="position" aria-label="播放位置">
            <div className="beat-lights" aria-hidden="true">
              {[0, 1, 2, 3].map((beat) => <i key={beat} data-lit={playback.step !== null && Math.floor(playback.step % 16 / 4) === beat} />)}
            </div>
            <span>{playback.pattern} / {playback.step === null ? '—' : formatStep(playback.step)}</span>
          </div>
          <MasterVolume value={project.master} onChange={(value) => engine.setMaster(value)} />
        </section>

        {(saveWarning || notice || warning || playback.breakError || playback.status === 'interrupted') && (
          <p className="feedback" role="status">{saveWarning || notice || warning || playback.breakError || '音频已中断。点击重新播放继续。'}</p>
        )}
        <section className="sequence-tools" aria-labelledby="pattern-title">
          <div className="pattern-bank">
            <h2 id="pattern-title">Pattern</h2>
            <div className="patterns" role="group" aria-label="Pattern 槽">
              {patternIds.map((id) => <button key={id} className="button slot" data-live={playback.pattern === id && playing}
                aria-label={`Pattern ${id}`} aria-pressed={editing === id} onClick={() => engine.queuePattern(id)}>{id}</button>)}
            </div>
          </div>
          <div className="sequence-actions">
            <label className="length-control">长度
              <select aria-label="Pattern 长度" value={pattern.length}
                onChange={(event) => engine.setPatternLength(editing, Number(event.currentTarget.value) as PatternLength)}>
                {lengths.map((length) => <option key={length} value={length}>{length} 步</option>)}
              </select>
            </label>
            <button className="button" onClick={showCopy}><Copy aria-hidden="true" />复制 Pattern</button>
            <button className="button add-track" onClick={() => manageTrack('add')}><Plus aria-hidden="true" />添加声部</button>
          </div>
        </section>

        <div className="workspace" data-inspector={Boolean(config)}>
          <section className="sequencer" aria-label="步进编排">
            <div className="edit-bar flex flex-wrap items-center justify-between gap-2">
              <div className="pages flex items-center gap-1.5" role="group" aria-label="小节">
                {Array.from({ length: pageCount }, (_, index) => (
                  <button key={index} className="button page" aria-label={`第 ${index + 1} 小节`} aria-pressed={page === index}
                    onClick={() => setPages((old) => ({ ...old, [editing]: index }))}>{index + 1}</button>
                ))}
                <span className="page-caption">小节 · {formatStep(offset)}–{formatStep(offset + 15)}</span>
              </div>
              <div className="grid-controls flex items-center gap-2.5">
                {playback.queued && <span className="queue-label" role="status">待切换 {playback.queued}</span>}
                {isDrum && <button className="button mode" aria-pressed={selectionMode}
                  onClick={() => { setSelectionMode(!selectionMode); setAccentMode(false); setInspectorPage('arrangement') }}>
                  <MousePointer2 size={12} aria-hidden="true" />选步
                </button>}
                {isDrum && !isEuclidean && <button className="button mode" aria-pressed={accentMode} onClick={() => { setAccentMode(!accentMode); setSelectionMode(false) }}>
                  <Diamond size={12} aria-hidden="true" /> 重音
                </button>}
                {compact && <button className="button mode grid-zoom" type="button" aria-label="放大网格" aria-pressed={gridEnlarged}
                  title={gridEnlarged ? '缩回完整 16 步' : '放大网格'} onClick={() => {
                    if (gridEnlarged && grid.current) grid.current.scrollLeft = 0
                    setGridEnlarged(!gridEnlarged)
                  }}>
                  {gridEnlarged ? <ZoomOut aria-hidden="true" /> : <ZoomIn aria-hidden="true" />}
                </button>}
              </div>
            </div>
            {compact && (gridLength > 16 || gridEnlarged) && <p className="grid-hint">横滑查看后续步进</p>}
            <div className="sequence-table" ref={grid} role="region" aria-label="全声部网格" tabIndex={compact ? 0 : undefined} data-enlarged={gridEnlarged}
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
                const mix = project.tracks[index].mix
                const euclidean = track.mode === 'euclidean' ? track.euclidean : undefined
                return (
                  <div key={item.id} className="sequence-row track-row" data-track-kind={track.kind} data-selected={voice === item.id}>
                    <div className="track-controls">
                      <button className="button preview" aria-label={`试听${item.name}`} title={`试听${item.name}`} onClick={() => audition(item.id)}>
                        <Play size={12} aria-hidden="true" />
                      </button>
                      <button className="track-name" aria-pressed={compact ? undefined : voice === item.id}
                        aria-haspopup={compact ? 'dialog' : undefined} aria-label={compact ? `${item.label} 声部设置` : undefined} onClick={(event) => {
                          selectVoice(item.id)
                          if (compact) {
                            event.currentTarget.focus({ preventScroll: true })
                            setSettingsOpen(true)
                          }
                        }}>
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
                        selected={voice === track.id ? selectedStep : undefined} selectionMode={selectionMode}
                        onSelect={(step) => selectStep(track, step, selectionMode)}
                        onAccent={(step, accented) => engine.setEuclideanAccent(editing, track.id, step, accented)} />
                    ) : <StepRow track={track} name={item.name} offset={offset} playingStep={playingStep}
                      cursor={track.id === voice ? selectedStep : null} selectionMode={selectionMode} accentMode={accentMode && !isEuclidean} onChange={(step) => changeStep(track, step)} />}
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

          {compact && config && <TrackSettingsDialog open={settingsOpen} label={`${selectedVoice.label} 声部配置`} onClose={() => setSettingsOpen(false)}>
            {inspector}
          </TrackSettingsDialog>}
          {!compact && inspector}
        </div>
      </main>

      <dialog ref={trackDialog} className="copy-dialog track-dialog" aria-labelledby="track-dialog-title">
        <form onSubmit={(event) => {
          event.preventDefault()
          if (trackAction.kind === 'add') {
            setVoice(engine.addTrack(instrument, newKit))
            setInspectorPage('arrangement')
          } else if (actionTrack) {
            if (trackAction.kind === 'change') {
              engine.setInstrument(actionTrack.id, instrument)
              setInspectorPage((page) => resolveInspectorPage(chosenInstrument.kind, page))
            } else {
              engine.removeTrack(actionTrack.id)
              setSettingsOpen(false)
              selectVoice(tracks[actionIndex + 1]?.id ?? tracks[actionIndex - 1]?.id ?? '')
            }
          }
          trackDialog.current?.close()
        }}>
          <h2 id="track-dialog-title">{trackAction.kind === 'add' ? '添加声部' :
            trackAction.kind === 'change' ? `更换 ${actionTrack?.name ?? ''} 的器乐` : `删除 ${actionTrack?.name ?? ''}？`}</h2>
          {trackAction.kind !== 'remove' && <label>器乐
            <select aria-label="器乐" value={instrument} onChange={(event) => setInstrument(event.currentTarget.value as InstrumentId)}>
              {([['drum', '鼓'], ['bass', '贝斯'], ['break', '循环']] as const).map(([kind, label]) => (
                <optgroup key={kind} label={label}>
                  {trackVoices.filter((item) => item.kind === kind).map((item) => (
                    <option key={item.id} value={item.id}>{item.kind === 'drum' ? item.name : item.label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>}
          {trackAction.kind === 'add' && chosenInstrument.kind === 'drum' && (
            <label>鼓组<select aria-label="新声部鼓组" value={newKit} onChange={(event) => setNewKit(event.currentTarget.value as KitId)}>
              {kits.map((kit) => <option key={kit}>{kit}</option>)}
            </select></label>
          )}
          {trackAction.kind === 'change' && <p>{chosenInstrument.kind === actionConfig?.kind
            ? '保留各 Pattern 的步进，使用新器乐的默认音色。'
            : '保留各 Pattern 的触发位置，音高和切片等属性会按新器乐重新设置。'}</p>}
          {trackAction.kind === 'remove' && <p>此操作会移除此声部在所有 Pattern 中的步进。</p>}
          <div className="flex justify-end gap-2">
            <button type="button" className="button" onClick={() => trackDialog.current?.close()}>取消</button>
            <button className="button confirm" type="submit"
              disabled={trackAction.kind === 'change' && actionConfig?.instrument === instrument}>
              {trackAction.kind === 'add' ? '添加' : trackAction.kind === 'change' ? '更换' : '删除'}
            </button>
          </div>
        </form>
      </dialog>
      <dialog ref={copyDialog} className="copy-dialog" aria-labelledby="copy-title">
        <form onSubmit={(event) => {
          event.preventDefault()
          engine.copyPattern(copySource, copyTarget)
          copyDialog.current?.close()
          setNotice(`已将 Pattern ${copySource} 复制到 ${copyTarget}`)
        }}>
          <h2 id="copy-title">复制 Pattern {copySource}</h2>
          <label>目标 Pattern
            <select value={copyTarget} onChange={(event) => setCopyTarget(event.currentTarget.value as PatternId)}>
              {patternIds.filter((id) => id !== copySource).map((id) => <option key={id}>{id}</option>)}
            </select>
          </label>
          <p>复制会替换目标的步进和长度。</p>
          <div className="flex justify-end gap-2">
            <button type="button" className="button" onClick={() => copyDialog.current?.close()}>取消</button>
            <button className="button confirm" type="submit" disabled={copySource === copyTarget}>复制</button>
          </div>
        </form>
      </dialog>
    </div>
  )
}
