import { ArrowLeft, ArrowRightLeft, AudioLines, Drum, Play, Square, Waves } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { mountEngineDemo } from './host'

export default function EnginePage() {
  const host = useRef<HTMLElement>(null)
  useEffect(() => {
    if (host.current) return mountEngineDemo(host.current)
  }, [])

  return (
    <main ref={host} className="auxiliary">
      <header className="aux-header">
        <h1>Web X0X 引擎示例</h1>
        <Link className="button" to="/"><ArrowLeft aria-hidden="true" />返回鼓机</Link>
      </header>
      <div className="aux-body">
        <label className="flex flex-wrap items-center gap-2">
          载入工程
          <input className="min-w-0 max-w-full" type="file" accept=".json,application/json" data-demo="project" />
        </label>
        <div className="aux-transport" role="group" aria-label="播放控制">
          <button className="button" data-demo="play"><Play aria-hidden="true" />播放</button>
          <button className="button" data-demo="song" disabled><Play aria-hidden="true" />播放编曲</button>
          <button className="button" data-demo="stop"><Square aria-hidden="true" />停止</button>
          <button className="button" data-demo="edit"><Drum aria-hidden="true" />切换底鼓第 1 步</button>
          <button className="button" data-demo="next"><ArrowRightLeft aria-hidden="true" />切换 Pattern</button>
        </div>
        <div className="aux-transport" role="group" aria-label="合奏音源试听">
          <button className="button" data-demo="preview"><Drum aria-hidden="true" />试听底鼓</button>
          <button className="button" data-demo="bassA"><Waves aria-hidden="true" />试听 303 A</button>
          <button className="button" data-demo="bassB"><Waves aria-hidden="true" />试听 303 B</button>
          <button className="button" data-demo="break"><AudioLines aria-hidden="true" />试听 Break</button>
        </div>
        <p className="aux-readout" data-demo="position" />
        <p data-demo="feedback" role="status" />
      </div>
    </main>
  )
}
