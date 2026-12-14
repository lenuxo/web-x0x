import { useId } from 'react'
import type { ReactNode } from 'react'

export default function EditorCard({ title, detail, size = 'standard', actions, stepTarget, dock, children }: {
  title: string
  detail?: string
  size?: 'compact' | 'standard' | 'wide'
  actions?: ReactNode
  dock?: 'preview' | 'actions'
  stepTarget?: boolean
  children?: ReactNode
}) {
  const titleId = useId()
  return <section className="editor-card" data-size={size} data-dock={dock} data-editor-step={stepTarget || undefined} aria-labelledby={titleId}>
    <header className="editor-card-header">
      <h3 id={titleId}>{title}</h3>
      {detail && <span className="editor-card-detail">{detail}</span>}
    </header>
    {children && <div className="editor-card-body">{children}</div>}
    {actions && <footer className="editor-card-actions">{actions}</footer>}
  </section>
}
