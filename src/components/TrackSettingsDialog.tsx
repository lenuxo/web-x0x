import { useLayoutEffect, useRef } from 'react'
import type { MouseEvent, ReactNode } from 'react'

function isBackdrop(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false
  const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect()
  return event.clientX < left || event.clientX >= right || event.clientY < top || event.clientY >= bottom
}

export default function TrackSettingsDialog({ open, label, onClose, children }: {
  open: boolean
  label: string
  onClose: () => void
  children: ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const pressedBackdrop = useRef(false)
  useLayoutEffect(() => {
    const element = dialog.current
    if (!element || open === element.open) return
    if (open) element.showModal()
    else element.close()
  }, [open])

  return <dialog ref={dialog} className="track-settings-dialog" aria-label={label}
    onPointerDown={(event) => { pressedBackdrop.current = isBackdrop(event) }}
    onPointerCancel={() => { pressedBackdrop.current = false }}
    onClick={(event) => {
      const dismiss = pressedBackdrop.current && isBackdrop(event)
      pressedBackdrop.current = false
      if (dismiss) dialog.current?.close()
    }}
    onClose={(event) => { if (!event.currentTarget.open) onClose() }}>
    {children}
  </dialog>
}
