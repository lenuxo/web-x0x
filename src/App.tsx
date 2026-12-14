import Studio from './workspace/Studio'
import Library from './workspace/Library'
import { useRecording } from './workspace/useRecording'
import PerformanceView from './workspace/PerformanceView'
import {
  ArrowLeft, AudioLines, Copy, Download, FolderOpen, Minus, Play, Plus, Redo2, Square, Undo2,
} from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation, useMatch, useNavigate } from 'react-router'
import { describeTracks, kits, lengths, patternIds, trackVoices, validateImport } from './engine'
import TrackEditor from './inspector/TrackEditor'
import { discardTrackDrafts } from './inspector/toolDraft'
import type { ToolDraftStore } from './inspector/toolDraft'
import type { ToolGroup } from './inspector/tools'
import type { InstrumentId, KitId, Pattern, PatternId, PatternLength, TrackId } from './engine'
import type { Session } from './session'
import LinkPanel from './components/LinkPanel'
import MasterVolume from './components/MasterVolume'
import ProjectMore from './components/ProjectMore'
import { readCompactWorkspace, subscribeCompactWorkspace } from './components/compactWorkspace'
import Sequencer from './workspace/Sequencer'
import WorkspaceLayout from './workspace/WorkspaceLayout'
import { useWorkspaceBounds } from './workspace/useWorkspaceBounds'
import type { WorkspaceView } from './workspace/WorkspaceLayout'
import { LinkConnection } from './link'
import type { LinkStatus } from './link'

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

export default function App({ session, example = false }: { session: Session; example?: boolean }) {
  const { engine } = session
  const saveWarning = useSyncExternalStore(session.subscribe, session.getWarning)
  const playback = useSyncExternalStore(engine.subscribe, engine.getSnapshot)
  const [projectCache, updateProject] = useState(() => ({ revision: playback.revision, data: engine.exportProject() }))
  const project = projectCache.revision === playback.revision ? projectCache.data : engine.exportProject()
  if (projectCache.revision !== playback.revision) {
    updateProject({ revision: playback.revision, data: project })
  }
  const [importVersion, setImportVersion] = useState(0)
  const [selectedId, setVoice] = useState<TrackId>('kick')
  const [trackAction, setTrackAction] = useState<{ kind: 'add' | 'change' | 'remove'; id?: TrackId }>({ kind: 'add' })
  const [instrument, setInstrument] = useState<InstrumentId>('kick')
  const [newKit, setNewKit] = useState<KitId>('909')
  const [pages, setPages] = useState<Partial<Record<PatternId, number>>>({})
  const [cursor, setCursor] = useState<{ pattern: PatternId; voice: TrackId; step: number }>()
  const [stepRequest, requestStep] = useState(0)
  const [accentMode, setAccentMode] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const compact = useSyncExternalStore(subscribeCompactWorkspace, readCompactWorkspace)
  const [gridEnlarged, setGridEnlarged] = useState(false)
  const [desktopView, setDesktopView] = useState<'split' | 'collapsed' | 'expanded'>('split')
  const [tools, setTools] = useState<Record<string, { group: ToolGroup; tool?: string }>>({})
  const [drafts] = useState<ToolDraftStore>(() => new Map())
  const performancePath = example ? '/euclidean-demo/perform' : '/perform'
  const performing = !!useMatch(performancePath)
  const recording = useRecording(engine)
  const studioRoot = example ? '/euclidean-demo/studio/' : '/studio/'
  const section = useMatch(studioRoot + ':tab')?.params.tab
  const studio = section && ['song','mixer','export', ...(!example ? ['library'] : [])].includes(section) ? section : undefined
  const capturing = ['armed','recording','preview'].includes(playback.capture.status)
  const { ref: workspace, singlePane } = useWorkspaceBounds(performing || !!studio)
  const base = example ? '/euclidean-demo' : '/'
  const trackPath = example ? '/euclidean-demo/track/' : '/track/'
  const routeTrack = useMatch(`${trackPath}:trackId`)?.params.trackId
  const location = useLocation()
  const navigate = useNavigate()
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
  const returnToGrid = useRef<{ scrollLeft: number; scrollTop: number; trigger?: HTMLElement }>(null)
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
  const routed = routeTrack && project.tracks.some(({ id }) => id === routeTrack) ? routeTrack : undefined
  const selectedIndex = Math.max(0, project.tracks.findIndex(({ id }) => id === (routed ?? selectedId)))
  const selectedVoice = tracks[selectedIndex]
  const config = project.tracks[selectedIndex]
  const voice = config?.id
  const selectedTrack = pattern.tracks[selectedIndex]
  const isEuclidean = selectedTrack?.mode === 'euclidean'
  const cursorStep = cursor?.pattern === editing && cursor.voice === voice ? cursor.step : -1
  const selectedCycle = isEuclidean ? engine.getEuclideanCycle(editing, selectedTrack.id) : []
  const selectedStep = isEuclidean
    ? (selectedCycle[cursorStep] ? cursorStep : null)
    : (cursorStep >= 0 && cursorStep < pattern.length ? cursorStep : null)
  if (cursorStep >= 0 && selectedStep === null) setCursor(undefined)
  const view: WorkspaceView = singlePane ? (routed || desktopView === 'expanded' ? 'editor' : 'grid')
    : routed ? 'expanded' : config ? desktopView : 'split'
  const gridHidden = view === 'editor' || view === 'expanded'
  const lastGridHidden = useRef(gridHidden)

  useEffect(() => {
    if (routeTrack && !routed) void navigate(base, { replace: true })
  }, [routeTrack, routed, navigate, base])

  useLayoutEffect(() => {
    if (gridHidden === lastGridHidden.current) return
    lastGridHidden.current = gridHidden
    if (gridHidden) {
      workspace.current?.querySelector<HTMLElement>('[aria-label="当前声部"]')?.focus({ preventScroll: true })
      return
    }
    const saved = returnToGrid.current
    if (saved && grid.current) {
      grid.current.scrollLeft = saved.scrollLeft
      grid.current.scrollTop = saved.scrollTop
    }
    const trigger = saved?.trigger?.isConnected ? saved.trigger : grid.current?.querySelector<HTMLElement>('.track-row[data-selected="true"] .track-name')
    trigger?.focus({ preventScroll: true })
  }, [gridHidden, workspace])

  function rememberGrid(trigger?: HTMLElement) {
    if (grid.current) returnToGrid.current = { scrollLeft: grid.current.scrollLeft, scrollTop: grid.current.scrollTop, trigger }
  }

  function selectTool(id: TrackId, group: ToolGroup, tool?: string) {
    setTools((previous) => ({ ...previous, [id]: { group, tool } }))
  }

  function openEditor(id: TrackId, trigger?: HTMLElement) {
    setVoice(id)
    if (singlePane) {
      rememberGrid(trigger)
      void navigate(`${trackPath}${encodeURIComponent(id)}`, { state: { fromGrid: true } })
    } else {
      setDesktopView('split')
    }
  }

  function returnToOverview() {
    if (!routeTrack || !singlePane) setDesktopView('split')
    if (routeTrack) {
      if (location.state?.fromGrid) void navigate(-1)
      else void navigate(base, { replace: true })
    }
  }

  function switchEditorTrack(id: TrackId) {
    setVoice(id)
    if (routeTrack) void navigate(`${trackPath}${encodeURIComponent(id)}`, { replace: true, state: location.state })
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
    void engine.triggerVoice(id).catch((error: unknown) => setNotice(errorText(error)))
  }

  function selectStep(track: Pattern['tracks'][number], step: number, edit = false, trigger?: HTMLElement) {
    setCursor({ pattern: editing, voice: track.id, step })
    if (edit) {
      selectTool(track.id, 'arrangement')
      openEditor(track.id, trigger)
      requestStep((previous) => previous + 1)
    }
    if (track.mode !== 'euclidean' && (step < offset || step >= offset + 16)) {
      setPages((old) => ({ ...old, [editing]: Math.floor(step / 16) }))
    }
  }

  function changeStep(track: Pattern['tracks'][number], step: number, trigger: HTMLElement) {
    selectStep(track, step, track.kind !== 'drum' || selectionMode, trigger)
    if (track.kind !== 'drum' || selectionMode) return
    const hit = track.steps[step]
    if (accentMode) {
      engine.setStep(editing, track.id, step, { kind: 'drum', timing: hit?.kind === 'drum' ? hit.timing : undefined,
        velocity: hit?.kind === 'drum' && hit.velocity >= 0.9 ? 0.72 : 1 })
    } else {
      engine.setStep(editing, track.id, step, hit ? null : { kind: 'drum', velocity: 0.72 })
    }
  }

  function opened() {
    importRequest.current++
    setImportVersion(n => n + 1)
    setPages({})
    setCursor(undefined)
    setTools({})
    setVoice('')
    drafts.clear()
    setDesktopView('split')
    if (routeTrack) void navigate(base, { replace: true })
    setNotice('')
  }

  async function importProject(file?: File) {
    if (!file) return
    const request = ++importRequest.current
    try {
      const candidate = await validateImport(JSON.parse(await file.text()))
      if (request !== importRequest.current) return
      session.importProject(candidate)
      opened()
      setNotice('已导入工程')
    } catch (error) {
      if (request === importRequest.current) setNotice(`导入失败 · ${errorText(error)}`)
    }
  }

  function download(contents: string, filename: string) {
    const blob = new Blob([contents], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
  }

  function exportProject() {
    download(JSON.stringify(engine.exportProject(), null, 2), 'web-x0x.json')
  }

  async function exportBackup() {
    try {
      const previous = await session.previous()
      download(JSON.stringify(previous), 'web-x0x-backup.json')
    } catch (error) {
      setNotice(errorText(error))
    }
  }

  useEffect(() => {
    function keydown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.key.toLowerCase() !== 'z') return
      if (document.querySelector('dialog[open]') || (event.target instanceof HTMLElement &&
        event.target.closest('textarea, select, input:not([type=range]), [contenteditable=true]'))) return
      event.preventDefault()
      engine.restoreEdit(event.shiftKey ? 'redo' : 'undo')
    }
    const finish = () => engine.groupEdits(false)
    window.addEventListener('keydown', keydown)
    window.addEventListener('pointerup', finish)
    window.addEventListener('pointercancel', finish)
    window.addEventListener('blur', finish)
    return () => {
      finish()
      window.removeEventListener('keydown', keydown)
      window.removeEventListener('pointerup', finish)
      window.removeEventListener('pointercancel', finish)
      window.removeEventListener('blur', finish)
    }
  }, [engine])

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

  function expandEditor() {
    rememberGrid()
    setDesktopView('expanded')
  }

  const inspector = config ? <TrackEditor engine={engine} track={config} view={view} tracks={tracks} drafts={drafts} stepRequest={stepRequest}
    sequence={selectedTrack} name={selectedVoice.name} label={selectedVoice.label} pattern={editing} index={selectedStep} length={pattern.length}
    selectionMode={selectionMode} onSelectStep={(step) => selectStep(selectedTrack, step)} onClearStep={() => setCursor(undefined)}
    selection={tools[config.id] ?? { group: 'arrangement' }} visible={view !== 'grid' && view !== 'collapsed'}
    requestExpand={!singlePane && view === 'split' ? expandEditor : undefined}
    onClose={returnToOverview} onExpand={expandEditor} onCollapse={() => setDesktopView(view === 'collapsed' ? 'split' : 'collapsed')}
    onTrackChange={switchEditorTrack} onAudition={() => audition(config.id)}
    onToolChange={(group, tool) => selectTool(config.id, group, tool)} onManage={manageTrack} />
    : <div className="empty-tracks">请选择或<button type="button" className="button add-track" onClick={() => manageTrack('add')}>添加声部</button></div>

  return (
    <div className="shell" data-workspace={performing ? 'performance' : view} onPointerDownCapture={event => {
      if (event.target instanceof HTMLInputElement && event.target.type === 'range') engine.groupEdits(true)
    }}>
      <header className="masthead">
        <div className="brand">
          <AudioLines size={22} aria-hidden="true" />
          <h1>Web X0X</h1>
          <Link className="button performance-link" to={performing ? base : performancePath} aria-pressed={performing}>
            {performing ? '返回编排' : '演奏'}
          </Link>
          <Link className="button" to={studio ? base : studioRoot + 'song'} aria-pressed={!!studio}>
            {studio ? '返回网格' : '编曲'}
          </Link>
        </div>
        <div className="project-actions">
          <button className="button" aria-label="撤销" title="撤销 (Ctrl / ⌘ Z)" disabled={!engine.canUndo}
            onClick={() => engine.restoreEdit('undo')}><Undo2 /></button>
          <button className="button" aria-label="重做" title="重做 (Ctrl / ⌘ Shift Z)" disabled={!engine.canRedo}
            onClick={() => engine.restoreEdit('redo')}><Redo2 /></button>
          <button className="button" aria-label="导入工程" onClick={() => upload.current?.click()}>
            <FolderOpen aria-hidden="true" /><span>导入工程</span>
          </button>
          <button className="button" aria-label="导出 JSON" onClick={exportProject}>
            <Download aria-hidden="true" /><span>导出 JSON</span>
          </button>
          <input ref={upload} type="file" accept=".json,application/json" hidden
            onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void importProject(file) }} />
          <ProjectMore onBackup={exportBackup} example={example} saveWarning={saveWarning} />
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
            {playback.queued && <span className="queue-label" role="status">待切换 {playback.queued}</span>}
          </div>
          {!!recording.rate && <Link className="recording-link" to={studioRoot + 'export'}>● REC {recording.seconds}s</Link>}
          <MasterVolume value={project.master} onChange={(value) => engine.setMaster(value)} />
        </section>

        {(saveWarning || notice || playback.breakError || playback.status === 'interrupted') && (
          <p className="feedback" role="status">{saveWarning || notice || playback.breakError || '音频已中断。点击重新播放继续。'}</p>
        )}
        {session.failedSource !== null && <button className="button" onClick={() =>
          download(session.failedSource ?? '', 'web-x0x-recovery.json')}>导出原始记录</button>}
        <section className="sequence-tools" aria-labelledby="pattern-title">
          <div className="pattern-bank">
            <h2 id="pattern-title">Pattern</h2>
            <div className="patterns" role="group" aria-label="Pattern 槽">
              {patternIds.map((id) => <button key={id} className="button slot" data-live={playback.pattern === id && playing}
                aria-label={`Pattern ${id}`} disabled={capturing || playback.songRow !== null} aria-pressed={editing === id} onClick={() => engine.queuePattern(id)}>{id}</button>)}
            </div>
          </div>
          {!performing && !studio && <div className="sequence-actions">
            <label className="length-control">长度
              <select aria-label="Pattern 长度" value={pattern.length}
                onChange={(event) => engine.setPatternLength(editing, Number(event.currentTarget.value) as PatternLength)}>
                {lengths.map((length) => <option key={length} value={length}>{length} 步</option>)}
              </select>
            </label>
            <button className="button" onClick={showCopy}><Copy aria-hidden="true" />复制 Pattern</button>
            <button className="button add-track" onClick={() => manageTrack('add')}><Plus aria-hidden="true" />添加声部</button>
          </div>}
        </section>

        {studio ? <div className="stage" ref={workspace}>
          <Studio key={importVersion} engine={engine} project={project} tab={studio} root={studioRoot}
            recording={recording} report={setNotice} library={!example && <Library session={session}
              title={project.title ?? '我的工程'} changed={opened} backup={exportBackup} download={exportProject}
              upload={() => upload.current?.click()} restore={async () => {
                session.importProject(await session.previous())
                opened()
              }} />} />
        </div> : performing ? <div className="stage" ref={workspace}>
          <PerformanceView example={example} key={importVersion} engine={engine} project={project} />
        </div> : <WorkspaceLayout area={workspace} view={view} editor={inspector} overview={
          <Sequencer engine={engine} grid={grid} compact={compact} editing={editing} pattern={pattern} page={page}
            tracks={tracks} configs={project.tracks} voice={voice} selectedStep={selectedStep} selectedCycle={selectedCycle} playingStep={playingStep}
            selectionMode={selectionMode} accentMode={accentMode} gridEnlarged={gridEnlarged}
            onPageChange={(index) => setPages((old) => ({ ...old, [editing]: index }))}
            onToggleSelection={() => { setSelectionMode(!selectionMode); setAccentMode(false) }}
            onToggleAccent={() => { setAccentMode(!accentMode); setSelectionMode(false) }}
            onToggleZoom={() => {
              if (gridEnlarged && grid.current) grid.current.scrollLeft = 0
              setGridEnlarged(!gridEnlarged)
            }}
            onAudition={audition} onOpenTrack={openEditor} onStep={changeStep} onEuclideanStep={selectStep} />
        } />}
      </main>

      <dialog ref={trackDialog} className="copy-dialog track-dialog" aria-labelledby="track-dialog-title">
        <form onSubmit={(event) => {
          event.preventDefault()
          if (trackAction.kind === 'add') {
            switchEditorTrack(engine.addTrack(instrument, newKit))
          } else if (actionTrack) {
            if (trackAction.kind === 'change') {
              engine.setInstrument(actionTrack.id, instrument)
              if (actionConfig?.kind !== chosenInstrument.kind) {
                discardTrackDrafts(drafts, actionTrack.id)
                selectTool(actionTrack.id, 'arrangement')
                setCursor(undefined)
              }
            } else {
              engine.removeTrack(actionTrack.id)
              discardTrackDrafts(drafts, actionTrack.id)
              setTools((current) => {
                const next = { ...current }
                delete next[actionTrack.id]
                return next
              })
              setCursor((current) => current?.voice === actionTrack.id ? undefined : current)
              const next = tracks[actionIndex + 1]?.id ?? tracks[actionIndex - 1]?.id
              if (next) switchEditorTrack(next)
              else { setVoice(''); returnToOverview() }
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
