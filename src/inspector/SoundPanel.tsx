import { kits } from '../engine'
import type { DrumMachine, TrackConfig } from '../engine'
import EditorCard from './EditorCard'
import { InspectorRange } from './controls'

export default function SoundPanel({ engine, track, name }: { engine: DrumMachine; track: TrackConfig; name: string }) {
  const tone: Record<string, number> = track.kind === 'drum' ? track.tones[track.kit] : track.kind === 'bass' ? track.tone : { level: track.level }
  const parameters = engine.listParameters(track.id)
  const controls = (ids: string[]) => parameters.filter(({ id }) => ids.includes(id)).map(({ id, name: label, unit, min, max, step }) =>
    <InspectorRange key={id} label={label} accessibleLabel={`${name}${label}`} min={min} max={max} step={step}
      value={tone[id]} display={`${tone[id]} ${unit}`} onChange={(value) => engine.setParameter(track.id, id, value)} />)

  return <div className="editor-cards">
    {track.kind === 'drum' && <>
      <EditorCard title="鼓组" size="compact">
        <div className="kit-switch inspector-actions" role="group" aria-label="鼓组">
          {kits.map((kit) => <button key={kit} className="button" aria-label={`${kit} 鼓组`} aria-pressed={track.kit === kit}
            onClick={() => engine.setKit(track.id, kit)}>{kit}</button>)}
        </div>
      </EditorCard>
      <EditorCard title="音高与衰减">{controls(['tune', 'decay'])}</EditorCard>
    </>}
    {track.kind === 'bass' && <>
      <EditorCard title="滤波">{controls(['cutoff', 'resonance'])}</EditorCard>
      <EditorCard title="包络">{controls(['envelope', 'decay'])}</EditorCard>
    </>}
    <EditorCard title="输出" size="compact">{controls(['level'])}</EditorCard>
  </div>
}
