import SequencePreview from './SequencePreview'
import { FileAudio, ListMusic, SlidersHorizontal, WandSparkles } from 'lucide-react'
import type { ReactNode } from 'react'
import type { DrumMachine, Pattern, PatternId, TrackConfig } from '../engine'
import TrackInterlock from './TrackInterlock'
import ArrangementPanel from './ArrangementPanel'
import BassEuclidean from './BassEuclidean'
import BassGenerator from './BassGenerator'
import BreakGenerator from './BreakGenerator'
import BreakSamplePanel from './BreakSamplePanel'
import SoundPanel from './SoundPanel'

export const toolGroups = [
  { id: 'arrangement', label: '编排', Icon: ListMusic },
  { id: 'generator', label: '生成', Icon: WandSparkles },
  { id: 'sound', label: '音色', Icon: SlidersHorizontal },
  { id: 'sample', label: '素材', Icon: FileAudio },
] as const

export type ToolGroup = (typeof toolGroups)[number]['id']

export type ToolContext = {
  engine: DrumMachine
  track: TrackConfig
  sequence: Pattern['tracks'][number]
  name: string
  pattern: PatternId
  index: number | null
  length: number
  selectionMode: boolean
  onSelectStep: (step: number) => void
  onClearStep: () => void
  visible: boolean
  requestExpand?: () => void
}

type Tool = {
  id: string
  label: string
  group: ToolGroup
  scope: 'pattern' | 'track'
  regions?: readonly ['preview', 'parameters', 'actions']
  write: 'live' | 'command' | 'preview'
  supports?: (context: ToolContext) => boolean
  render: (context: ToolContext) => ReactNode
}

export const editorTools: readonly Tool[] = [
  { id: 'arrangement', label: '步进编排', group: 'arrangement', scope: 'pattern', write: 'live', render: (context) => <ArrangementPanel {...context} /> },
  { id: 'interlock', label: '轨道配合', group: 'arrangement', scope: 'pattern', write: 'preview', regions: ['preview', 'parameters', 'actions'],
    supports: ({ track, sequence }) => track.kind === 'drum' && sequence.mode === 'euclidean',
    render: context => <TrackInterlock {...context} /> },
  { id: 'tb3po', label: 'TB-3PO', group: 'generator', scope: 'pattern', write: 'preview', regions: ['preview', 'parameters', 'actions'], supports: ({ track }) => track.kind === 'bass',
    render: context => context.track.kind === 'bass' && <BassGenerator active={context.visible} {...context}
      track={context.track} previewCard={<SequencePreview context={context} />} /> },
  { id: 'bass-euclidean', label: '欧几里得重排', group: 'generator', scope: 'pattern', write: 'preview', regions: ['preview', 'parameters', 'actions'], supports: ({ track }) => track.kind === 'bass',
    render: context => <BassEuclidean context={context} /> },
  { id: 'bbgen', label: 'BB Gen', group: 'generator', scope: 'pattern', write: 'preview', regions: ['preview', 'parameters', 'actions'], supports: ({ track }) => track.kind === 'break',
    render: context => context.track.kind === 'break' && <BreakGenerator active={context.visible} {...context}
      track={context.track} previewCard={<SequencePreview context={context} />} /> },
  { id: 'sound', label: '器乐音色', group: 'sound', scope: 'track', write: 'live', render: (context) => <SoundPanel {...context} /> },
  { id: 'sample', label: 'Break 素材', group: 'sample', scope: 'track', write: 'live', supports: ({ track }) => track.kind === 'break',
    render: ({ engine, track }) => track.kind === 'break' && <BreakSamplePanel engine={engine} track={track} /> },
]
