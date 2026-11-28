import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'

export function InspectorHeading({ children, scope }: { children: ReactNode; scope?: string }) {
  return <header className="inspector-section-head">
    <h3>{children}</h3>
    {scope && <span className="inspector-scope">{scope}</span>}
  </header>
}

export function InspectorRange({ label, accessibleLabel, min, max, step = 1, value, display, onChange }: {
  label: string
  accessibleLabel?: string
  min: number
  max: number
  step?: number
  value: number
  display: string
  onChange: (value: number) => void
}) {
  return <label className="parameter">
    <span>{label}</span><span className="parameter-value" aria-hidden="true">{display}</span>
    <input type="range" aria-label={accessibleLabel ?? label} aria-valuetext={display} min={min} max={max}
      step={step} value={value} disabled={min === max} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

export function InspectorDisclosure({ title, children, onOpenChange }: {
  title: string
  children: ReactNode
  onOpenChange?: (open: boolean) => void
}) {
  return <details className="inspector-disclosure" onToggle={(event) => onOpenChange?.(event.currentTarget.open)}>
    <summary><ChevronRight aria-hidden="true" />{title}</summary>
    <div className="disclosure-body">{children}</div>
  </details>
}

export function InspectorFeedback({ message, error = false }: { message: string; error?: boolean }) {
  return <p className="inspector-feedback" data-error={error} role={error ? 'alert' : 'status'}>{message}</p>
}
