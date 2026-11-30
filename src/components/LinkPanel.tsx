import { Link2 } from 'lucide-react'
import type { LinkStatus } from '../link'
import FloatingPanel from './FloatingPanel'

const labels = { off: '未连接', connecting: '正在连接', unavailable: '连接失败', connected: '已连接' }
const actions = { off: '连接 Link', connecting: '取消连接', unavailable: '重试连接', connected: '断开 Link' }

export default function LinkPanel({ state, awaitingBeat, onToggle }: {
  state: LinkStatus
  awaitingBeat: boolean
  onToggle: () => void
}) {
  return <FloatingPanel title="Ableton Link" triggerLabel={`Link，${labels[state.status]}`}
    triggerClassName={state.status === 'connected' ? 'link-toggle confirm' : 'link-toggle'} trigger={
    <>
      <Link2 aria-hidden="true" />Link
      <span className="link-indicator" data-status={state.status} aria-hidden="true" />
    </>
  }>
    <div className="link-panel-status" role="status">
      <strong>{labels[state.status]}</strong>
      {state.status === 'unavailable' && <p>启动本机 Link Bridge 后重试。</p>}
      {state.status === 'connected' && !state.peers && <p>正在等待局域网内的其他 Link 设备。</p>}
      {awaitingBeat && <p>等待下一个小节入拍。</p>}
    </div>
    {state.status === 'connected' && <dl className="link-panel-metrics">
      <div><dt>会话速度</dt><dd>{Math.round(state.bpm * 100) / 100} BPM</dd></div>
      <div><dt>其他 Link 设备</dt><dd>{state.peers}</dd></div>
    </dl>}
    <button className={`button ${state.status === 'off' || state.status === 'unavailable' ? 'confirm' : ''}`}
      type="button" onClick={onToggle}>{actions[state.status]}</button>
  </FloatingPanel>
}
