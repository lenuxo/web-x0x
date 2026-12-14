import { Link } from 'react-router'
import { Circle, Headphones, RotateCcw, Square, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { describeTracks, initialPerformance, initialVoice, patternIds } from '../engine'
import type { DrumMachine, PatternId, Performance, Project, VoiceControl } from '../engine'
import { InspectorRange } from '../inspector/controls'
import './performance.css'

type Props = { engine: DrumMachine; project: Project }
type Update = (patch: Partial<Performance>) => void
const percent = (n: number) => Math.round(Math.min(100, Math.max(0, n)))

function Pad({ live, update }: { live: Performance; update: Update }) {
  const [hold, setHold] = useState(false)
  const pointer = useRef<number | null>(null)
  function move(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return
    const box = event.currentTarget.getBoundingClientRect()
    update({ x: percent(100 * (event.clientX - box.left) / box.width), y: percent(100 * (box.bottom - event.clientY) / box.height) })
  }
  function release(event: PointerEvent<HTMLDivElement>) {
    if (pointer.current !== event.pointerId) return
    pointer.current = null
    if (!hold || event.type === 'pointercancel') update({ x: 0, y: 0 })
  }
  return <section className="live-block live-pad">
    <header><h2>演奏宏</h2><output>X {live.x} · Y {live.y}</output>
      <button className="button" aria-pressed={live.macroBypass} onClick={() => update({ macroBypass: !live.macroBypass })}>宏旁路</button>
    </header>
    <div className="pad-area" tabIndex={0} role="group" aria-label="XY 演奏板，方向键调整，Home 归零"
      data-muted={live.macroBypass} onPointerDown={event => {
        if (event.button !== 0 || pointer.current !== null) return
        pointer.current = event.pointerId
        event.currentTarget.setPointerCapture(event.pointerId)
        move(event)
      }} onPointerMove={move} onPointerUp={release} onLostPointerCapture={release} onPointerCancel={release}
      onKeyDown={event => {
        const step = event.shiftKey ? 10 : 2
        const keys: Record<string, Partial<Performance>> = {
          ArrowLeft: { x: percent(live.x - step) }, ArrowRight: { x: percent(live.x + step) },
          ArrowUp: { y: percent(live.y + step) }, ArrowDown: { y: percent(live.y - step) },
          Home: { x: 0, y: 0 }, Escape: { x: 0, y: 0 },
        }
        if (!Object.hasOwn(keys, event.key)) return
        event.preventDefault()
        update(keys[event.key])
      }}>
      <span>↑ 末击 · 重触发</span><span>聚集 · 滤波 →</span>
      <i style={{ left: live.x + '%' }} /><i style={{ bottom: live.y + '%' }} />
      <b style={{ left: live.x + '%', bottom: live.y + '%' }} />
    </div>
    <footer>
      <button className="button" aria-pressed={hold} onClick={() => setHold(!hold)}>保持</button>
      <small>{hold ? '松手保留' : '松手归零'} · 方向键微调</small>
      <button className="button" onClick={() => update({ x: 0, y: 0 })}><RotateCcw />宏归零</button>
    </footer>
  </section>
}

function CapturePanel({ engine, project, reset }: Props & { reset: () => void }) {
  const { capture, queued, step } = engine.getSnapshot()
  const { status, progress, length } = capture
  const [bars, setBars] = useState<1 | 2 | 4>(1)
  const [target, setTarget] = useState<PatternId>(() => {
    const others = patternIds.filter(id => id !== project.selectedPattern)
    return others.find(id => !project.patterns[id].tracks.some(t => t.euclidean?.pulses || t.steps.some(Boolean))) ?? others[0]
  })
  const [message, setMessage] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const ready = status === 'ready' || status === 'preview'
  const take = ready ? engine.getCapture() : null
  const tracks = describeTracks(project.tracks)
  async function run(action: () => Promise<void>) {
    setMessage('')
    try { await action() } catch (error) { setMessage(error instanceof Error ? error.message : '无法播放') }
  }
  return <section className="live-block live-capture">
    <header><h2>捕获演奏</h2><output>{ready ? length / 16 + ' 小节' : status === 'idle' ? '待命' : status === 'armed' ? '等待小节起点' : `${progress} / ${length}`}</output></header>
    {status === 'idle' ? <>
      <div className="inspector-actions">
        {([1, 2, 4] as const).map(n => <button className="button" key={n} aria-pressed={bars === n} onClick={() => setBars(n)}>{n} 小节</button>)}
        <button className="button record" disabled={engine.getSnapshot().songRow !== null || !!queued || !tracks.length} onClick={() => void run(() => engine.captureBars(bars))}><Circle />开始捕获</button>
      </div>
      <small>从下一个完整小节记录全部声部的音符、时序与调制。静音和独奏沿用混音设置。</small>
    </> : take ? <>
      <div className="take-preview" aria-label="捕获结果">
        {take.tracks.map((track, i) => <div key={track.id}><span>{tracks[i].label}</span>
          {track.steps.slice(0, length).map((hit, j) => <i data-hit={!!hit} data-now={status === 'preview' && step === j} key={j} />)}
        </div>)}
      </div>
      <div className="inspector-actions">
        <button className="button" onClick={() => status === 'preview' ? engine.stop() : void run(() => engine.previewCapture())}>
          {status === 'preview' ? <><Square />结束回放</> : <><Headphones />试听片段</>}</button>
        <select aria-label="写入目标" value={target} onChange={event => setTarget(event.target.value as PatternId)}>
          {patternIds.map(id => <option key={id}>{id}</option>)}
        </select>
        <button className="button confirm" onClick={() => dialog.current?.showModal()}>写入片段</button>
        <button className="button" aria-label="丢弃片段" onClick={() => engine.discardCapture()}><Trash2 /></button>
      </div>
      <small>回放从片段开头起播，自动旁路现场控制。写入会替换目标段的全部声部并复位现场控制。</small>
    </> : <>
      <progress value={progress} max={length} />
      <button className="button" onClick={() => engine.discardCapture()}>取消捕获</button>
    </>}
    <p role="status">{capture.warning || message}</p>
    <dialog ref={dialog} className="copy-dialog" aria-label="确认写入片段">
      <h2>覆盖 Pattern {target}？</h2>
      <p>将写入 {length} 步手写序列，替换该段的原有音符、生成规则和保护设置。可一步撤销。</p>
      <div className="inspector-actions">
        <button className="button" onClick={() => dialog.current?.close()}>取消</button>
        <button className="button confirm" onClick={() => {
          dialog.current?.close()
          engine.writeCapture(target)
          reset()
          setMessage('已写入 Pattern ' + target)
        }}>确认覆盖</button>
      </div>
    </dialog>
  </section>
}

export default function PerformanceView({ engine, project, example }: Props & { example: boolean }) {
  const [saved, setSaved] = useState('')
  const [live, setLive] = useState(initialPerformance)
  const state = useRef(initialPerformance)
  const snapshot = engine.getSnapshot()
  const pattern = project.patterns[snapshot.pattern]
  const participants = pattern.tracks.filter(track => {
    const voice = live.voices[track.id]
    return voice?.amount && !voice.bypass && (track.mode === 'euclidean' || track.kind !== 'drum')
  }).length
  function update(patch: Partial<Performance>) {
    const next = { ...state.current, ...patch }
    engine.setPerformance(next)
    state.current = next
    setLive(next)
  }
  function setVoice(id: string, patch: Partial<VoiceControl>) {
    const voices = state.current.voices
    update({ voices: { ...voices, [id]: { ...(voices[id] ?? initialVoice), ...patch } } })
  }
  useEffect(() => () => {
    engine.resetPerformance()
    const status = engine.getSnapshot().capture.status
    if (status === 'preview') engine.stop()
    if (status === 'armed' || status === 'recording') engine.discardCapture()
  }, [engine])
  return <div className="performance">
    <div className="live-controls">
      <Pad live={live} update={update} />
      <section className="live-block">
        <header><h2>Groove</h2><button className="button" aria-pressed={live.grooveBypass} onClick={() => update({ grooveBypass: !live.grooveBypass })}>律动旁路</button></header>
        <InspectorRange label="摆动" min={0} max={33} value={live.swing} display={live.swing + '%'} onChange={swing => update({ swing })} />
        <small>偶数步延后。每轨偏移以十六分音符为单位，小节首步不会提前。</small>
      </section>
      <section className="live-block">
        <header><h2>周期调制</h2><button className="button" aria-pressed={live.modulationBypass} onClick={() => update({ modulationBypass: !live.modulationBypass })}>调制旁路</button></header>
        <InspectorRange label="宏调制深度" min={0} max={100} value={live.depth} display={live.depth + '%'} onChange={depth => update({ depth })} />
        <div className="inspector-actions">{([4,8,16,32] as const).map(period => <button key={period} className="button" aria-pressed={live.period === period} onClick={() => update({ period })}>{period} 步</button>)}</div>
      </section>
    </div>
    <div className="live-voices">
      <section className="live-block">
        <header><h2>声部路由</h2><output>{participants} 轨加入宏</output><button className="button" onClick={() => update(initialPerformance)}><RotateCcw />全部复位</button></header>
        <div className="inspector-actions">
          <button className="button" disabled={snapshot.songRow !== null || (project.song?.sections.length ?? 0) >= 128}
            onClick={() => { engine.appendScene(snapshot.pattern); setSaved('已追加 ' + snapshot.pattern + ' 至编曲') }}>追加场景</button>
          <small role="status">{saved || '保留当前混音与演奏宏'}</small>
        </div>
        <small>点声部加入宏，正负值决定方向。微时序独立生效。
          {!pattern.tracks.some(t => t.mode === 'euclidean') && <> 鼓轨需在编排中切换为欧几里得模式才能加入宏。
            {!example && <Link to="/euclidean-demo/perform" className="live-demo">试用合奏示例</Link>}</>}</small>
        <div className="live-row"><span>声部</span><span>宏强度</span><span>微时序</span><span>旁路</span></div>
        {describeTracks(project.tracks).map((track, i) => {
          const voice = live.voices[track.id] ?? initialVoice
          const enabled = track.kind !== 'drum' || pattern.tracks[i].mode === 'euclidean'
          const target = track.kind === 'bass' ? '滤波' : track.kind === 'break' ? '重触发' : enabled ? '聚集 / 末击' : '仅时序'
          return <div className="live-row" key={track.id} data-bypass={voice.bypass}>
            <button className="button" disabled={!enabled} aria-pressed={enabled && !!voice.amount} onClick={() => setVoice(track.id, { amount: voice.amount ? 0 : 100 })}>
              <span>{track.label}</span><small>{target}</small>
            </button>
            <InspectorRange label="" accessibleLabel={track.label + ' 宏强度'} min={-100} max={100} value={enabled ? voice.amount : 0}
              display={enabled ? voice.amount + '%' : '—'} disabled={!enabled} onChange={amount => setVoice(track.id, { amount })} />
            <InspectorRange label="" accessibleLabel={track.label + ' 微时序'} min={-20} max={20} value={voice.offset}
              display={voice.offset + '%'} onChange={offset => setVoice(track.id, { offset })} />
            <button className="button" aria-label={track.label + ' 旁路'} aria-pressed={voice.bypass} onClick={() => setVoice(track.id, { bypass: !voice.bypass })}>旁路</button>
          </div>
        })}
        {!project.tracks.length && <small>请先返回编排添加声部。</small>}
      </section>
    </div>
    <CapturePanel engine={engine} project={project} reset={() => update(initialPerformance)} />
  </div>
}
