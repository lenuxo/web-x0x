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
  write: 'live' | 'command' | 'preview'
  supports?: (context: ToolContext) => boolean
  render: (context: ToolContext) => ReactNode
}

export const editorTools: readonly Tool[] = [
  { id: 'arrangement', label: '步进编排', group: 'arrangement', scope: 'pattern', write: 'live', render: (context) => <ArrangementPanel {...context} /> },
  { id: 'interlock', label: '轨道配合', group: 'arrangement', scope: 'pattern', write: 'preview',
    supports: ({ track, sequence }) => track.kind === 'drum' && sequence.mode === 'euclidean',
    render: context => <TrackInterlock {...context} /> },
  { id: 'tb3po', label: 'TB-3PO', group: 'generator', scope: 'pattern', write: 'command', supports: ({ track }) => track.kind === 'bass',
    render: ({ engine, track, pattern }) => track.kind === 'bass' && <BassGenerator engine={engine} track={track} pattern={pattern} /> },
  { id: 'bass-euclidean', label: '欧几里得重排', group: 'generator', scope: 'pattern', write: 'preview', supports: ({ track }) => track.kind === 'bass',
    render: ({ engine, track, pattern, sequence, visible }) => <BassEuclidean active={visible} engine={engine} pattern={pattern} voice={track.id} sequence={sequence} /> },
  { id: 'bbgen', label: 'BB Gen', group: 'generator', scope: 'pattern', write: 'command', supports: ({ track }) => track.kind === 'break',
    render: ({ engine, track, pattern, requestExpand }) => track.kind === 'break' &&
      <BreakGenerator engine={engine} track={track} pattern={pattern} requestExpand={requestExpand} /> },
  { id: 'sound', label: '器乐音色', group: 'sound', scope: 'track', write: 'live', render: (context) => <SoundPanel {...context} /> },
  { id: 'sample', label: 'Break 素材', group: 'sample', scope: 'track', write: 'live', supports: ({ track }) => track.kind === 'break',
    render: ({ engine, track }) => track.kind === 'break' && <BreakSamplePanel engine={engine} track={track} /> },
]
