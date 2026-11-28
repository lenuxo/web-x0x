import { FileAudio, ListMusic, SlidersHorizontal, WandSparkles } from 'lucide-react'
import type { TrackConfig } from '../engine'

export type InspectorPage = 'arrangement' | 'generator' | 'sound' | 'sample'
type TrackKind = TrackConfig['kind']

const pages: ReadonlyArray<{ id: InspectorPage; label: string; Icon: typeof ListMusic; kinds?: TrackKind[] }> = [
  { id: 'arrangement', label: '编排', Icon: ListMusic },
  { id: 'generator', label: '生成', Icon: WandSparkles, kinds: ['bass', 'break'] },
  { id: 'sound', label: '音色', Icon: SlidersHorizontal },
  { id: 'sample', label: '素材', Icon: FileAudio, kinds: ['break'] },
]

export function availablePages(kind: TrackKind) {
  return pages.filter((page) => !page.kinds || page.kinds.includes(kind))
}

export function resolveInspectorPage(kind: TrackKind | undefined, page: InspectorPage): InspectorPage {
  return kind && availablePages(kind).some(({ id }) => id === page) ? page : 'arrangement'
}
