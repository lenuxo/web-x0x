import { DrumMachine } from './engine'

const projectStorageKey = 'web-x0x-project-v1'

function readSession(storageKey: string, initial?: () => unknown) {
  try {
    const saved = localStorage.getItem(storageKey)
    return { engine: new DrumMachine(saved ? JSON.parse(saved) : initial?.()), warning: '' }
  } catch {
    return { engine: new DrumMachine(initial?.()), warning: '无法读取本地工程，已打开示例。' }
  }
}

export function openSession(storageKey = projectStorageKey, initial?: () => unknown) {
  const session = { ...readSession(storageKey, initial), saveWarning: '' }
  const { engine } = session
  let revision = engine.getSnapshot().revision
  const unsubscribe = engine.subscribe(() => {
    const snapshot = engine.getSnapshot()
    if (snapshot.revision === revision) return
    revision = snapshot.revision

    try {
      localStorage.setItem(storageKey, JSON.stringify(engine.exportProject()))
      session.warning = ''
      session.saveWarning = ''
    } catch {
      session.saveWarning = '本地保存失败。请导出工程备份。'
    }
  })
  return { session, unsubscribe }
}

export type Session = ReturnType<typeof openSession>['session']
