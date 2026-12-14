import { blankTrack, type Pattern, type PatternId, type PatternLength, type Step, type TrackConfig } from './project'
import type { Expression } from './live'

export type PlayedEvent = { hit: Step; expression?: Expression; from?: number; to?: number }
export type CaptureState = Readonly<{
  status: 'idle' | 'armed' | 'recording' | 'ready' | 'preview'
  length: PatternLength
  progress: number
  warning: string
}>
const idle: CaptureState = Object.freeze({ status: 'idle', length: 16, progress: 0, warning: '' })

export class Capture {
  private current = idle
  get state() { return this.current }
  private set state(value: CaptureState) { this.current = Object.freeze(value) }
  private clipped = false
  private take?: Pattern
  private source?: PatternId
  private start = 0

  get recording() { return this.state.status === 'recording' || this.state.status === 'armed' }
  get preview() { return this.state.status === 'preview' ? this.take : undefined }

  arm(bars: 1 | 2 | 4, tracks: TrackConfig[]) {
    if (![1, 2, 4].includes(bars) || !tracks.length) throw new Error('请选择有效的小节数与声部')
    const length = bars * 16 as PatternLength
    this.clipped = false
    this.state = { status: 'armed', length, progress: 0, warning: '' }
    this.take = { length, tracks: tracks.map(blankTrack) }
  }

  // Commit frames when the transport reaches them, never when queued ahead.
  advance(pattern: PatternId, position: number, events?: PlayedEvent[]) {
    const take = this.take
    if (!this.recording || !take) return
    if (this.state.status === 'armed') {
      if (position % 16 || !events) return
      this.source = pattern
      this.start = position
    }
    const i = this.state.progress
    if (i === take.length) {
      this.state = { ...this.state, status: 'ready', warning: this.clipped
        ? '片段边界截断了滑音。循环回放会按片段内的首尾音符连接。' : '' }
      return
    }
    if (!events || events.length !== take.tracks.length || this.source !== pattern || position !== this.start + i) {
      this.clear('播放中断或段落切换，未保存不完整的小节。')
      return
    }
    take.tracks.forEach((t, index) => {
      const { hit, expression, from, to } = events[index]
      if (!i && from !== undefined) this.clipped = true
      if (i === take.length - 1 && hit?.kind === 'bass' && hit.slide) {
        const first = t.steps[0]
        if (to !== (first?.kind === 'bass' ? first.note : undefined)) this.clipped = true
      }
      t.steps[i] = structuredClone(hit)
      if (hit && expression) (t.expression ??= {})[i] = expression
    })
    this.state = { ...this.state, status: 'recording', progress: i + 1 }
  }

  result() {
    if (!this.take || this.recording) throw new Error('还没有完整的演奏片段')
    return structuredClone(this.take)
  }

  audition(enabled: boolean) {
    if (!this.take || this.recording) throw new Error('请先完成捕获')
    this.state = { ...this.state, status: enabled ? 'preview' : 'ready' }
  }

  clear(warning = '') {
    this.take = undefined
    this.state = warning ? { ...idle, warning } : idle
  }
}
