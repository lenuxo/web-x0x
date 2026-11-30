import { FileAudio, RotateCcw } from 'lucide-react'
import { useRef, useState } from 'react'
import { breakBanks, maxBreakBytes } from '../engine'
import type { BreakBank, DrumMachine, TrackConfig } from '../engine'
import { InspectorFeedback } from './controls'
import EditorCard from './EditorCard'

type SampleModule = 'source' | 'preview' | 'markers'

const slices = Array.from({ length: 8 }, (_, index) => index)

function fileBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const data = String(reader.result)
      resolve(data.slice(data.indexOf(',') + 1))
    }
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

export default function BreakSamplePanel({ engine, track }: { engine: DrumMachine; track: Extract<TrackConfig, { kind: 'break' }> }) {
  const upload = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  const [bank, setBank] = useState<BreakBank>('A')
  const [feedback, setFeedback] = useState<{ module: SampleModule; message: string; error: boolean }>()
  const sample = bank === 'A' ? track.sample : track.sampleB
  const markers = track.markers[bank]

  async function run(module: SampleModule, action: () => void | Promise<void>, message = '') {
    setFeedback(undefined)
    try {
      await action()
      if (message) setFeedback({ module, message, error: false })
    } catch (error) {
      setFeedback({ module, message: error instanceof Error ? error.message : '无法读取音频文件', error: true })
    }
  }

  async function replaceSample(file: File | null) {
    if (file && file.size > maxBreakBytes) {
      setFeedback({ module: 'source', message: '循环文件须小于或等于 1.5 MB', error: true })
      return
    }
    setLoading(true)
    await run('source', async () => engine.setBreakSample(
      file ? { name: file.name.slice(0, 200), base64: await fileBase64(file) } : null, track.id, bank,
    ), file ? `已载入素材 ${bank}` : `素材 ${bank} 已恢复内置循环`)
    setLoading(false)
  }

  return <div className="editor-cards">
    <EditorCard title="素材库">
      <div className="sample-banks inspector-actions" role="group" aria-label="编辑素材库">
        {breakBanks.map((item) => <button key={item} className="button" aria-pressed={bank === item} disabled={loading}
          onClick={() => { setBank(item); setFeedback(undefined) }}>素材 {item}</button>)}
      </div>
      <div className="sample-file">
        <span title={sample?.name}>{sample?.name ?? `内置循环 ${bank}`}</span>
        <div className="inspector-actions">
          <input hidden ref={upload} type="file" accept="audio/*,.wav,.mp3,.aif,.aiff,.m4a,.ogg,.flac"
            onChange={(event) => {
              const file = event.currentTarget.files?.[0]
              event.currentTarget.value = ''
              if (file) void replaceSample(file)
            }} />
          <button className="button" disabled={loading} onClick={() => upload.current?.click()}>
            <FileAudio aria-hidden="true" />{loading ? '读取中' : '选择循环'}
          </button>
          {sample && <button className="button" disabled={loading} onClick={() => void replaceSample(null)}>
            <RotateCcw aria-hidden="true" />恢复内置
          </button>}
        </div>
      </div>
      {feedback?.module === 'source' && <InspectorFeedback {...feedback} />}
    </EditorCard>
    <EditorCard title="切片试听" detail={`素材 ${bank}`}>
      <div className="slice-preview" role="group" aria-label={`试听素材 ${bank} 的切片`}>
        {slices.map((slice) => <button key={slice} className="button" aria-label={`试听第 ${slice + 1} 个切片`}
          onClick={() => void run('preview', () => engine.previewBreak({ kind: 'break', slice, repeats: 1, bank }, track.id))}>{slice + 1}</button>)}
      </div>
      {feedback?.module === 'preview' && <InspectorFeedback {...feedback} />}
    </EditorCard>
    <EditorCard title="切片起点" detail={`素材 ${bank}`} size="wide">
      <form key={`${bank}-${markers?.join(',') ?? 'grid'}`} className="editor-fields editor-fields-quad" onSubmit={(event) => {
        event.preventDefault()
        const fields = new FormData(event.currentTarget)
        const values = slices.map((slice) => Number(fields.get(String(slice))))
        void run('markers', () => engine.setBreakMarkers(track.id, bank, values), `已保存素材 ${bank} 的切片起点`)
      }}>
        {slices.map((slice) => <label key={slice}>切片 {slice + 1} %
          <input name={String(slice)} type="number" defaultValue={markers?.[slice] ?? slice * 12.5}
            min="0" max="99.9" step="0.1" required />
        </label>)}
        <div className="inspector-actions editor-fields-full">
          <button type="submit" className="button">保存起点</button>
          <button type="button" className="button" disabled={!markers}
            onClick={() => void run('markers', () => engine.setBreakMarkers(track.id, bank, null), `素材 ${bank} 已恢复等分`)}>恢复等分</button>
        </div>
      </form>
      {feedback?.module === 'markers' && <InspectorFeedback {...feedback} />}
    </EditorCard>
  </div>
}
