import { DrumMachine } from './engine'
import { openDatabase, ProjectStore, SaveConflict } from './projectStore'

export async function openSession(storageKey = 'web-x0x-project-v1', initial?: () => unknown) {
  const personal = storageKey === 'web-x0x-project-v1'
  const pointer = 'web-x0x-active'
  let store: ProjectStore | undefined
  let raw: string | null = null
  let recoveringLegacy = false
  let warning = ''
  let engine: DrumMachine
  let writable = true
  let firstSave = false
  try {
    try {
      store = new ProjectStore(await openDatabase(), storageKey)
    } catch {
      writable = false
      warning = '本地存储不可用，请导出 JSON 保留修改。'
    }
    const active = personal && localStorage.getItem(pointer)
    let saved
    if (active && active.startsWith('project:') && store) {
      const next = store.sibling(active)
      saved = await next.read()
      if (saved) store = next
    }
    saved ??= await store?.read()
    if (!saved && store && personal) {
      const first = (await store.list())[0]
      if (first) {
        store = store.sibling(first.key)
        saved = await store.read()
      }
    }
    if (!saved) raw = localStorage.getItem(storageKey)
    firstSave = !saved && (personal || raw !== null)
    recoveringLegacy = Boolean(store && raw !== null)
    engine = new DrumMachine(saved ?? (raw !== null ? JSON.parse(raw) : initial?.()))
    recoveringLegacy = false
  } catch {
    writable = false
    warning = '工程读取失败，已打开临时工程。原记录已保留，修改请导出 JSON。'
    engine = new DrumMachine(initial?.())
  }

  const listeners = new Set<() => void>()
  let saving: Promise<void> | undefined
  let loading = false
  let dirty = false
  let revision = engine.getSnapshot().revision
  function notify(message: string) {
    warning = message
    for (const listener of listeners) listener()
  }
  function flush() {
    if (!writable || !store) return
    if (!saving) saving = drain(store)
    return saving
  }
  async function drain(target: ProjectStore) {
    try {
      while (dirty) {
        dirty = false
        await target.save(engine.exportProject())
      }
      notify('')
    } catch (error) {
      if (error instanceof SaveConflict) {
        writable = false
        notify('另一页面已保存新版本。请导出当前修改，再刷新页面。')
      } else notify('本地保存失败，请导出 JSON 备份。')
    } finally {
      saving = undefined
    }
  }
  const unsubscribe = engine.subscribe(() => {
    const snapshot = engine.getSnapshot()
    if (snapshot.revision === revision) return
    revision = snapshot.revision
    if (loading) return
    dirty = true
    void flush()
  })
  if (firstSave && writable) {
    dirty = true
    await flush()
  }
  async function currentStore() {
    await saving
    if (!personal || !store || !writable || warning) throw new Error(warning || '当前工程库不可用')
    return store
  }
  const session = {
    get key() { return store?.key },
    async list() { return (await currentStore()).list() },
    async remove(key: string, expected: number) { return (await currentStore()).remove(key, expected) },
    async switchProject(choice: { key: string } | { name: string; copy: boolean }) {
      const current = await currentStore()
      const next = current.sibling('key' in choice ? choice.key : 'project:' + crypto.randomUUID())
      let project
      if ('key' in choice) {
        if (!(choice.key === storageKey || choice.key.startsWith('project:'))) throw new Error('无效工程')
        const data = await next.read()
        if (!data) throw new Error('工程已删除')
        project = new DrumMachine(data).exportProject()
      } else {
        project = choice.copy ? engine.exportProject() : new DrumMachine().exportProject()
        project.title = choice.name.trim()
        if (!project.title || project.title.length > 80) throw new Error('请填写工程名称')
        await next.save(project)
      }
      if (current !== await currentStore()) throw new Error('工程已切换')
      localStorage.setItem(pointer, next.key)
      loading = true
      try {
        engine.loadProject(project)
        store = next
      } finally { loading = false }
    },
    engine,
    get failedSource() { return recoveringLegacy ? raw : null },
    importProject(value: unknown) {
      // An explicit valid import may create the first IDB snapshot. The
      // unreadable legacy key is retained, even after a successful import.
      engine.loadProject(value)
      if (recoveringLegacy) {
        writable = true
        recoveringLegacy = false
        dirty = true
        void flush()
      }
    },
    getWarning: () => warning,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async previous() {
      if (!store || saving) throw new Error('请等待当前工程保存完成')
      const previous = await store.read(true)
      if (!previous) throw new Error('暂无上一份快照')
      return previous
    },
  }
  return { session, unsubscribe }
}

export type Session = Awaited<ReturnType<typeof openSession>>['session']
