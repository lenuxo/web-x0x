import { ArrowDownToLine, ArrowLeft, ArrowRightLeft, ChevronLeft, ChevronRight, Drum, Ellipsis, Headphones, Maximize2, Play, Scissors, Trash2, VolumeX, Waves } from 'lucide-react'
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { TrackId } from '../engine'
import type { WorkspaceView } from '../workspace/WorkspaceLayout'
import { ToolDraftContext } from './toolDraft'
import type { ToolDraftStore } from './toolDraft'
import { editorTools, toolGroups } from './tools'
import type { ToolContext, ToolGroup } from './tools'

const trackIcons = { drum: Drum, bass: Waves, break: Scissors }

type TrackEditorProps = ToolContext & {
  label: string
  tracks: { id: TrackId; label: string }[]
  selection: { group: ToolGroup; tool?: string }
  drafts: ToolDraftStore
  stepRequest: number
  view: WorkspaceView
  onClose: () => void
  onExpand: () => void
  onCollapse: () => void
  onTrackChange: (id: TrackId) => void
  onAudition: () => void
  onToolChange: (group: ToolGroup, tool?: string) => void
  onManage: (action: 'change' | 'remove') => void
}

function railStep(panel: HTMLElement) {
  const fixed = Array.from(panel.querySelectorAll<HTMLElement>('[data-dock]'))
    .reduce((sum, card) => sum + card.offsetWidth, 0)
  const width = panel.clientWidth - fixed - 18
  const card = panel.querySelector<HTMLElement>('.editor-card:not([data-dock])')
  const stride = (card?.offsetWidth ?? 252) + 6
  return Math.max(1, Math.floor(width / stride)) * stride
}

export default function TrackEditor({
  label, tracks, selection, drafts, stepRequest, view, onClose, onExpand, onCollapse, onTrackChange, onAudition,
  onToolChange, onManage, ...context
}: TrackEditorProps) {
  const id = useId()
  const { track, pattern, engine } = context
  const available = editorTools.filter((tool) => tool.supports?.(context) ?? true)
  const groups = toolGroups.filter(({ id }) => available.some((tool) => tool.group === id))
  const group = groups.find(({ id }) => id === selection.group) ?? groups[0]
  const groupTools = available.filter((tool) => tool.group === group.id)
  const tool = groupTools.find(({ id }) => id === selection.tool) ?? groupTools[0]
  const tabButtons = useRef<Partial<Record<ToolGroup, HTMLButtonElement | null>>>({})
  const menuButton = useRef<HTMLButtonElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const railPositions = useRef(new Map<string, number>())
  const [railEdges, setRailEdges] = useState({ left: false, right: false })
  const lastStepRequest = useRef(stepRequest)
  const [managingTrack, setManagingTrack] = useState<TrackId>()
  const managing = managingTrack === track.id
  const Icon = trackIcons[track.kind]
  const scope = tool.scope === 'pattern' ? `Pattern ${pattern}` : '所有 Pattern 共用'
  const key = JSON.stringify([track.id, tool.scope === 'pattern' ? pattern : null, tool.id])

  const { generatorPreview, bassPreview, rotationPreview } = engine.getSnapshot()
  const preview = generatorPreview ?? bassPreview ?? rotationPreview
  const hearing = preview?.pattern === pattern && preview.voice === track.id
  useLayoutEffect(() => {
    if (view !== 'editor' || !hearing || !page.current) return
    page.current.scrollTop = 0
    if (page.current.clientHeight >= window.innerHeight) {
      page.current.querySelector('[data-dock="preview"]')?.scrollIntoView({ block: 'start' })
    }
  }, [view, hearing])

  const measureRail = useCallback(() => {
    const panel = page.current
    const left = Boolean(panel && view === 'split' && panel.scrollLeft > 1)
    const right = Boolean(panel && view === 'split' && panel.scrollLeft + panel.clientWidth < panel.scrollWidth - 1)
    setRailEdges((previous) => previous.left === left && previous.right === right ? previous : { left, right })
  }, [view])

  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = 0
  }, [key])

  useLayoutEffect(() => {
    const panel = page.current
    if (!panel) return
    if (view === 'split') panel.scrollLeft = railPositions.current.get(key) ?? 0
    measureRail()
    const observer = new ResizeObserver(measureRail)
    observer.observe(panel)
    if (panel.firstElementChild) observer.observe(panel.firstElementChild)
    return () => observer.disconnect()
  }, [key, measureRail, view])

  useLayoutEffect(() => {
    if (!context.visible || stepRequest === lastStepRequest.current) return
    lastStepRequest.current = stepRequest
    page.current?.querySelector('[data-editor-step]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }, [stepRequest, context.visible])

  function navigateTabs(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = groups.length - 1
    const target = event.key === 'ArrowLeft' ? (index + last) % groups.length
      : event.key === 'ArrowRight' ? (index + 1) % groups.length
        : event.key === 'Home' ? 0 : event.key === 'End' ? last : undefined
    if (target === undefined) return
    event.preventDefault()
    const next = groups[target].id
    onToolChange(next)
    tabButtons.current[next]?.focus()
  }

  function manage(action: 'change' | 'remove') {
    menuButton.current?.focus()
    setManagingTrack(undefined)
    onManage(action)
  }

  if (view === 'collapsed') return <div className="editor-collapsed">
    <span>{label} <span className="inspector-scope">· Pattern {pattern}</span></span>
    <button type="button" className="button" onClick={onCollapse}><Maximize2 aria-hidden="true" />打开编辑器</button>
  </div>

  return <section className="inspector" aria-label="声部编辑器" data-kind={track.kind}>
    <header className="inspector-header" onKeyDown={(event) => {
      if (managing && event.key === 'Escape') {
        setManagingTrack(undefined)
        menuButton.current?.focus()
      }
    }}>
      <div className="inspector-identity">
        {(view === 'editor' || view === 'expanded') && <button className="button editor-return" type="button" onClick={onClose}>
          <ArrowLeft aria-hidden="true" />{view === 'editor' ? '返回网格' : '恢复分屏'}
        </button>}
        <div className="editor-target">
          <Icon className="inspector-instrument" aria-hidden="true" />
          <select aria-label="当前声部" value={track.id} onChange={(event) => onTrackChange(event.currentTarget.value)}>
            {tracks.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
          <span className="inspector-scope editor-scope">编辑 {pattern}{tool.scope === 'track' && ` · ${scope}`}</span>
        </div>
        <div className="editor-actions">
          <button className="button editor-icon" type="button" onClick={onAudition} title="试听声部" aria-label="试听声部"><Play aria-hidden="true" /></button>
          <button className="button editor-icon" type="button" aria-label="静音当前声部" title="静音" aria-pressed={track.mix.mute}
            onClick={() => engine.setMix(track.id, { mute: !track.mix.mute })}><VolumeX aria-hidden="true" /></button>
          <button className="button editor-icon" type="button" aria-label="独奏当前声部" title="独奏" aria-pressed={track.mix.solo}
            onClick={() => engine.setMix(track.id, { solo: !track.mix.solo })}><Headphones aria-hidden="true" /></button>
          <button ref={menuButton} className="button editor-icon" type="button" aria-label="管理声部" title="管理声部" aria-expanded={managing}
            aria-controls={`${id}-manage`} onClick={() => setManagingTrack(managing ? undefined : track.id)}><Ellipsis aria-hidden="true" /></button>
          {view === 'split' && <>
            <button className="button editor-icon" type="button" aria-label="收起编辑器" title="收起编辑器" onClick={onCollapse}><ArrowDownToLine aria-hidden="true" /></button>
            <button className="button editor-icon" type="button" aria-label="展开编辑器" title="展开编辑器" onClick={onExpand}><Maximize2 aria-hidden="true" /></button>
          </>}
        </div>
      </div>
      <div id={`${id}-manage`} className="inspector-management inspector-actions" hidden={!managing}>
        <button className="button" type="button" onClick={() => manage('change')}><ArrowRightLeft aria-hidden="true" />换器乐</button>
        <button className="button remove-track" type="button" onClick={() => manage('remove')}><Trash2 aria-hidden="true" />删除声部</button>
      </div>
    </header>
    <div className="editor-navigation">
      <div role="tablist" aria-label="声部工具分类" className="inspector-tabs">
        {groups.map(({ id: groupId, label, Icon }, index) =>
          <button key={groupId} type="button" role="tab" ref={(element) => { tabButtons.current[groupId] = element }}
            id={`${id}-${groupId}-tab`} aria-selected={group.id === groupId} aria-controls={`${id}-${groupId}-panel`}
            tabIndex={group.id === groupId ? 0 : -1} onKeyDown={(event) => navigateTabs(event, index)} onClick={() => onToolChange(groupId)}>
            <Icon aria-hidden="true" />{label}
          </button>)}
      </div>
      {groupTools.length > 1 && <div className="editor-tool-nav" role="group" aria-label={group.label}>
        {groupTools.map(({ id, label }) => <button key={id} className="button mode" type="button" aria-pressed={tool.id === id}
          onClick={() => onToolChange(group.id, id)}>{label}</button>)}
      </div>}
      {(railEdges.left || railEdges.right) && view === 'split' && <div className="editor-rail-nav" role="group" aria-label="滚动编辑器模块">
        <button type="button" className="button mode" aria-label="向左查看模块" disabled={!railEdges.left}
          onClick={() => page.current?.scrollBy({ left: -railStep(page.current) })}><ChevronLeft aria-hidden="true" /></button>
        <button type="button" className="button mode" aria-label="向右查看模块" disabled={!railEdges.right}
          onClick={() => page.current?.scrollBy({ left: railStep(page.current) })}><ChevronRight aria-hidden="true" /></button>
      </div>}
    </div>
    {groups.map(({ id: groupId }) => {
      const active = group.id === groupId
      return <div key={groupId} className="inspector-page" ref={active ? page : undefined} id={`${id}-${groupId}-panel`}
        role="tabpanel" tabIndex={active ? 0 : -1} hidden={!active} aria-labelledby={`${id}-${groupId}-tab`} data-regions={active ? tool.regions?.join(' ') : undefined} data-write={active ? tool.write : undefined}
        onScroll={(event) => {
          if (event.target !== event.currentTarget || view !== 'split') return
          railPositions.current.set(key, event.currentTarget.scrollLeft)
          measureRail()
        }}>
        {active && <ToolDraftContext.Provider value={{ store: drafts, key }} key={key}>
          {tool.render(context)}
        </ToolDraftContext.Provider>}
      </div>
    })}
  </section>
}
