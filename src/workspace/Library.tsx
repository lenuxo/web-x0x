import { useEffect, useRef, useState } from 'react'
import type { Session } from '../session'
type Entry = Awaited<ReturnType<Session['list']>>[number]

export default function Library({ session, title, changed, backup, restore, upload, download }: {
  session: Session; title: string; changed: () => void; backup: () => void
  restore: () => Promise<void>; upload: () => void; download: () => void
}) {
  const [rows, setRows] = useState<Entry[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState(title)
  const [deleting, setDeleting] = useState<Entry>()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    let current = true
    session.list().then(items => { if (current) setRows(items) }, e => setError(String(e)))
    return () => { current = false }
  }, [session, title])
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setError('')
    try {
      await action()
      setRows(await session.list())
    } catch (e) { setError(String(e)) } finally { setBusy(false) }
  }
  function open(choice: Parameters<Session['switchProject']>[0]) {
    void run(async () => { await session.switchProject(choice); changed() })
  }
  return <div className="studio-columns">
    <section className="live-block">
      <header><h2>本机工程</h2><output>{rows.length} 项</output></header>
      {rows.map(row => <div className="library-row" key={row.key}>
        <strong>{row.name}</strong>
        {row.key === session.key ? <output>当前工程</output> : <>
          <button className="button" disabled={busy} onClick={() => open({ key: row.key })}>打开</button>
          <button className="button" disabled={busy} onClick={() => { setDeleting(row); dialog.current?.showModal() }}>删除</button>
        </>}
      </div>)}
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="live-block">
      <header><h2>工程管理</h2></header>
      <label>工程名称<input maxLength={80} value={name} onChange={e => setName(e.target.value)} /></label>
      <div className="inspector-actions">
        <button className="button" disabled={busy || !name.trim() || name.trim() === title} onClick={() => void run(async () => session.engine.rename(name))}>重命名</button>
        <button className="button confirm" disabled={busy} onClick={() => open({ name: name.trim() === title ? title.slice(0,76) + ' 副本' : name, copy: true })}>复制并打开</button>
        <button className="button" disabled={busy} onClick={() => open({ name: name.trim() === title ? '新工程' : name, copy: false })}>新建工程</button>
      </div>
      <small>新建与复制会使用上方填写的名称。当前工程自动保存在此浏览器。</small>
      <div className="inspector-actions">
        <button className="button" onClick={download}>备份当前 JSON</button>
        <button className="button" onClick={upload}>导入 JSON</button>
        <button className="button" onClick={backup}>备份上次快照</button>
        <button className="button" disabled={busy} onClick={() => { setDeleting(undefined); dialog.current?.showModal() }}>恢复上次快照</button>
      </div>
    </section>
    <dialog ref={dialog} className="copy-dialog">
      <h2>{deleting ? '删除「' + deleting.name + '」？' : '用上次快照替换当前工程？'}</h2>
      <p>{deleting ? '工程和它的快照会一起删除，其他工程的采样不受影响。此操作不可撤销。' : '当前工程会成为上一份快照。操作后将重置编辑历史。'}</p>
      <div className="inspector-actions">
        <button className="button" onClick={() => dialog.current?.close()}>取消</button>
        <button className="button confirm-clear" onClick={() => {
          dialog.current?.close()
          void run(deleting ? () => session.remove(deleting.key, deleting.revision) : restore)
        }}>{deleting ? '确认删除' : '确认恢复'}</button>
      </div>
    </dialog>
  </div>
}
