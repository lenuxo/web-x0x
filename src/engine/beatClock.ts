export type BeatClockAnchor = Readonly<{
  beat: number
  bpm: number
  performanceTime: number
}>

/** Beat numbers and timestamps share a continuous timeline while a session is connected. */
export type BeatClock = { read: () => BeatClockAnchor | null }

export function beatClockForAudio(context: AudioContext, anchor: BeatClockAnchor) {
  const timestamp = context.getOutputTimestamp?.()
  const mapped = timestamp?.contextTime !== undefined && (timestamp.performanceTime ?? 0) > 0
  const audioTime = mapped ? timestamp.contextTime ?? context.currentTime : context.currentTime
  const performanceTime = mapped && timestamp.performanceTime !== undefined ? timestamp.performanceTime
    : performance.now() + (context.baseLatency + (context.outputLatency ?? 0)) * 1000
  const anchorTime = audioTime + (anchor.performanceTime - performanceTime) / 1000
  return {
    timeAtBeat: (beat: number) => anchorTime + (beat - anchor.beat) * 60 / anchor.bpm,
    beatAtTime: (time: number) => anchor.beat + (time - anchorTime) * anchor.bpm / 60,
  }
}

export function nextBarBeat(beat: number) {
  return (Math.floor(beat / 4) + 1) * 4
}
