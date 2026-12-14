import { Check, Square } from 'lucide-react'
import { useEffect } from 'react'
import type { DrumMachine, PatternId, TrackId } from '../engine'

export default function GeneratorAudition({ engine, pattern, voice, active, applied }: {
  engine: DrumMachine
  pattern: PatternId
  voice: TrackId
  active: boolean
  applied: (count: number) => void
}) {
  const { generatorPreview, pattern: playing } = engine.getSnapshot()
  useEffect(() => {
    if (active) return () => engine.clearGeneratorPreview(pattern, voice)
  }, [active, engine, pattern, voice])
  if (generatorPreview?.pattern !== pattern || generatorPreview.voice !== voice) return null
  return <>
    <p className="inspector-note" role="status">{playing !== pattern ? '等待换段' : generatorPreview.original ? '原句' : '候选'} · {generatorPreview.count} 个落点 · 变化 {generatorPreview.changed} 步</p>
    <div className="inspector-actions">
      <button className="button" type="button" onClick={() => engine.comparePreview(pattern, voice, !generatorPreview.original)}>
        {generatorPreview.original ? '听候选' : '听原句'}
      </button>
      <button className="button confirm" type="button" onClick={() => {
        engine.applyGeneratorPreview(pattern, voice)
        applied(generatorPreview.count)
      }}><Check />应用候选</button>
      <button className="button" type="button" onClick={() => engine.clearGeneratorPreview(pattern, voice)}>
        <Square />取消试听
      </button>
    </div>
  </>
}
