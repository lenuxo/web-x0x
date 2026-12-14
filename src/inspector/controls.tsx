export function InspectorRange({ label, disabled, accessibleLabel, min, max, step = 1, value, display, onChange }: {
  label: string
  disabled?: boolean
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
      step={step} value={value} disabled={disabled || min === max} onChange={(event) => onChange(event.currentTarget.valueAsNumber)} />
  </label>
}

export function InspectorFeedback({ message, error = false }: { message: string; error?: boolean }) {
  return <p className="inspector-feedback" data-error={error} role={error ? 'alert' : 'status'}>{message}</p>
}
