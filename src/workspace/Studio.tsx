import { ArrowDown, ArrowUp, Play, Square, Trash2 } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { describeTracks, emptySong, patternIds, songSteps } from '../engine'
import type { DrumMachine, Project, Section } from '../engine'
import { InspectorRange } from '../inspector/controls'
import SongTimeline from './SongTimeline'
import Recording from './Recording'
import type { useRecording } from './useRecording'
import './studio.css'

type Props = { engine: DrumMachine; project: Project }
function Meter({ engine, id }: { engine: DrumMachine; id?: string }) {
  const ref = useRef<HTMLMeterElement>(null)
  useEffect(() => {
    let clipped = 0
    const timer = setInterval(() => {
      if (!ref.current) return
      const peak = engine.peak(id)
      if (peak >= 1) clipped = Date.now() + 900
      ref.current.value = peak
      ref.current.dataset.clip = String(clipped > Date.now())
      ref.current.title = clipped > Date.now() ? '削波' : peak ? (20 * Math.log10(peak)).toFixed(1) + ' dBFS' : '静音'
    }, 75)
    return () => clearInterval(timer)
  }, [engine, id])
  return <meter ref={ref} min={0} max={1} value={0} aria-label={(id ?? '总线') + ' 峰值'} />
}

function Mixer({ engine, project }: Props) {
  const tracks = describeTracks(project.tracks)
  const row = engine.getSnapshot().songRow
  const scene = row === null ? undefined : project.song?.sections[row]?.scene
  const mixes = project.tracks.map(t => scene && Object.hasOwn(scene.mixes,t.id) ? scene.mixes[t.id] : t.mix)
  const solo = mixes.some(m => m.solo)
  return <section className="live-block mixer">
    <header><h2>混音台</h2><small>{scene ? '场景混音生效中，停止后可编辑' : '发送至 250 ms 回声 · 红线表示削波'}</small>
      <output>总线压缩</output><Meter engine={engine} /></header>
    {project.tracks.map(({ id }, i) => {
      const mix = mixes[i]
      const muted = mix.mute || (solo && !mix.solo)
      return <div className="mixer-strip" key={id}>
        <div><strong>{tracks[i].label}</strong>{muted && <small> 静音</small>}<Meter engine={engine} id={id} /></div>
        {([['level', '电平', 0, 150, 100], ['pan','声像',-100,100,0], ['send','发送',0,100,0]] as const).map(([key,label,min,max,base]) =>
          <InspectorRange key={key} label={label} accessibleLabel={tracks[i].label + ' ' + label} min={min} max={max}
            disabled={!!scene} value={mix[key] ?? base} display={String(mix[key] ?? base) + '%'}
            onChange={value => engine.setMix(id, { [key]: value })} />)}
        <div className="inspector-actions">
          <button className="button" disabled={!!scene} aria-pressed={mix.mute} onClick={() => engine.setMix(id,{ mute: !mix.mute })}>静音</button>
          <button className="button" disabled={!!scene} aria-pressed={mix.solo} onClick={() => engine.setMix(id,{ solo: !mix.solo })}>独奏</button>
        </div>
      </div>
    })}
  </section>
}

function SongEditor({ engine, project, report }: Props & { report: (msg: string) => void }) {
  const song = project.song ?? emptySong
  const { sections } = song
  const { songRow, jump, sequenceStep } = engine.getSnapshot()
  const playing = songRow !== null
  const steps = songSteps(project)
  function update(rows: Section[]) { engine.setSong({ ...song, sections: rows }) }
  function change(index: number, section: Section) { update(sections.map((old, i) => i === index ? section : old)) }
  function move(index: number, direction: number) {
    const rows = sections.slice()
    rows.splice(index + direction, 0, ...rows.splice(index, 1))
    update(rows)
  }
  function start(row: number) {
    if (playing) engine.queueSection(row)
    else void engine.playSong(row).catch(error => report(String(error)))
  }
  return <section className="live-block song">
    <header><h2>编曲序列</h2><output>{steps / 16} 小节 · {(steps * 15 / project.tempo).toFixed(1)} 秒</output>
      <button className="button" disabled={playing} aria-pressed={song.loop} onClick={() => engine.setSong({ ...song, loop: !song.loop })}>循环</button>
      <button className="button confirm" disabled={!steps} onClick={() => playing ? engine.stop() : start(0)}>
        {playing ? <><Square />停止编曲</> : <><Play />播放编曲</>}</button>
    </header>
    <div className="inspector-actions"><small>添加段落</small>
      {patternIds.map(pattern => <button className="button" key={pattern} disabled={playing || sections.length >= 128}
        onClick={() => update([...sections, { pattern, repeats: 1 }])}>+ {pattern}</button>)}
      {jump !== null && <button className="button" onClick={() => engine.queueSection(null)}>取消排队</button>}
    </div>
    {!!steps && <SongTimeline project={project} active={songRow} position={sequenceStep ?? 0} jump={jump} start={start} />}
    {sections.map((row, i) => <div className="song-row" key={i} data-live={i === songRow}>
      <button className="button" aria-label={'跳至第 ' + (i+1) + ' 段'} onClick={() => start(i)}><Play />{String(i + 1).padStart(2,'0')}</button>
      <select disabled={playing} aria-label={'段落 ' + (i+1)} value={row.pattern} onChange={e => change(i, { ...row, pattern: e.target.value as Section['pattern'] })}>
        {patternIds.map(id => <option key={id}>{id}</option>)}
      </select>
      <label>重复<select disabled={playing} value={row.repeats} onChange={e => change(i,{ ...row, repeats: Number(e.target.value) })}>
        {Array.from({length:32},(_,n)=><option key={n}>{n+1}</option>)}
      </select></label>
      <output>{jump === i ? '下一小节' : (i === songRow ? Math.floor((sequenceStep ?? 0)/16)+1 + ' / ' : '') + project.patterns[row.pattern].length * row.repeats / 16 + ' 小节'}</output>
      <button className="button" disabled={playing} aria-pressed={!!row.scene} onClick={() => change(i, { ...row, scene: row.scene ? undefined : engine.snapshotScene() })}>
        {row.scene ? '移除场景' : '保存场景'}</button>
      <div className="inspector-actions">
        <button className="button" aria-label="上移" disabled={playing || !i} onClick={() => move(i,-1)}><ArrowUp /></button>
        <button className="button" aria-label="下移" disabled={playing || i === sections.length-1} onClick={() => move(i,1)}><ArrowDown /></button>
        <button className="button" aria-label="移除段落" disabled={playing} onClick={() => update(sections.filter((_,j)=>i!==j))}><Trash2 /></button>
      </div>
    </div>)}
    <small>时间线显示基础落点，◆ 表示场景。段落按 Pattern 全长重复。点击段号从该段起播，播放中点击会在下一小节跳转。场景保存当前混音。在演奏页追加场景还会记录宏和律动。</small>
  </section>
}

export default function Studio({ engine, project, tab, root, library, recording, report }: Props & {
  tab: string; root: string; library: ReactNode; recording: ReturnType<typeof useRecording>; report: (msg: string) => void
}) {
  return <div className="studio">
    <nav>
      {Object.entries({ song:'编曲', mixer:'混音', export:'导出', ...(library ? { library:'工程库' } : {}) }).map(([path,name]) =>
        <Link className="button" key={path} aria-current={tab === path ? 'page' : undefined} to={root + path}>{name}</Link>)}
      <strong>{project.title ?? (library ? '我的工程' : '合奏示例')}</strong>
    </nav>
    {tab === 'song' ? <SongEditor engine={engine} project={project} report={report} /> :
      tab === 'mixer' ? <Mixer engine={engine} project={project} /> :
      tab === 'library' ? library : <Recording engine={engine} recording={recording} steps={songSteps(project)} tempo={project.tempo} />}
  </div>
}
