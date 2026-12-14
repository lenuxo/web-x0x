import { createContext, useContext, useLayoutEffect, useRef, useState } from 'react'

export type ToolDraftStore = Map<string, Record<string, string>>
export const ToolDraftContext = createContext<{ key: string; store: ToolDraftStore } | null>(null)

export function discardTrackDrafts(store: ToolDraftStore, track: string) {
  for (const key of store.keys()) {
    const [id] = JSON.parse(key) as [string]
    if (track === id) store.delete(key)
  }
}

export function useToolValue<T>(field: string, initial: T) {
  const context = useContext(ToolDraftContext)
  const [value, setValue] = useState(() => {
    const draft = context?.store.get(context.key)?.[field]
    return draft === undefined ? initial : JSON.parse(draft) as T
  })
  return [value, (next: T) => {
    setValue(next)
    if (context) {
      const { store, key } = context
      store.set(key, { ...store.get(key), [field]: JSON.stringify(next) })
    }
  }] as const
}

export function useToolForm() {
  const context = useContext(ToolDraftContext)
  const form = useRef<HTMLFormElement>(null)
  const store = context?.store
  const key = context?.key

  useLayoutEffect(() => {
    if (!key) return
    const values = store?.get(key)
    if (!values) return
    for (const [name, value] of Object.entries(values)) {
      const field = form.current?.elements.namedItem(name)
      if (field instanceof HTMLInputElement || field instanceof HTMLSelectElement) field.value = value
    }
  }, [key, store])

  return {
    form,
    saveDraft(element: HTMLFormElement) {
      if (!key || !store) return
      const fields = Array.from(new FormData(element), ([name, value]) => [name, String(value)])
      store.set(key, Object.fromEntries(fields))
    },
  }
}
