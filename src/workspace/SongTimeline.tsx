import { memo } from 'react'
import { describeTracks, makeEuclideanCycle } from '../engine'
import type { Project, Section } from '../engine'

type Lanes = { project: Project; section: Section }

// One SVG path per voice. Independent Euclidean cycles continue across repeats.
const Lanes = memo(function Lanes({ project, section }: Lanes) {
  const pattern = project.patterns[section.pattern]
  const length = pattern.length * section.repeats
  const mixes = project.tracks.map(track => section.scene?.mixes[track.id] ?? track.mix)
  const solo = mixes.some(mix => mix.solo)
  return <svg aria-hidden="true" viewBox={`0 0 ${length} ${pattern.tracks.length}`} preserveAspectRatio="none">
    {pattern.tracks.map((track, i) => {
      const mix = mixes[i]
      const cycle = track.mode === 'euclidean' && track.euclidean ? makeEuclideanCycle(track.euclidean) : undefined
      let path = ''
      for (let step = 0; step < length; step++) {
        if (cycle ? cycle[step % cycle.length] : track.steps[step % pattern.length]) path += `M${step} ${i + 0.5}h.82`
      }
      return <path key={track.id} d={path} opacity={mix.mute || (solo && !mix.solo) ? .17 : 1} />
    })}
  </svg>
})

export default function SongTimeline({ project, active, position, jump, start }: {
  project: Project; active: number | null; position: number; jump: number | null; start: (row: number) => void
}) {
  const tracks = describeTracks(project.tracks)
  return <div className="song-timeline" aria-label="段落与基础落点">
    <div className="lane-labels"><strong>声部</strong>{tracks.map(t => <span key={t.id}>{t.label}</span>)}</div>
    {project.song?.sections.map((section, i) => {
      const steps = project.patterns[section.pattern].length * section.repeats
      return <button key={i} data-live={active === i} data-queued={jump === i}
        style={{ flex: steps, minWidth: Math.max(62, steps * 2) }} onClick={() => start(i)}
        aria-label={`第 ${i+1} 段，${section.pattern} 重复 ${section.repeats} 次`}>
        <strong>{section.pattern} ×{section.repeats}{section.scene && ' ◆'}</strong>
        <div className="lane-grid" style={{ height: tracks.length * 15, backgroundSize: 1600 / steps + '% 15px' }}>
          {!!tracks.length && <Lanes project={project} section={section} />}
          {active === i && <i style={{ left: (position % steps) * 100 / steps + '%' }} />}
        </div>
      </button>
    })}
  </div>
}
