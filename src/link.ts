import type { BeatClock, BeatClockAnchor } from './engine'

const bridgeUrl = 'ws://127.0.0.1:17373/link'
const sampleEvery = 100
const timeout = 2200

export type LinkStatus =
  | { status: 'off' | 'connecting' | 'unavailable' }
  | { status: 'connected'; bpm: number; peers: number }

type Sample = { type: 'sample'; id: number; time: number; beat: number; tempo: number; peers: number }

export class LinkConnection implements BeatClock {
  private socket?: WebSocket
  private timer?: ReturnType<typeof setInterval>
  private state: LinkStatus = { status: 'off' }
  private anchor: BeatClockAnchor | null = null
  private offsets: { difference: number; roundTrip: number }[] = []
  private sent?: { id: number; time: number }
  private nextId = 0

  private readonly notify: (state: LinkStatus) => void

  constructor(notify: (state: LinkStatus) => void) {
    this.notify = notify
  }

  read = () => this.anchor

  connect() {
    if (this.socket) return
    this.update({ status: 'connecting' })
    let socket: WebSocket
    try {
      socket = new WebSocket(bridgeUrl)
    } catch {
      this.disconnect(true)
      return
    }
    this.socket = socket
    const started = performance.now()
    const poll = () => {
      if (this.socket !== socket) return
      const time = performance.now()
      if ((this.sent && time - this.sent.time >= timeout) ||
        (socket.readyState !== WebSocket.OPEN && time - started >= timeout)) this.disconnect(true)
      else if (socket.readyState === WebSocket.OPEN && !this.sent) {
        this.sent = { id: ++this.nextId, time }
        socket.send(JSON.stringify({ type: 'sample', id: this.sent.id }))
      }
    }
    this.timer = setInterval(poll, sampleEvery)
    socket.onopen = poll
    socket.onmessage = (event) => { if (this.socket === socket) this.receive(event.data) }
    socket.onclose = socket.onerror = () => { if (this.socket === socket) this.disconnect(true) }
  }

  disconnect(failed = false) {
    const socket = this.socket
    this.socket = undefined
    clearInterval(this.timer)
    this.sent = undefined
    this.anchor = null
    this.offsets = []
    socket?.close()
    this.update({ status: failed ? 'unavailable' : 'off' })
  }

  setTempo(bpm: number) {
    if (this.socket?.readyState === WebSocket.OPEN && this.state.status === 'connected') {
      this.socket.send(JSON.stringify({ type: 'tempo', bpm }))
    }
  }

  private receive(raw: string) {
    const arrived = performance.now()
    let sample: Sample
    try { sample = JSON.parse(raw) } catch { return }
    const sent = this.sent
    if (!sent || sample?.type !== 'sample' || sample.id !== sent.id ||
      ![sample.time, sample.beat, sample.tempo, sample.peers].every(Number.isFinite) ||
      sample.tempo < 20 || sample.tempo > 999 || !Number.isSafeInteger(sample.peers) || sample.peers < 0) return
    this.sent = undefined
    const midpoint = (sent.time + arrived) / 2
    this.offsets.push({ difference: midpoint - sample.time, roundTrip: arrived - sent.time })
    if (this.offsets.length > 20) this.offsets.shift()
    // The lowest-latency recent sample gives the closest host/browser clock offset.
    const best = this.offsets.reduce((a, b) => a.roundTrip <= b.roundTrip ? a : b)
    this.anchor = { performanceTime: sample.time + best.difference, beat: sample.beat, bpm: sample.tempo }
    if (this.state.status !== 'connected' || this.state.bpm !== sample.tempo || this.state.peers !== sample.peers) {
      this.update({ status: 'connected', bpm: sample.tempo, peers: sample.peers })
    }
  }

  private update(state: LinkStatus) {
    this.state = state
    this.notify(state)
  }
}
