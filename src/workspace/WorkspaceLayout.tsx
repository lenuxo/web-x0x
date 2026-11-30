import { useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode, RefObject } from 'react'

export type WorkspaceView = 'split' | 'collapsed' | 'expanded' | 'grid' | 'editor'

const preferenceKey = 'web-x0x-workspace-split'
const minGrid = 140
const minEditor = 240
const dividerHeight = 8

function savedRatio() {
  try {
    const ratio = Number(localStorage.getItem(preferenceKey))
    return ratio > 0 && ratio < 1 ? ratio : undefined
  } catch {
    return undefined
  }
}

export default function WorkspaceLayout({ area, view, overview, editor }: {
  area: RefObject<HTMLDivElement | null>
  view: WorkspaceView
  overview: ReactNode
  editor: ReactNode
}) {
  const upper = useRef<HTMLDivElement>(null)
  const drag = useRef<{ pointer: number; start: number; height: number }>(null)
  const [ratio, setRatio] = useState(savedRatio)
  const [height, setHeight] = useState(0)
  const [gridHeight, setGridHeight] = useState(0)
  const split = view === 'split'

  useLayoutEffect(() => {
    if (!split) return
    const bounds = area.current!
    const overviewPane = upper.current!
    const measure = () => {
      setHeight(bounds.clientHeight)
      setGridHeight(overviewPane.clientHeight)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(bounds)
    observer.observe(overviewPane)
    measure()
    return () => observer.disconnect()
  }, [area, split])

  const maxGrid = Math.max(minGrid, height - minEditor - dividerHeight)

  function resize(pixels: number, total: number, save = false) {
    if (!total) return
    const next = Math.max(minGrid, Math.min(total - minEditor - dividerHeight, Math.round(pixels))) / total
    setRatio(next)
    if (save) {
      try { localStorage.setItem(preferenceKey, String(next)) } catch { /* layout still works in memory */ }
    }
  }

  return <div className="workspace" ref={area} data-view={view} data-resized={ratio !== undefined}
    style={ratio === undefined ? undefined : { '--workspace-grid-size': `${ratio * 100}%` } as CSSProperties}>
    <div className="workspace-overview" id="workspace-overview" ref={upper} hidden={view === 'editor' || view === 'expanded'}>
      {overview}
    </div>
    {split && <div className="workspace-divider" role="separator" tabIndex={0} aria-label="调整网格和编辑器高度"
      aria-controls="workspace-overview" aria-orientation="horizontal" aria-valuemin={minGrid} aria-valuemax={maxGrid}
      aria-valuenow={Math.max(minGrid, Math.min(maxGrid, gridHeight))} aria-valuetext={`网格高度 ${gridHeight} 像素`}
      onPointerDown={(event) => {
        if (event.button !== 0) return
        event.currentTarget.focus({ preventScroll: true })
        event.currentTarget.setPointerCapture(event.pointerId)
        drag.current = { pointer: event.pointerId, start: event.clientY, height: upper.current!.clientHeight }
      }}
      onPointerMove={(event) => {
        const current = drag.current
        if (!current || current.pointer !== event.pointerId) return
        resize(current.height + event.clientY - current.start, area.current!.clientHeight)
      }}
      onPointerUp={(event) => {
        const current = drag.current
        if (!current || current.pointer !== event.pointerId) return
        resize(current.height + event.clientY - current.start, area.current!.clientHeight, true)
        drag.current = null
      }}
      onLostPointerCapture={() => { drag.current = null }}
      onKeyDown={(event) => {
        const positions: Record<string, number> = { ArrowUp: gridHeight - 16, ArrowDown: gridHeight + 16, Home: minGrid, End: maxGrid }
        const target = positions[event.key]
        if (target === undefined) return
        event.preventDefault()
        resize(target, height, true)
      }} />}
    <div className="workspace-editor" hidden={view === 'grid'}>{editor}</div>
  </div>
}
