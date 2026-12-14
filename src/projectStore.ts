import type { Project } from './engine'

type Asset = { track: string; field: 'sample' | 'sampleB'; name: string; data: Blob }
type StoredProject = { project: Project; assets: Asset[] }
type RecordPair = { revision: number; current: StoredProject; previous?: StoredProject }

export function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('web-x0x', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('projects')
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('数据库正在其他页面使用'))
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
  })
}

function encode(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(reader.error)
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.readAsDataURL(blob)
  })
}

export class SaveConflict extends Error {}

export class ProjectStore {
  private revision = 0
  private assets = new Map<string, Blob>()
  private db: IDBDatabase
  readonly key: string

  constructor(db: IDBDatabase, key: string) {
    this.db = db
    this.key = key
  }

  sibling(key: string) {
    const next = new ProjectStore(this.db, key)
    next.assets = new Map(this.assets)
    return next
  }

  list() {
    return new Promise<{ key: string; name: string; revision: number }[]>((resolve, reject) => {
      const rows: { key: string; name: string; revision: number }[] = []
      const request = this.db.transaction('projects').objectStore('projects').openCursor()
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return resolve(rows)
        const key = String(cursor.key)
        if (key === 'web-x0x-project-v1' || key.startsWith('project:')) {
          const data = cursor.value as RecordPair
          rows.push({ key, name: data.current?.project?.title ?? '我的工程', revision: data.revision })
        }
        cursor.continue()
      }
    })
  }

  remove(key: string, revision: number) {
    if (key === this.key || !(key.startsWith('project:') || key === 'web-x0x-project-v1')) throw new Error('无法删除当前工程')
    return new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('projects', 'readwrite')
      const store = tx.objectStore('projects')
      const read = store.get(key)
      read.onsuccess = () => {
        if (read.result?.revision !== revision) return tx.abort()
        store.delete(key)
      }
      tx.oncomplete = () => resolve()
      tx.onabort = () => reject(new Error('工程已变更，请刷新工程列表'))
    })
  }

  async read(previous = false) {
    const record = await new Promise<RecordPair | undefined>((resolve, reject) => {
      const request = this.db.transaction('projects').objectStore('projects').get(this.key)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    if (!record) return
    if (previous && record.revision !== this.revision) throw new SaveConflict()
    if (!previous) this.revision = record.revision
    const entry = previous ? record.previous : record.current
    if (!entry && previous) return
    if (!entry) throw new Error('工程快照缺失')
    const { project, assets } = entry
    await Promise.all(assets.map(async asset => {
      const track = project.tracks.find(t => t.id === asset.track)
      if (track?.kind !== 'break') throw new Error('素材声部缺失')
      const base64 = await encode(asset.data)
      this.assets.set(base64, asset.data)
      track[asset.field] = { name: asset.name, base64 }
    }))
    return project
  }

  // IndexedDB stores immutable Blobs separately from structured metadata. Only
  // the current and previous snapshots retain references to their backing data.
  save(project: Project) {
    const assets: Asset[] = []
    const cache = new Map<string, Blob>()
    const tracks = project.tracks.map(track => {
      if (track.kind !== 'break') return track
      for (const field of ['sample', 'sampleB'] as const) {
        const sample = track[field]
        if (!sample) continue
        const { base64, name } = sample
        let data = cache.get(base64) ?? this.assets.get(base64)
        if (!data) data = new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))])
        cache.set(base64, data)
        assets.push({ track: track.id, field, name, data })
      }
      return { ...track, sample: null, sampleB: null }
    })
    const current = { project: { ...project, tracks }, assets }
    return new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction('projects', 'readwrite')
      const store = tx.objectStore('projects')
      const request = store.get(this.key)
      let conflict = false
      request.onsuccess = () => {
        const old: RecordPair | undefined = request.result
        if ((old?.revision ?? 0) !== this.revision) {
          conflict = true
          tx.abort()
          return
        }
        store.put({ revision: this.revision + 1, current, previous: old?.current }, this.key)
      }
      tx.onabort = () => reject(conflict ? new SaveConflict() : tx.error)
      tx.oncomplete = () => {
        this.revision++
        this.assets = cache
        resolve()
      }
    })
  }
}
