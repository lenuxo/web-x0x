import { X } from 'lucide-react'
import { useEffect, useId, useRef } from 'react'
import type { ReactNode } from 'react'

type FloatingPanelProps = {
  title: string
  trigger: ReactNode
  triggerLabel?: string
  triggerClassName?: string
  panelClassName?: string
  children: ReactNode
}

const margin = 8
const gap = 6

export default function FloatingPanel({ title, trigger, triggerLabel, triggerClassName = '', panelClassName = '', children }: FloatingPanelProps) {
  const id = useId()
  const anchor = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const closeButton = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const button = anchor.current
    const layer = panel.current
    if (!button || !layer) return

    const viewport = window.visualViewport
    function place() {
      if (!button || !layer || !layer.matches(':popover-open')) return

      const bounds = button.getBoundingClientRect()
      const left = viewport?.offsetLeft ?? 0
      const top = viewport?.offsetTop ?? 0
      const width = viewport?.width ?? document.documentElement.clientWidth
      const height = viewport?.height ?? document.documentElement.clientHeight
      if (bounds.bottom <= top || bounds.top >= top + height || bounds.right <= left || bounds.left >= left + width) {
        layer.hidePopover()
        return
      }

      layer.style.maxWidth = `${Math.max(0, width - margin * 2)}px`
      const box = layer.getBoundingClientRect()
      const fullHeight = layer.scrollHeight + (layer.offsetHeight - layer.clientHeight)
      const below = Math.max(0, top + height - margin - bounds.bottom - gap)
      const above = Math.max(0, bounds.top - gap - top - margin)
      const placeBelow = below >= fullHeight || below >= above
      layer.style.maxHeight = `${placeBelow ? below : above}px`
      layer.style.left = `${Math.max(left + margin, Math.min(bounds.left, left + width - margin - box.width))}px`
      layer.style.top = `${placeBelow ? bounds.bottom + gap : bounds.top - gap - Math.min(fullHeight, above)}px`
      layer.dataset.positioned = 'true'
    }

    const observer = new ResizeObserver(place)
    function stopWatching() {
      observer.disconnect()
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
      viewport?.removeEventListener('resize', place)
      viewport?.removeEventListener('scroll', place)
    }
    function onToggle() {
      if (!button || !layer) return
      if (!layer.matches(':popover-open')) {
        delete layer.dataset.positioned
        stopWatching()
        return
      }
      place()
      if (!layer.matches(':popover-open')) return
      closeButton.current?.focus({ preventScroll: true })
      observer.observe(button)
      observer.observe(layer)
      if (content.current) observer.observe(content.current)
      window.addEventListener('resize', place)
      window.addEventListener('scroll', place, true)
      viewport?.addEventListener('resize', place)
      viewport?.addEventListener('scroll', place)
    }

    layer.addEventListener('toggle', onToggle)
    return () => {
      stopWatching()
      layer.removeEventListener('toggle', onToggle)
    }
  }, [])

  return <>
    <button ref={anchor} className={`button ${triggerClassName}`} type="button" popoverTarget={id} aria-label={triggerLabel} aria-haspopup="dialog">
      {trigger}
    </button>
    <div ref={panel} className={`floating-panel ${panelClassName}`} id={id} popover="auto" role="dialog" aria-labelledby={`${id}-title`}>
      <header className="floating-panel-header">
        <h2 id={`${id}-title`}>{title}</h2>
        <button ref={closeButton} className="button floating-panel-close" type="button" aria-label="关闭浮层"
          popoverTarget={id} popoverTargetAction="hide"><X aria-hidden="true" /></button>
      </header>
      <div ref={content} className="floating-panel-content">{children}</div>
    </div>
  </>
}
