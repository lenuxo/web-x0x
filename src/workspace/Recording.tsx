import { useEffect, useRef, useState } from 'react'
import type { DrumMachine } from '../engine'
import type { useRecording, Wav } from './useRecording'

function FilePreview({ file, name }: { file: Wav; name: string }) {
  const audio = useRef<HTMLAudioElement>(null)
  const anchor = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    const link = URL.createObjectURL(file.blob)
    audio.current!.src = link
    anchor.current!.href = link
    return () => URL.revokeObjectURL(link)
  }, [file])
  return <div className="wav-preview">
    <audio ref={audio} controls />
    <small>{(file.frames / file.rate).toFixed(2)} 秒 · {file.rate} Hz · {file.peak < 1/32768 ? '未检测到声音' :
      file.peak >= 1 ? '峰值触顶，请降低主音量' : '峰值 ' + (20 * Math.log10(file.peak)).toFixed(1) + ' dBFS'}</small>
    <a className="button confirm" ref={anchor} download={name + '.wav'}>下载 {name}.wav</a>
  </div>
}

export default function Recording({ engine, recording, steps, tempo }: {
  engine: DrumMachine; recording: ReturnType<typeof useRecording>; steps: number; tempo: number
}) {
  const [rate, setRate] = useState<44100 | 48000>(44100)
  const [tail, setTail] = useState(1)
  const [file, setFile] = useState<Wav>()
  const [error, setError] = useState('')
  const [running, setRunning] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const abort = useRef<AbortController>(null)
  useEffect(() => () => abort.current?.abort(), [])
  async function render() {
    const task = new AbortController()
    abort.current = task
    setError('')
    setCancelling(false)
    setRunning(true)
    setFile(undefined)
    try {
      const result = await engine.renderSong(rate, tail, task.signal)
      if (!task.signal.aborted) setFile(result)
    } catch (e) {
      if (!task.signal.aborted) setError(String(e))
    } finally { setRunning(false) }
  }
  return <div className="studio-columns">
    <section className="live-block">
      <header><h2>编曲渲染</h2><output>立体声 · PCM 16 位</output></header>
      <p>按工程速度 {tempo} BPM 播放一次编曲，含场景。循环与临时演奏不参与。最多 5 分钟或 8 万个声部步进。离开此页会取消渲染，请先下载成品。</p>
      <label>采样率<select disabled={running} value={rate} onChange={e => setRate(Number(e.target.value) as 44100 | 48000)}>
        <option value="44100">44.1 kHz</option><option value="48000">48 kHz</option>
      </select></label>
      <label>尾音<select disabled={running} value={tail} onChange={e => setTail(Number(e.target.value))}>
        {[0,1,2,3,5].map(n => <option key={n} value={n}>{n} 秒</option>)}
      </select></label>
      <div className="inspector-actions">
        {running ? <button className="button" disabled={cancelling} onClick={() => {
          setCancelling(true)
          abort.current?.abort()
        }}>{cancelling ? '已取消，等待音频释放' : '取消渲染'}</button> :
          <button className="button confirm" disabled={!steps} onClick={() => void render()}>渲染 WAV</button>}
        <small>{!steps ? '先在编曲页添加 Pattern' : '预计 ' + (steps * 15 / tempo + tail).toFixed(2) + ' 秒'}</small>
      </div>
      {error && <p role="alert">{error}</p>}
      {file && <FilePreview file={file} name="web-x0x-song" />}
    </section>
    <section className="live-block">
      <header><h2>实时录音</h2><output>{recording.rate ? recording.rate + ' Hz · ' + recording.seconds + ' 秒' : '立体声 · PCM 16 位'}</output></header>
      <p>录制主输出，采样率跟随音频设备。可切换到演奏页，停止播放后仍会录入尾音。满 5 分钟自动结束。</p>
      <div className="inspector-actions">
        {recording.rate ? <>
          <button className="button confirm" onClick={() => void recording.stop()}>结束录音</button>
          <button className="button" onClick={() => void recording.stop(true)}>取消录音</button>
        </> : <button className="button" disabled={recording.busy} onClick={() => void recording.start()}>开始录音</button>}
      </div>
      {recording.error && <p role="alert">{recording.error}</p>}
      {recording.take && <FilePreview file={recording.take} name="web-x0x-live" />}
    </section>
  </div>
}
